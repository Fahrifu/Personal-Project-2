const $ = id => document.getElementById(id);
const el = id => $(id);
let socket, state, editingId, lastPlayerId, reconnectDelay = 1000;
const special = new Map([['&', '&amp;'], ['<', '&lt;'], ['>', '&gt;'], ['"', '&quot;'], ["'", '&#39;']]);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => special.get(char));
let toastTimer;
let rosterFilter = 'all';
let rosterQuery = '';
let previewObserver;
let lastMatchSignature = '';
let lastIntroTeamId = null;
let sceneRuleDraft = null;
let automationSignature = '';
let countdownInterval;
function toast(message, isError = false) {
  const target = $('toast'); target.textContent = message; target.classList.toggle('error', isError); target.classList.add('shown');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => target.classList.remove('shown'), 2800);
}
function send(action, rest = {}) {
  if (socket?.readyState !== WebSocket.OPEN) { toast('Server disconnected. Reconnecting...', true); return; }
  socket.send(JSON.stringify({ type: 'command', action, ...rest }));
}
function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(`${protocol}//${location.host}/ws`);
  socket.onopen = () => { reconnectDelay = 1000; $('serverDot').classList.add('green'); $('serverStatus').textContent = 'Control server online'; };
  socket.onmessage = event => {
    try {
      const packet = JSON.parse(event.data);
      if (packet.type === 'state') { state = packet.data; render(); }
      if (packet.type === 'error') toast(packet.message, true);
    } catch (error) { console.error('Invalid server response', error); }
  };
  socket.onclose = () => { $('serverDot').classList.remove('green'); $('serverStatus').textContent = 'Reconnecting...'; setTimeout(connect, reconnectDelay); reconnectDelay = Math.min(10000, reconnectDelay * 1.5); };
  socket.onerror = () => socket.close();
}
function playerName(id) { return state?.roster.players.find(p => p.id === id)?.name || '—'; }
function options(items, selected, getLabel = item => item.name) {
  return items.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === selected ? 'selected' : ''}>${escapeHtml(getLabel(item))}</option>`).join('');
}
function render() {
  const { roster, currentPlayerId, overlay, obs, history, presets = [] } = state;
  renderAutomation();
  $('graphicStatus').textContent = overlay.visible ? `${(overlay.mode || 'player').toUpperCase()} LIVE` : 'OFF AIR';
  $('graphicStatus').classList.toggle('on-air', overlay.visible);
  $('selectedStat').textContent = playerName(currentPlayerId);
  $('sceneStat').textContent = obs.scene || '—';
  $('liveIndicator').textContent = overlay.visible ? `● ${(overlay.mode || 'player').toUpperCase()} LIVE` : '○ STANDBY';
  $('liveIndicator').classList.toggle('active', overlay.visible);
  $('playerSelect').innerHTML = options(roster.players, currentPlayerId, p => `${p.name} · ${p.role}`);
  $('themeSelect').value = overlay.theme;
  $('positionSelect').value = overlay.position;
  if (document.activeElement !== $('headlineInput')) $('headlineInput').value = overlay.headline;
  $('obsStatus').textContent = obs.connected ? '● OBS CONNECTED' : obs.connecting ? '◌ CONNECTING...' : '● OBS OFFLINE';
  $('obsStatus').classList.toggle('connected', obs.connected);
  $('obsToggle').textContent = obs.connected ? 'Disconnect OBS' : 'Connect OBS';
  $('obsToggle').disabled = obs.connecting;
  $('sceneSelect').innerHTML = obs.scenes.length ? obs.scenes.map(scene => `<option value="${escapeHtml(scene)}" ${scene === obs.scene ? 'selected' : ''}>${escapeHtml(scene)}</option>`).join('') : '<option>No OBS scenes available</option>';
  $('sceneSelect').disabled = !obs.connected;
  $('switchSceneBtn').disabled = !obs.connected;
  const teamFilter = $('teamFilter');
  teamFilter.innerHTML = '<option value="all">All teams</option>' + options(roster.teams, rosterFilter);
  teamFilter.value = rosterFilter;
  const filteredPlayers = roster.players.filter(p => (rosterFilter === 'all' || p.teamId === rosterFilter) &&
    `${p.name} ${p.role} ${roster.teams.find(t => t.id === p.teamId)?.name || ''}`.toLowerCase().includes(rosterQuery));
  $('playerList').innerHTML = filteredPlayers.map(p => `<button class="roster-item ${p.id === editingId ? 'editing' : ''}" data-id="${escapeHtml(p.id)}"><span class="avatar">${escapeHtml(p.name.charAt(0).toUpperCase())}</span><span class="roster-text"><b>${escapeHtml(p.name)}</b><small>${escapeHtml(roster.teams.find(t => t.id === p.teamId)?.short || '')} · ${escapeHtml(p.role)}</small></span><span class="roster-arrow">↗</span></button>`).join('') || '<p class="hint">No players yet. Add one below.</p>';
  // PHASE 4: Update team selectors and live score without overwriting unsaved text input.
  const match = state.match || {};
  $('introTeamSelect').innerHTML = options(roster.teams, overlay.teamId);
  $('homeTeamSelect').innerHTML = options(roster.teams, match.homeTeamId);
  $('awayTeamSelect').innerHTML = options(roster.teams, match.awayTeamId);
  $('homeScoreDisplay').textContent = match.homeScore ?? 0;
  $('awayScoreDisplay').textContent = match.awayScore ?? 0;
  const matchSignature = JSON.stringify(match);
  if (matchSignature !== lastMatchSignature) {
    if (document.activeElement !== $('matchTitleInput')) $('matchTitleInput').value = match.title ?? '';
    if (document.activeElement !== $('matchRoundInput')) $('matchRoundInput').value = match.round ?? '';
    lastMatchSignature = matchSignature;
  }
  $('presetList').innerHTML = presets.map(p => `<article class="preset-card"><div class="preset-swatch theme-${escapeHtml(p.theme)}"><div class="swatch-bar"></div><div class="swatch-label">${escapeHtml(p.headline)}</div><div class="swatch-name">PLAYER NAME</div></div><div class="preset-card-info"><div><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.theme.toUpperCase())} · ${escapeHtml(p.position.toUpperCase())}</small></div><div class="preset-actions"><button class="button secondary small" data-apply-preset="${escapeHtml(p.id)}" aria-label="Apply ${escapeHtml(p.name)}">Apply</button><button class="button danger-outline small" data-delete-preset="${escapeHtml(p.id)}" aria-label="Delete ${escapeHtml(p.name)}">×</button></div></div></article>`).join('') || '<p class="hint">No presets saved. Save your current look above.</p>';
  $('activityList').innerHTML = history.slice(0, 7).map(item => `<div class="activity-item"><span class="activity-tick"></span><div>${escapeHtml(item.message)}<small>${new Date(item.at).toLocaleTimeString()}</small></div></div>`).join('') || '<p class="hint">Awaiting events.</p>';
  if (editingId === undefined || (editingId !== null && !roster.players.some(p => p.id === editingId))) editingId = currentPlayerId;
  if (editingId !== lastPlayerId) populateEditor();
}
function populateEditor() {
  const p = state?.roster.players.find(p => p.id === editingId);
  $('editTeam').innerHTML = options(state?.roster.teams || [], p?.teamId);
  $('editName').value = p?.name || ''; $('editRole').value = p?.role || '';
  $('editNumber').value = p?.number || ''; $('editStat').value = p?.stat || '';
  $('deletePlayerBtn').disabled = !p;
  lastPlayerId = editingId;
}
$('playerSelect').addEventListener('change', event => send('selectPlayer', { playerId: event.target.value }));
$('themeSelect').addEventListener('change', () => updateSettings());
$('positionSelect').addEventListener('change', () => updateSettings());
$('headlineInput').addEventListener('change', () => updateSettings());
function updateSettings() { send('settings', { theme: $('themeSelect').value, position: $('positionSelect').value, headline: $('headlineInput').value }); }
$('showBtn').addEventListener('click', () => send('show'));
$('hideBtn').addEventListener('click', () => send('hide'));
$('replayBtn').addEventListener('click', () => send('replay'));
$('obsToggle').addEventListener('click', () => send(state?.obs.connected ? 'obsDisconnect' : 'obsConnect'));
$('switchSceneBtn').addEventListener('click', () => send('changeScene', { scene: $('sceneSelect').value }));
$('playerList').addEventListener('click', event => { const button = event.target.closest('[data-id]'); if (!button) return; editingId = button.dataset.id; populateEditor(); render(); });
$('newPlayerBtn').addEventListener('click', () => { editingId = null; populateEditor(); render(); $('editName').focus(); });
$('savePlayerBtn').addEventListener('click', () => {
  const name = $('editName').value.trim(); if (!name) { toast('Enter the player name', true); return; }
  send('savePlayer', { player: { id: editingId || '', name, role: $('editRole').value, number: $('editNumber').value, teamId: $('editTeam').value, stat: $('editStat').value } });
  editingId = undefined; lastPlayerId = undefined; toast('Saving player...');
});
$('deletePlayerBtn').addEventListener('click', () => { if (editingId && confirm('Delete this player permanently?')) { send('deletePlayer', { playerId: editingId }); editingId = undefined; lastPlayerId = undefined; } });
$('copyUrlBtn').addEventListener('click', async () => {
  const url = `${location.origin}/overlay.html`;
  try { await navigator.clipboard.writeText(url); toast('OBS overlay URL copied'); }
  catch { window.prompt('Copy the overlay URL', url); }
});
connect();

// PHASE 3: filter the roster locally without altering the live player selection.
$('teamFilter').addEventListener('change', event => { rosterFilter = event.target.value; render(); });
$('playerSearch').addEventListener('input', event => { rosterQuery = event.target.value.trim().toLowerCase(); render(); });

// PHASE 3: persist custom overlay looks on the backend.
$('savePresetBtn').addEventListener('click', () => {
  if (!state) return;
  const name = $('presetName').value.trim();
  if (!name) { toast('Give your preset a name', true); $('presetName').focus(); return; }
  const { theme, position, headline } = state.overlay;
  send('savePreset', { preset: { name, theme, position, headline } });
  $('presetName').value = '';
});
$('presetList').addEventListener('click', event => {
  const apply = event.target.closest('[data-apply-preset]');
  const remove = event.target.closest('[data-delete-preset]');
  if (apply) send('applyPreset', { presetId: apply.dataset.applyPreset });
  if (remove && confirm('Delete this graphic preset?')) send('deletePreset', { presetId: remove.dataset.deletePreset });
});

// A fixed 1920 x 1080 iframe is scaled to fit the available preview area.
// This reproduces the OBS browser-source layout instead of reflowing it at thumbnail width.
const previewStage = $('previewStage');
function resizePreview() {
  const width = previewStage.clientWidth;
  previewStage.style.setProperty('--preview-scale', String(width / 1920));
}
resizePreview();
if ('ResizeObserver' in window) {
  previewObserver = new ResizeObserver(resizePreview);
  previewObserver.observe(previewStage);
} else window.addEventListener('resize', resizePreview);
$('previewGuides').addEventListener('change', event => previewStage.classList.toggle('no-guides', !event.target.checked));

// PHASE 4 — TEAM INTRO & SCOREBOARD
$('introTeamSelect').addEventListener('change', event => send('selectTeam', { teamId: event.target.value }));
$('introLiveBtn').addEventListener('click', () => send('showTeam'));
$('introHideBtn').addEventListener('click', () => send('hideGraphic'));
function saveMatch() {
  if (!state) return;
  const previous = state.match || {};
  send('setMatch', { match: {
    homeTeamId: $('homeTeamSelect').value, awayTeamId: $('awayTeamSelect').value,
    homeScore: previous.homeScore ?? 0, awayScore: previous.awayScore ?? 0,
    title: $('matchTitleInput').value, round: $('matchRoundInput').value
  }});
}
$('saveMatchBtn').addEventListener('click', saveMatch);
$('scoreboardLiveBtn').addEventListener('click', () => {
  if (!state) return;
  // Save current fields before take-live; server serializes commands in order.
  saveMatch(); send('showScoreboard');
});
$('scoreboardHideBtn').addEventListener('click', () => send('hideGraphic'));
for (const [id, side, delta] of [['homeMinus','home',-1], ['homePlus','home',1], ['awayMinus','away',-1], ['awayPlus','away',1]]) {
  $(id).addEventListener('click', () => send('adjustScore', { side, delta }));
}

// PHASE 5 — Automation editor and local dashboard keyboard shortcuts.
function renderAutomation() {
  if (!state) return;
  const { automation, obs } = state;
  const signature = JSON.stringify({ autoHideSeconds: automation.autoHideSeconds, sceneRules: automation.sceneRules });
  if (signature !== automationSignature) {
    if (document.activeElement !== $('autoHideSeconds')) $('autoHideSeconds').value = automation.autoHideSeconds;
    sceneRuleDraft = Object.fromEntries(automation.sceneRules.map(r => [r.scene, r.action]));
    automationSignature = signature;
  }
  const selection = $('sceneRuleSelect').value;
  $('sceneRuleSelect').innerHTML = '<option value="">Select a connected OBS scene</option>' + obs.scenes.map(scene => `<option value="${escapeHtml(scene)}">${escapeHtml(scene)}</option>`).join('');
  $('sceneRuleSelect').value = obs.scenes.includes(selection) ? selection : '';
  $('sceneRuleAction').value = sceneRuleDraft?.[$('sceneRuleSelect').value] || 'none';
  $('sceneRuleSelect').disabled = !obs.connected;
  $('sceneRuleAction').disabled = !obs.connected || !$('sceneRuleSelect').value;
  $('automationStatus').textContent = automation.autoHideSeconds || automation.sceneRules.length ? 'AUTOMATION ENABLED' : 'MANUAL MODE';
  updateCountdown();
}
function updateCountdown() {
  if (!state) return;
  const deadline = state.automation.hideDeadline;
  const remaining = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null;
  $('timerLine').textContent = remaining === null ? 'No active graphic timer' : `Auto-hide in ${remaining}s`;
}
countdownInterval = setInterval(updateCountdown, 250);
$('sceneRuleSelect').addEventListener('change', () => { $('sceneRuleAction').value = sceneRuleDraft?.[$('sceneRuleSelect').value] || 'none'; $('sceneRuleAction').disabled = !$('sceneRuleSelect').value; });
$('sceneRuleAction').addEventListener('change', () => { const name = $('sceneRuleSelect').value; if (name) { sceneRuleDraft ||= {}; sceneRuleDraft[name] = $('sceneRuleAction').value; } });
$('saveAutomationBtn').addEventListener('click', () => {
  if (!state) return;
  const autoHideSeconds = Number($('autoHideSeconds').value);
  if (!Number.isInteger(autoHideSeconds) || autoHideSeconds < 0 || autoHideSeconds > 120) { toast('Auto-hide must be 0–120 seconds', true); return; }
  const rules = { ...Object.fromEntries(state.automation.sceneRules.map(r => [r.scene, r.action])), ...sceneRuleDraft };
  // Allow old rules to stay in place if OBS is temporarily offline.
  send('saveAutomation', { settings: { autoHideSeconds, sceneRules: Object.entries(rules).filter(([, action]) => action !== 'none').map(([scene, action]) => ({ scene, action })) } });
});
$('cancelTimerBtn').addEventListener('click', () => send('hideGraphic'));
document.addEventListener('keydown', event => {
  if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey || event.repeat) return;
  if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const actions = { Digit1: 'show', Digit2: 'showTeam', Digit3: 'showScoreboard', Digit0: 'hideGraphic', KeyR: 'replay' };
  const action = actions[event.code];
  if (!action) return;
  event.preventDefault(); send(action);
});
