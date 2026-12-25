// Another tab's text kept in the notes (task-edits.ts keepLine): one line per text as it grows, a
// line of its own when it changes, a kept text holding blank lines, and the caret of notes being typed in. Invented text.
import test from 'node:test';
import assert from 'node:assert/strict';
const{keepLine,keptNote,mergeDraft}=await import('../.test-output/task-edits.mjs');
const T=t=>keptNote('title',t);

test('the kept line grows in place, is never cut short, and a changed text gets its own line',()=>{
 const notes='Invented notes';
 const one=keepLine(notes,'title','Invented trip t');assert.equal(one.context,`${notes}\n\n${T('Invented trip t')}`);assert.equal(one.replaced,false);
 const grown=keepLine(one.context,'title','Invented trip to Leeds');assert.equal(grown.context,`${notes}\n\n${T('Invented trip to Leeds')}`,'grows in place');assert.equal(grown.replaced,true);
 const shrunk=keepLine(grown.context,'title','Invented trip');assert.equal(shrunk.context,grown.context,'a shorter text, perhaps from a tab that has not seen the rest, cuts nothing');
 const changed=keepLine(shrunk.context,'title','Invented holiday');assert.equal(changed.context,`${notes}\n\n${T('Invented trip to Leeds')}\n\n${T('Invented holiday')}`,'a different text is kept too');
 assert.equal(keepLine(grown.context,'context','Invented trip to Leeds').replaced,false,'another field keeps its own line');
 assert.equal(keepLine('','title','Invented x').context,T('Invented x'),'empty notes: the line alone');
});
test('a kept text that holds blank lines is one line, grown in place, with the notes after it untouched',()=>{
 const first=keepLine('Invented mine','context','Invented para one\n\nInvented para');
 const grown=keepLine(first.context,'context','Invented para one\n\nInvented para two');
 assert.equal(grown.context,`Invented mine\n\n${keptNote('context','Invented para one\n\nInvented para two')}`);
 const typedAfter=`${grown.context}\n\nInvented typed after`;
 const again=keepLine(typedAfter,'context','Invented para one\n\nInvented para two, more');
 assert.equal(again.context,`Invented mine\n\n${keptNote('context','Invented para one\n\nInvented para two, more')}\n\nInvented typed after`,'what follows the kept line stays');
});
test('mergeDraft keeps one line per text across merges, as typing does',()=>{
 const draft=(title,context,revision=1)=>({taskId:'invented',title,context,revision,baseTitle:'Invented',baseContext:'',baseVersion:'x'});
 const base=draft('Invented',''),kept=[];
 let mine=mergeDraft(draft('Invented mine',''),draft('Invented other t',''),base,kept);
 assert.equal(mine.context,T('Invented other t'));
 mine=mergeDraft({...mine,revision:3},draft('Invented other title',''),base,kept);
 assert.equal(mine.context,T('Invented other title'),'the grown title replaces its partial copy');
});
test('mergeDraft: their text typed over an older saved title replaces it in the field, and the newer saved title is kept',()=>{
 const draft=(title,context,baseTitle,revision=1)=>({taskId:'invented',title,context,revision,baseTitle,baseContext:'',baseVersion:'x'});
 // This tab saved "Invented B" and holds it unchanged; the other tab typed "Invented A" over the title as it was before.
 const mine=draft('Invented B','','Invented B'),kept=[];
 const merged=mergeDraft(mine,draft('Invented A','','Invented'),mine,kept);
 assert.equal(merged.title,'Invented A');
 assert.equal(merged.context,T('Invented B'),'the saved title is not dropped unseen');
 // Typed over the same saved title: the other tab saw it, so nothing extra is kept.
 assert.equal(mergeDraft(mine,draft('Invented A','','Invented B'),mine,[]).context,'');
});
test('rebaseOnSaved: a draft typed over an older saved title shows the saved one, its own text kept once',async()=>{
 const{workspace,newTask,validate}=await import('../.test-output/model.mjs');const{createTaskEdit}=await import('../.test-output/task-edits.mjs');
 const{rebaseOnSaved}=await import('../.test-output/task-edits.mjs');
 const w=workspace('empty');w.tasks.push(newTask('Invented delta',null,w));validate(w);
 const d={...createTaskEdit(w,w.tasks[0]),title:'Invented delta from A'};
 assert.equal(rebaseOnSaved(w,d),null,'nothing saved since');
 const saved=structuredClone(w);saved.tasks[0].title='Invented delta from B';
 const r=rebaseOnSaved(saved,d);
 assert.deepEqual([r.draft.title,r.draft.context,r.kept],['Invented delta from B',T('Invented delta from A'),true]);
 assert.equal(rebaseOnSaved(saved,r.draft),null,'once rebased, nothing more');
 const untouched={...createTaskEdit(w,w.tasks[0]),context:'Invented notes'};
 const u=rebaseOnSaved(saved,untouched);assert.deepEqual([u.draft.title,u.draft.context,u.kept],['Invented delta from B','Invented notes',false],'a title not typed in just follows the saved one');
});
