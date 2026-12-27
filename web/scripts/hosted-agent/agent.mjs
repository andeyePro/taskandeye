import {createHash, randomUUID} from 'node:crypto';
import {LEASE_MS, PERSONAS} from '../agent-exchange.mjs';
import {finishPairing, forgetSession, readConnection, readRing, readSeen, readSession, writeRing, writeSeen, writeSession} from './connection.mjs';
import {canonicalString, deviceKeys, grantKeys, leaseKey, openGrantEnvelope, openImage, sealAgentModel, sealRequest, sessionHash, xchgEid} from './keys.mjs';
import {isDecimalPriority} from '../../dist/decimal-priority.mjs';
import {inferTemplate} from '../../dist/template-inference.mjs';
import {agrees, closedContext, isCloseAsk, isDeny, isTldr, openMessages, ownerClosed, readKey} from '../../dist/message-lifecycle.mjs';
import {namedDay} from '../../dist/named-day.mjs';
import {localDate, localInstant, validTimeZone} from '../../dist/repeats.mjs';
import {READS, V31_UPDATES, V31_WRITES, WRITES, capabilities, checkProjection, checkReply, localExchange, problem} from './projection.mjs';
import {modelNews} from './model.mjs';
import {createService, fail} from './service.mjs';

const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
export const TIME_PERSONA = 'timeandi';
const TIME_CALLS = ['snapshot', 'record_time', 'take_timer', 'result', 'check_in'];
const RUNNING_KEPT_MS = 15 * 60_000, RUNNING_LATE_MS = 86_400_000;
const GONE = 'No such task in the list Task&I last published: it was deleted, is outside this connection\'s scope, or never existed.';
const TIME_ONLY = 'A Time&I connection may call snapshot, record_time, take_timer, result and check_in, and nothing else.';
const START_CAP = 5, WARN_MS = 60_000;
const REPEAT_MS = 600_000;
export const RING_MS = 8 * 3_600_000;
const RENEW_EVERY_MS = 30_000;
const CLAIM_MS = 10 * 60_000, CLAIM_LIVE_MS = 3 * 60_000;
const ENDING = ['release', 'complete'];
const iso = ms => new Date(ms).toISOString();
const EMPTY = {tasks: [], messages: [], replies: [], root: null, fingerprint: '', images: [], exchange: {asks: [], completions: [], created: [], spent: {}, policy: null, personal: null}};
const accepts = (projection, what) => Array.isArray(projection?.accepts) && projection.accepts.includes(what);
const OLDER_POST = 'The owner\'s device runs an older Task&I that does not record what a post answers, so this went without "answers": there, any post of yours on the task closes the messages before it. It records them once Task&I has reloaded on that device.';
const OLDER_NEEDS = 'The owner\'s device runs an older Task&I that does not know "needs_you", so this went without it. It takes it once Task&I has reloaded on that device.';
const DENY_ONLY = 'He marked that message "Deny if wrong": he wants no words back unless it is wrong. Right: answer_deny {"message":"<its id>","wrong":false,"why":"<one line>"}, which he sees as a tick. Wrong: the same with "wrong":true, and why says what is wrong. Until it is checked, any other post on that task is refused.';
const DENY_AGREES = 'That says his Deny is right, so he must not be sent it: answer_deny {"message":"<its id>","wrong":false,"why":"<one line>"} records the tick instead. If it is wrong, start with what is wrong.';
const OLDER_RETRY = 'An owner device on an older Task&I refused the post because of a field it does not know ("answers" or "needs_you"), so it was sent again without them, once: this is that one.';
const HANDS_BACK = 'The task is the owner\'s again, and Next will take them to it. Make its title and next action say what they must do now; if nothing is left, complete it; if it waits for a day or for another task, give it a start (holdUntil) or add_needs.';
const OLDER_NO_REPLY = 'The owner\'s device runs an older Task&I that has no no_reply: it takes one once Task&I has reloaded there. Answer the message with a reply or comment instead, or send this again later.';
const OLDER_ANSWERED = 'The owner\'s device runs an older Task&I that has no answered: nothing was sent. It takes one once Task&I has reloaded on that device; reply to the message instead.';
const OLDER_STATUS = 'The owner\'s device runs an older Task&I that has no status: nothing was sent. It takes one once Task&I has reloaded on that device; post nothing instead.';
const OLDER_DEVICE = 'An owner device on an older Task&I could not apply this, so it was sent again: it waits for an up-to-date device of the owner\'s, which Task&I reaches once it has reloaded on one.';
function olderDevice(by, envelopes, t) {
  if (!by) return {waiting: OLDER_DEVICE};
  const at = Math.max(...envelopes.filter(e => e.answered_by?.device === by.device).map(e => Date.parse(e.answered_by.at)));
  const who = by.client ?? `device ${by.device.slice(0, 8)}`, minutes = Math.max(1, Math.round((t - at) / 60_000));
  return {waiting: OLDER_DEVICE.replace('an older Task&I', `an older Task&I (${who}, last answered ${minutes} min ago)`), answered_by: {...by, at: iso(at)}};
}
const EDITED = 'The owner edited that message after you last read it, so this was not sent and it still waits for you: take a fresh snapshot, read its new words, then answer them.';
const EDITED_POST = 'The owner edited the message you answered after you last read it: your post goes up, and his message still waits for you. Take a fresh snapshot, read its new words and answer what changed.';
const WAITING_OWNER = 'Not refused: it waits for one of the owner\'s devices that has everything you read. Do not send it again; a refusal comes as an error with its reason.';
const WAITING_DEVICE = 'No owner device that knows what this write needs has applied it yet: it waits for an up-to-date device of the owner\'s.';
const SCHEDULES = ['priority', 'due', 'hardDeadline', 'holdUntil', 'softTarget', 'nextReviewAt'];
const asks = request => [...request?.asked_in === undefined ? [] : ['asked_in'], ...request?.thread === true ? ['thread'] : []];
const needsOf = (call, request) => [...call === 'take_timer' ? ['take_timer'] : [], ...asks(request), ...call === 'update_task' && SCHEDULES.some(f => request?.[f] !== undefined) ? ['own_task'] : []];
const OWNER_ERRORS = ['invalid_request', 'wrong_scope', 'not_assigned', 'not_authorised', 'not_found', 'stale_context', 'receipt_collision', 'unknown_ask', 'image_unavailable', 'lease_held', 'open_children', 'wrong_thread', 'time_off', 'timer_pressed'];

export async function openAgent(path, {fetch, socket, now = Date.now, persona = null, heartbeat = {}, listener = false, env = process.env, cwd = process.cwd()} = {}) {
  const {every = 60_000, within = 10_000, quiet = 900_000, backoff = 5000} = heartbeat;
  let c = readConnection(path);
  const service = createService({origin: c.origin, fetch, socket});
  if (c.gid === null) c = await finishPairing(path, c, service);
  const keys = await deviceKeys(c);
  const {gk, lk} = await grantKeys(keys, c);
  let session = readSession(path, c, now);
  const refuse = r => fail('invalid_request', problem(r, now) ?? {reason: `${r.action} was refused here: help lists its fields.`});
  const explained = r => error => { if (error.code === 'invalid_request' && error.detail === undefined) refuse(r); throw error; };

  async function authed(request) {
    const kept = session !== null;
    if (!kept) {
      session = await service.token(keys, c.device);
      writeSession(path, c, session);
    }
    try { return await request(session.token); } catch (error) {
      if (error.code !== 'grant_revoked') throw error;
      session = null;
      forgetSession(path);
      if (!kept) throw error;
      return authed(request);
    }
  }
  const api = Object.fromEntries(['projection', 'exchange', 'postExchange', 'blob', 'leases', 'lease', 'checkIn'].map(name => [name, (...args) => authed(token => service[name](token, ...args))]));

  let model = null;
  async function readModel(r) {
    const codex = persona === 'codex';
    if (codex && r.action !== 'reply') return;
    const news = modelNews({kept: readRing(path).model, given: codex ? r.model : undefined, env, cwd, now: now()});
    model = news && {news, sealed: await sealAgentModel(gk, c.gid, 'model', news)};
  }
  const readProjection = api.projection;
  api.projection = async (ws, gid) => {
    const sent = model, answer = await readProjection(ws, gid, sent?.sealed);
    if (sent) { model = null; updateRing(x => { x.model = sent.news; }); }
    return answer;
  };

  const seen = readSeen(path);
  const see = (proj, xchg) => {
    if (proj <= seen.proj && xchg <= seen.xchg) return;
    seen.proj = Math.max(seen.proj, proj); seen.xchg = Math.max(seen.xchg, xchg);
    writeSeen(path, seen);
  };

  const ring = readRing(path);
  const updateRing = change => { Object.assign(ring, readRing(path)); change(ring); writeRing(path, ring); };
  const reread = () => { Object.assign(ring, readRing(path)); };
  let granted = null;
  const forMe = a => {
    if (typeof a !== 'string' || !a.startsWith('agent:')) return false;
    const [who, grant] = a.split('#');
    return (persona === null ? granted === null || granted.includes(who.slice(6)) : who === `agent:${persona}`) && (grant === undefined || grant === c.gid);
  };
  const keepsTime = () => persona === TIME_PERSONA || persona === null && granted?.[0] === TIME_PERSONA;
  async function timeCall(r) {
    const {agent: _agent, ...call} = r;
    if (!TIME_CALLS.includes(call.action)) fail('not_authorised', {reason: TIME_ONLY});
    if (call.session !== undefined) fail('invalid_request', {field: 'session', reason: 'A Time&I connection has no session.'});
    if (call.action === 'check_in' || call.action === 'snapshot') {
      const extra = Object.keys(call).find(k => k !== 'action');
      if (extra !== undefined) fail('invalid_request', {field: extra, reason: `${call.action} takes no fields.`});
      const checked = call.action === 'check_in' ? {checked_in: true, ...await api.checkIn(c.ws, c.gid)} : null;
      let copy;
      try { copy = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj'); } catch (error) { if (checked && error.code === 'projection_unavailable') return checked; throw error; }
      const p = checkProjection(copy.value), {told = -Infinity, ...t} = p.running ?? {};
      const running = p.running && (t.until === undefined || now() < Math.min(Math.max(t.until, told) + RUNNING_KEPT_MS, t.until + RUNNING_LATE_MS)) ? {running: {...t, device: 'other', seen: Date.parse(p.at)}} : {};
      return checked ? {...checked, ...running} : {connection: p.connection, workspace: p.workspace, root: p.root, tasks: p.tasks, ...running, projection_ver: copy.header.ver, projection_at: p.at};
    }
    if (call.action === 'result') return result(call).catch(error => { if (error.code === 'wrong_scope' && error.detail === undefined) error.detail = {field: 'task', reason: GONE}; throw error; });
    const take = call.action === 'take_timer';
    if (!take && call.source !== undefined && call.source !== 'time&i') fail('invalid_request', {field: 'source', reason: '"source" is "time&i".'});
    if (call.action === 'record_time' && call.request_id === undefined) fail('invalid_request', {field: 'request_id', reason: 'record_time needs "request_id": a UUID made from the slice, so that sending it again records it once.'});
    const sent = take ? call : {...call, source: 'time&i'}, wrong = problem(sent, now);
    if (wrong) fail('invalid_request', wrong);
    if (readRing(path).sent[call.request_id] === undefined) {
      const p = await api.projection(c.ws, c.gid).then(async x => checkProjection((await openGrantEnvelope(x, c, gk, 'proj')).value), error => { if (error.code === 'projection_unavailable') return null; throw error; });
      if (p && !p.tasks.some(t => t.id === call.task) && !await sentRequest(await xchgEid(gk, call.request_id), await allExchange())) fail('wrong_scope', {field: 'task', reason: GONE});
    }
    return write(sent);
  }
  const learn = p => { if (persona === null && Array.isArray(p.personas)) granted = p.personas.filter(x => typeof x === 'string'); return p; };
  const taskAgent = t => (t?.tags ?? []).find(tag => typeof tag === 'string' && tag.startsWith('agent:')) ?? (typeof t?.originSource === 'string' && t.originSource.startsWith('agent:') ? t.originSource : null);
  const personaOf = a => typeof a === 'string' && a.startsWith('agent:') ? a.slice(6) : Object.keys(PERSONAS).find(k => PERSONAS[k] === a) ?? null;
  const taskClosed = t => t.state === 'done' || t.state === 'dropped' || t.completedAt != null || t.archivedAt != null;
  const closedWhen = t => { const at = Math.max(t.closedAt ?? -Infinity, t.archivedAt ?? -Infinity, t.completedAt == null ? -Infinity : Date.parse(t.completedAt)); return Number.isFinite(at) ? at : Infinity; };
  const said = m => ({id: m.id, taskId: m.taskId, replyTo: m.replyTo ?? null, createdAt: m.createdAt, text: m.text, to: m.to, needsReply: m.needsReply, live: m.live, withdrawnAt: m.withdrawnAt, revision: m.revision,
    ...m.revision !== undefined && m.revision !== m.id && Number.isSafeInteger(m.currentCreatedAt) ? {editedAt: m.currentCreatedAt} : {}});
  const messagesForMe = p => {
    const author = new Map([...p.messages, ...p.replies].map(m => [m.id, personaOf(m.author) === null ? m.author : `agent:${personaOf(m.author)}`])), tasks = new Map(p.tasks.map(t => [t.id, t])), away = new Set(p.nearerElsewhere ?? []), dismissed = new Set(p.awaitingDismissed ?? []);
    const unaddressed = m => {
      if (m.replyTo !== null) return forMe(author.get(m.replyTo));
      const t = tasks.get(m.taskId);
      return t !== undefined && !away.has(m.id) && (taskAgent(t) === null || forMe(taskAgent(t)));
    };
    const owner = [...p.messages.filter(m => m.author === 'local'), ...p.replies.filter(m => m.author === c.acct)];
    return owner.filter(m => m.withdrawnAt === undefined && !dismissed.has(m.id) && (m.to === undefined ? unaddressed(m) : forMe(m.to)));
  };
  function openOf(p) {
    const tasks = new Map(p.tasks.map(t => [t.id, t]));
    const posts = [
      ...p.messages.filter(x => x.author !== 'local' && personaOf(x.author) !== null && x.withdrawnAt === undefined).map(x => ({id: x.id, taskId: x.taskId, createdAt: x.createdAt, persona: personaOf(x.author), answers: x.answers})),
      ...p.replies.filter(x => x.author !== c.acct && x.withdrawnAt === undefined).map(x => ({id: x.id, taskId: x.taskId, createdAt: x.createdAt, persona: personaOf(x.author) ?? persona ?? 'codex', gid: c.gid, sentAt: x.sentAt, answers: x.answers})),
    ];
    const post = new Map([...p.messages, ...p.replies].map(m => [m.id, m]));
    const derive = m => {
      const above = m.replyTo === null ? undefined : post.get(m.replyTo), by = above && personaOf(above.author);
      return {persona: by ?? personaOf(taskAgent(tasks.get(m.taskId))) ?? persona ?? granted?.[0] ?? 'codex', gid: c.gid};
    };
    const closed = closedContext({closedTasks: ownerClosed(new Map(p.tasks.filter(taskClosed).map(t => [t.id, closedWhen(t)])), [...(p.agentClosed ?? []).map(a => ({kind: 'close', task: a.task, at: a.at})), ...(p.review?.actions ?? []).filter(a => a.state === 'applied')]), items: [...p.messages, ...p.replies].map(m => ({id: m.id, taskId: m.taskId, replyTo: m.replyTo ?? null, createdAt: m.createdAt})), marks: p.threadsDone ?? []});
    const receipts = [...p.noReplies ?? [], ...p.answered ?? [], ...p.denyChecks ?? []].map(r => ({message: r.message, agent: r.agent, at: r.at})), told = ring.done;
    return openMessages({owner: messagesForMe(p).map(said), posts, dismissed: [], receipts, closed, derive})
      .filter(o => !(told[o.id] !== undefined && !(o.editedAt > told[o.id])));
  }
  const awaitingOf = p => {
    const tasks = new Map(p.tasks.map(t => [t.id, t])), all = new Map([...p.messages, ...p.replies].map(m => [m.id, m])), out = [];
    for (const o of openOf(p).filter(o => o.expects || o.deny).sort((x, y) => x.createdAt - y.createdAt)) {
      const to = all.get(o.id)?.to, same = out.findLast(x => x.task === o.taskId && x.whole === o.text.trim() && x.to === to && x.deny === (o.deny ? true : undefined) && x.replyTo === (o.replyTo ?? null));
      if (same && o.createdAt - same.last <= REPEAT_MS) { same.also.push(o.id); same.last = o.createdAt; if (o.live) same.live = true; continue; }
      out.push({id: o.id, task: o.taskId, title: tasks.get(o.taskId)?.title ?? '', text: (o.text.split('\n').find(l => l.trim()) ?? '').trim().slice(0, 200), at: o.createdAt, ...o.live ? {live: true} : {}, ...o.deny ? {deny: true} : {}, ...to === undefined ? {} : {to}, also: [], last: o.createdAt, whole: o.text.trim(), replyTo: o.replyTo ?? null});
    }
    return out.map(({also, last, whole, replyTo, ...a}) => also.length ? {...a, also, repeated: `×${also.length + 1}: he sent this ${also.length + 1} times, the last ${Math.max(1, Math.round((now() - last) / 60_000))} min ago. He is not being heard: answer now. One answer closes them all.`} : a);
  };
  const editedSince = (p, id) => {
    const m = [...p.messages, ...p.replies].find(x => x.id === id), read = readRing(path).ids ?? [];
    return m !== undefined && !read.includes(readKey(said(m))) && read.some(k => k === id || k.startsWith(`${id}@`));
  };
  async function editedFirst(r) {
    if (!['answered', 'not_denied', 'no_reply'].includes(r.action) && r.denies !== true) return undefined;
    const p = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj').then(x => checkProjection(x.value), error => { if (error.code === 'grant_revoked') throw error; return null; });
    return p === null ? undefined : [r.message, r.replyTo, ...r.answers ?? []].find(id => editedSince(p, id));
  }
  function unreadForMe(p) {
    const mine = messagesForMe(p).map(said), known = new Set(ring.ids);
    const open = openOf(p).filter(o => o.expects || o.deny);
    const fresh = ring.ids === null ? [] : open.filter(o => !known.has(readKey(o)));
    const ids = mine.sort((a, b) => b.createdAt - a.createdAt).slice(0, 500).map(readKey);
    if (ring.ids === null || ids.join() !== ring.ids.join()) updateRing(r => { r.ids = ids; });
    return fresh;
  }

  const briefIn = p => { const b = p.brief; return b !== null && typeof b === 'object' && typeof b.id === 'string' && typeof b.text === 'string' && b.text.trim() ? b : null; };
  const briefNews = p => {
    const b = briefIn(p);
    if (b === null || b.id === readRing(path).brief) return null;
    updateRing(x => { x.brief = b.id; });
    const until = typeof b.until === 'string' && !Number.isNaN(Date.parse(b.until)) ? b.until : null;
    return until !== null && Date.parse(until) <= now() ? null : {text: b.text, until};
  };

  const statusNews = p => {
    const list = (p.status_requests ?? []).filter(x => typeof x?.task === 'string' && typeof x.message === 'string' && Number.isSafeInteger(x.asked) && Number.isSafeInteger(x.at));
    const given = readRing(path).asked, key = x => `${x.message}:${x.asked}`, fresh = list.filter(x => given[key(x)] === undefined);
    if (!fresh.length) return [];
    updateRing(r => { for (const x of fresh) r.asked[key(x)] = now(); });
    const titles = new Map(p.tasks.map(t => [t.id, t.title]));
    return fresh.map(x => ({from: 'Task&I', task: x.task, title: titles.get(x.task) ?? '', message: x.message, asked: x.asked, at: iso(x.at),
      answer: `status {"task":${JSON.stringify(x.task)},"message":${JSON.stringify(x.message)},"state":"working","eta_minutes":<minutes>}`,
      or: [`reply {"replyTo":${JSON.stringify(x.message)},…}`, `answered {"message":${JSON.stringify(x.message)},"where":"<message or task id>"}`]}));
  };

  const handoverNews = (p, session) => {
    const list = (p.handovers ?? []).filter(h => typeof h?.task === 'string' && Number.isSafeInteger(h.at)).slice(0, 200), tasks = new Map(p.tasks.map(t => [t.id, t]));
    const told = readRing(path).handed, next = {}, fresh = [], withdrawn = [];
    for (const h of list) {
      const task = tasks.get(h.task);
      if (!task) continue;
      if (told[h.task]?.at === h.at) { next[h.task] = told[h.task]; continue; }
      next[h.task] = {at: h.at};
      const steps = [], below = id => { for (const s of p.tasks) if (s.parent === id && !taskClosed(s)) { steps.push({id: s.id, title: s.title, ...s.parent === h.task ? {} : {parent: s.parent}, ...s.context ? {notes: s.context} : {}}); below(s.id); } };
      below(h.task);
      const link = session ?? ring.session ?? ring.claimSession ?? randomUUID();
      if (session === undefined && ring.session === null && ring.claimSession === null) updateRing(x => { x.claimSession = link; });
      fresh.push({task: h.task, title: task.title, notes: task.context ?? '', steps, at: iso(h.at), ...h.notes === true ? {notes_changed: true} : {}, session: link,
        start_ring: `working ${JSON.stringify({task: h.task, session: link})}`, answer: `comment {"task":${JSON.stringify(h.task)},"text":"<your answer>"}`});
    }
    const listed = new Set(list.map(h => h.task)), mine = x => (x.tags ?? []).some(forMe);
    const wrote = (task, at) => [...p.messages, ...p.replies].some(m => m.taskId === task && m.createdAt > at && personaOf(m.author) !== null);
    for (const task of Object.keys(told)) if (!listed.has(task) && !told[task].back) { const x = tasks.get(task); if (x && !taskClosed(x) && !mine(x) && !wrote(task, told[task].at)) withdrawn.push({task, title: x.title}); }
    if (JSON.stringify(told) !== JSON.stringify(next)) updateRing(x => { x.handed = next; });
    return {...fresh.length ? {handovers: fresh} : {}, ...withdrawn.length ? {handovers_withdrawn: withdrawn} : {}};
  };

  async function projection() {
    reread();
    const {header, value} = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj');
    see(header.ver, 0);
    const p = learn(checkProjection(value));
    return {p, fresh: unreadForMe(p), brief: briefNews(p), stamp: {projection_ver: header.ver, projection_at: value.at}};
  }

  async function leasesOf(p) {
    const held = new Map((await api.leases(c.ws)).map(l => [l.lk, l]));
    const out = new Map();
    for (const t of p.tasks) {
      const l = held.get(await leaseKey(lk, t.id));
      if (l) out.set(t.id, {holder: l.dev === c.device ? 'mine' : 'other', until: Date.parse(l.until)});
    }
    return out;
  }

  const leaseBody = async (task, session, until, eta) => ({lk: await leaseKey(lk, task), session_hash: await sessionHash(lk, session), until: until === null ? null : iso(until), ...eta === undefined ? {} : {eta: iso(eta)}});

  async function renew(r) {
    if (ring.rings[r.task]) return;
    if (typeof r.task !== 'string' || typeof r.session !== 'string') return;
    const id = await leaseKey(lk, r.task);
    if ((await api.leases(c.ws)).some(l => l.lk === id && l.dev === c.device)) await api.lease(c.ws, await leaseBody(r.task, r.session, now() + LEASE_MS));
  }

  const release = async (task, session) => api.lease(c.ws, await leaseBody(task, session, null));

  async function renewRings() {
    const t = now(), held = Object.entries(readRing(path).rings).filter(([, e]) => !e.claim && e.until > t && e.until - t < RING_MS - RENEW_EVERY_MS);
    for (const [task, e] of held) {
      const until = t + RING_MS;
      if ((await api.lease(c.ws, await leaseBody(task, e.s, until, e.eta))).held) { updateRing(x => { delete x.rings[task]; }); continue; }
      updateRing(x => { if (x.rings[task]) { x.rings[task].until = until; delete x.rings[task].warned; } });
    }
  }

  async function nextTask(p, r) {
    const exchange = localExchange(p, {account: c.acct, now, leases: await leasesOf(p), session: r.session});
    try {
      for (let attempt = 0; attempt < 50; attempt++) {
        const picked = exchange.run(r);
        if (picked.task === null) return picked;
        if (!(await api.lease(c.ws, await leaseBody(picked.task, r.session, picked.lease.until))).held) return picked;
        if (r.task !== undefined) return {task: null, reason: 'leased'};
        exchange.leased(picked.task);
      }
      return {task: null};
    } finally { exchange.close(); }
  }

  async function read(r) {
    const {p, stamp} = await projection();
    if (r.action === 'snapshot') {
      if (Object.keys(r).length !== 1) refuse(r);
      const {exchange: _exchange, images: _images, at: _at, ...snapshot} = p;
      const flag = m => ({...m, ...(isDeny(m.text) ? {deny: true} : {}), ...(isCloseAsk(m.text) ? {close_ask: true} : {}), ...(isTldr(m.text) ? {tldr: true} : {})});
      const {status_requests: asked, ...rest} = snapshot;
      return {...asked ? {status_requests: asked} : {}, ...rest, messages: snapshot.messages.map(flag), replies: snapshot.replies.map(flag), awaiting: awaitingOf(p), ...extras?.snapshot(p, persona ?? granted?.[0] ?? null), ...stamp};
    }
    if (r.action === 'receipt') {
      if (Object.keys(r).sort().join(',') !== 'action,id' || typeof r.id !== 'string') refuse(r);
      const refused = (p.review?.actions ?? []).find(a => a.state === 'refused' && (a.action_id === r.id || a.request_id === r.id));
      return {receipt: p.replies.find(x => x.id === r.id) ?? (refused ? {id: refused.action_id, state: 'refused', kind: refused.kind, task: refused.task, code: refused.code, reason: refused.reason, at: refused.at} : null), ...stamp};
    }
    if (r.action === 'image') {
      if (Object.keys(r).sort().join(',') !== 'action,sha256' || typeof r.sha256 !== 'string') refuse(r);
      const ref = p.messages.flatMap(m => m.images ?? []).find(i => i.sha256 === r.sha256), entry = ref && p.images.find(i => i.sha256 === r.sha256);
      if (!entry) fail('image_unavailable');
      const image = await openImage(await api.blob(c.ws, entry.eid), c, entry.key, entry.sha256);
      return {...ref, data: Buffer.from(image.bytes).toString('base64'), ...stamp};
    }
    if (r.action === 'template_suggestions') {
      const wrong = problem(r, now);
      if (wrong) fail('invalid_request', wrong);
      if (!p.tasks.some(t => t.id === r.template)) fail('wrong_scope');
      return {...inferTemplate(p.tasks, r.template), ...stamp};
    }
    if (r.action === 'next_task') return {...await nextTask(p, r), ...stamp};
    if (r.action === 'working') {
      const wrong = problem(r, now);
      if (wrong) fail('invalid_request', wrong);
      if (!p.tasks.some(t => t.id === r.task)) fail('wrong_scope');
      if (r.done) {
        if ((await release(r.task, r.session)).held) fail('lease_held');
        updateRing(x => { x.session = r.session; delete x.rings[r.task]; });
        return {task: r.task, lease: null, ...stamp};
      }
      const until = now() + RING_MS, eta = r.eta_minutes === undefined ? readRing(path).rings[r.task]?.eta : now() + r.eta_minutes * 60_000;
      if ((await api.lease(c.ws, await leaseBody(r.task, r.session, until, eta))).held) fail('lease_held');
      const title = p.tasks.find(t => t.id === r.task).title;
      updateRing(x => {
        x.session = r.session;
        x.rings[r.task] = {s: r.session, at: now(), until, title, ...eta === undefined ? {} : {eta}};
        for (const old of Object.keys(x.rings).sort((m, n) => x.rings[n].at - x.rings[m].at).slice(50)) delete x.rings[old];
      });
      return {task: r.task, lease: {until, session: r.session}, ...stamp};
    }
    const exchange = localExchange(p, {account: c.acct, now});
    try {
      const result = r.action === 'capabilities' ? capabilities(exchange, r) : exchange.run(r);
      await renew(r);
      return {...result, ...stamp};
    } finally { exchange.close(); }
  }

  async function allExchange(from = 0) {
    const out = [];
    for (let after = from; ;) {
      const page = await api.exchange(c.ws, c.gid, after);
      if (page.through) out.through = page.through;
      out.push(...page.envelopes);
      if (!page.envelopes.length || page.envelopes.at(-1).seq >= page.head) { see(0, page.head); return out; }
      after = page.envelopes.at(-1).seq;
    }
  }

  async function sentRequest(eid, envelopes) {
    const own = envelopes.find(e => e.envelope.h.eid === eid && e.envelope.h.dev === c.device);
    return own ? (await openGrantEnvelope(own.envelope, c, gk, 'xchg')).value : null;
  }

  async function answersOf(r) {
    if (r.action !== 'reply' && r.action !== 'comment') return {call: r, left: 0};
    const key = r.action === 'reply' ? r.id : r.request_id, task = r.task ?? r.taskId, read = new Set(readRing(path).ids ?? []);
    let edited = () => false;
    let open = [], knows = true, needs = true, repeats = [], denied = [];
    try {
      const {value} = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj');
      const all = openOf(learn(checkProjection(value))).filter(o => o.taskId === task);
      open = all.filter(o => o.expects);
      if (r.denies === true) denied = all.filter(o => o.deny).slice(-1).map(o => o.id);
      repeats = awaitingOf(value).filter(a => a.also);
      edited = id => editedSince(value, id);
      knows = accepts(value, 'answers');
      needs = accepts(value, 'needs_you');
    } catch (error) { if (error.code === 'grant_revoked') throw error; }
    const whole = ids => [...new Set(ids.flatMap(id => idsOf(repeats.find(a => idsOf(a).includes(id)) ?? {id})))].slice(0, 100);
    if (r.answers !== undefined) {
      const answers = whole(r.answers).filter(id => !edited(id));
      return {call: {...r, answers}, knows, needs, left: open.filter(o => !answers.includes(o.id)).length, changed: [r.replyTo, ...r.answers].some(edited)};
    }
    const answers = typeof key === 'string' && ring.answered[key] ? ring.answered[key] : whole([...open.filter(o => read.has(readKey(o))).map(o => o.id).slice(0, 10), ...denied]);
    if (typeof key === 'string' && !ring.answered[key]) updateRing(x => { x.answered[key] = answers; });
    return {call: {...r, answers}, knows, needs, left: open.filter(o => !answers.includes(o.id)).length, changed: edited(r.replyTo)};
  }

  const derivedId = (hash, label, key, version) => {
    const b = createHash(hash).update(label + key).digest().subarray(0, 16);
    b[6] = b[6] & 0x0f | version << 4; b[8] = b[8] & 0x3f | 0x80;
    const h = b.toString('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const resentId = key => derivedId('sha1', 'taskandeye-resend:', key, 5);
  const reappliedId = key => derivedId('sha256', 'taskandeye-reapply:', key, 8);
  async function resend(sent, key, older = true) {
    const {answers: _answers, needs_you: _needs, ...bare} = sent.request, request = older ? bare : sent.request, again = await write({...request, action: sent.call, request_id: resentId(key)}, older);
    updateRing(x => { x.retried[key] = again.request_id; });
    return again.request_id;
  }

  async function unanswered(r) {
    let p;
    try { p = learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value)); } catch (error) { if (error.code === 'grant_revoked') throw error; return; }
    const root = r.action === 'thread_done' ? [...p.messages, ...p.replies].find(m => m.id === r.root)?.taskId : undefined;
    const tasks = new Set(r.action === 'thread_done' ? (root === undefined ? [] : [root]) : r.tasks ?? [r.task]);
    if (r.action === 'close_branch' || r.action === 'delete_task') for (let grew = true; grew;) { grew = false; for (const t of p.tasks) if (t.parent !== null && tasks.has(t.parent) && !tasks.has(t.id)) { tasks.add(t.id); grew = true; } }
    const a = awaitingOf(p).find(x => tasks.has(x.task));
    if (a) fail('invalid_request', {field: r.action === 'thread_done' ? 'root' : r.tasks === undefined ? 'task' : 'tasks', task: a.task, message: a.id, reason: `The owner's message ${a.id} ("${a.text}") still waits for your answer on this task: ${a.deny ? 'check it with answer_deny' : 'reply to it, or mark it answered,'} first.`});
  }
  async function denyGuard(r) {
    if (r.denies === true) { if (agrees(String(r.text))) fail('invalid_request', {field: 'text', reason: DENY_AGREES}); return; }
    let p;
    try { p = learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value)); } catch (error) { if (error.code === 'grant_revoked') throw error; return; }
    const mine = messagesForMe(p), named = new Set([r.replyTo, ...Array.isArray(r.answers) ? r.answers : []]), task = r.task ?? r.taskId;
    const last = mine.filter(m => m.taskId === task).sort((a, b) => b.createdAt - a.createdAt)[0], waits = last && awaitingOf(p).some(a => a.deny && idsOf(a).includes(last.id));
    const deny = mine.find(m => named.has(m.id) && isDeny(m.text)) ?? (waits ? last : undefined);
    if (deny) fail('invalid_request', {field: 'denies', message: deny.id, reason: DENY_ONLY});
  }
  async function answerDeny(r) {
    const wrong = problem(r, now);
    if (wrong) fail('invalid_request', wrong);
    const p = learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value)), m = messagesForMe(p).find(m => m.id === r.message);
    if (!m) fail('invalid_request', {field: 'message', reason: 'This id is not a message of the owner to you in your snapshot.'});
    if (!isDeny(m.text)) fail('invalid_request', {field: 'message', reason: 'That message is not marked Deny if wrong ("deny":true in the snapshot): answer it with a reply.'});
    const {action: _action, message, wrong: is, why, ...rest} = r;
    if (!is && (why.includes('\n') || [...why].length > 200)) fail('invalid_request', {field: 'why', reason: 'With wrong false, why is one line of at most 200 characters: what you checked.'});
    return is ? write({...rest, action: 'comment', task: m.taskId, text: why, answers: [message], denies: true}) : write({...rest, action: 'not_denied', message, reason: why});
  }
  async function startAsked(r) {
    if (!['title', 'next_action', 'notes'].some(k => typeof r[k] === 'string')) return r;
    if (r.holdUntil === null && r.action === 'create_task') { const {holdUntil: _none, ...rest} = r; return rest; }
    if (Object.hasOwn(r, 'holdUntil') && r.holdUntil !== null) return r;
    let p;
    try { p = checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value); } catch (error) { if (error.code === 'grant_revoked') throw error; return r; }
    const task = r.action === 'update_task' ? p.tasks.find(t => t.id === r.task) : undefined;
    if (r.holdUntil === null) { if (task?.holdUntil) return r; const {holdUntil: _none, ...rest} = r; return rest; }
    if (task?.holdUntil > now()) return r;
    const zone = validTimeZone(p.time_zone) ? p.time_zone : 'UTC', named = namedDay({title: r.title, action: r.next_action, notes: r.notes}, localDate(now(), zone));
    if (named) fail('invalid_request', {field: 'holdUntil', reason: `"${named.words}" names a day still to come (${named.day}), and the call gives no start, so the owner's Next could take them to the task before then. Send it again with holdUntil: ${localInstant(named.day, '00:00', zone)} to set it aside until that day begins for them, or holdUntil: null if they can do it now.`});
    return r;
  }
  const handsBack = (p, message) => {
    const m = [...p.messages, ...p.replies].find(x => x.id === message), task = m && p.tasks.find(t => t.id === m.taskId);
    return task?.state === 'open' && !task.tags?.some(t => t.startsWith('agent:'));
  };
  async function write(r, older = false, alone = false) {
    if (!older && (r.action === 'create_task' || r.action === 'update_task')) r = await startAsked(r);
    if (Buffer.byteLength(JSON.stringify(r)) > 65536) fail('invalid_request', {reason: 'The call is larger than 65536 bytes.'});
    const stale = older ? undefined : await editedFirst(r);
    if (stale !== undefined) return alone ? null : fail('stale_context', {field: 'message', message: stale, reason: EDITED});
    if (['return', 'assign'].includes(r.action) && readRing(path).handed[r.task]) updateRing(x => { x.handed[r.task].back = true; });
    if (!older && ['complete', 'abandon', 'close_branch', 'archive', 'delete_task', 'thread_done'].includes(r.action)) await unanswered(r);
    if (r.action === 'comment' && (r.answers !== undefined || r.denies !== undefined)) {
      const wrong = problem(r, now);
      if (wrong) fail('invalid_request', wrong);
    }
    if ((r.action === 'reply' || r.action === 'comment') && !older) await denyGuard(r);
    if (r.action === 'reply') checkReply(r);
    else if (r.action === 'take_timer' || V31_WRITES.includes(r.action) || r.action === 'update_task' && [...V31_UPDATES, 'asked_in'].some(k => Object.hasOwn(r, k))) {
      const wrong = problem(r, now);
      if (wrong) fail('invalid_request', wrong);
    } else {
      if (r.action === 'create_task' && (r.holdUntil !== undefined || r.body !== undefined || r.mind !== undefined)) {
        const wrong = problem(r, now);
        if (wrong) fail('invalid_request', wrong);
      }
      const {holdUntil, body, mind, answers: _answers, needs_you: _needs, denies: _denies, ...rest} = r, local = r.action === 'create_task' && isDecimalPriority(r.priority) ? {...rest, priority: 'later'} : rest;
      const root = r.action === 'create_task' ? checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value).root : null;
      const exchange = localExchange({...EMPTY, root}, {account: c.acct, now});
      try { exchange.check(local); } finally { exchange.close(); }
    }
    const status = (r.action === 'reply' || r.action === 'comment') && Array.isArray(r.answers) && r.answers.length === 0;
    const post = r.action === 'reply' || r.action === 'comment', named = post && r.answers !== undefined;
    let others = [], back = false;
    if (r.action === 'status' || r.action === 'answered') {
      const value = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj').then(x => x.value, error => { if (error.code === 'grant_revoked') throw error; return null; });
      if (value && !accepts(value, r.action)) fail('owner_outdated', {reason: r.action === 'status' ? OLDER_STATUS : OLDER_ANSWERED});
    }
    let ended;
    if (r.action === 'not_denied' && !alone) {
      const value = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj').then(x => x.value, error => { if (error.code === 'grant_revoked') throw error; return null; });
      if (value) {
        const waiting = awaitingOf(learn(checkProjection(value))), entry = waiting.find(a => idsOf(a).includes(r.message));
        others = entry ? idsOf(entry).filter(id => id !== r.message) : [];
        if (entry && !waiting.some(a => a !== entry && a.task === entry.task)) ended = entry.task;
      }
    }
    if (r.action === 'no_reply') {
      const value = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj').then(x => x.value, error => { if (error.code === 'grant_revoked') throw error; return null; });
      if (value && !accepts(value, 'no_reply')) fail('owner_outdated', {reason: OLDER_NO_REPLY});
      back = !!value && handsBack(value, r.message);
      if (value && !alone) others = idsOf(awaitingOf(learn(checkProjection(value))).find(a => idsOf(a).includes(r.message)) ?? {id: r.message}).filter(id => id !== r.message);
    }
    const {call, left, knows, needs: takesNeeds, changed = false} = await answersOf(r), dropped = post && r.needs_you !== undefined && (older || !takesNeeds);
    r = call;
    if (dropped) { const {needs_you: _needs, ...without} = r; r = without; }
    const plain = post && (older || !knows);
    const {action, ...whole} = r, {answers: _named, ...bare} = whole, sent = plain ? bare : whole;
    const {session: replySession, ...unsessioned} = sent, request = action === 'reply' ? unsessioned : sent;
    const requestId = r.request_id ?? randomUUID();
    if (r.agent === undefined && persona === null && granted === null) learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value));
    const needs = action === 'take_timer' ? ['take_timer'] : asks(request), payload = {at: iso(now()), call: action, persona: r.agent ?? persona ?? (granted?.length === 1 ? granted[0] : 'codex'), request, request_id: requestId, ...needs.length ? {needs} : {}};
    let envelope;
    try { envelope = await sealRequest(payload, c, keys, gk); } catch (error) { if (error.code === 'format') refuse(r); throw error; }
    const envelopes = [envelope];
    const posted_ = await api.postExchange(c.ws, c.gid, envelopes), [posted] = posted_.results;
    if (!keepsTime() && posted.status === 'accepted' && posted_.head === seen.xchg + envelopes.length) see(0, posted_.head);
    if (posted.status === 'eid_conflict') {
      const prior = await allExchange(keepsTime() ? posted.seq - 1 : 0).then(x => sentRequest(posted.eid, x)).catch(error => { if (keepsTime()) error.detail = {...record(error.detail) ? error.detail : {}, stored: true}; throw error; });
      const {answers: _prior, needs_you: _priorNeeds, ...priorBare} = prior?.request ?? {}, {answers: _now, needs_you: _nowNeeds, ...nowBare} = request;
      if (!prior || prior.call !== action || canonicalString(post ? priorBare : prior.request) !== canonicalString(post ? nowBare : request)) fail('receipt_collision');
    }
    if (keepsTime()) try { updateRing(x => { x.sent[requestId] = posted.seq; }); } catch {  }
    const task = r.task ?? r.taskId ?? ended, answered = !status && left === 0, rung = ENDING.includes(r.action) || ended !== undefined || answered && (r.action === 'comment' || r.action === 'reply') ? ring.rings[task] : undefined;
    let released;
    if (r.action === 'release') { await release(r.task, r.session); released = r.session; }
    else if (r.action === 'reply') { if (replySession !== undefined && answered) { await release(r.taskId, replySession); released = replySession; } }
    else if (!rung) await renew(r);
    const closing = r.action === 'no_reply' || r.action === 'not_denied' ? [r.message] : r.answers ?? [];
    if (closing.length) updateRing(x => { for (const id of closing) x.done[id] = now(); });
    if (rung) {
      if (rung.until > now() && rung.s !== released) await release(task, rung.s);
      updateRing(x => { delete x.rings[task]; });
    }
    if (changed) return {queued: true, request_id: requestId, confirm: `Queued, not applied yet: result {"request_id":"${requestId}"} returns the outcome.`, note: EDITED_POST};
    for (const message of others) { const {request_id: _own, ...same} = r; await write({...same, message}, false, true); }
    const confirm = action === 'reply' ? `receipt {"id":"${r.id}"} returns the reply once Task&I has applied it, or state "refused" with the reason` : `result {"request_id":"${requestId}"} returns the outcome; a refusal also shows in snapshot review.actions and receipt`;
    return {queued: true, request_id: requestId, confirm: `Queued, not applied yet: ${confirm}.`, ...plain && named && !older ? {note: OLDER_POST} : dropped && !older ? {note: OLDER_NEEDS} : back && !alone ? {note: HANDS_BACK} : {}};
  }

  async function result(r) {
    const wrong = problem(r, now);
    if (wrong) fail('invalid_request', wrong);
    const moved = readRing(path).retried[r.request_id], eid = await xchgEid(gk, r.request_id), envelopes = await allExchange(keepsTime() ? Math.max(0, (readRing(path).sent[r.request_id] ?? 1) - 1) : 0), sent = await sentRequest(eid, envelopes);
    if (moved) {
      const outcome = await result({...r, request_id: moved});
      if (!outcome.queued) return outcome;
      return outcome.waiting !== WAITING_OWNER || !sent ? outcome : needsOf(sent.call, sent.request).length ? {...outcome, waiting: OLDER_DEVICE} : {queued: true, request_id: outcome.request_id, retried: OLDER_RETRY};
    }
    if (!sent) fail('invalid_request', {field: 'request_id', reason: envelopes.through ? 'No write with this request_id is on record here: it was never sent from this connection, or it was sent too long ago for its outcome to be kept. A fresh snapshot shows how the task stands now.' : 'No write with this request_id was sent from this connection.'});
    const waitingOn = () => ({queued: true, request_id: r.request_id, ...(sent.call === 'connect_agent' ? {waiting: 'No owner device has applied it yet: Task&I makes the ticket when it is next open on one of the owner\'s devices, and the ticket lasts 30 minutes from then.'} : sent.needs?.length ? {waiting: WAITING_DEVICE} : keepsTime() ? {} : {waiting: WAITING_OWNER})});
    const original = Object.entries(readRing(path).retried).find(([, id]) => id === r.request_id)?.[0], resent = original !== undefined;
    const stale = value => typeof value.error === 'string' && needsOf(sent.call, sent.request).some(n => !Array.isArray(value.knows) || !value.knows.includes(n));
    const answers = new Set([eid, ...await Promise.all([r.request_id, ...resent ? [original] : []].map(id => xchgEid(gk, reappliedId(id))))]);
    let value, by;
    for (const answer of envelopes.filter(e => answers.has(e.envelope.h.eid) && e.envelope.h.dev !== c.device)) {
      const opened = (await openGrantEnvelope(answer.envelope, c, gk, 'xchg')).value;
      if (!stale(opened)) { value = opened; break; }
      value = null; by = answer.answered_by;
    }
    if (value === undefined) return waitingOn();
    if (value === null) return {queued: true, request_id: resent ? r.request_id : await resend(sent, r.request_id, false), ...olderDevice(by, envelopes, now())};
    const {request_id: _id, journal: _journal, knows: _knows, reapplies: _reapplies, error, result: response, ...detail} = value;
    if (error === 'invalid_request' && !Object.keys(detail).length && (sent.call === 'comment' && sent.request.answers !== undefined || sent.call === 'reply' && sent.request.needs_you !== undefined)) return {queued: true, request_id: await resend(sent, r.request_id), retried: OLDER_RETRY};
    if (error === 'invalid_request' && !Object.keys(detail).length) fail(error, {reason: 'Task&I refused it when it applied it: the task, or the new task\'s parent, may no longer be open, or a decimal priority was sent where the owner does not number priorities.'});
    if (typeof error === 'string') fail(OWNER_ERRORS.includes(error) ? error : 'request_refused', Object.keys(detail).length ? detail : undefined);
    if (!record(response)) fail('request_refused');
    if (sent.call === 'complete' && typeof sent.request.session === 'string') await release(sent.request.task, sent.request.session);
    if (sent.call === 'connect_agent' && typeof response.ticket === 'string') {
      return {...response, command: `curl -fsSo ~/.taskandeye/agent.mjs --create-dirs ${c.origin}/taskandeye-agent.mjs && node ~/.taskandeye/agent.mjs connect ${response.name} ${c.origin} ${response.ticket}`,
        run: `In the new agent's project folder, before ${iso(response.expires_at)}: Task&I connects it without the owner's tap while your permissions still allow it, else asks the owner.`};
    }
    return response;
  }

  function expiring() {
    const t = now(), held = Object.entries(readRing(path).rings);
    const due = held.filter(([, e]) => !e.claim && e.until > t && e.until - t <= WARN_MS && !e.warned), gone = held.filter(([, e]) => e.until <= t);
    if (due.length || gone.length) updateRing(x => { for (const [task] of gone) delete x.rings[task]; for (const [task] of due) if (x.rings[task]) x.rings[task].warned = true; });
    return due.map(([task, e]) => ({
      task, title: e.title,
      renew: `working ${JSON.stringify({task, session: e.s})}`,
      end: `working ${JSON.stringify({task, session: e.s, done: true})}`,
    }));
  }

  async function claim(tasks, r, live) {
    const session = r.session ?? ring.session ?? ring.claimSession ?? randomUUID(), taken = [], busy = [];
    if (ring.claimSession === null && r.session === undefined && ring.session === null) updateRing(x => { x.claimSession = session; });
    const titles = new Map(), t = now();
    for (const task of tasks) {
      const until = t + (live.has(task) ? CLAIM_LIVE_MS : CLAIM_MS);
      if ((await api.lease(c.ws, await leaseBody(task, session, until))).held) { busy.push(task); continue; }
      taken.push(task);
      titles.set(task, until);
    }
    if (taken.length) updateRing(x => { for (const task of taken) if (!x.rings[task]) x.rings[task] = {s: session, at: t, until: titles.get(task), title: '', claim: true}; });
    const holders = busy.length ? new Map((await api.leases(c.ws)).map(l => [l.lk, l.dev])) : new Map(), elsewhere = [];
    for (const task of busy) if (holders.get(await leaseKey(lk, task)) !== c.device) elsewhere.push(task);
    return {taken, elsewhere, session};
  }

  const idsOf = a => [a.id, ...a.also ?? []];
  const backlogKey = (p, held, t) => awaitingOf(p).filter(a => !(held.rings[a.task]?.until > t)).flatMap(idsOf).join();

  async function backlog(r) {
    let p, header;
    reread();
    try {
      ({header, value: p} = await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj'));
      learn(checkProjection(p));
    } catch (error) {
      if (error.code === 'grant_revoked') throw error;
      return null;
    }
    const held = readRing(path), t = now();
    let mine = awaitingOf(p).filter(a => !(held.rings[a.task]?.until > t));
    const brief = briefNews(p), statusAsks = statusNews(p), news = {...brief ? {brief} : {}, ...statusAsks.length ? {status_requests: statusAsks} : {}, ...handoverNews(p, r.session)};
    const only = Object.keys(news).length ? {changed: true, projection_ver: header.ver, ...news} : null;
    if (!mine.length) return only;
    const key = backlogKey(p, held, t);
    if (held.told?.key === key && t - held.told.at < 60_000) return only;
    const open = new Set(p.tasks.filter(x => !x.completedAt && !x.archivedAt).map(x => x.id)), titles = new Map(p.tasks.map(x => [x.id, x.title]));
    const want = [...new Set(mine.sort((a, b) => (b.live === true) - (a.live === true) || a.at - b.at).map(a => a.task))].filter(x => open.has(x)).slice(0, START_CAP);
    const {taken, elsewhere, session} = await claim(want, r, new Set(mine.filter(a => a.live).map(a => a.task)));
    mine = mine.filter(a => taken.includes(a.task) || elsewhere.includes(a.task) || !open.has(a.task));
    if (!mine.length) return only;
    const given = new Set(mine.flatMap(idsOf)), read = openOf(p).filter(o => given.has(o.id)).map(readKey);
    updateRing(x => { x.told = {key, at: t}; x.ids = [...new Set([...x.ids ?? [], ...read])]; for (const task of taken) if (x.rings[task]?.claim) x.rings[task].title = titles.get(task) ?? ''; });
    return {changed: true, projection_ver: header.ver, ...news, awaiting: mine, ...mine.some(a => a.live) ? {live: true} : {}, ...taken.length ? {session, start_ring: taken.map(task => `working ${JSON.stringify({task, session})}`)} : {}};
  }

  async function wait(r) {
    const keys_ = Object.keys(r).filter(k => k !== 'action');
    if (r.session !== undefined && (typeof r.session !== 'string' || !r.session || r.session.length > 200)) fail('invalid_request', {field: 'session', reason: 'session is the session link you also give to working.'});
    const timeout = r.timeout_s ?? 3600;
    if (keys_.some(k => k !== 'timeout_s' && k !== 'session') || !Number.isSafeInteger(timeout) || timeout < 1 || timeout > 86400) fail('invalid_request', {field: 'timeout_s', reason: 'timeout_s is a whole number of seconds from 1 to 86400.'});
    const until = now() + timeout * 1000;
    let ponged = false, stales = 0;
    for (let attempt = 0; ; attempt++) {
      const first = expiring();
      if (first.length) return {changed: false, ring_expiring: first};
      if (attempt === 0) {
        const waiting = await backlog(r);
        if (waiting) return waiting;
      }
      const outcome = await new Promise((resolve, reject) => {
        let close = () => {}, finished = false, heard = 0, beat, deadline, watch;
        const timer = setTimeout(() => done({changed: false}), Math.max(0, until - now()));
        const stop = () => { clearTimeout(timer); clearInterval(beat); clearTimeout(deadline); clearInterval(watch); };
        function done(value) { if (finished) return; finished = true; stop(); close(); resolve(value); }
        watch = setInterval(() => { const due = expiring(); if (due.length) done({expiring: due}); }, Math.min(15_000, every));
        const connect = async token => {
          const opened = now();
          const socket = await service.live(token, c.ws, {
            listen: listener, gid: c.gid,
            onState: state => { if (state.proj > seen.proj || state.xchg > seen.xchg) done({changed: true, ...state}); },
            onHeard: text => { heard++; if (text === 'pong') ponged = true; },
            onClose: code => { stop(); resolve(code === 1008 ? {revoked: true} : {closed: true}); },
          });
          const pulse = () => {
            const before = heard;
            socket.ping();
            deadline = setTimeout(() => { if (heard === before && (ponged || now() - opened >= quiet)) done({stale: true}); }, within);
          };
          pulse();
          beat = setInterval(pulse, every);
          return socket;
        };
        authed(connect).then(socket => { close = socket.close; if (finished) socket.close(); }, error => { stop(); if (error.code === 'rate_limited') resolve({limited: error.retryAfter ?? 60}); else reject(error); });
      });
      if (outcome.expiring) return {changed: false, ring_expiring: outcome.expiring};
      if (outcome.revoked) fail('grant_revoked');
      if (outcome.changed) {
        const moved = outcome.proj > seen.proj;
        see(outcome.proj, outcome.xchg);
        const woke = {changed: true, projection_ver: outcome.proj, exchange_head: outcome.xchg};
        if (moved) {
          const {p, fresh, brief} = await projection(), statusAsks = statusNews(p), given = handoverNews(p, r.session), open = new Set(p.tasks.filter(t => !t.completedAt && !t.archivedAt).map(t => t.id));
          const ordered = fresh.sort((x, y) => (y.live === true) - (x.live === true) || x.createdAt - y.createdAt), titles = new Map(p.tasks.map(x => [x.id, x.title]));
          const want = [...new Set(ordered.map(m => m.taskId))].filter(t => open.has(t)).slice(0, START_CAP);
          const {taken, elsewhere, session} = want.length ? await claim(want, r, new Set(ordered.filter(m => m.live).map(m => m.taskId))) : {taken: [], elsewhere: [], session: null};
          if (taken.length) updateRing(x => { for (const task of taken) if (x.rings[task]?.claim) x.rings[task].title = titles.get(task) ?? ''; });
          if (elsewhere.length) updateRing(x => { x.told = {key: backlogKey(p, x, now()), at: now()}; });
          const mine = ordered.filter(m => taken.includes(m.taskId) || elsewhere.includes(m.taskId) || !open.has(m.taskId));
          if (want.length && !mine.length && !brief && !statusAsks.length && !Object.keys(given).length && !p.review?.actions?.some(x => x.state === 'refused' && x.at > now() - 600_000)) { stales = 0; continue; }
          if (mine.length) { const ids = new Set(mine.map(m => m.id)); woke.awaiting = awaitingOf(p).filter(x => idsOf(x).some(id => ids.has(id))).sort((x, y) => (y.live === true) - (x.live === true) || x.at - y.at); }
          if (brief) woke.brief = brief;
          if (statusAsks.length) woke.status_requests = statusAsks;
          Object.assign(woke, given);
          if (mine.some(m => m.live)) woke.live = true;
          if (taken.length) { woke.session = session; woke.start_ring = taken.map(task => `working ${JSON.stringify({task, session})}`); }
          const refused = (p.review?.actions ?? []).filter(x => x.state === 'refused' && x.at > now() - 600_000).map(({action_id, kind, task, reason}) => ({id: action_id, kind, task, reason}));
          if (refused.length) woke.refused = refused;
        }
        return woke;
      }
      if (outcome.limited) {
        if (now() + outcome.limited * 1000 >= until) return {changed: false};
        await new Promise(resolve => setTimeout(resolve, outcome.limited * 1000 * (1 + Math.random() / 2)));
        continue;
      }
      if (outcome.stale) {
        if (now() >= until || attempt >= 24) return {changed: false};
        const pause = stales++ === 0 ? 0 : Math.min(backoff * 2 ** (stales - 2), 12 * backoff) * (1 + Math.random() / 2);
        if (pause > 0) await new Promise(resolve => setTimeout(resolve, Math.min(pause, Math.max(0, until - now()))));
        continue;
      }
      if (!outcome.closed || now() >= until || attempt >= 24) return {changed: false};
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }

  return {
    origin: c.origin,
    fingerprint: async () => learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value)).fingerprint,
    async call(r) {
      if (!record(r) || typeof r.action !== 'string') fail('invalid_request', {reason: 'The call must be a JSON object naming its action.'});
      if (persona !== null && r.agent !== undefined && r.agent !== persona) {
        fail('invalid_request', {field: 'agent', reason: `This connection is ${persona === TIME_PERSONA ? 'Time&I' : PERSONAS[persona]}'s: leave "agent" out, or send "${persona}".`});
      }
      if (r.action === 'check_in' && persona === null && granted === null) learn(checkProjection((await openGrantEnvelope(await api.projection(c.ws, c.gid), c, gk, 'proj')).value));
      if (keepsTime()) return timeCall(r);
      await readModel(r);
      if (persona !== null && r.action === 'next_task' && r.agent === undefined) r = {...r, agent: persona};
      if (r.action === 'wait') return wait(r);
      try {
        if (READS.includes(r.action)) return await read(r).catch(explained(r));
        if (r.action === 'answer_deny') return await answerDeny(r).catch(explained(r));
        if (WRITES.includes(r.action)) return await write(r).catch(explained(r));
        if (r.action === 'result') return await result(r);
        refuse(r);
      } finally { await renewRings().catch(() => {}); }
    },
  };
}
