const $ = id => document.getElementById(id);
const drafts = new Map();
let state = null;
let selected = 'main';
let applying = false;
const running = new Set();
const localName = sessionStorage.getItem('zipper-actor') || `person-${Math.random().toString(36).slice(2, 6)}`;
$('actor').value = localName;
$('actor').addEventListener('change', () => sessionStorage.setItem('zipper-actor', $('actor').value));

function notice(message, error = false) { $('notice').hidden = !message; $('notice').textContent = message; $('notice').dataset.error = String(error); }
function draft() {
  if (!state?.jobs[selected]) return null;
  if (!drafts.has(selected)) drafts.set(selected, { tape: state.jobs[selected].tape, revision: state.revision, text: state.jobs[selected].tape });
  return drafts.get(selected);
}
function dirty(item = draft()) { return item && item.text !== item.tape; }
function accept(next) {
  if (!next?.jobs || (state && next.revision < state.revision)) return;
  state = next;
  for (const [id, item] of drafts) if (!dirty(item) && state.jobs[id]) {
    item.tape = state.jobs[id].tape; item.text = item.tape; item.revision = state.revision;
  }
  if (!state.jobs[selected]) selected = Object.keys(state.jobs)[0];
  render();
}
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }
function render() {
  if (!state) return;
  const job = state.jobs[selected];
  const item = draft();
  $('revision').textContent = `Revision ${state.revision}`;
  $('job-count').textContent = Object.keys(state.jobs).length;
  const list = document.createDocumentFragment();
  for (const candidate of Object.values(state.jobs)) {
    const button = node('button', undefined, 'job');
    button.dataset.job = candidate.id; button.dataset.status = candidate.status;
    button.setAttribute('aria-current', String(candidate.id === selected));
    button.append(node('span', candidate.id, 'job-name'), node('span', undefined, 'dot'));
    button.append(node('span', `${candidate.status} · ${candidate.steps} rewrites · ▮ ${candidate.tape.indexOf('▮')}`, 'job-position'));
    button.addEventListener('click', () => { selected = candidate.id; render(); });
    list.append(button);
  }
  $('jobs').replaceChildren(list);
  $('program-heading').replaceChildren(document.createTextNode(selected + ' '), node('span', '/ current tape', 'muted'));
  $('job-status').textContent = job.status; $('job-status').dataset.status = job.status;
  $('job-message').textContent = job.message || 'Ready to run. Every rewrite updates the shared tape.';
  $('steps').textContent = `${job.steps} ${job.steps === 1 ? 'rewrite' : 'rewrites'}`;
  $('output').textContent = job.output;
  if ($('tape').value !== item.text) $('tape').value = item.text;
  $('tape').disabled = applying;
  if (document.activeElement !== $('limit')) $('limit').value = job.stepLimit;
  const stale = item.tape !== job.tape;
  $('draft-status').textContent = dirty(item) ? `Unpublished draft · based on revision ${item.revision}${stale ? ' · shared tape changed' : ''}` : `Shared tape · revision ${state.revision}`;
  $('apply').disabled = !dirty(item) || applying;
  $('reload').disabled = !dirty(item) || applying;
  $('current-details').hidden = !stale;
  $('current-tape').textContent = job.tape;
  $('current-revision').textContent = `· revision ${state.revision}`;
  for (const id of ['step', 'run']) $(id).disabled = dirty(item) || job.status !== 'ready' || running.has(selected);
  $('cancel').disabled = job.status === 'cancelled' || job.status === 'halted';
  $('run-all').disabled = [...drafts.values()].some(dirty) || running.size > 0 || !Object.values(state.jobs).some(job => job.status === 'ready');
  const effects = state.effects.filter(effect => effect.jobId === selected);
  $('effect-count').textContent = effects.length;
  const opened = new Set([...$('effects').querySelectorAll('details[open]')].map(element => element.dataset.id));
  $('effects').replaceChildren(...effects.slice(-30).reverse().map(effect => {
    const detail = node('details', undefined, 'effect'); detail.dataset.id = effect.id; detail.open = opened.has(effect.id) || ['pending', 'failed', 'interrupted'].includes(effect.status);
    detail.append(node('summary', `${effect.name} · ${effect.status}`), node('pre', JSON.stringify(effect, null, 2))); return detail;
  }));
  if (!effects.length) $('effects').append(node('p', 'No external calls in this job yet.', 'empty'));
  const events = state.events.slice(-40).reverse();
  const describe = event => `r${event.revision} · ${event.actor} · ${event.kind} · ${event.jobId}`;
  $('last-activity').textContent = events[0] ? describe(events[0]) : 'No changes yet';
  $('events').replaceChildren(...events.map(event => node('li', describe(event))));
}
async function action(name, args = {}) {
  const response = await fetch('/api/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: name, actor: $('actor').value.trim() || 'anonymous', ...args }) });
  const result = await response.json();
  if (!response.ok) {
    if (result.state) accept(result.state);
    throw Object.assign(new Error(result.error?.message || `Request failed (${response.status}).`), { code: result.error?.code });
  }
  accept(result);
  return result;
}
function guarded(callback) { return async event => { event?.preventDefault(); try { await callback(); } catch (error) { notice(error.message, true); } }; }
$('tape').addEventListener('input', () => { const item = draft(); if (!item) return; item.text = $('tape').value; render(); });
$('tape').addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); $('apply').click(); }
  if (event.key === 'Tab' && !event.shiftKey) {
    event.preventDefault(); const field = $('tape'); field.setRangeText('  ', field.selectionStart, field.selectionEnd, 'end'); field.dispatchEvent(new Event('input'));
  }
});
$('apply').addEventListener('click', guarded(async () => {
  const item = draft(); if (!dirty(item)) return;
  const id = selected;
  let start = 0;
  while (start < item.tape.length && start < item.text.length && item.tape[start] === item.text[start]) start++;
  let end = item.tape.length, draftEnd = item.text.length;
  while (end > start && draftEnd > start && item.tape[end - 1] === item.text[draftEnd - 1]) { end--; draftEnd--; }
  applying = true; render();
  try {
    await action('edit', { jobId: id, baseRevision: item.revision, start, end, text: item.text.slice(start, draftEnd) });
    drafts.delete(id); notice('Edit shared. Every client now sees the same state.');
  } catch (error) {
    if (error.code === 'conflict') { $('current-details').open = true; error.message += ' Your draft is kept above. Compare it with the latest shared tape below.'; }
    throw error;
  } finally { applying = false; render(); }
}));
$('reload').addEventListener('click', () => { drafts.delete(selected); notice('Loaded the latest shared tape.'); render(); });
async function execute(name, all = false) {
  const ids = all ? Object.keys(state.jobs) : [selected];
  ids.forEach(id => running.add(id)); render(); notice('');
  try { await action(name, { ...(all ? {} : { jobId: selected }), baseRevision: state.revision, ...(name === 'run' ? { maxSteps: 1000 } : {}) }); }
  finally { ids.forEach(id => running.delete(id)); render(); }
}
$('run').addEventListener('click', guarded(() => execute('run')));
$('step').addEventListener('click', guarded(() => execute('step')));
$('run-all').addEventListener('click', guarded(() => execute('run', true)));
$('cancel').addEventListener('click', guarded(() => action('cancel', { jobId: selected })));
$('limit').addEventListener('change', guarded(() => action('setLimit', { jobId: selected, limit: Number($('limit').value), baseRevision: state.revision })));
$('new-job').addEventListener('click', () => { $('job-form').hidden = false; $('job-name').focus(); });
$('cancel-new').addEventListener('click', () => { $('job-form').hidden = true; });
$('job-form').addEventListener('submit', guarded(async () => {
  const id = $('job-name').value;
  await action('addJob', { id, source: $('job-source').value, baseRevision: state.revision });
  selected = id; $('job-form').hidden = true; $('job-name').value = ''; notice(`Created ${id}. It has its own execution cursor.`); render();
}));

try {
  const response = await fetch('/api/state');
  if (!response.ok) throw new Error('The workspace API is unavailable. Start it with npm run workspace.');
  accept(await response.json());
  const events = new EventSource('/api/events');
  events.addEventListener('state', event => { accept(JSON.parse(event.data)); $('connection').textContent = 'Live'; $('connection').dataset.connected = 'true'; });
  events.addEventListener('error', () => { $('connection').textContent = 'Reconnecting…'; $('connection').dataset.connected = 'false'; });
  window.addEventListener('beforeunload', event => { if ([...drafts.values()].some(dirty)) { event.preventDefault(); event.returnValue = ''; } });
} catch (error) { $('connection').textContent = 'Disconnected'; notice(error.message, true); }
