import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMatch, defaultMatch, buildInitialState, createBroadcastSnapshot } from '../src/state.js';
const teams = [{ id:'a', name:'Alpha' }, { id:'b', name:'Beta' }];
test('default match starts at zero and initial graphic is off air', () => {
 const match = defaultMatch(teams);
 assert.equal(match.homeScore, 0); assert.equal(match.awayTeamId,'b');
 const state = buildInitialState({ teams, players: [] });
 assert.equal(state.overlay.visible, false); assert.equal(state.overlay.mode, 'player');
 assert.equal(createBroadcastSnapshot(state).match.homeScore, 0);
});
test('match validates different teams and score bounds', () => {
 const valid = {homeTeamId:'a',awayTeamId:'b',homeScore:2,awayScore:1,title:' Finals ',round:' Map 2 '};
 assert.deepEqual(cleanMatch(valid, teams), {...valid,title:'Finals',round:'Map 2'});
 assert.throws(()=>cleanMatch({...valid,awayTeamId:'a'},teams),/different/);
 assert.throws(()=>cleanMatch({...valid,homeScore:-1},teams),/Scores/);
 assert.throws(()=>cleanMatch({...valid,awayScore:100},teams),/Scores/);
 assert.throws(()=>cleanMatch({...valid,awayScore:1.2},teams),/Scores/);
});
test('match string fields have safe maximum lengths', () => {
 const result = cleanMatch({homeTeamId:'a',awayTeamId:'b',homeScore:0,awayScore:0,title:'A'.repeat(100),round:'B'.repeat(100)},teams);
 assert.equal(result.title.length,44); assert.equal(result.round.length,28);
});
