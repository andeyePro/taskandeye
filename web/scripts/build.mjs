import { build } from 'esbuild';
import { mkdir, copyFile, readFile, appendFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { buildWasm } from './wasm-build.mjs';
import { releaseAssets } from './release-assets.mjs';
import { finishBeta, publicRepoUrl, releaseInputs } from './build-beta.mjs';
const rustc = process.env.RUSTC || 'rustc';
const hosted = process.argv.includes('--profile=hosted'), beta = hosted || process.argv.includes('--profile=beta'), release = process.argv.includes('--release'), out = beta && process.env.TASKANDEYE_OUT || (hosted ? 'dist-hosted' : beta ? 'dist-beta' : 'dist');
if (release && (!beta || hosted)) { console.error('build: --release applies only to --profile=beta'); process.exit(1); }
// Refuse before the slow core build, not after it.
try { if (release) releaseInputs(); publicRepoUrl(); } catch (error) { console.error(`build: ${error.message}`); process.exit(1); }
if (beta && !release && !process.env.TASKANDEYE_SOURCE_COMMIT) try { process.env.TASKANDEYE_SOURCE_COMMIT = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(); } catch { /* build-beta.mjs records it as unrecorded */ }
await mkdir(out, { recursive: true });
await mkdir('dist', { recursive: true });
await mkdir('.test-output', { recursive: true });
try{await buildWasm(process.cwd(),rustc);}catch(error){if(error.code!=='RUSTC_MISSING')throw error;console.error(`build: ${error.message}`);process.exit(1);}
const version=(await readFile('../VERSION','utf8')).trim();
if(!/^\d+(\.\d+){0,2}( beta \d+)?$/.test(version)){console.error(`build: VERSION must read like 28, 27.1, 27.1.1 or 27.2 beta 3 (got ${JSON.stringify(version)})`);process.exit(1);}
const define={'globalThis.TASKANDEYE_VERSION':JSON.stringify(version),TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile('.test-output/link-kernel.wasm')).toString('base64')),'globalThis.TASKANDEYE_BETA':String(beta),'globalThis.TASKANDEYE_HOSTED':String(hosted),'globalThis.TASKANDEYE_PUBLIC_REPO_URL':JSON.stringify(publicRepoUrl()),...(beta?{'globalThis.TASKANDEYE_SOURCE_COMMIT':JSON.stringify(process.env.TASKANDEYE_SOURCE_COMMIT||'unrecorded')}:{})};
const notices=await readFile('THIRD-PARTY-NOTICES.txt','utf8');
// Off until each exists (src/build-profile.ts).
for(const name of ['FEEDBACK','SOURCE_PUBLIC'])define[`globalThis.TASKANDEYE_${name}`]=String(hosted&&process.env[`TASKANDEYE_${name}`]==='1');
await build({define,banner:{js:'/*!\n'+notices+'*/'},entryPoints:['src/app.ts'],bundle:true,format:'esm',target:'es2022',outfile:`${out}/app.js`,minify:true});
if (!beta) {
// What Help answers from, made again from the guide's text by every build (tests/help-bot.test.mjs compares the two).
await copyFile('help/index.json','.test-output/help-index.json');
for (const name of ['old-guide','hide-ai','deny-recheck','help-bot','chips-fit','send-pace','diary','typed-date','app/pull-search','named-day','assistant','task-merge','merged-into','keep-data','message-look','app-links','markdown-keys','thread-join','move-in','move-todoist','move-answer','sqlite-file','gather','busy','app/anchored','email-task','time-once','timer-elsewhere','clock','edit-times','time-off','away','drag-link','opml','estimate-units','task-delete','task-undelete','record-undo','message-moves','bring-back','template-conditions','templates','template-inference','agent-authority','agent-review','next-step','add-copies','sample','workspace-import','decimal-priority','rank-bookends','thread-done','message-intent','message-length','deny-checks','wait-steps','awaiting','agent-permission','brief','unblock','message-checks','message-runs','message-replies','browser-agent-view','selected-completion-status','keyboard-shortcuts','native-control','native-activation','outline-moves','undo-history','shake-detector','textarea-source','native-batch-recovery','native-batch-recovery-log','batch-execution','batch-reply','message-details','native-capacity','native-conversation-visibility','native-inline','task-draft-recovery','priority-navigation','critical-path','urgency','strategy','still-doing','task-edits','draft-review','outline-view','outline-filters','outline-window','account','repeats','message-images','attach-report','agent-project','participants','read-marks','device-names','platform','search-policy','assistance-schema','web-links','dependency-policy','native-dependencies','capabilities','native-orphan-drafts','native-raw-task-drafts','native-amendments','native-drafts','timer-reconcile','native-schema','native-migration','lifecycle','personal','personal-schema','model','storage','sync','core','conflicts','merge','navigation','conversation','incremental','timer-recovery','time-core','completion','prerequisites','blockers','urgent-questions','task-tree','readiness','manual-time','time-log','time-view-data','agent-exchange','message-lifecycle','no-reply','status-asks','agent-working','search-occurrences','paging','plain-links','folder-backup','storage-retention','draft-queue','unsaved-input','ui','window-title','settings-registry','commands','next-mode','places','folds','energy','focus','decks','focus-time','message-intent','heading-fit','focus-left','completed-window','agent-model']) {
  await build({define,entryPoints:[`src/${name}.ts`],bundle:true,format:'esm',platform:'neutral',target:'es2022',outfile:`.test-output/${name}.mjs`});
}
await build({entryPoints:['src/e2ee/index.ts'],bundle:true,format:'esm',platform:'neutral',target:'es2022',outfile:'.test-output/e2ee.mjs'});
await build({define,entryPoints:['src/hosted/index.ts'],bundle:true,format:'esm',platform:'neutral',target:'es2022',outfile:'.test-output/hosted.mjs'});
for (const name of ['help','build-identifier','native-batch','native-batch-editor'])await build({define,entryPoints:[`src/app/${name}.ts`],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile:`.test-output/app-${name}.mjs`});
await build({define,entryPoints:['src/model.ts'],bundle:true,format:'esm',platform:'node',target:'node22',outfile:'dist/model.mjs'});
await build({entryPoints:['src/e2ee/index.ts'],bundle:true,format:'esm',platform:'node',target:'node22',outfile:'dist/e2ee.mjs'});
for (const name of ['named-day','agent-model','message-lifecycle','browser-agent-view','blockers','decimal-priority','message-images','repeats','strategy','native-dependencies','native-schema','template-conditions','template-inference','platform'])await build({define,entryPoints:[`src/${name}.ts`],bundle:true,format:'esm',platform:'node',target:'node22',outfile:`dist/${name}.mjs`});
}
if (beta) await copyFile('dist/core.wasm',`${out}/core.wasm`);
for (const name of ['manifest.webmanifest','icon.svg','app-icon.svg','app-icon-180.png','app-icon-192.png','app-icon-512.png','app-icon-1024.png']) await copyFile(`public/${name}`,`${out}/${name}`);
if (hosted) await writeFile(`${out}/manifest.webmanifest`,JSON.stringify({...JSON.parse(await readFile('public/manifest.webmanifest','utf8')),id:'./',start_url:'./app'}));
await copyFile('index.html',`${out}/index.html`);
await appendFile(`${out}/app.css`, '\n@media(min-width:760px){'+Array.from({length:421},(_,i)=>{const width=i+180;return `.layout[data-sidebar-visible="true"][data-sidebar-width="${width}"]{grid-template-columns:${width}px minmax(0,1fr)}.sidebar-separator[data-sidebar-width="${width}"]{left:${width}px}.workspace-shell:has(>.layout[data-sidebar-visible="true"][data-sidebar-width="${width}"]){--toolbar-split:${width}px}`;}).join('')+'}\n');
await appendFile(`${out}/app.css`, '\n'+Array.from({length:64},(_,i)=>['x','y'].map(a=>`.native-outline-actions[data-${a}="${i}"]{${a==='x'?'left':'top'}:${i*64}px}.native-outline-actions[data-d${a}="${i}"]{margin-${a==='x'?'left':'top'}:${i}px}`).join('')).join('')+'\n');
// The notice sticks under the phone toolbar at its measured height (src/app/dom.ts dockNotice).
await appendFile(`${out}/app.css`, '@media(max-width:759px){'+Array.from({length:201},(_,top)=>`.workspace-shell>#notice[data-top="${top}"]{top:${top}px}`).join('')+'}\n');
if (beta) await copyFile('help/index.json',`${out}/help-index.json`);
if (beta) await finishBeta(out,{release,hosted,version});
const cache=await releaseAssets(out);
if (hosted) await build({define,entryPoints:['scripts/hosted-agent-cli.mjs'],bundle:true,format:'esm',platform:'node',target:'node22',outfile:`${out}/taskandeye-agent.mjs`,
  plugins:[{name:'source',setup(b){b.onResolve({filter:/\/dist\/[^/]+\.mjs$/},a=>{const name=a.path.split('/').pop().replace(/\.mjs$/,'');return {path:new URL(name==='e2ee'?'../src/e2ee/index.ts':`../src/${name}.ts`,import.meta.url).pathname};});}}]});
console.log(`Built ${cache}; Rust core ${(await readFile(`${out}/core.wasm`)).byteLength} bytes.`);
