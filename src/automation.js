// Phase 5: strict validation for automation options and OBS scene rules.
export const SCENE_ACTIONS = Object.freeze(['none', 'hide', 'showPlayer', 'showTeam', 'showScoreboard']);
export function cleanAutomation(value, scenes = []) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid automation settings');
	const autoHideSeconds = Number(value.autoHideSeconds);
	if (!Number.isInteger(autoHideSeconds) || autoHideSeconds < 0 || autoHideSeconds > 120)
		throw new Error('Auto-hide must be a whole number from 0 to 120 seconds');
	if (!Array.isArray(value.sceneRules) || value.sceneRules.length > 50) throw new Error('Invalid scene rules');
	const seen = new Set();
	const sceneRules = value.sceneRules.map(rule => {
		if (!rule || typeof rule !== 'object') throw new Error('Invalid scene rule');
		const scene = String(rule.scene ?? '').trim();
		if (!scene || scene.length > 128 || seen.has(scene)) throw new Error('Scene names must be unique and nonempty');
		if (scenes.length && !scenes.includes(scene)) throw new Error('Scene not found in OBS');
		if (!SCENE_ACTIONS.includes(rule.action)) throw new Error('Invalid scene action');
		seen.add(scene);
		return {
			scene,
			action: rule.action
		};
	}).filter(rule => rule.action !== 'none');
	return {
		autoHideSeconds,
		sceneRules
	};
}
export function getSceneAction(config, scene) {
	return config.sceneRules.find(rule => rule.scene === scene)?.action || 'none';
}
export function shouldAutoHide(mode) {
	return mode === 'player' || mode === 'team';
}