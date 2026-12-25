import {writeSync} from 'node:fs';
import {isDecimalPriority} from '../../dist/decimal-priority.mjs';
import {isConditionTag} from '../../dist/template-conditions.mjs';
import {agentDeviceTag} from '../../dist/platform.mjs';
import {createAgentExchange, LIMITS, TIDY_TITLE_REASON, USAGE_AGE_MS, tidyTitle} from '../agent-exchange.mjs';
import {fail} from './service.mjs';

const {DatabaseSync} = await import('node:sqlite').catch(() => {
  writeSync(2, JSON.stringify({error: 'node_too_old', detail: `Task&I's agent needs Node 22.13 or later; this is ${process.version}`}) + '\n');
  process.exit(1);
});

export const CONTRACT = 'vibe-agent-exchange-v3.2';
export const READS = ['snapshot', 'capabilities', 'list_asks', 'ask_status', 'next_task', 'working', 'image', 'receipt', 'template_suggestions'];
export const WRITES = ['reply', 'ask', 'release', 'comment', 'record_usage', 'record_time', 'complete', 'create_task', 'update_task', 'assign', 'move', 'move_messages', 'cluster', 'fill_template', 'review', 'reopen', 'abandon', 'close_branch', 'archive', 'restore', 'withdraw', 'thread_done', 'not_denied', 'no_reply', 'status', 'answered', 'delete_task', 'delegate', 'add_place', 'rename_place', 'remove_place', 'connect_agent'];
export const V31_WRITES = ['assign', 'move', 'move_messages', 'cluster', 'fill_template', 'review', 'reopen', 'abandon', 'close_branch', 'archive', 'restore', 'withdraw', 'thread_done', 'not_denied', 'no_reply', 'status', 'answered', 'delete_task', 'delegate', 'add_place', 'rename_place', 'remove_place', 'connect_agent'], V31_UPDATES = ['priority', 'due', 'hardDeadline', 'holdUntil', 'softTarget', 'nextReviewAt', 'add_tags', 'remove_tags', 'add_needs', 'remove_needs', 'add_places', 'remove_places', 'body', 'mind'];
const CALLS = ['snapshot', 'reply', 'receipt', 'image', 'capabilities', 'ask', 'list_asks', 'ask_status', 'next_task', 'working', 'release', 'comment', 'record_usage', 'record_time', 'complete', 'create_task', 'update_task', 'assign', 'move', 'move_messages', 'cluster', 'template_suggestions', 'fill_template', 'review', 'reopen', 'abandon', 'close_branch', 'archive', 'restore', 'withdraw', 'thread_done', 'answer_deny', 'not_denied', 'no_reply', 'status', 'answered', 'delete_task', 'delegate', 'add_place', 'rename_place', 'remove_place', 'connect_agent', 'result'];
const PERSONAS = ['claude', 'codex'];

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const keys = (x, required, optional = []) => record(x) && required.every(k => Object.hasOwn(x, k)) && Object.keys(x).every(k => required.includes(k) || optional.includes(k));
const list = x => Array.isArray(x) && x.every(record);
const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const string = x => typeof x === 'string' && x.length > 0 && x.length <= 200 && x.isWellFormed();

export function checkProjection(p) {
  const x = p?.exchange;
  if (!record(p) || !list(p.tasks) || !list(p.messages) || !list(p.replies) || typeof p.fingerprint !== 'string' || !(p.root === null || typeof p.root === 'string')
    || typeof p.at !== 'string' || Number.isNaN(Date.parse(p.at)) || !list(p.images) || !keys(x, ['asks', 'completions', 'created', 'spent', 'policy', 'personal'], ['contract'])
    || !list(x.asks) || !list(x.completions) || !list(x.created) || !record(x.spent) || !Object.values(x.spent).every(record) || !(x.personal === null || record(x.personal)) || !(x.policy === null || record(x.policy))
    || !(p.review === undefined || record(p.review) && list(p.review.actions)) || !(p.authority === undefined || list(p.authority)) || !(p.devices === undefined || list(p.devices)) || !(p.to_review === undefined || list(p.to_review)) || !(p.status_requests === undefined || list(p.status_requests)) || !(p.handovers === undefined || list(p.handovers)) || !(p.answered === undefined || list(p.answered)) || !(p.focus_order === undefined || list(p.focus_order)) || !(p.priority_order === undefined || list(p.priority_order))) {
    fail('projection_unavailable');
  }
  return p;
}

const SENTINEL = Symbol('checked');

export function localExchange(p, {account, now, leases = new Map(), session}) {
  const c = {account, workspace: 'projection', root: p.root, id: 'projection'};
  const db = new DatabaseSync(':memory:');
  let checking = false;
  const snapshot = () => { if (checking) throw SENTINEL; return p; };
  const exchange = createAgentExchange({
    db, now, snapshot, transaction: fn => fn(), tidy: true, personal: () => p.exchange.personal, workspaceTasks: () => p.tasks,
    append: () => fail('invalid_request'),
  });
  const insert = (table, row) => db.prepare(`INSERT INTO ${table}(${Object.keys(row).join(',')}) VALUES(${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
  const scope = {account, workspace: c.workspace};
  for (const a of p.exchange.asks) insert('agent_asks', {
    ...scope, id: a.ask_id, task: a.task, subtask_id: a.subtask_id ?? null, placed: a.placed, question: a.question, default_answer: a.default,
    options: JSON.stringify(a.options ?? []), ask_order: a.order, estimate_minutes: a.estimate_minutes, remaining_minutes: a.remaining_minutes,
    reversible: a.reversible ? 1 : 0, blocking: a.blocking === false ? 0 : 1, in_reply_to: a.in_reply_to ?? null, agent: a.agent, created_at: a.created_at,
    seen_at: a.seen_at ?? null, deferred_at: a.deferred_at ?? null, answer: a.answer ?? null, answered_by: a.answered_by ?? null, answered_at: a.answered_at ?? null, answer_seq: a.seq ?? null,
  });
  for (const k of p.exchange.completions) insert('agent_completions', {...scope, id: k.id, task: k.task, summary: k.summary, agent: k.agent, at: k.at});
  for (const t of p.exchange.created) insert('agent_tasks', {
    ...scope, id: t.task_id, parent: t.parent, title: t.title, next_action: t.next_action ?? '', notes: t.notes ?? '', estimate_minutes: t.estimate_minutes,
    priority: t.priority, assign: t.assign, hard_deadline: t.hardDeadline ?? null, due: t.due ?? null, agent: t.agent, created_at: t.created_at,
    repeat: t.repeat === undefined ? null : JSON.stringify(t.repeat), materialised_at: t.added ? t.created_at : null,
  });
  for (const [task, s] of Object.entries(p.exchange.spent)) insert('agent_usage', {...scope, task, agent: 'codex', model: 'projection', input: s.tokens, output: 0, cache_read: s.cache_read, cache_write: 0, windows: s.windows, at: 0});
  if (p.exchange.policy) insert('agent_policy', {...scope, policy: JSON.stringify(p.exchange.policy), at: 0});
  for (const [task, {holder, until}] of leases) insert('agent_leases', {...scope, task, session: holder === 'mine' ? session ?? '' : '\u0000other', agent: 'codex', until});
  const leased = task => db.prepare('INSERT OR REPLACE INTO agent_leases(account,workspace,task,session,agent,until) VALUES(?,?,?,?,?,?)').run(account, c.workspace, task, '\u0000other', 'codex', now() + 3_600_000);
  for (const a of p.review?.actions ?? []) if (a.kind === 'return' && a.state === 'pending') leased(a.task);
  const run = request => exchange.agent(c, request);
  return {
    run,
    leased,
    check(request) {
      checking = true;
      try { run(request); } catch (error) { if (error === SENTINEL) return; throw error; } finally { checking = false; }
    },
    close: () => db.close(),
  };
}

export function checkReply(r) {
  const {agent, session, ...reply} = r;
  if (!keys(reply, ['action', 'id', 'taskId', 'replyTo', 'expected', 'text', 'model'], ['answers', 'denies', 'needs_you']) || (reply.needs_you !== undefined && typeof reply.needs_you !== 'boolean') || (reply.answers !== undefined && !ANSWERS_OF.test(reply.answers)) || (reply.denies !== undefined && reply.denies !== true) || !string(reply.id) || !string(reply.taskId) || !(reply.replyTo === null || string(reply.replyTo))
    || typeof reply.expected !== 'string' || !/^[a-f0-9]{64}$/.test(reply.expected) || typeof reply.text !== 'string' || !reply.text.isWellFormed() || !reply.text.trim() || [...reply.text].length > 8000
    || typeof reply.model !== 'string' || !reply.model.trim() || reply.model.length > 128 || !reply.model.isWellFormed() || (agent !== undefined && !PERSONAS.includes(agent)) || (session !== undefined && !string(session))) {
    fail('invalid_request');
  }
}

const FEATURES = ['agent-tidy-v1', 'agent-energy-v1'];
export function capabilities(exchange, r) {
  return {...exchange.run(r), protocol: 'taskandeye-hosted-agent-v1', contract: CONTRACT, calls: CALLS, limits: LIMITS, features: FEATURES};
}

const rule = (test, says) => ({test, says});
const ID = rule(x => typeof x === 'string' && x.length > 0 && x.length <= 200 && x.isWellFormed(), 'text of 1 to 200 characters');
const words = max => rule(x => typeof x === 'string' && x.isWellFormed() && !!x.trim() && [...x].length <= max, `text, not blank, of at most ${max} characters`);
const NOTES = rule(x => x === '' || words(LIMITS.notes).test(x), `text of at most ${LIMITS.notes} characters, or "" to clear the notes`);
const whole = (min, max) => rule(x => Number.isSafeInteger(x) && x >= min && x <= max, `a whole number from ${min} to ${max}`);
const COUNT = rule(x => Number.isSafeInteger(x) && x >= 0, 'a whole number, 0 or more');
const TIME = rule(x => Number.isSafeInteger(x) && x >= 0 && x <= 253402300799999, 'a time in milliseconds since 1970');
const FLAG = rule(x => typeof x === 'boolean', 'true or false');
const ANY = rule(() => true, '');
const AGENT = rule(x => PERSONAS.includes(x), '"claude" or "codex"');
const ANSWERS_OF = rule(x => Array.isArray(x) && x.length <= 100 && new Set(x).size === x.length && x.every(i => ID.test(i)), 'a list of at most 100 message ids, each once, or [] for a post that answers none');
const DENIES = rule(x => x === true, 'true, only when the Deny message is wrong and the text says what is wrong; if it is right, answer_deny with wrong false instead');
const ASKED = {asked_in: ID};
const COMMON = {session: ID, agent: AGENT, request_id: rule(uuid, 'a UUID, such as uuidgen prints: make one for each write and keep it for its retries')};
const OPTIONS = rule(x => Array.isArray(x) && x.length <= LIMITS.options && x.every(o => words(LIMITS.option).test(o)), `a list of at most ${LIMITS.options} options, each text of at most ${LIMITS.option} characters`);
const KINDS = ['close', 'return', 'assign', 'edit', 'move', 'schedule'];
const GRANT_KINDS = ['assign', 'close', 'connect', 'delegate', 'delete', 'edit', 'move', 'return', 'schedule'];
const ITEMS = rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 200 && new Set(x.map(i => i?.task)).size === x.length
  && x.every(i => keys(i, ['task'], ['fields', 'reason']) && ID.test(i.task) && (i.reason === undefined || words(500).test(i.reason)) && (i.fields === undefined || record(i.fields))),
  'a list of 1 to 200 {task, fields?, reason?}, each task once, each reason text of at most 500 characters');
const ANSWER_KEY = /^[a-z0-9][a-z0-9 _-]*$/, short = x => words(60).test(x);
const ANSWERS = rule(x => record(x) && Object.keys(x).length <= 40 && Object.entries(x).every(([k, v]) => k.length <= 60 && ANSWER_KEY.test(k)
  && (typeof v === 'boolean' || Number.isSafeInteger(v) && v >= 0 && v <= 100000 || words(500).test(v) || Array.isArray(v) && v.length <= 40 && v.every(short))),
  'at most 40 answers named in lower case ("place", "days", "purpose", "activities"), each a whole number, true or false, text of at most 500 characters, or a list of at most 40 short texts');
const EDIT_FIELDS = ['title', 'next_action', 'notes', 'estimate_minutes', 'add_tags'];
const DATE = rule(x => x === null || TIME.test(x), 'a time in milliseconds since 1970, or null to clear it');
const TAGS = rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 10 && new Set(x).size === x.length && x.every(t => typeof t === 'string' && t.isWellFormed() && t === t.normalize('NFC') && t.trim() === t && [...t].length >= 1 && [...t].length <= 64 && !/[\n\r\u2028\u2029]/.test(t) && !t.startsWith('agent:') && (!/^on:/i.test(t) || agentDeviceTag(t))) && x.filter(agentDeviceTag).length <= 1,
  'a list of 1 to 10 tags, each one line of at most 64 characters, never "agent:…", and at most one device need such as "on:mac", "on:device:<id>" or "on:any"');
const IDS = rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 50 && new Set(x).size === x.length && x.every(i => ID.test(i)), 'a list of 1 to 50 task ids, each once');
const PLACES = rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 10 && new Set(x).size === x.length && x.every(p => words(200).test(p)), 'a list of 1 to 10 places, each by its name or id from the snapshot\'s places');
const PLACE_NAME = rule(x => typeof x === 'string' && x.isWellFormed() && x.trim() === x && [...x].length >= 1 && [...x].length <= 24 && !/[\p{Cc}\p{Cf}]/u.test(x), 'a place name of 1 to 24 characters, with no space at either end');
const PRIORITY = rule(x => ['now', 'next', 'later'].includes(x) || isDecimalPriority(x), '"now", "next" or "later", or a decimal such as "2.5" where the owner numbers priorities');
const SHAPES = {
  snapshot: [{}, {}], capabilities: [{}, {}], receipt: [{id: rule(x => typeof x === 'string', 'text')}, {}], image: [{sha256: rule(x => typeof x === 'string', 'text')}, {}],
  list_asks: [{task: ID}, {since: COUNT, session: ID, agent: AGENT}], ask_status: [{task: ID}, {session: ID, agent: AGENT}], next_task: [{agent: AGENT, session: ID}, {task: ID}], working: [{task: ID, session: ID}, {agent: AGENT, done: rule(x => x === true, 'true, to end it'), eta_minutes: whole(1, 240)}],
  result: [{request_id: rule(uuid, 'the request_id a write answered with')}, {session: ID, agent: AGENT}],
  reply: [{id: ID, taskId: ID, replyTo: rule(x => x === null || ID.test(x), 'null or the id of the message replied to'), expected: rule(x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x), 'the fingerprint of the snapshot read'),
    text: words(8000), model: rule(x => typeof x === 'string' && !!x.trim() && x.length <= 128 && x.isWellFormed(), 'text, not blank, of at most 128 characters')}, {agent: AGENT, answers: ANSWERS_OF, denies: DENIES, needs_you: FLAG}],
  ask: [{task: ID, question: words(LIMITS.question), default: words(LIMITS.default), order: COUNT, estimate_minutes: whole(1, 1000000), remaining_minutes: whole(1, 1000000), reversible: FLAG},
    {options: OPTIONS, blocking: FLAG, in_reply_to: ID, thread: rule(x => x === true, 'true, to post it as a message on the task, never a subtask'), ...COMMON}],
  release: [{task: ID, reason: words(LIMITS.reason), session: ID}, {agent: AGENT, request_id: COMMON.request_id}],
  comment: [{task: ID, text: words(LIMITS.comment)}, {...COMMON, answers: ANSWERS_OF, denies: DENIES, needs_you: FLAG}],
  record_usage: [{task: ID, model: ID, input: COUNT, output: COUNT, source: ID, source_ref: ID}, {cache_read: COUNT, cache_write: COUNT, cost_estimate: COUNT, windows: COUNT, account: ID, at: TIME, ...COMMON}],
  record_time: [{task: ID, seconds: whole(1, 7 * 86400), started_at: TIME}, {source: rule(x => x === 'time&i', '"time&i" for time Time&I tracked, which counts in the task\'s total'), ...COMMON}],
  take_timer: [{task: ID, since: TIME, request_id: COMMON.request_id}, {}],
  complete: [{task: ID, summary: words(LIMITS.summary)}, {...ASKED, ...COMMON}],
  create_task: [{title: words(LIMITS.title), estimate_minutes: whole(1, 1000000), assign: rule(x => ['owner', 'agent'].includes(x), '"owner" or "agent"')},
    {parent: ID, next_action: words(LIMITS.next_action), notes: NOTES, priority: PRIORITY, hardDeadline: TIME, due: TIME, holdUntil: TIME, repeat: ANY, body: COUNT, mind: COUNT, ...COMMON}],
  update_task: [{task: ID}, {title: words(LIMITS.title), next_action: words(LIMITS.next_action), notes: NOTES, estimate_minutes: whole(1, 1000000), repeat: ANY, priority: PRIORITY, due: DATE, hardDeadline: DATE, holdUntil: DATE,
    softTarget: DATE, nextReviewAt: DATE, add_tags: TAGS, remove_tags: TAGS, add_needs: IDS, remove_needs: IDS, add_places: PLACES, remove_places: PLACES, body: COUNT, mind: COUNT, ...ASKED, ...COMMON}],
  add_place: [{name: PLACE_NAME}, COMMON], rename_place: [{place: words(200), name: PLACE_NAME}, COMMON], remove_place: [{place: words(200)}, COMMON],
  reopen: [{task: ID}, {...ASKED, ...COMMON}],
  abandon: [{task: ID, reason: words(LIMITS.reason)}, {...ASKED, ...COMMON}],
  close_branch: [{task: ID, summary: words(LIMITS.summary)}, COMMON],
  archive: [{task: ID}, COMMON], restore: [{task: ID}, COMMON],
  withdraw: [{id: ID}, COMMON],
  answer_deny: [{message: ID, wrong: rule(x => typeof x === 'boolean', 'false when his statement is right (he sees a tick), true when it is wrong'), why: words(LIMITS.comment)}, COMMON],
  not_denied: [{message: ID, reason: rule(x => typeof x === 'string' && x.isWellFormed() && !!x.trim() && !x.includes('\n') && [...x].length <= 200, 'one line of text of at most 200 characters: what you checked, or why it is right')}, COMMON],
  no_reply: [{message: ID, reason: rule(x => typeof x === 'string' && x.isWellFormed() && !!x.trim() && !x.includes('\n') && [...x].length <= 200, 'one line of text of at most 200 characters: why this message needs no reply')}, COMMON],
  status: [{task: ID, message: ID, state: rule(x => ['working', 'queued', 'blocked', 'not_mine'].includes(x), '"working", "queued", "blocked" or "not_mine"')},
    {eta_minutes: whole(1, 240), note: rule(x => typeof x === 'string' && x.isWellFormed() && !!x.trim() && !x.includes('\n') && [...x].length <= 200, 'one line of text of at most 200 characters'), ...COMMON}],
  answered: [{message: ID, where: ID}, {note: rule(x => typeof x === 'string' && x.isWellFormed() && !!x.trim() && !x.includes('\n') && [...x].length <= 200, 'one line of text of at most 200 characters'), ...COMMON}],
  thread_done: [{root: ID}, COMMON],
  delete_task: [{reason: words(LIMITS.reason)}, {task: ID, tasks: rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 50 && new Set(x).size === x.length && x.every(i => ID.test(i)), 'a list of 1 to 50 task ids, each once'), ...COMMON}],
  delegate: [{task: ID, to: rule(x => ['owner', ...PERSONAS].includes(x), '"owner", "claude" or "codex"')}, COMMON],
  assign: [{task: ID, to: rule(x => ['owner', 'agent'].includes(x), '"owner", or "agent" for a task you added')}, COMMON],
  move: [{task: ID, parent: ID}, {after: ID, ...ASKED, ...COMMON}],
  move_messages: [{ids: rule(x => Array.isArray(x) && x.length >= 1 && x.length <= 200 && new Set(x).size === x.length && x.every(i => ID.test(i)), 'a list of 1 to 200 message ids, each once'), to: ID},
    {expected: rule(x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x), 'the fingerprint of the snapshot read'), ...COMMON}],
  cluster: [{question: words(500), kind: rule(x => KINDS.includes(x), `one of ${KINDS.join(', ')}`), items: ITEMS}, COMMON],
  template_suggestions: [{template: ID}, {}],
  fill_template: [{template: ID, answers: ANSWERS}, {title: words(LIMITS.title), ...COMMON}],
  connect_agent: [{task: ID, name: AGENT}, {kinds: rule(x => Array.isArray(x) && x.length <= GRANT_KINDS.length && new Set(x).size === x.length && x.every(k => GRANT_KINDS.includes(k)), `a list of permissions, each once, from ${GRANT_KINDS.join(', ')}, no wider than your own`), label: words(64), ...COMMON}],
  review: [{verdict: rule(x => ['approve', 'undo', 'flag'].includes(x), '"approve", "undo" or "flag"'), reason: words(500)}, {action_id: ID, cluster_id: ID, ...COMMON}],
};

export function problem(r, now) {
  const shape = SHAPES[r.action];
  if (!shape) return {field: 'action', reason: `There is no call "${r.action}": help lists them.`};
  const fields = {...shape[0], ...shape[1]}, takes = Object.keys(fields);
  for (const k of Object.keys(r)) {
    if (k !== 'action' && !takes.includes(k)) return {field: k, reason: `${r.action} takes ${takes.length ? 'only ' + takes.join(', ') : 'no fields'}.`};
  }
  for (const k of Object.keys(shape[0])) if (!Object.hasOwn(r, k)) return {field: k, reason: `${r.action} needs "${k}".`};
  for (const [k, {test, says}] of Object.entries(fields)) if (Object.hasOwn(r, k) && !test(r[k])) return {field: k, reason: `"${k}" must be ${says}.`};
  if (r.action === 'update_task' && !['title', 'next_action', 'notes', 'estimate_minutes', 'repeat', ...V31_UPDATES].some(k => Object.hasOwn(r, k))) {
    return {field: 'title', reason: `update_task needs at least one of title, next_action, notes, estimate_minutes, repeat, ${V31_UPDATES.join(', ')}.`};
  }
  if ((r.action === 'create_task' || r.action === 'update_task') && typeof r.title === 'string' && !tidyTitle(r.title)) return {field: 'title', reason: TIDY_TITLE_REASON};
  if (r.action === 'cluster' && ['edit', 'move', 'schedule'].includes(r.kind) && !r.items.every(i => i.fields)) return {field: 'items', reason: `Each item of a ${r.kind} cluster needs its "fields", as ${r.kind === 'move' ? 'move' : 'update_task'} would send them.`};
  if (r.action === 'cluster' && r.kind === 'edit') {
    const item = r.items.findIndex(i => !Object.keys(i.fields).every(k => EDIT_FIELDS.includes(k)) || i.fields.add_tags !== undefined && !(Array.isArray(i.fields.add_tags) && i.fields.add_tags.length >= 1 && i.fields.add_tags.length <= 10 && new Set(i.fields.add_tags).size === i.fields.add_tags.length && i.fields.add_tags.every(t => typeof t === 'string' && (isConditionTag(t) || agentDeviceTag(t))) && i.fields.add_tags.filter(agentDeviceTag).length <= 1));
    if (item >= 0) return {field: 'items', item, reason: `An edit item's fields are ${EDIT_FIELDS.join(', ')}; add_tags is 1 to 10 template rules, such as "if:business", "not:camping", "if:days>7", "stowed" or "check", and at most one device need, "on:mac" (or computer, windows, phone, iphone, android, tablet, ipad), "on:device:<id>" for one of the snapshot's devices, or "on:any" to clear it.`};
  }
  if (r.action === 'delete_task' && Object.hasOwn(r, 'task') === Object.hasOwn(r, 'tasks')) return {field: 'task', reason: 'delete_task names one task, or several as tasks.'};
  if (r.action === 'review' && Object.hasOwn(r, 'action_id') === Object.hasOwn(r, 'cluster_id')) return {field: 'action_id', reason: 'review names one action_id or one cluster_id, from the snapshot\'s to_review.'};
  if (r.action === 'ask' && [...`Question: ${r.question}\nDefault: ${r.default}${r.options?.length ? '\nOptions: ' + r.options.join(' / ') : ''}`].length > LIMITS.ask_post) {
    return {field: 'question', reason: `The question, default and options together must fit in ${LIMITS.ask_post} characters.`};
  }
  if (r.action === 'record_time' && r.started_at + r.seconds * 1000 > now() + 60000) return {field: 'started_at', reason: 'started_at plus seconds must not be in the future.'};
  if (r.action === 'take_timer' && r.since > now() + 60000) return {field: 'since', reason: 'since must not be in the future.'};
  if (r.action === 'record_usage' && r.at !== undefined && !(r.at <= now() + 60000 && r.at >= now() - USAGE_AGE_MS)) return {field: 'at', reason: 'at must be within the last 30 days.'};
  return null;
}
