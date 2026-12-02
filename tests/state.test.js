import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInitialState, cleanPlayer, cleanPreset } from '../src/state.js';
const teams = [{ id: 'alpha', name: 'Alpha' }];
test('initial state defaults to safe off-air', () => {
  const state = buildInitialState({ teams, players: [{ id: 'p1', name: 'A' }] });
  assert.equal(state.currentPlayerId, 'p1');
  assert.equal(state.overlay.visible, false);
  assert.equal(state.obs.connected, false);
});
test('player validation requires a name and existing team', () => {
  assert.throws(() => cleanPlayer({ name: '', teamId: 'alpha' }, teams), /name/);
  assert.throws(() => cleanPlayer({ name: 'Alice', teamId: 'fake' }, teams), /team/);
});
test('player values get trimmed and capped', () => {
  const player = cleanPlayer({ name: '   Charlie  ', role: 'x'.repeat(50), teamId: 'alpha' }, teams);
  assert.equal(player.name, 'Charlie'); assert.equal(player.role.length, 24); assert.ok(player.id);
});

test('preset validates and caps values', () => {
  assert.throws(() => cleanPreset({name:'  '}), /name/);
  const preset = cleanPreset({ name:'   Match MVP   ', theme:'invalid', position:'right', headline:'X'.repeat(90) });
  assert.equal(preset.name, 'Match MVP');
  assert.equal(preset.theme, 'indigo');
  assert.equal(preset.position, 'right');
  assert.equal(preset.headline.length, 35);
});
test('broadcast snapshot includes preset list', () => {
  const state = buildInitialState({ teams, players: [] }, [cleanPreset({name:'MVP'})]);
  assert.equal(state.presets.length, 1);
});
