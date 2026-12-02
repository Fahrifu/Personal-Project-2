const root = document.getElementById('overlayRoot');
const lowerThird = document.getElementById('lowerThird');
const teamIntro = document.getElementById('teamIntro');
const scoreboard = document.getElementById('scoreboard');
const graphics = {
	player: lowerThird,
	team: teamIntro,
	scoreboard
};
let lastMode = null;
let socket;
let lastAnimationKey = -1;
let previousVisible = false;
let reconnectDelay = 1000;

function setText(id, value) {
	document.getElementById(id).textContent = String(value ?? '');
}

function apply(state) {
	const p = state.roster.players.find(p => p.id === state.currentPlayerId);
	const team = state.roster.teams.find(t => t.id === p?.teamId);
	const {
		overlay
	} = state;
	setText('ovNumber', p?.number || '—');
	setText('ovHeadline', overlay.headline);
	setText('ovName', p?.name || 'PLAYER');
	setText('ovTeam', team?.short || 'NO TEAM');
	setText('ovRole', p?.role || 'PLAYER');
	setText('ovStat', p?.stat || '');
	root.className = `overlay-root ${overlay.position === 'right' ? 'right' : 'left'} theme-${['gold','ice'].includes(overlay.theme) ? overlay.theme : 'indigo'}`;
	const chosenTeam = state.roster.teams.find(t => t.id === overlay.teamId);
	setText('introTeam', chosenTeam?.name || 'TEAM');
	const rosterEl = document.getElementById('introRoster');
	rosterEl.replaceChildren(...state.roster.players.filter(player => player.teamId === chosenTeam?.id).slice(0, 8).map(player => {
		const chip = document.createElement('span');
		chip.textContent = player.name;
		return chip;
	}));
	const match = state.match || {};
	setText('matchTitle', match.title);
	setText('matchRound', match.round);
	setText('scoreHome', state.roster.teams.find(team => team.id === match.homeTeamId)?.short || 'HOME');
	setText('scoreAway', state.roster.teams.find(team => team.id === match.awayTeamId)?.short || 'AWAY');
	setText('homePoints', match.homeScore ?? 0);
	setText('awayPoints', match.awayScore ?? 0);
	const mode = graphics[overlay.mode] ? overlay.mode : 'player';
	const shouldShow = overlay.visible && (mode !== 'player' || !!p);
	for (const [key, element] of Object.entries(graphics))
		if (key !== mode) element.classList.remove('shown');
	const activeGraphic = graphics[mode];
	if (shouldShow && (overlay.animationKey !== lastAnimationKey || !previousVisible || lastMode !== mode)) {
		activeGraphic.classList.remove('shown');
		void activeGraphic.offsetWidth;
		activeGraphic.classList.add('shown');
	} else if (!shouldShow) activeGraphic.classList.remove('shown');
	lastMode = mode;
	lastAnimationKey = overlay.animationKey;
	previousVisible = shouldShow;
}

function connect() {
	socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws`);
	socket.onopen = () => {
		reconnectDelay = 1000;
	};
	socket.onmessage = event => {
		try {
			const packet = JSON.parse(event.data);
			if (packet.type === 'state') apply(packet.data);
		} catch (error) {
			console.error('Overlay update failed:', error);
		}
	};
	socket.onclose = () => {
		Object.values(graphics).forEach(element => element.classList.remove('shown'));
		previousVisible = false;
		setTimeout(connect, reconnectDelay);
		reconnectDelay = Math.min(reconnectDelay * 1.5, 10000);
	};
	socket.onerror = () => socket.close();
}
connect();