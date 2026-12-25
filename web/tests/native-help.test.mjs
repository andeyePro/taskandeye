import test from 'node:test';
import assert from 'node:assert/strict';

class ElementDouble {
 isConnected=true;listeners=new Map();innerHTML='';focused=0;
 append(){}
 setAttribute(){}focus(){this.focused++;}remove(){this.isConnected=false;}getClientRects(){return [this];}
 addEventListener(name,handler){this.listeners.set(name,handler);}
 querySelector(){return this.button??=new ElementDouble();}
 showModal(){this.open=true;}close(){this.open=false;this.listeners.get('close')?.();}
}
let capable=false,appended;
const prior=new ElementDouble();
globalThis.HTMLElement=ElementDouble;
globalThis.document={activeElement:prior,querySelector:selector=>selector==='#task-help'&&appended?.isConnected?appended:null,getElementById:id=>id==='native-project-options'&&capable?new ElementDouble():id==='show-help'?prior:null,createElement:()=>new ElementDouble(),body:{append:dialog=>appended=dialog}};
const {showHelp}=await import('../.test-output/app-help.mjs');

// Beta audit m1 and native capture D28: Help describes the app as built and opens without a
// focus ring on its close button. Self-host-only features appear only outside the beta profile.
const steps=html=>{
 assert.match(html,/<ol class="task-help-steps"><li>Add a task with \+\. It goes at the top level; choose Put it inside, or New child in a row’s menu, to nest it\. Enter in the outline adds one below\.<\/li>/);assert.doesNotMatch(html,/⌘N|Ctrl\+N/,'browsers keep ⌘N and Ctrl+N for a new window');assert.match(html,/<li>In Task details, set it to Now, Next or Later/);
 assert.match(html,/Press My next task \(⌘\. or Ctrl\+\.\)/);assert.match(html,/offers to complete the parent or add the next step/);assert.match(html,/The heading shows where you are, for example 2nd of 4 tasks ready, and the line under it says why\./);assert.match(html,/Next in list \(⌘\] or Ctrl\+\]\) moves down the list\./);assert.doesNotMatch(html,/Next item/);
 assert.match(html,/in a new task’s title they indent and outdent it\. Alt\+\] indents a saved task and Alt\+\[ outdents it/);assert.doesNotMatch(html,/Escape then Tab|Tab indents and Shift\+Tab promotes/);
 assert.match(html,/Abandon and Archive are in Task details under More details/);assert.match(html,/download a backup from Workspace &amp; backups/);
 assert.doesNotMatch(html,/autofocus/);assert.doesNotMatch(html,/UTC/);
};
// The beta flag is a build-time define, so the beta case gets its own bundle like scripts/build.mjs makes.
const betaHelp=await(async()=>{
 const {build}=await import('esbuild'),{mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{pathToFileURL,fileURLToPath}=await import('node:url');
 const dir=await mkdtemp(join(tmpdir(),'taskandeye-help-beta-')),outfile=join(dir,'help.mjs');
 try{await build({entryPoints:[fileURLToPath(new URL('../src/app/help.ts',import.meta.url))],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile,define:{'globalThis.TASKANDEYE_BETA':'true'}});return (await import(pathToFileURL(outfile).href)).showHelp;}
 finally{await rm(dir,{recursive:true,force:true});}
})();
// Jobs/Ive rebuild, slice 4: the beta has no Help page; Help opens About at its keyboard card, and no how-to text survives.
test('MOCK DOM: beta Help opens About at the keyboard shortcuts, with no steps and no self-host feature',()=>{
 for(const project of [false,true]){
  capable=project;betaHelp();const full=appended.innerHTML;
  const every=/<details id="about-every-key" class="about-every-key"><summary>Every shortcut<\/summary>[\s\S]*?<\/details>/.exec(full)?.[0]??'';
  assert.ok(every.includes('<p class="about-place">Top bar</p>')&&every.includes('<p class="about-place">Task</p>')&&every.includes('<p class="about-place">Message box</p>'),'by place');
  assert.ok(every.includes('<dd>Priority</dd>')&&every.includes('<dd>Deadline</dd>')&&every.includes('<dd>Copy link</dd>'),'the new commands');
  const html=full.replace(every,'');
  assert.equal(appended.id,'about-dialog');
  assert.match(html,/<section id="about-shortcuts" class="about-shortcuts" aria-label="Keyboard shortcuts" tabindex="-1"><dl><dt><kbd>(⌘|Ctrl)<\/kbd><kbd>\.<\/kbd><\/dt><dd>My next task<\/dd>/);assert.equal(html.match(/<dt>/g).length,14);assert.match(html,/<dt><kbd>(⌘|Ctrl)<\/kbd><kbd>K<\/kbd><\/dt><dd><button type="button" class="about-all-commands" data-command="palette">All commands<\/button><\/dd>/);assert.match(html,/<dt><kbd>(⌥|Alt)<\/kbd><kbd>(⇧|Shift)<\/kbd><kbd>←<\/kbd><\/dt><dd>Collapse all<\/dd>/);assert.match(html,/<dt><kbd>(⌘|Ctrl)<\/kbd><kbd>\[<\/kbd><kbd>(⌘|Ctrl)<\/kbd><kbd>\]<\/kbd><\/dt><dd>Back, forward<\/dd><dt><kbd>(⌘|Ctrl)<\/kbd><kbd>'<\/kbd><\/dt><dd>Next in list<\/dd>/);assert.match(html,/<kbd>(⌘|Ctrl)<\/kbd><kbd>D<\/kbd><\/dt><dd>Complete or reopen<\/dd>/);assert.match(html,/<kbd>(⌘|Ctrl)<\/kbd><kbd>(↩|Enter)<\/kbd><\/dt><dd>Send and next<\/dd>/);assert.match(html,/<kbd>Shift<\/kbd><kbd>Enter<\/kbd><\/dt><dd>New line; in a new task, save and add another<\/dd>/);
  for(const label of ['Source code','Licence: GNU AGPL','Send feedback','Privacy statement','Copy build identifier'])assert.ok(html.includes(`aria-label="${label}"`),label);
  for(const hidden of [/<li>|<ol/,/Press My next task/,/Abandon and Archive|More details/,/Workspace &amp; backups/,/Native app integration/,/Development queue/,/Codex/,/Native owner/i,/descriptor/,/Connection options/,/agent/i,/self-hosted/,/⌘N|Ctrl\+N/,/Loaded build/])assert.doesNotMatch(html,hidden);
  // Key names are counted as a Mac's glyphs, as other platforms spell them out.
  const words=html.replace(/<kbd>(?:Ctrl|Alt|Shift)<\/kbd>/g,'<kbd>⌘</kbd>').replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ');assert.ok(words.length<400,`About says little (its fourteen shortcuts and the build code included): ${words.length}`);
  appended.close();
 }
});
// On task.andeye.com the licence and feedback links went to GitHub pages that do not exist for a hosted build's commit.
test('MOCK DOM: hosted About links to the licence the service ships, andeye support and andeye\'s privacy policy, and not to the repository',async t=>{
 const {build}=await import('esbuild'),{mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{pathToFileURL,fileURLToPath}=await import('node:url');
 const dir=await mkdtemp(join(tmpdir(),'taskandeye-help-hosted-')),outfile=join(dir,'help.mjs');t.after(()=>rm(dir,{recursive:true,force:true}));
 await build({entryPoints:[fileURLToPath(new URL('../src/app/help.ts',import.meta.url))],bundle:true,format:'esm',platform:'browser',target:'es2022',outfile,define:{'globalThis.TASKANDEYE_BETA':'true','globalThis.TASKANDEYE_HOSTED':'true','globalThis.TASKANDEYE_SOURCE_COMMIT':'"0123456789abcdef0123456789abcdef01234567"','globalThis.TASKANDEYE_VERSION':'"27.1 beta 1"'}});
 (await import(pathToFileURL(outfile).href)).showHelp();const html=appended.innerHTML;appended.close();
 assert.match(html,/<h2 id="about-title">Task&I 27\.1 beta 1<\/h2><button id="about-build" type="button" aria-label="Copy build identifier" title="Copy build identifier"><code>0123456789ab<\/code><\/button>/);
 assert.match(html,/<a href="\.\/LICENSE\.txt" [^>]*aria-label="Licence: GNU AGPL"/);
 assert.match(html,/<a href="https:\/\/contact\.andeye\.com\/\?source=task\.andeye\.com&amp;topic=support&amp;product=taskandeye" [^>]*aria-label="Send feedback"/);
 assert.match(html,/<a href="\/privacy" [^>]*aria-label="Privacy policy"/);
 // The repository is private until the public one exists: no link into it, and Source code only with a build's own archive.
 assert.doesNotMatch(html,/github\.com|Source code/);
});
