import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../',import.meta.url));
export const DEFAULT_PUBLIC_REPO_URL = 'https://github.com/andeyePro/taskandeye';
const escape = text => text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

/** The public repository the feedback, source, self-host and licence links point to. */
export function publicRepoUrl(env = process.env) {
  const url = (env.TASKANDEYE_PUBLIC_REPO_URL || DEFAULT_PUBLIC_REPO_URL).replace(/\/+$/,'');
  if (!/^https:\/\/[^\s"'<>?#]+$/.test(url)) throw Error(`TASKANDEYE_PUBLIC_REPO_URL must be the https address of the public repository, with no query or fragment (got ${JSON.stringify(url)}).`);
  return url;
}
/** A release refuses to build unless it is told exactly which public source it ships. */
export function releaseInputs(env = process.env) {
  const archive = env.TASKANDEYE_SOURCE_ARCHIVE, commit = env.TASKANDEYE_SOURCE_COMMIT;
  const missing = [!archive && 'TASKANDEYE_SOURCE_ARCHIVE', !commit && 'TASKANDEYE_SOURCE_COMMIT'].filter(Boolean);
  if (missing.length) throw Error(`build:beta:release needs ${missing.join(' and ')}: a git archive of the public (purged) tree and the full commit it was made from. See web/README.md, Static public beta.`);
  if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('TASKANDEYE_SOURCE_COMMIT must be the full 40-character commit of the public tree.');
  return { archive, commit };
}
// Links into the repository name the exact commit of a release, which stays valid after later pushes.
export const repositoryRef = commit => /^[0-9a-f]{40}$/.test(commit ?? '') ? commit : 'main';

async function sourceArchive(release, hosted) {
  if (release) {
    const bytes = await readFile(release.archive);
    if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) throw Error('TASKANDEYE_SOURCE_ARCHIVE is not a gzip file. Make it with `git archive --format=tar.gz`.');
    return bytes;
  }
  const given = process.env.TASKANDEYE_SOURCE_ARCHIVE;
  if (given) return readFile(given);
  if (hosted) { console.error('build:hosted: no TASKANDEYE_SOURCE_ARCHIVE, so no source.tar.gz.'); return null; }
  try {
    if (execFileSync('git',['status','--porcelain'],{cwd:web,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()) throw Error('uncommitted changes');
    return execFileSync('git',['archive','--format=tar.gz','HEAD'],{cwd:join(web,'..'),maxBuffer:256*1024*1024,stdio:['ignore','pipe','ignore']});
  } catch (error) {
    console.error(`build:beta: development build without source.tar.gz (${error.message}).`);
    return null;
  }
}

const PADDLE_HEADERS = [
  ["script-src 'self' 'wasm-unsafe-eval';", "script-src 'self' 'wasm-unsafe-eval' https://cdn.paddle.com;"],
  ["style-src 'self';", "style-src 'self' https://cdn.paddle.com https://sandbox-cdn.paddle.com; style-src-attr 'unsafe-inline';"],
  ["connect-src 'self';", "connect-src 'self' https://checkout-service.paddle.com https://sandbox-checkout-service.paddle.com https://contact.andeye.com; frame-src https://buy.paddle.com https://sandbox-buy.paddle.com;"],
  ['payment=()', 'payment=(self "https://buy.paddle.com" "https://sandbox-buy.paddle.com")'],
  ['Cross-Origin-Opener-Policy: same-origin\n', 'Cross-Origin-Opener-Policy: same-origin-allow-popups\n'],
];
export function paddleHeaders(headers) {
  return PADDLE_HEADERS.reduce((text, [from, to]) => {
    if (!text.includes(from)) throw Error(`public/beta/_headers no longer has ${from.trim()}, which the hosted build extends for Paddle.`);
    return text.replace(from, to);
  }, headers);
}

export async function finishBeta(out, { release = false, hosted = false, version = null } = {}) {
  const inputs = release ? releaseInputs() : null;
  const commit = inputs?.commit || process.env.TASKANDEYE_SOURCE_COMMIT || 'unrecorded', build = commit.slice(0,12), repo = publicRepoUrl(), issues = `${repo}/issues`;
  for (const name of ['404.html','robots.txt','beta-page.css']) await copyFile(join(web,'public/beta',name),join(out,name));
  if (hosted) for (const name of ['404.html','robots.txt']) await copyFile(join(web,'public/hosted',name),join(out,name));
  await writeFile(join(out,'_headers'),hosted?paddleHeaders(await readFile(join(web,'public/beta/_headers'),'utf8')):await readFile(join(web,'public/beta/_headers')));
  const privacy = (await readFile(join(web,'public/beta/privacy.html'),'utf8')).replaceAll('{{BUILD}}',`<code>${escape(build)}</code>`).replaceAll('{{ISSUES_URL}}',escape(issues)).replaceAll('{{REPO_URL}}',escape(repo));
  if (/\{\{[A-Z_]+\}\}/.test(privacy)) throw Error('privacy.html has a placeholder build:beta does not fill.');
  if (hosted) await rm(join(out,'privacy.html'),{force:true}); else await writeFile(join(out,'privacy.html'),privacy);
  await copyFile(join(web,'../LICENSE'),join(out,'LICENSE.txt'));
  await copyFile(join(web,'THIRD-PARTY-NOTICES.txt'),join(out,'THIRD-PARTY-NOTICES.txt'));
  const source = await sourceArchive(inputs, hosted);
  if (source) await writeFile(join(out,'source.tar.gz'),source); else await rm(join(out,'source.tar.gz'),{force:true});
  // What this folder is, for whoever deploys it: a release names its public commit and the archive it ships.
  await writeFile(join(out,'release.json'),JSON.stringify({release,version,commit,publicRepository:repo,sourceArchive:source?{file:'source.tar.gz',bytes:source.length,sha256:createHash('sha256').update(source).digest('hex')}:null},null,2)+'\n');
  // The beta has no footer: About carries the build, the source offer and the licence. The body says whether this is a
  // development build, for the dot beside About, and names the shipped source archive About links to.
  let html = await readFile(join(out,'index.html'),'utf8');
  if (!/<head>[\s\S]*<body>[\s\S]*<footer>[\s\S]*?<\/footer>/.test(html)) throw Error('index.html no longer has the <head>, <body> and <footer> that build:beta adapts.');
  html = html.replace('<head>','<head>\n  <meta name="robots" content="noindex,nofollow">').replace('<body>',`<body data-profile="beta" data-build="${release?'release':'development'}"${source?' data-source-archive="./source.tar.gz"':''}>`).replace(/\s*<footer>[\s\S]*?<\/footer>/,'');
  await writeFile(join(out,'index.html'),html);
}
