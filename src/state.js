export const COPY_LIMITS = Object.freeze({
	name: 40,
	role: 24,
	number: 5,
	stat: 40,
	teamId: 40
});

export function cleanPlayer(value, teams) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid player data');
	const cleaned = {};
	for (const [key, limit] of Object.entries(COPY_LIMITS)) {
		cleaned[key] = String(value[key] ?? '').trim().slice(0, limit);
	}
	if (!cleaned.name) throw new Error('Player name is required');
	if (!teams.some(team => team.id === cleaned.teamId)) throw new Error('Select a valid team');
	cleaned.id = /^[a-zA-Z0-9_-]{1,50}$/.test(value.id || '') ? value.id : `player-${crypto.randomUUID()}`;
	return cleaned;
}

export function cleanPreset(value) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid preset');
	const name = String(value.name ?? '').trim().slice(0, 32);
	if (!name) throw new Error('Preset name is required');
	const theme = ['indigo', 'gold', 'ice'].includes(value.theme) ? value.theme : 'indigo';
	const position = ['left', 'right'].includes(value.position) ? value.position : 'left';
	const headline = String(value.headline ?? '').trim().slice(0, 35) || 'PLAYER SPOTLIGHT';
	const id = typeof value.id === 'string' && /^[a-zA-Z0-9_-]{1,50}$/.test(value.id) ?
		value.id : `preset-${crypto.randomUUID()}`;
	return {
		id,
		name,
		theme,
		position,
		headline
	};
}


// PHASE 4: Validate scoreboard input and keep scores within safe broadcast bounds.
export function cleanMatch(value, teams) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid match data');
	const validIds = teams.map(team => team.id);
	const homeTeamId = String(value.homeTeamId ?? '');
	const awayTeamId = String(value.awayTeamId ?? '');
	if (!validIds.includes(homeTeamId) || !validIds.includes(awayTeamId) || homeTeamId === awayTeamId)
		throw new Error('Select two different valid teams');
	const score = key => {
		const number = Number(value[key]);
		if (!Number.isInteger(number) || number < 0 || number > 99) throw new Error('Scores must be whole numbers from 0 to 99');
		return number;
	};
	return {
		homeTeamId,
		awayTeamId,
		homeScore: score('homeScore'),
		awayScore: score('awayScore'),
		title: String(value.title ?? '').trim().slice(0, 44) || 'LIVE MATCH',
		round: String(value.round ?? '').trim().slice(0, 28) || 'MAP 1'
	};
}

export function defaultMatch(teams) {
	const [home, away] = teams;
	return {
		homeTeamId: home?.id ?? null,
		awayTeamId: away?.id ?? null,
		homeScore: 0,
		awayScore: 0,
		title: 'LIVE MATCH',
		round: 'MAP 1'
	};
}

export function buildInitialState(roster, presets = []) {
	const first = roster.players[0] ?? null;
	return {
		roster,
		presets,
		currentPlayerId: first?.id ?? null,
		overlay: {
			visible: false,
			animationKey: 0,
			mode: 'player',
			teamId: roster.teams[0]?.id ?? null,
			theme: 'indigo',
			position: 'left',
			headline: 'PLAYER SPOTLIGHT'
		},
		match: defaultMatch(roster.teams),
		automation: {
			autoHideSeconds: 0,
			sceneRules: [],
			hideDeadline: null
		},
		obs: {
			connected: false,
			connecting: false,
			scene: null,
			scenes: [],
			error: null
		},
		history: []
	};
}

export function createBroadcastSnapshot(state) {
	return {
		currentPlayerId: state.currentPlayerId,
		overlay: state.overlay,
		match: state.match,
		automation: state.automation,
		presets: state.presets,
		obs: state.obs,
		roster: state.roster,
		history: state.history
	};
}