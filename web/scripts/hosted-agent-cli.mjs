#!/usr/bin/env node
import {spawn} from 'node:child_process';
import {appendFileSync, existsSync, readdirSync, realpathSync, unlinkSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TIME_PERSONA, openAgent} from './hosted-agent/agent.mjs';
import {LOOK_SECONDS, curlFetch, look, lookingSocket} from './hosted-agent/cloud.mjs';
import {checkOrigin, connectTicket, forgetGrant, readConnection, readRing, readTicket, startPairing} from './hosted-agent/connection.mjs';
import {ignoreAll, privateFolder, readPrivateJSON} from './hosted-agent/files.mjs';
import {guide, timeGuide} from './hosted-agent/guide.mjs';
import {listen} from './hosted-agent/listen.mjs';
import {runPermission} from './hosted-agent/permission.mjs';
import {serveMCP} from './hosted-agent/mcp.mjs';
import {createService, fail} from './hosted-agent/service.mjs';

const CODES = ['usage', 'not_connected', 'unreachable', 'service_down', 'unsafe_path', 'invalid_connection', 'connection_exists', 'pairing_pending', 'pairing_expired', 'pairing_refused', 'ticket_used', 'projection_unavailable', 'grant_revoked', 'payment_required',
  'binding_changed', 'request_refused', 'rate_limited', 'response_limit', 'invalid_request', 'wrong_scope', 'not_assigned', 'not_authorised', 'not_found', 'stale_context',
  'receipt_collision', 'unknown_ask', 'image_unavailable', 'lease_held', 'open_children', 'wrong_thread', 'owner_outdated', 'time_off'];
const PERSONAS = ['claude', 'codex'];
const CONNECTS = [...PERSONAS, TIME_PERSONA];
export const errorLine = error => {
  const code = CODES.includes(error?.code) ? error.code : 'hosted_agent_failed';
  return {error: code, ...(error?.detail !== undefined && code !== 'hosted_agent_failed' ? {detail: error.detail} : {}), ...(code === 'rate_limited' && error.retryAfter !== undefined ? {retry_after: error.retryAfter} : {})};
};
const PROJECTION_WAIT = 30_000;

function options(args, allowed) {
  const positional = [], named = {};
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--') || /^[\w-]{43}$/.test(args[i])) { positional.push(args[i]); continue; }
    if (!allowed.includes(args[i]) || args[i] in named || i + 1 >= args.length) fail('usage');
    named[args[i]] = args[++i];
  }
  if (named['--as'] !== undefined && (!CONNECTS.includes(named['--as']) || named['--connection'] !== undefined)) fail('usage');
  return {positional, named};
}

function projectRoot(cwd) {
  for (let dir = cwd; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dir === dirname(dir)) return null;
  }
}

function connectionPath(named, home, cwd) {
  if (named['--connection'] !== undefined) return named['--connection'];
  const folders = [];
  for (let dir = cwd; ; dir = dirname(dir)) {
    folders.push(join(dir, '.taskandeye'));
    if (dir === dirname(dir)) break;
  }
  folders.push(join(home, '.taskandeye'));
  for (const folder of folders) {
    if (named['--as'] !== undefined) {
      if (existsSync(join(folder, `${named['--as']}.json`))) return join(folder, `${named['--as']}.json`);
      continue;
    }
    let present = [];
    try { present = readdirSync(folder).filter(name => PERSONAS.some(p => name === `${p}.json`)); } catch (error) { if (!['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) throw error; }
    if (present.length > 1) fail('usage', {reason: `${folder} holds both claude.json and codex.json: choose one with --as claude or --as codex.`});
    if (present.length === 1) return join(folder, present[0]);
  }
  const as = named['--as'];
  fail('not_connected', {was: 'usage', reason: `Task&I is not connected on this computer${as ? ` as ${as}` : ''}: in Task&I, copy the agent ticket, then run connect ${as ?? '<claude|codex>'} <origin> <ticket> (help says more).`});
}

const personaOf = path => CONNECTS.find(p => basename(path) === `${p}.json`) ?? null;

const NEXT = {claude: 'Run the help command and follow it. Then start "wait --listen" with your Monitor tool and keep it running: start it again whenever it ends. For each message, first show you are working on it, with an ETA, then answer in Task&I.'};

async function connected(path, persona, run, {fetch, socket, now, poll, heartbeat, env, cwd}) {
  const agent = await openAgent(path, {fetch, socket, now, heartbeat, env, cwd}), help = `${run} help`.replace(/ --as (\w+) help$/, ' help --as $1'), next = NEXT[persona] ? {next: NEXT[persona]} : {};
  for (const until = now() + PROJECTION_WAIT; ;) {
    try {
      const {root, tasks} = await agent.call({action: 'snapshot'});
      return {connected: persona, scope: root === null ? 'Whole workspace' : tasks.find(t => t.id === root)?.title ?? root, tasks: tasks.length, help, ...next};
    } catch (error) {
      if (error.code !== 'projection_unavailable') throw error;
      if (now() > until) return {connected: persona, help, ...next};
      await new Promise(done => setTimeout(done, poll));
    }
  }
}

export async function runHostedAgentCLI(args, {fetch, socket, now = Date.now, heartbeat, home = homedir(), cwd = process.cwd(), env = process.env, run = 'node ~/.taskandeye/agent.mjs', poll = 3000, waiting = () => {}, script = '~/.taskandeye/agent.mjs', stdin = process.stdin, permissionEvery = 10_000, stdout = process.stdout, signal, listenFor} = {}) {
  if (args[0] === 'pair') {
    const options = Object.fromEntries([1, 3, 5].map(i => [args[i], args[i + 1]]));
    if (args.length !== 7 || Object.keys(options).sort().join(',') !== '--account,--connection,--origin') fail('usage');
    return startPairing(options['--connection'], {origin: options['--origin'], acct: options['--account'], service: createService({origin: options['--origin'], fetch})});
  }
  if (args[0] === 'connect') {
    const {positional, named} = options(args.slice(1), ['--connection']), [persona, origin, token] = positional;
    if (positional.length !== 3 || !CONNECTS.includes(persona)) fail('usage');
    const ticket = readTicket(token), project = projectRoot(cwd);
    const path = named['--connection'] ?? join(project ?? home, '.taskandeye', `${persona}.json`);
    checkOrigin(origin);
    if (named['--connection'] === undefined) privateFolder(dirname(path));
    if (named['--connection'] === undefined && project !== null) ignoreAll(dirname(path));
    await connectTicket(path, {origin, ticket, service: createService({origin, fetch}), poll, now, waiting});
    return connected(path, persona, persona === TIME_PERSONA ? `${run} --as ${persona}` : run, {fetch, socket, now, poll, heartbeat, env, cwd});
  }
  if (['mcp', 'mcp-config', 'permission', 'wait'].includes(args[0]) && args[args.indexOf('--as') + 1] === TIME_PERSONA) fail('usage', {reason: 'A Time&I connection reads the task list, records time and checks in: help --as timeandi says how.'});
  if (args[0] === 'mcp' || args[0] === 'mcp-config') {
    const {positional, named} = options(args.slice(1), ['--as', '--connection']);
    if (positional.length) fail('usage');
    if (args[0] === 'mcp-config') {
      const rest = Object.entries(named).flat(), server = {command: 'node', args: [script, 'mcp', ...rest]};
      return `Claude Desktop: add this to claude_desktop_config.json, then restart Claude Desktop:\n${JSON.stringify({mcpServers: {taskandi: server}}, null, 2)}\n\nClaude Code, one line:\nclaude mcp add taskandi -- node ${[script, 'mcp', ...rest].join(' ')}\n`;
    }
    const persona = named['--as'] ?? (named['--connection'] !== undefined ? personaOf(named['--connection']) : null);
    let agent = null, agentPath = null;
    const open = async () => {
      let path;
      try { path = connectionPath(named, home, cwd); } catch (error) { if (['usage', 'not_connected'].includes(error.code)) throw Object.assign(new Error('no_connection'), {code: 'no_connection'}); throw error; }
      if (path !== agentPath) { agent = await openAgent(path, {fetch, socket, now, heartbeat, persona: personaOf(path), env, cwd}); agentPath = path; }
      return agent;
    };
    await serveMCP({input: stdin, output: stdout, open, errorBody: errorLine, run, persona});
    return undefined;
  }
  if (args[0] === 'permission') {
    let text = '';
    for await (const chunk of stdin) text += chunk;
    try {
      const {positional, named} = options(args.slice(1), ['--as', '--connection', '--minutes']), minutes = named['--minutes'] === undefined ? 55 : Number(named['--minutes']);
      if (positional.length || !Number.isInteger(minutes) || minutes < 1 || minutes > 58) fail('usage');
      const path = connectionPath(named, home, cwd), agent = await openAgent(path, {fetch, socket, now, heartbeat, persona: personaOf(path), env, cwd});
      return await runPermission(text, {agent, persona: personaOf(path), warn: waiting, rings: () => readRing(path).rings, notified: path.replace(/(\.json)?$/, '.notified.json'), now, sleep: ms => new Promise(done => setTimeout(done, ms)), every: permissionEvery, minutes});
    } catch (error) {
      return {hookSpecificOutput: {hookEventName: 'PermissionRequest', decision: {behavior: 'deny', message: `Task&I could not be reached (${errorLine(error).error}); carry on with other work and keep listening.`}}};
    }
  }
  if (args.includes('--listen')) {
    const {positional, named} = options(args.filter(a => a !== '--listen'), ['--as', '--connection', '--queue', '--hook', '--codex']);
    if (positional.length !== 1 || positional[0] !== 'wait') fail('usage');
    const path = connectionPath(named, home, cwd);
    readConnection(path);
    let started = false;
    const emit = event => {
      const line = JSON.stringify(event) + '\n';
      stdout.write(line);
      try {
        if (named['--queue'] !== undefined) appendFileSync(named['--queue'], line, {mode: 0o600});
        if (named['--hook'] !== undefined) {
          const child = spawn('sh', ['-c', named['--hook']], {stdio: ['pipe', 'ignore', 'ignore']});
          child.on('error', () => {});
          child.stdin.on('error', () => {});
          child.stdin.end(line);
        }
        if (named['--codex'] !== undefined && !['listening', 'not_listening'].includes(event.event)) {
          const undelivered = why => stdout.write(JSON.stringify({event: 'not_delivered', to: named['--codex'], reason: why}) + '\n');
          const child = spawn('codex', ['queue', '--thread', named['--codex'], '--message', `From Task&I's listener: ${line.trim()}`], {stdio: 'ignore', env});
          child.on('error', () => undelivered('codex could not be started: is it installed, and in this Terminal?'));
          child.on('exit', code => { if (code) undelivered('Codex has no such session: is it open, and named with /rename?'); });
        }
      } catch (error) {
        if (!started) throw error;
        stdout.write(JSON.stringify({event: 'queue_failed', error: typeof error?.code === 'string' ? error.code : 'failed'}) + '\n');
      }
      started = true;
    };
    await listen({open: () => openAgent(path, {fetch, socket, now, heartbeat: {every: 20_000, ...heartbeat}, persona: personaOf(path), listener: true, env, cwd}), emit, signal, ...listenFor});
    return undefined;
  }
  if (args[0] === 'disconnect') {
    const {positional, named} = options(args.slice(1), ['--as', '--connection']);
    if (positional.length) fail('usage');
    const path = connectionPath(named, home, cwd);
    readConnection(path);
    unlinkSync(path);
    forgetGrant(path);
    return {disconnected: true};
  }
  if (args[0] === '--connection' && (args.length < 3 || args[2] === '--request')) {
    if (!(args.length === 2 || args.length === 4)) fail('usage');
    const request = args.length === 4 ? readPrivateJSON(args[3], 65536) : {action: 'snapshot'};
    return (await openAgent(args[1], {fetch, socket, now, heartbeat, persona: personaOf(args[1]), env, cwd})).call(request);
  }
  const {positional, named} = options(args, ['--as', '--connection']), [action, fields = '{}'] = positional;
  if (action === 'look') {
    const seconds = positional[1] === undefined ? LOOK_SECONDS : Number(positional[1]), path = connectionPath(named, home, cwd);
    if (positional.length > 2 || !Number.isInteger(seconds) || seconds < 1 || seconds > 600) fail('usage');
    return look(await openAgent(path, {fetch, socket, now, heartbeat, persona: personaOf(path), env, cwd}), seconds, now);
  }
  if (!action || positional.length > 2 || Buffer.byteLength(fields) > 65536) fail('usage');
  if (action === 'help') {
    if (positional.length !== 1) fail('usage');
    if (named['--as'] === TIME_PERSONA) return timeGuide(run);
    let origin;
    try { origin = readConnection(connectionPath(named, home, cwd)).origin; } catch {}
    return guide(run, origin);
  }
  let request;
  try { request = JSON.parse(fields); } catch { fail('invalid_request', {reason: `The fields are not JSON: send them as one argument in single quotes, '{"task":"…"}', writing any ' inside as '\\''.`}); }
  if (request === null || typeof request !== 'object' || Array.isArray(request)) fail('invalid_request', {reason: 'The fields must be one JSON object.'});
  if ('action' in request) fail('invalid_request', {field: 'action', reason: `The call names the action: leave "action" out of the fields.`});
  const path = connectionPath(named, home, cwd);
  return (await openAgent(path, {fetch, socket, now, heartbeat, persona: personaOf(path), env, cwd})).call({action, ...request});
}

if (process.env.TASKANDI_EXTENSION !== '1' && process.argv[1] && import.meta.url === pathToFileURL(realpathSync(resolve(process.argv[1]))).href) {
  process.removeAllListeners('warning');
  process.on('warning', w => { if (w.name !== 'ExperimentalWarning') process.stderr.write(`${w.name}: ${w.message}\n`); });
  const self = resolve(process.argv[1]), home = homedir();
  const cloud = process.env.TASKANDI_CLOUD === '1', run = cloud ? 'taskandi' : `node ${self.startsWith(home + '/') ? '~' + self.slice(home.length) : self}`;
  try {
    const out = await runHostedAgentCLI(process.argv.slice(2), {...cloud ? {fetch: curlFetch, socket: lookingSocket(curlFetch)} : {}, run, script: self, waiting: line => process.stderr.write(line + '\n')});
    if (out !== undefined) process.stdout.write(typeof out === 'string' ? out : JSON.stringify(out) + '\n');
  } catch (error) {
    process.stderr.write(JSON.stringify(errorLine(error)) + '\n');
    process.exitCode = 1;
  }
}
