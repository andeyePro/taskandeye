import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {guide} from './guide.mjs';

const PROTOCOL = '2025-06-18';
const str = (description, extra = {}) => ({type: 'string', description, ...extra});
const int = (description, extra = {}) => ({type: 'integer', description, ...extra});
const time = description => ({type: ['integer', 'null'], description: `${description} In milliseconds since 1970, or null to clear.`});
const shape = (properties, required = []) => ({type: 'object', properties, required, additionalProperties: false});
const task = str('The id of the task.');
const priority = str('now, next or later, or a decimal such as "2.5" where the owner numbers priorities.');
const REQUEST_ID = {request_id: str('A UUID for this write. Leave it out the first time (the answer returns the one used); to retry a write you are unsure was sent, send the same call again with that request_id.')};
const SESSION = {session: str('Your session id. Left out, this server uses one for its whole run.')};
const WRITE = {...REQUEST_ID, ...SESSION};
const ASKED = {asked_in: str('The id of the owner\'s message asking you for this change, on this task and under 7 days old: it stands in for a grant, for a reversible change.')};
const NO_FIELDS = shape({});
const tags = description => ({type: 'array', items: {type: 'string'}, description: `${description} Never "agent:…".`});
const ids = description => ({type: 'array', items: {type: 'string'}, description: `${description} Task ids.`});

const NEEDS_YOU = {type: 'boolean', description: 'true only when the owner must decide, do or check something: Next then takes him to it until he answers. false for a plain answer to his question, which he still reads. Never post that you are working on something.'};

const TOOLS = {
  taskandi_snapshot: ['Read the owner\'s Task&I tasks, messages and replies that you may see, with the fingerprint of that copy and review.authority, which says what the owner lets you do without asking. A message "to" says who it is for: owner, agent:<persona>, or agent:<persona>#<grant id> for one connection, yours being the snapshot\'s "connection". Read this first.', NO_FIELDS, 'snapshot'],
  taskandi_next_task: ['Get your next task, leased to you for 90 minutes (any call naming it renews the lease). While the owner has a focus, the task in it with the longest chain of work left comes first.', shape({agent: str('claude or codex; the connection\'s own by default.', {enum: ['claude', 'codex']}), ...SESSION, task: str('A particular task to take.')}), 'next_task'],
  taskandi_working: ['Tell the owner you are acting on a task (usually their message to you): they see "working" and Next leaves it out. Call it when you start (taskandi_wait gives the call). It lasts until you answer, for as long as your connection is listening or calling in (at most 8 hours); if it stops being so, the owner sees you stopped listening. There is nothing to renew. End it with a taskandi_reply that answers a message, or with done true when nothing needs saying (no post). A status post does not end it.', shape({task, ...SESSION, eta_minutes: int('Optional estimate, 1 to 240 minutes. It never ends the ring; without one Task&I asks you for one in the background after a while (status_requests in taskandi_wait), and again if it passes.', {minimum: 1, maximum: 240}), done: {const: true, description: 'true ends it at once with no post.'}}, ['task']), 'working'],
  taskandi_reply: ['Post a reply in a task\'s conversation. A reply is applied however much has changed since; it is refused only if the task or the message it answers is gone. Returns the reply id and request_id; retry with the same id. Confirm an important one with taskandi_call receipt {id}: on state "refused", read the reason, take a fresh snapshot and send it again. Name the owner messages it answers in answers; a post that answers none (answers []) is a status post and closes nothing. Left out, it answers the open messages on that task you have read. A message that needs no answer is closed with taskandi_call no_reply, not a reply.',
    shape({needs_you: NEEDS_YOU, answers: {type: 'array', items: {type: 'string'}, description: 'The ids of the owner messages this reply answers, and only those are closed; [] for a status post that answers none.'}, denies: {const: true, description: 'Only to answer a message that starts with Deny, when it is wrong: the text says what is wrong. If it is right, call taskandi_answer_deny instead.'}, taskId: str('The task whose conversation to reply in.'), text: str('The reply, at most 8000 characters.'), replyTo: {type: ['string', 'null'], description: 'The id of the message replied to, or null.'}, id: str('Reply id; leave out the first time, send the returned one to retry.'), model: str('Your model name, for the record. Defaults to the connection\'s persona.'), ...SESSION}, ['taskId', 'text']), 'reply'],
  taskandi_comment: ['Record a comment on a task. answers names the owner messages it answers, as for taskandi_reply.', shape({task, text: str('The comment.'), needs_you: NEEDS_YOU, answers: {type: 'array', items: {type: 'string'}, description: 'The ids of the owner messages it answers; [] for one that answers none.'}, denies: {const: true, description: 'Only to answer a message that starts with Deny, when it is wrong; as for taskandi_reply.'}, ...WRITE}, ['task', 'text']), 'comment'],
  taskandi_create_task: ['Create a task. assign "agent" keeps it yours; "owner" hands it to them. Priority is now, next or later (later by default).', shape({title: str('A few plain words saying the action, at most 60 characters, with no branch or project name as a prefix.'), estimate_minutes: int('Estimate in minutes, 1 or more.', {minimum: 1}), assign: str('owner or agent.', {enum: ['owner', 'agent']}), parent: str('The deepest branch the task fits under, by id; needed unless the connection is limited to one branch. If none fits, ask the owner in a message.'), next_action: str('The next action.'), notes: str('Notes.'), priority, due: time('Due.'), hardDeadline: time('Hard deadline.'), holdUntil: time('Start: set aside until then. Needed when the words name a later day to do it on; null if it can be done now.'), body: int('Your guess at how much body energy it takes, a whole number, 0 or more; 0 or left out is not rated.', {minimum: 0}), mind: int('Your guess at how much mind energy it takes, a whole number, 0 or more.', {minimum: 0}), ...WRITE}, ['title', 'estimate_minutes', 'assign']), 'create_task'],
  taskandi_update_task: ['Change a task: title, next_action, notes, estimate_minutes, body and mind energy, tags and needs, and with the matching grant priority, due, hardDeadline, holdUntil (the start), softTarget and nextReviewAt. At least one is needed.', shape({task, title: str('New title.'), next_action: str('New next action.'), notes: str('New notes.'), estimate_minutes: int('New estimate in minutes.', {minimum: 1}), body: int('Body energy it takes, a whole number, 0 or more; 0 takes the rating away.', {minimum: 0}), mind: int('Mind energy it takes, a whole number, 0 or more; 0 takes the rating away.', {minimum: 0}), priority, due: time('Due.'), hardDeadline: time('Hard deadline.'), holdUntil: time('Start: set aside until then. Needed when the words name a later day to do it on; null if it can be done now.'), softTarget: time('Target.'), nextReviewAt: time('Review on.'),
    add_tags: tags('Tags to add; one device need such as "on:mac" replaces the task\'s own.'), remove_tags: tags('Tags to take off.'), add_needs: ids('Tasks that block this one, to be done first (Blocked by task).'), remove_needs: ids('Tasks that no longer block it.'), add_places: {type: 'array', items: {type: 'string'}, description: 'Places it can be done at, by name or id from the snapshot\'s places.'}, remove_places: {type: 'array', items: {type: 'string'}, description: 'Places to untie it from.'}, ...ASKED, ...WRITE}, ['task']), 'update_task'],
  taskandi_complete: ['Say you have done a task, with a summary. The owner closes it when they agree; a task you added and still hold closes at once.', shape({task, summary: str('What was done.'), ...ASKED, ...WRITE}, ['task', 'summary']), 'complete'],
  taskandi_ask: ['Ask the owner a question about a task, with the default you will assume if they do not answer. Read the answer later with taskandi_call list_asks or ask_status.', shape({task, question: str('The question.'), default: str('What you will assume if unanswered.'), order: int('Order among your questions, 0 or more.', {minimum: 0}), estimate_minutes: int('Minutes the work is estimated at.', {minimum: 1}), remaining_minutes: int('Minutes left to do.', {minimum: 1}), reversible: {type: 'boolean', description: 'Whether the default can be undone.'}, options: {type: 'array', items: {type: 'string'}, description: 'Answers to offer.'}, blocking: {type: 'boolean', description: 'Whether you wait for the answer.'}, in_reply_to: str('A message id.'), ...WRITE}, ['task', 'question', 'default', 'order', 'estimate_minutes', 'remaining_minutes', 'reversible']), 'ask'],
  taskandi_result: ['The outcome of a write you sent: its result, or {"queued":true} until Task&I has applied it (it applies writes only while open on one of the owner\'s devices). Say a change has landed only after this returns it.', shape({request_id: str('The request_id the write answered with.')}, ['request_id']), 'result'],
  taskandi_wait: ['Wait for the owner instead of polling: returns {"changed":true} as soon as Task&I publishes something new for you or answers a write, or {"changed":false} after timeout_s. When it returns a message for you it has taken the hold on that task for your session, and gives "brief" ({text, until}) once when the owner has a new brief for every agent: follow it until its end, then start nothing new until asked; "awaiting" (live messages first: "live":true means the owner is watching and wants a fast first useful answer) and "start_ring", the taskandi_working calls to make before anything else; "handovers", tasks the owner has just given you by assigning them, with their notes and open steps: do what they say and answer on the task with taskandi_comment ("notes_changed" is him telling you he has changed its notes; "handovers_withdrawn" are ones he took back, so stop); and "status_requests", Task&I (not the owner) asking about an owner message you have not answered. Ignoring one is not allowed: answer each with exactly one of taskandi_reply with replyTo that message, taskandi_call answered {message, where} (answered elsewhere), or taskandi_call status with eta_minutes; never a post about the ask. Then read taskandi_snapshot or taskandi_result.', shape({timeout_s: int('Seconds to wait, 1 to 86400. Default 600.', {minimum: 1, maximum: 86400}), ...SESSION}), 'wait'],
  taskandi_help: ['The guide to every Task&I call and its fields, as text. Use it before taskandi_call.', NO_FIELDS, null],
  taskandi_answer_deny: ['Answer an owner message marked Deny if wrong ("deny":true). He stated what he believes and wants no words back if it is right. Check it, then say which.', shape({message: str('The id of his message.'), wrong: {type: 'boolean', description: 'false: it is right, there is nothing to deny; he sees a tick and nothing is posted. true: it is wrong; why is posted to him.'}, why: str('One line: what you checked (at most 200 characters), or what is wrong.'), ...WRITE}, ['message', 'wrong', 'why']), 'answer_deny'],
  taskandi_call: ['Any other Task&I call: capabilities, list_asks, ask_status, receipt, image, template_suggestions, record_usage, record_time, assign, move, move_messages, release, cluster, fill_template, review, reopen, abandon, close_branch, archive, restore, withdraw, thread_done, not_denied, no_reply, status, answered, delete_task, delegate, add_place, rename_place, remove_place, connect_agent (fields in taskandi_help). Send {action, ...fields}.', {type: 'object', properties: {action: str('The call.', {enum: ['capabilities', 'list_asks', 'ask_status', 'receipt', 'image', 'template_suggestions', 'record_usage', 'record_time', 'assign', 'move', 'move_messages', 'release', 'cluster', 'fill_template', 'review', 'reopen', 'abandon', 'close_branch', 'archive', 'restore', 'withdraw', 'thread_done', 'not_denied', 'no_reply', 'status', 'answered', 'delete_task', 'delegate', 'add_place', 'rename_place', 'remove_place', 'connect_agent']})}, required: ['action'], additionalProperties: true}, 'call'],
};
const WRITES = ['comment', 'create_task', 'update_task', 'complete', 'ask', 'assign', 'move', 'move_messages', 'release', 'cluster', 'fill_template', 'record_usage', 'record_time', 'review', 'answer_deny', 'not_denied', 'no_reply', 'status', 'answered'];
const SESSIONED = ['next_task', 'working', 'wait', 'comment', 'complete', 'ask', 'create_task', 'update_task', 'release', 'status', 'answered'];

const text = (value, isError = false) => ({content: [{type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value)}], ...(isError ? {isError: true} : {})});

export async function serveMCP({input, output, open, errorBody, run, persona = null, unconnected = null, longestWait = null}) {
  const session = randomUUID(), pending = new Set();
  const send = message => { output.write(JSON.stringify({jsonrpc: '2.0', ...message}) + '\n'); };

  async function callTool(name, args) {
    const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
    if (!tool) return null;
    if (name === 'taskandi_help') return text(guide(run, (await open().catch(() => null))?.origin));
    if (args === null || typeof args !== 'object' || Array.isArray(args)) args = {};
    let agent;
    try { agent = await open(); } catch (error) {
      if (error?.code === 'no_connection') return text(unconnected?.() ?? `Task&I is not connected on this computer. In Task&I, copy the agent ticket, then run in a terminal: ${run} connect ${persona ?? 'claude'} <origin> <ticket>. Then call this tool again.`, true);
      return text(errorBody(error), true);
    }
    try {
      if (tool[2] === 'reply') {
        const fingerprint = await agent.fingerprint(), id = args.id ?? randomUUID();
        const answer = await agent.call({action: 'reply', id, taskId: args.taskId, replyTo: args.replyTo ?? null, session: args.session ?? session, expected: fingerprint, text: args.text, model: args.model ?? persona ?? 'claude', ...args.answers === undefined ? {} : {answers: args.answers}, ...args.denies === undefined ? {} : {denies: args.denies}, ...args.needs_you === undefined ? {} : {needs_you: args.needs_you}});
        return text({...answer, id});
      }
      const request = tool[2] === 'call' ? {...args} : {action: tool[2], ...args};
      if (request.action === 'wait') { request.timeout_s ??= 600; if (longestWait !== null) request.timeout_s = Math.min(request.timeout_s, longestWait); }
      if (SESSIONED.includes(request.action)) request.session ??= session;
      if (WRITES.includes(request.action)) request.request_id ??= randomUUID();
      return text(await agent.call(request));
    } catch (error) {
      return text(errorBody(error), true);
    }
  }

  async function handle({id, method, params}) {
    if (id === undefined) return;
    if (typeof method !== 'string') return send({id, error: {code: -32600, message: 'Invalid request'}});
    if (method === 'initialize') return send({id, result: {protocolVersion: PROTOCOL, capabilities: {tools: {}}, serverInfo: {name: 'taskandi', version: '1'}, instructions: 'Task&I tasks, end-to-end encrypted on this computer. Start with taskandi_snapshot; taskandi_help lists every call and the rules for writing to the owner: link each task you mention, reply only when they must act, never post status.'}});
    if (method === 'ping') return send({id, result: {}});
    if (method === 'tools/list') return send({id, result: {tools: Object.entries(TOOLS).map(([name, [description, inputSchema]]) => ({name, description, inputSchema}))}});
    if (method === 'tools/call') {
      const result = await callTool(params?.name, params?.arguments);
      return result ? send({id, result}) : send({id, error: {code: -32602, message: `Unknown tool: ${String(params?.name).slice(0, 100)}`}});
    }
    send({id, error: {code: -32601, message: 'Method not found'}});
  }

  const lines = createInterface({input, crlfDelay: Infinity});
  lines.on('line', line => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { return send({id: null, error: {code: -32700, message: 'Parse error'}}); }
    if (message === null || typeof message !== 'object' || Array.isArray(message)) return send({id: null, error: {code: -32600, message: 'Invalid request'}});
    const work = handle(message).catch(() => send({id: message.id ?? null, error: {code: -32603, message: 'Internal error'}})).finally(() => pending.delete(work));
    pending.add(work);
  });
  await new Promise(done => lines.once('close', done));
  await Promise.all(pending);
}
