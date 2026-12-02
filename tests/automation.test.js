import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanAutomation, getSceneAction, shouldAutoHide } from '../src/automation.js';
test('accepts auto-hide and valid OBS scene rule', () => {
  const config = cleanAutomation({ autoHideSeconds: 15, sceneRules: [{ scene: 'Gameplay', action: 'showScoreboard' }] }, ['Gameplay']);
  assert.equal(config.autoHideSeconds, 15);
  assert.equal(getSceneAction(config, 'Gameplay'), 'showScoreboard');
  assert.equal(getSceneAction(config, 'Caster'), 'none');
});
test('disables no-op rules', () => assert.deepEqual(cleanAutomation({ autoHideSeconds: 0, sceneRules: [{scene:'Start',action:'none'}] }).sceneRules, []));
test('rejects invalid seconds, actions and duplicate scenes', () => {
  assert.throws(() => cleanAutomation({ autoHideSeconds: 150, sceneRules: [] }));
  assert.throws(() => cleanAutomation({ autoHideSeconds: 3.5, sceneRules: [] }));
  assert.throws(() => cleanAutomation({ autoHideSeconds: 5, sceneRules: [{scene:'Intro', action:'deleteAll'}] }));
  assert.throws(() => cleanAutomation({ autoHideSeconds: 5, sceneRules: [{scene:'Intro',action:'hide'}, {scene:'Intro', action:'showTeam'}] }));
  assert.throws(() => cleanAutomation({ autoHideSeconds: 5, sceneRules: [{scene:'Unknown', action:'hide'}] }, ['Known']));
});
test('auto-hide applies only to short graphics, not scoreboards', () => {
  assert.equal(shouldAutoHide('player'), true);
  assert.equal(shouldAutoHide('team'), true);
  assert.equal(shouldAutoHide('scoreboard'), false);
});
