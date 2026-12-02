import express from 'express';
import {
	WebSocketServer,
	WebSocket
} from 'ws';
import OBSWebSocket from 'obs-websocket-js';
import {
	readFile,
	writeFile
} from 'node:fs/promises';
import {
	createServer
} from 'node:http';
import {
	fileURLToPath
} from 'node:url';
import path from 'node:path';
import {
	cleanPlayer,
	cleanPreset,
	cleanMatch,
	buildInitialState,
	createBroadcastSnapshot
} from './state.js';
import {
	cleanAutomation,
	getSceneAction,
	shouldAutoHide
} from './automation.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Load .env without an extra dependency (Node >=20).
try {
	const envText = await readFile(path.join(root, '.env'), 'utf8');
	for (const line of envText.split(/\r?\n/)) {
		const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
		if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
	}
} catch (error) {
	if (error.code !== 'ENOENT') console.warn('Could not read .env:', error.message);
}

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const OBS_URL = process.env.OBS_URL || 'ws://127.0.0.1:4455';
const OBS_PASSWORD = process.env.OBS_PASSWORD || '';
const ROSTER_PATH = path.join(root, 'config', 'roster.json');
const PRESET_PATH = path.join(root, 'config', 'presets.json');
const MATCH_PATH = path.join(root, 'config', 'match.json');
const AUTOMATION_PATH = path.join(root, 'config', 'automation.json');
const roster = JSON.parse(await readFile(ROSTER_PATH, 'utf8'));
const presets = JSON.parse(await readFile(PRESET_PATH, 'utf8'));
const state = buildInitialState(roster, presets.map(cleanPreset));
try {
	state.match = cleanMatch(JSON.parse(await readFile(MATCH_PATH, 'utf8')), roster.teams);
} catch (error) {
	if (error.code !== 'ENOENT') console.warn('Invalid saved match, using defaults:', error.message);
}
try {
	const saved = JSON.parse(await readFile(AUTOMATION_PATH, 'utf8'));
	Object.assign(state.automation, cleanAutomation(saved));
} catch (error) {
	if (error.code !== 'ENOENT') console.warn('Invalid automation settings:', error.message);
}
const app = express();
app.disable('x-powered-by');
app.use(express.json({
	limit: '16kb'
}));
app.use(express.static(path.join(root, 'public')));
app.get('/api/health', (_req, res) => res.json({
	ok: true,
	obsConnected: state.obs.connected
}));
app.get('/api/state', (_req, res) => res.json(createBroadcastSnapshot(state)));
const server = createServer(app);
const wss = new WebSocketServer({
	server,
	path: '/ws',
	maxPayload: 16 * 1024
});
const obs = new OBSWebSocket();
let reconnectTimer;
let reconnectEnabled = process.env.OBS_AUTO_CONNECT !== 'false';
let obsAttempt = 0;
let autoHideTimer = null;

function clearAutoHide() {
	clearTimeout(autoHideTimer);
	autoHideTimer = null;
	state.automation.hideDeadline = null;
}

function armAutoHide() {
	clearAutoHide();
	const seconds = state.automation.autoHideSeconds;
	// Keep the scoreboard live; a long-running score bug would be disastrous.
	if (!state.overlay.visible || !shouldAutoHide(state.overlay.mode) || !seconds) return;
	state.automation.hideDeadline = Date.now() + seconds * 1000;
	autoHideTimer = setTimeout(() => {
		autoHideTimer = null;
		queue = queue.then(() => {
			if (!state.overlay.visible) return;
			state.overlay.visible = false;
			state.automation.hideDeadline = null;
			log(`Auto-hidden ${state.overlay.mode} after ${seconds}s`);
			broadcast();
		}).catch(error => console.error('Auto-hide:', error));
	}, seconds * 1000);
}
async function saveAutomation() {
	const {
		autoHideSeconds,
		sceneRules
	} = state.automation;
	await writeFile(AUTOMATION_PATH, JSON.stringify({
		autoHideSeconds,
		sceneRules
	}, null, 2) + '\n', 'utf8');
}
// Scene events from OBS go through the same serial command queue as dashboard controls.
async function applySceneRule(scene) {
	const action = getSceneAction(state.automation, scene);
	if (action === 'none') return;
	try {
		if (action === 'hide') await handleCommand({
			action: 'hideGraphic'
		});
		if (action === 'showPlayer') await handleCommand({
			action: 'show'
		});
		if (action === 'showTeam') await handleCommand({
			action: 'showTeam'
		});
		if (action === 'showScoreboard') await handleCommand({
			action: 'showScoreboard'
		});
		log(`Scene rule applied: ${scene} → ${action}`);
		broadcast();
	} catch (error) {
		log(`Scene rule skipped (${scene}): ${error.message}`);
		broadcast();
	}
}

function log(message) {
	state.history.unshift({
		id: crypto.randomUUID(),
		at: new Date().toISOString(),
		message
	});
	state.history = state.history.slice(0, 30);
	console.log(`[Third Layer] ${message}`);
}

function broadcast() {
	const payload = JSON.stringify({
		type: 'state',
		data: createBroadcastSnapshot(state)
	});
	for (const client of wss.clients)
		if (client.readyState === WebSocket.OPEN) client.send(payload);
}

function sendError(ws, message) {
	if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({
		type: 'error',
		message
	}));
}
async function saveRoster() {
	await writeFile(ROSTER_PATH, JSON.stringify(state.roster, null, 2) + '\n', 'utf8');
}
async function saveMatch() {
	await writeFile(MATCH_PATH, JSON.stringify(state.match, null, 2) + '\n', 'utf8');
}
async function savePresets() {
	await writeFile(PRESET_PATH, JSON.stringify(state.presets, null, 2) + '\n', 'utf8');
}

function scheduleReconnect() {
	if (!reconnectEnabled || reconnectTimer) return;
	const delay = Math.min(30000, 2000 * (2 ** Math.min(obsAttempt, 4)));
	reconnectTimer = setTimeout(() => {
		reconnectTimer = null;
		void connectOBS();
	}, delay);
}
async function connectOBS() {
	if (state.obs.connected || state.obs.connecting) return;
	clearTimeout(reconnectTimer);
	reconnectTimer = null;
	state.obs.connecting = true;
	state.obs.error = null;
	broadcast();
	try {
		await obs.connect(OBS_URL, OBS_PASSWORD, {
			rpcVersion: 1
		});
		state.obs.connected = true;
		state.obs.error = null;
		obsAttempt = 0;
		log('Connected to OBS Studio');
		await refreshScenes();
	} catch (error) {
		state.obs.error = error.message;
		obsAttempt++;
		scheduleReconnect();
	} finally {
		state.obs.connecting = false;
		broadcast();
	}
}
async function refreshScenes() {
	if (!state.obs.connected) return;
	const result = await obs.call('GetSceneList');
	state.obs.scenes = result.scenes.map(s => s.sceneName);
	state.obs.scene = result.currentProgramSceneName;
	broadcast();
}
obs.on('ConnectionClosed', () => {
	state.obs.connected = false;
	state.obs.connecting = false;
	state.obs.scene = null;
	state.obs.scenes = [];
	log('OBS disconnected');
	broadcast();
	scheduleReconnect();
});
obs.on('CurrentProgramSceneChanged', ({
	sceneName
}) => {
	state.obs.scene = sceneName;
	broadcast();
	queue = queue.then(() => applySceneRule(sceneName)).catch(error => console.error('Scene rule:', error));
});
obs.on('SceneCreated', () => {
	void refreshScenes().catch(() => {});
});
obs.on('SceneRemoved', () => {
	void refreshScenes().catch(() => {});
});

async function handleCommand(data) {
	const action = data.action;
	if (action === 'selectPlayer') {
		if (!state.roster.players.some(p => p.id === data.playerId)) throw new Error('Player not found');
		state.currentPlayerId = data.playerId;
		log(`Selected ${state.roster.players.find(p => p.id === data.playerId).name}`);
	} else if (action === 'show') {
		if (!state.currentPlayerId) throw new Error('Select a player first');
		state.overlay.mode = 'player';
		state.overlay.visible = true;
		state.overlay.animationKey++;
		armAutoHide();
		log('Lower third is live');
	} else if (action === 'hide' || action === 'hideGraphic') {
		state.overlay.visible = false;
		clearAutoHide();
		log('Graphic hidden');
	} else if (action === 'replay') {
		if (!state.currentPlayerId) throw new Error('Select a player first');
		state.overlay.visible = true;
		state.overlay.animationKey++;
		armAutoHide();
		log('Animation replayed');
	} else if (action === 'selectTeam') {
		if (!state.roster.teams.some(t => t.id === data.teamId)) throw new Error('Unknown team');
		state.overlay.teamId = data.teamId;
		log(`Selected team ${state.roster.teams.find(t => t.id === data.teamId).name}`);
	} else if (action === 'showTeam') {
		if (!state.roster.teams.some(t => t.id === state.overlay.teamId)) throw new Error('Select a team');
		state.overlay.mode = 'team';
		state.overlay.visible = true;
		state.overlay.animationKey++;
		armAutoHide();
		log('Team introduction is live');
	} else if (action === 'setMatch') {
		const match = cleanMatch(data.match, state.roster.teams);
		state.match = match;
		await saveMatch();
		log(`Scoreboard updated: ${match.homeScore}–${match.awayScore}`);
	} else if (action === 'adjustScore') {
		const side = data.side === 'home' ? 'home' : data.side === 'away' ? 'away' : null;
		if (!side || ![-1, 1].includes(data.delta)) throw new Error('Invalid score adjustment');
		const key = side === 'home' ? 'homeScore' : 'awayScore';
		state.match[key] = Math.min(99, Math.max(0, state.match[key] + data.delta));
		await saveMatch();
		log(`${side} score changed to ${state.match[key]}`);
	} else if (action === 'showScoreboard') {
		if (!state.match.homeTeamId || !state.match.awayTeamId || state.match.homeTeamId === state.match.awayTeamId)
			throw new Error('Configure two different teams first');
		state.overlay.mode = 'scoreboard';
		state.overlay.visible = true;
		state.overlay.animationKey++;
		clearAutoHide();
		log('Match scoreboard is live');
	} else if (action === 'saveAutomation') {
		const settings = cleanAutomation(data.settings, state.obs.connected ? state.obs.scenes : []);
		clearAutoHide();
		Object.assign(state.automation, settings);
		await saveAutomation();
		armAutoHide();
		log('Broadcast automation settings saved');
	} else if (action === 'settings') {
		if (['indigo', 'gold', 'ice'].includes(data.theme)) state.overlay.theme = data.theme;
		if (['left', 'right'].includes(data.position)) state.overlay.position = data.position;
		if (typeof data.headline === 'string') state.overlay.headline = data.headline.trim().slice(0, 35) || 'PLAYER SPOTLIGHT';
		log('Overlay settings updated');
	} else if (action === 'savePreset') {
		const preset = cleanPreset(data.preset);
		if (state.presets.length >= 12) throw new Error('Maximum 12 graphic presets');
		state.presets.push(preset);
		await savePresets();
		log(`Saved preset ${preset.name}`);
	} else if (action === 'applyPreset') {
		const preset = state.presets.find(p => p.id === data.presetId);
		if (!preset) throw new Error('Preset not found');
		Object.assign(state.overlay, {
			theme: preset.theme,
			position: preset.position,
			headline: preset.headline
		});
		log(`Applied preset ${preset.name}`);
	} else if (action === 'deletePreset') {
		const preset = state.presets.find(p => p.id === data.presetId);
		if (!preset) throw new Error('Preset not found');
		state.presets = state.presets.filter(p => p.id !== preset.id);
		await savePresets();
		log(`Deleted preset ${preset.name}`);
	} else if (action === 'savePlayer') {
		const player = cleanPlayer(data.player, state.roster.teams);
		const index = state.roster.players.findIndex(p => p.id === player.id);
		if (index >= 0) state.roster.players[index] = player;
		else state.roster.players.push(player);
		await saveRoster();
		state.currentPlayerId = player.id;
		log(`Saved ${player.name}`);
	} else if (action === 'deletePlayer') {
		const player = state.roster.players.find(p => p.id === data.playerId);
		if (!player) throw new Error('Player not found');
		state.roster.players = state.roster.players.filter(p => p.id !== data.playerId);
		if (state.currentPlayerId === data.playerId) {
			state.currentPlayerId = state.roster.players[0]?.id ?? null;
			state.overlay.visible = false;
			clearAutoHide();
		}
		await saveRoster();
		log(`Removed ${player.name}`);
	} else if (action === 'obsConnect') {
		reconnectEnabled = true;
		await connectOBS();
		return;
	} else if (action === 'obsDisconnect') {
		reconnectEnabled = false;
		clearTimeout(reconnectTimer);
		clearAutoHide();
		reconnectTimer = null;
		await obs.disconnect();
		state.obs.connected = false;
		state.obs.connecting = false;
		state.obs.scene = null;
		state.obs.scenes = [];
		log('OBS connection disabled');
	} else if (action === 'changeScene') {
		if (!state.obs.connected) throw new Error('OBS is not connected');
		if (!state.obs.scenes.includes(data.scene)) throw new Error('Unknown OBS scene');
		await obs.call('SetCurrentProgramScene', {
			sceneName: data.scene
		});
		state.obs.scene = data.scene;
		log(`Changed scene to ${data.scene}`);
	} else throw new Error('Unknown command');
	broadcast();
}
// Serialise mutations to avoid concurrent roster writes and state races.
let queue = Promise.resolve();
wss.on('connection', ws => {
	ws.send(JSON.stringify({
		type: 'state',
		data: createBroadcastSnapshot(state)
	}));
	ws.on('message', raw => {
		let packet;
		try {
			packet = JSON.parse(raw.toString());
		} catch {
			sendError(ws, 'Invalid JSON');
			return;
		}
		if (packet?.type !== 'command') {
			sendError(ws, 'Unknown message type');
			return;
		}
		queue = queue.then(() => handleCommand(packet)).catch(error => {
			console.error(error);
			sendError(ws, error.message);
		});
	});
});
server.listen(PORT, HOST, () => {
	log(`Dashboard http://${HOST}:${PORT} | Overlay http://${HOST}:${PORT}/overlay.html`);
	console.log('Use OBS → Sources → + → Browser → URL http://127.0.0.1:' + PORT + '/overlay.html');
	if (reconnectEnabled) void connectOBS();
});
async function shutdown() {
	reconnectEnabled = false;
	clearTimeout(reconnectTimer);
	clearAutoHide();
	try {
		await obs.disconnect();
	} catch {
		/* already disconnected */ }
	for (const client of wss.clients) client.close();
	server.close();
}
process.on('SIGINT', () => {
	void shutdown();
});
process.on('SIGTERM', () => {
	void shutdown();
});