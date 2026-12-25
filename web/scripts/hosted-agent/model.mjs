import {closeSync, existsSync, fstatSync, openSync, readSync, readdirSync, statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {topOf} from '../../dist/agent-model.mjs';

const TAIL = 256 * 1024, WHOLE = 16 * 1024 * 1024;
const NAME = /^[\w.[\] -]{1,60}$/;

function transcript(env, cwd) {
  if (env.CLAUDECODE !== '1') return null;
  const projects = join(env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects'), id = env.CLAUDE_CODE_SESSION_ID;
  if (id) return readdirSync(projects).map(p => join(projects, p, `${id}.jsonl`)).find(f => existsSync(f)) ?? null;
  const folder = join(projects, (env.CLAUDE_PROJECT_DIR ?? cwd).replace(/[^A-Za-z0-9]/g, '-'));
  return readdirSync(folder).filter(n => n.endsWith('.jsonl')).map(n => join(folder, n)).map(f => ({f, at: statSync(f).mtimeMs})).sort((a, b) => b.at - a.at)[0]?.f ?? null;
}

function answers(file, bytes) {
  const fd = openSync(file, 'r');
  try {
    const {size} = fstatSync(fd), n = Math.min(size, bytes), data = Buffer.alloc(n);
    readSync(fd, data, 0, n, size - n);
    return data.toString('utf8').split('\n').flatMap(line => {
      if (!line.includes('"assistant"')) return [];
      let x;
      try { x = JSON.parse(line); } catch { return []; }
      const model = x?.message?.model, at = Date.parse(x?.timestamp);
      return x?.type === 'assistant' && x.isSidechain !== true && typeof model === 'string' && model !== '<synthetic>' && NAME.test(model) && !Number.isNaN(at) ? [{model, at}] : [];
    });
  } finally { closeSync(fd); }
}

export function modelNews({kept, given, env, cwd, now}) {
  if (given !== undefined) return typeof given === 'string' && NAME.test(given) && given !== kept?.model ? {model: given, since: now, top: topOf(kept?.top ?? given, given)} : null;
  try {
    const file = transcript(env, cwd);
    if (file === null) return null;
    let all = answers(file, TAIL);
    if (!all.length) all = answers(file, WHOLE);
    const {model} = all.at(-1) ?? {};
    if (model === undefined || model === kept?.model) return null;
    all = answers(file, WHOLE);
    const since = (all[all.findLastIndex(a => a.model !== model) + 1] ?? all.at(-1)).at;
    if (kept && since < kept.since) return null;
    return {model, since, top: all.reduce((top, a) => topOf(top, a.model), kept?.top ?? model)};
  } catch { return null; }
}
