// Two tabs of one browser type into the same task's draft: what each typed survives the other's save (mergeDraft, used
// when one tab catches up with the other's drafts record). Invented tasks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

const bundle=await build({stdin:{contents:`export {mergeDraft,keptNote} from './src/task-edits';`,resolveDir:new URL('..',import.meta.url).pathname,loader:'ts'},bundle:true,write:false,format:'esm',platform:'node',define:{TASKANDEYE_LINK_KERNEL_BASE64:JSON.stringify((await readFile(new URL('../.test-output/link-kernel.wasm',import.meta.url))).toString('base64'))}});
const {mergeDraft,keptNote}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const draft=(fields={})=>({taskId:'invented-task',title:'Invented title',context:'Invented notes',base:'b',baseTitle:'Invented title',baseContext:'Invented notes',revision:1,...fields});

test('a draft only one tab changed is that tab\'s, whichever it is',()=>{
 const base=draft(),theirs=draft({title:'Renamed in the other tab',revision:2});
 assert.deepEqual(mergeDraft(base,theirs,base,[]),{...theirs,revision:3},'this tab changed nothing: the other tab\'s, newer than this tab\'s own');
 const mine=draft({context:'Typed here',revision:2}),kept=[];
 assert.deepEqual(mergeDraft(mine,base,base,kept),mine,'the other tab changed nothing: this tab\'s');
 assert.deepEqual(kept,[]);
 assert.deepEqual(mergeDraft(undefined,theirs,undefined,[]),theirs,'a draft only the other tab has');
 assert.equal(mergeDraft(mine,undefined,base,[]),mine,'the other tab saved and cleared it: this tab still holds its own');
});
test('each tab changed a different field: both changes are kept, and this tab\'s draft counts as newer than before',()=>{
 const base=draft(),mine=draft({context:'Notes typed here',revision:3}),theirs=draft({title:'Title typed there',revision:2}),kept=[];
 const merged=mergeDraft(mine,theirs,base,kept);
 assert.equal(merged.title,'Title typed there');assert.equal(merged.context,'Notes typed here');
 assert.equal(merged.revision,4,'newer than this tab\'s own, so a save already under way here keeps it');
 assert.deepEqual(kept,[]);
});
test('both typed into the same field: this tab\'s text stays, the other\'s is at the end of the notes, once',()=>{
 const base=draft(),mine=draft({title:'Title typed here',revision:2}),theirs=draft({title:'Title typed there',revision:2}),kept=[];
 const merged=mergeDraft(mine,theirs,base,kept);
 assert.equal(merged.title,'Title typed here');
 assert.equal(merged.context,'Invented notes\n\n'+keptNote('title','Title typed there'));
 assert.deepEqual(kept,['Title typed here']);
 // Merged again (the other tab saves once more with the same title): the kept text is already there.
 const again=mergeDraft(merged,{...theirs,revision:3},base,[]);
 assert.equal(again.context.split('Title typed there').length,2,'one kept copy, not one per merge');
});
test('notes typed in both tabs keep both texts',()=>{
 const base=draft(),mine=draft({context:'Notes typed here',revision:2}),theirs=draft({context:'Notes typed there',revision:2});
 const merged=mergeDraft(mine,theirs,base,[]);
 assert.equal(merged.context,'Notes typed here\nNotes typed there');
});
test('a draft another tab moved onto older saved notes than this one has takes no saved line out',()=>{
 const saved='Invented notes\nA line saved since',base=draft({title:'Typed',context:saved,baseContext:saved,revision:2}),mine={...base,title:'Typed on',revision:3},theirs={...base,context:'Invented notes',baseContext:'Invented notes',revision:3};
 const merged=mergeDraft(mine,theirs,base,[]);assert.equal(merged.title,'Typed on');assert.equal(merged.context,saved);
 assert.equal(mergeDraft(base,theirs,base,[]).context,saved,'nor where this tab has typed nothing more');
 // On the same saved notes a line taken out stays out.
 assert.equal(mergeDraft(mine,{...base,context:'Invented notes',revision:3},base,[]).context,'Invented notes');
});
