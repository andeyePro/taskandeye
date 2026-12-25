import {createHash, randomUUID} from 'node:crypto';
import {readPrivateJSON, writePrivateJSON} from './files.mjs';

const NOTICE_MS = 600_000, NOTIFICATIONS = ['permission_prompt', 'elicitation_url_dialog'], HEADLINE = 60;
const ALLOWED = /^\s*(allow|allowed|yes|y|ok|okay|approve|approved|go ahead|proceed)\b/i, REFUSED = /\b(not|no|never|don'?t|deny|denied)\b/i;

const clip = (value, n = 300) => {
  const text = (typeof value === 'string' ? value : JSON.stringify(value) ?? '').replace(/\s+/g, ' ').trim();
  return text.length > n ? text.slice(0, n - 1) + '…' : text;
};
const code = value => '`' + clip(value, 120).replaceAll('`', "'") + '`';
const words = text => typeof text === 'string' && text.trim() ? clip(text.charAt(0).toLowerCase() + text.slice(1)).replace(/\.$/, '') : '';
const host = url => { try { return new URL(url).host; } catch { return ''; } };
const base = path => typeof path === 'string' ? path.split(/[\\/]/).filter(Boolean).pop() ?? '' : '';

export function wants({tool_name: tool = 'a tool', tool_input: input = {}, mcp_server: server} = {}) {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool), said = words(input?.description), file = input?.file_path ?? input?.notebook_path;
  const keys = input !== null && typeof input === 'object' ? Object.keys(input).filter(k => k !== 'description').length : 0;
  let what, detail;
  if (tool === 'Bash') [what, detail] = [said || 'run a command', input?.command];
  else if (tool === 'WebFetch') [what, detail] = [said || (host(input?.url) ? `open ${host(input.url)}` : 'open a web page'), input?.url];
  else if (tool === 'WebSearch') [what, detail] = [said || 'search the web', input?.query];
  else if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool)) [what, detail] = [said || (base(file) ? `change ${base(file)}` : 'change a file'), file];
  else if (tool === 'Read') [what, detail] = [said || (base(file) ? `read ${base(file)}` : 'read a file'), file];
  else if (mcp !== null || server !== undefined) [what, detail] = [said || `use ${(mcp?.[2] ?? tool).replaceAll('_', ' ')} from ${server ?? mcp[1]}`, keys ? input : undefined];
  else [what, detail] = [said || `use ${tool}`, keys ? input : undefined];
  const headline = clip(`Let Claude ${what}`, HEADLINE);
  return detail === undefined || detail === '' ? headline : `${headline}\n${code(detail)}`;
}

export function pickTask({rings, awaiting = [], tasks = [], messages = [], replies = [], persona = null}, now) {
  const held = Object.entries(rings).filter(([, r]) => !r.claim && r.until > now).sort(([, a], [, b]) => b.at - a.at)[0];
  if (held) return held[0];
  const newest = [...awaiting].sort((a, b) => b.at - a.at)[0];
  if (newest) return newest.task;
  const names = persona === null ? ['Claude', 'Codex'] : [persona.charAt(0).toUpperCase() + persona.slice(1)];
  const mine = a => typeof a === 'string' && (persona === null ? a.startsWith('agent:') : a === `agent:${persona}`) || names.includes(a);
  const live = new Set(tasks.map(t => t.id));
  return [...messages, ...replies].filter(m => mine(m.author) && m.withdrawnAt === undefined && live.has(m.taskId)).sort((a, b) => b.createdAt - a.createdAt)[0]?.taskId;
}
const taskOf = (read, rings, persona, now) => pickTask({rings, awaiting: read.awaiting, tasks: read.tasks, messages: read.messages, replies: read.replies, persona}, now);

const allow = {hookSpecificOutput: {hookEventName: 'PermissionRequest', decision: {behavior: 'allow'}}};
const deny = message => ({hookSpecificOutput: {hookEventName: 'PermissionRequest', decision: {behavior: 'deny', message}}});
const carryOn = 'carry on with other work and keep listening';

const decide = answer => ALLOWED.test(answer ?? '') && !REFUSED.test(answer ?? '') ? allow : deny(`The owner answered in Task&I: "${clip(answer ?? '', 300)}", so this is not allowed; ${carryOn}.`);

async function request(hook, {agent, rings, now, sleep, every, minutes, persona = null, warn = () => {}}) {
  const task = taskOf(await agent.call({action: 'snapshot'}), rings(), persona, now());
  if (task === undefined) { warn('Task&I: no task this agent is working on to ask on, so Claude Code asks in its terminal.'); return {}; }
  const deadline = now() + minutes * 60_000, id = randomUUID();
  await agent.call({action: 'ask', task, question: wants(hook), default: 'Deny', options: ['Allow', 'Deny'], thread: true, order: 0, estimate_minutes: 1, remaining_minutes: 1, reversible: false, request_id: id});
  let asked, failure;
  while (now() < deadline) {
    try {
      if (asked === undefined) {
        const result = await agent.call({action: 'result', request_id: id});
        if (result.error !== undefined) return deny(`Task&I refused the question (${result.reason ?? result.error}); ${carryOn}.`);
        if (!result.queued) asked = result.ask_id;
      }
      if (asked !== undefined) {
        const answered = (await agent.call({action: 'list_asks', task})).asks.find(a => a.ask_id === asked && a.answered_at != null);
        if (answered) return decide(answered.answer);
      }
    } catch (error) {
      if (error?.code === 'grant_revoked') throw error;
      failure = error.code ?? error.message;
    }
    await sleep(every);
  }
  return deny(`No answer in Task&I within ${minutes} minutes${failure === undefined ? '' : ` (last error: ${failure})`}; ${carryOn}.`);
}

async function notice(hook, {agent, rings, now, notified, persona = null}) {
  if (!NOTIFICATIONS.includes(hook.notification_type) || typeof hook.message !== 'string') return {};
  const key = createHash('sha256').update(hook.message).digest('hex').slice(0, 16), t = now();
  let seen;
  try { seen = readPrivateJSON(notified, 4096); } catch (error) { if (error.code !== 'ENOENT') throw error; seen = {}; }
  const task = taskOf(await agent.call({action: 'snapshot'}), rings(), persona, t);
  const fresh = Object.fromEntries(Object.entries(seen).filter(([, at]) => t - at < NOTICE_MS));
  if (fresh[key] !== undefined || task === undefined) return {};
  await agent.call({action: 'comment', task, text: `Claude Code is waiting for an answer in its own terminal, which Task&I cannot answer for it: “${clip(hook.message)}”. Open that terminal to reply.`, request_id: randomUUID()});
  writePrivateJSON(notified, {...fresh, [key]: t});
  return {};
}

export async function runPermission(text, deps) {
  let hook;
  try { hook = JSON.parse(text); } catch { return deny(`The permission hook got no JSON from Claude Code; ${carryOn}.`); }
  try {
    if (hook?.hook_event_name === 'PermissionRequest') return await request(hook, deps);
    if (hook?.hook_event_name === 'Notification') return await notice(hook, deps).catch(() => ({}));
    return {};
  } catch (error) {
    return deny(`Task&I could not be asked (${error?.code ?? error?.message ?? 'failed'}); ${carryOn}.`);
  }
}
