import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{workspace,newTask,declareFeatures}from'../.test-output/model.mjs';import{draftAssignee,taskEditChanged,taskEditReviewChanges,createTaskEdit,applyTaskEdit,discardTaskEdit,reviewTaskEdit,taskEditStale,taskEditTitleValid,emptyTaskEdits,parseTaskEdits,taskEditStoreVersion}from'../.test-output/task-edits.mjs';import{applyNativeMigration,previewNativeMigration}from'../.test-output/native-migration.mjs';
function setup(){const w=workspace('empty');w.tasks=[newTask('Saved title')];w.tasks[0].context='Saved notes';return w}
test('editing a draft never changes canonical values; explicit Save changes only its title/notes',()=>{const w=setup(),before=structuredClone(w),d=createTaskEdit(w,w.tasks[0]);d.title=' Draft title <literal> 日本語 ';d.context='Draft notes\nSecond line';assert.deepEqual(w,before);const saved=applyTaskEdit(w,d);assert.equal(saved.tasks[0].title,d.title);assert.equal(saved.tasks[0].context,d.context);assert.equal(saved.tasks[0].priority,w.tasks[0].priority);assert.deepEqual(w,before);});
test('blank, multiline and long title drafts are retained but cannot be committed',()=>{for(const title of['','   ','a\nb','x'.repeat(501)]){const w=setup(),d=createTaskEdit(w,w.tasks[0]);d.title=title;assert.equal(taskEditTitleValid(title),false);assert.throws(()=>applyTaskEdit(w,d),/1–500/);assert.equal(d.title,title);assert.equal(w.tasks[0].title,'Saved title')}assert.equal(taskEditTitleValid('😀'.repeat(500)),true)});
test('a saved title longer than an edit allows does not stop the task\'s notes being saved',()=>{const w=setup();w.tasks[0].title='Invented long title '.repeat(30);const d=createTaskEdit(w,w.tasks[0]);d.context='Invented new notes';const saved=applyTaskEdit(w,d);assert.deepEqual([saved.tasks[0].title,saved.tasks[0].context],[w.tasks[0].title,'Invented new notes']);assert.throws(()=>applyTaskEdit(w,{...d,title:d.title+'!'}),/1–500/)});
test('stale saved fields require explicit review which retains the draft proposal',()=>{const w=setup(),d=createTaskEdit(w,w.tasks[0]);d.title='My draft';w.tasks[0].context='Changed elsewhere';assert.equal(taskEditStale(w,d),true);assert.throws(()=>applyTaskEdit(w,d),/changed/);const reviewed=reviewTaskEdit(w,d);assert.equal(reviewed.title,'My draft');assert.equal(reviewed.baseContext,'Changed elsewhere');assert.equal(taskEditStale(w,reviewed),false);assert.equal(applyTaskEdit(w,reviewed).tasks[0].title,'My draft')});
test('draft records retain orphan text; corrupt and future records fail without mutation',()=>{const s=emptyTaskEdits('w'),w=setup(),d=createTaskEdit(w,w.tasks[0]);s.drafts=[{...d,taskId:'orphan',title:'Kept orphan'}];assert.equal(parseTaskEdits(s,'w').drafts[0].title,'Kept orphan');for(const raw of[{...s,version:3},{...s,generation:-1},{...s,drafts:[s.drafts[0],s.drafts[0]]},{...s,workspaceId:'other'}]){const before=JSON.stringify(raw);assert.throws(()=>parseTaskEdits(raw,'w'),/unreadable/);assert.equal(JSON.stringify(raw),before)}});
test('imported draft Save and revert preserve source provenance, assignment and explicit decision history',async()=>{const bridge=await readFile(new URL('fixtures/native-draft-bridge.json',import.meta.url),'utf8'),base=workspace('empty'),w=applyNativeMigration(base,previewNativeMigration(base,bridge),1000),native=w.nativeTaskDrafts[0],t=w.tasks.find(t=>t.id===native.key),d=createTaskEdit(w,t);assert.equal(d.title,native.title);const reviewed=reviewTaskEdit(w,d),saved=applyTaskEdit(w,reviewed),reverted=discardTaskEdit(w,d);assert.equal(saved.tasks.find(t=>t.id===native.key).assignedActorId,native.assignedActorId);assert.equal(saved.nativeImport.bridgeJSON,bridge);assert.equal(reverted.nativeImport.bridgeJSON,bridge);assert.equal(reverted.tasks.find(t=>t.id===native.key).assignedActorId,t.assignedActorId);assert.equal(reverted.nativeDraftDecisions.at(-1).kind,'keep-saved');assert.equal(saved.nativeDraftDecisions.at(-1).kind,'apply');assert.equal(w.nativeTaskDrafts[0].title,native.title);});
test('an explicitly unassigned native draft remains null instead of falling back to saved assignment',async()=>{const bridge=await readFile(new URL('fixtures/native-draft-bridge.json',import.meta.url),'utf8'),base=workspace('empty'),w=applyNativeMigration(base,previewNativeMigration(base,bridge),1000),native=w.nativeTaskDrafts[0],t=w.tasks.find(t=>t.id===native.key);const{updateNativeTaskDraft}=await import('../.test-output/native-drafts.mjs');t.assignedActorId=w.personal.humanId;updateNativeTaskDraft(w,t.id,{title:native.title,context:native.context,assignedActorId:null});const d=reviewTaskEdit(w,createTaskEdit(w,t));assert.equal(d.assignedActorId,null);assert.equal(applyTaskEdit(w,d).tasks.find(task=>task.id===t.id).assignedActorId,null);});

test('review distinguishes saved editable changes, conversation and revision-only metadata without invented writer',()=>{
 const w=setup(),d=createTaskEdit(w,w.tasks[0]);w.tasks[0].action='Metadata only';
 assert.deepEqual(taskEditReviewChanges(w,d),{fields:[],origins:[],baselineKnown:true,revisionOnly:true});
 w.tasks[0].title='Changed saved title';w.tasks[0].context='Changed saved notes';w.tasks[0].assignedActorId='named';
 assert.deepEqual(taskEditReviewChanges(w,d).fields,['Title','Notes','Assignee']);assert.equal(taskEditReviewChanges(w,d).revisionOnly,false);
 w.messages=[{taskId:d.taskId,id:'invented',text:'Changed conversation'}];
 assert.deepEqual(taskEditReviewChanges(w,d).fields,['Title','Notes','Assignee','Conversation']);assert.deepEqual(taskEditReviewChanges(w,d).origins,[]);
});
test('review cannot call an unreadable baseline revision-only or mutate the retained draft',()=>{
 const w=setup(),d=createTaskEdit(w,w.tasks[0]);d.base='old unknown base';const before=structuredClone(d);
 assert.deepEqual(taskEditReviewChanges(w,d),{fields:[],origins:[],baselineKnown:false,revisionOnly:false});assert.deepEqual(d,before);
});
test('imported stale draft review uses the retained native base and actual record attribution',async()=>{
 const bridge=await readFile(new URL('fixtures/native-draft-bridge.json',import.meta.url),'utf8'),base=workspace('empty'),w=applyNativeMigration(base,previewNativeMigration(base,bridge),1000),native=w.nativeTaskDrafts[0],t=w.tasks.find(t=>t.id===native.key),d=createTaskEdit(w,t),before=JSON.stringify(w);
 const review=taskEditReviewChanges(w,d);assert.equal(d.sourceNeedsReview,true);assert.ok(review.fields.includes('Title'));assert.deepEqual(review.origins,['fixture-native-owner (deterministic-native-export-fixture-v1)','fixture-native-owner']);assert.equal(review.baselineKnown,true);assert.equal(review.revisionOnly,false);assert.equal(JSON.stringify(w),before);
 const accepted=taskEditReviewChanges(w,reviewTaskEdit(w,d));assert.deepEqual(accepted.fields,[]);assert.deepEqual(accepted.origins,[]);
});

test('review compares canonical text equivalence without rewriting original bytes',()=>{
 const w=setup();w.tasks[0].title='café';w.tasks[0].context='Å';const d=createTaskEdit(w,w.tasks[0]);w.tasks[0].title='cafe\u0301';w.tasks[0].context='A\u030a';
 assert.deepEqual(taskEditReviewChanges(w,d),{fields:[],origins:[],baselineKnown:true,revisionOnly:true});assert.equal(w.tasks[0].title,'cafe\u0301');assert.equal(d.baseTitle,'café');
});
test('native source authors are not attributed to a later unrecorded web change',async()=>{
 const bridge=await readFile(new URL('fixtures/native-draft-bridge.json',import.meta.url),'utf8'),base=workspace('empty'),w=applyNativeMigration(base,previewNativeMigration(base,bridge),1000),native=w.nativeTaskDrafts[0],t=w.tasks.find(t=>t.id===native.key),d=createTaskEdit(w,t);t.context='Later web change';
 const review=taskEditReviewChanges(w,d);assert.ok(review.origins.includes('Unknown writer'));assert.ok(review.origins.includes('fixture-native-owner'));assert.ok(review.fields.includes('Notes'));
});

test('retained outline drafts use a private version that older readers refuse and ordinary completed scopes return to version one',()=>{
 const s=emptyTaskEdits('w');s.capture={requestId:'invented',taskId:'invented-task',title:'',context:'',parent:null,revision:1,outlineBirth:{taskId:'invented-task',graph:'[]',to:{kind:'parent',parent:null},fields:{metadataInputs:{tags:'Japanese 日本語',promisedTo:''}}}};s.version=taskEditStoreVersion(s);assert.equal(s.version,2);assert.deepEqual(parseTaskEdits(s,'w'),s);const raw=structuredClone(s);delete s.capture;s.version=taskEditStoreVersion(s);assert.equal(s.version,1);assert.equal(raw.capture.outlineBirth.fields.metadataInputs.tags,'Japanese 日本語');
});
test('the Assigned to draft holds an agent as agent:<persona>; Save writes the tag, and Me or Nobody removes it',()=>{
 const w=setup();w.personal={version:1,humanId:'human',fixtureId:'fixture'};w.tasks[0].tags=['agent:codex'];declareFeatures(w);
 const d=createTaskEdit(w,w.tasks[0]);assert.equal(d.assignedActorId,'agent:codex');assert.equal(taskEditChanged(w,d),false);
 d.assignedActorId='agent:claude';assert.equal(taskEditChanged(w,d),true);const claude=applyTaskEdit(w,d);assert.deepEqual([claude.tasks[0].tags,claude.tasks[0].assignedActorId??null],[['agent:claude'],null]);
 const me=createTaskEdit(claude,claude.tasks[0]);me.assignedActorId='human';const mine=applyTaskEdit(claude,me);assert.deepEqual([mine.tasks[0].tags,mine.tasks[0].assignedActorId],[undefined,'human']);
 assert.deepEqual(taskEditReviewChanges(mine,createTaskEdit(claude,claude.tasks[0])).fields,['Assignee']);
 const title=createTaskEdit(claude,claude.tasks[0]);title.title='Renamed';assert.deepEqual(applyTaskEdit(claude,title).tasks[0].tags,['agent:claude'],'a title-only Save keeps the agent');
 const plain=setup(),first=createTaskEdit(plain,plain.tasks[0]);first.assignedActorId='agent:codex';const tagged=applyTaskEdit(plain,first);
 assert.deepEqual([tagged.version,tagged.requiredFeatures,tagged.tasks[0].tags],[2,['retained-task-metadata-v1'],['agent:codex']],'a first tag declares the feature it needs');
});
test('an older build\'s unsaved draft of an agent-tagged task keeps the agent tag when saved, unless its Assigned to was changed',()=>{
 const w=setup();w.personal={version:1,humanId:'human',fixtureId:'fixture'};w.tasks[0].tags=['agent:claude'];declareFeatures(w);
 // What a build before agent assignment stored: the task's assignedActorId (none here), and no assigneeValue.
 const legacy=()=>{const {assigneeValue,...d}=createTaskEdit(w,w.tasks[0]);assert.equal(assigneeValue,true,'a new draft says it holds the assignee value');return {...d,assignedActorId:w.tasks[0].assignedActorId??null};};
 const untouched=legacy();assert.equal(draftAssignee(untouched),undefined);assert.equal(taskEditChanged(w,untouched),false,'an untouched older draft is not a change');
 untouched.title='Renamed in an older build';const kept=applyTaskEdit(w,untouched);
 assert.deepEqual([kept.tasks[0].title,kept.tasks[0].tags,kept.tasks[0].assignedActorId??null],['Renamed in an older build',['agent:claude'],null]);
 assert.equal(parseTaskEdits({...emptyTaskEdits(w.id),drafts:[untouched]},w.id).drafts[0].assigneeValue,undefined,'an older draft reads as it was stored');
 // An older build's menu that was changed to Me assigns Me.
 const me={...legacy(),assignedActorId:'human'};assert.equal(draftAssignee(me),'human');
 assert.deepEqual([applyTaskEdit(w,me).tasks[0].tags,applyTaskEdit(w,me).tasks[0].assignedActorId],[undefined,'human']);
 // In this build, choosing Nobody is a change and removes the tag.
 const nobody=createTaskEdit(w,w.tasks[0]);nobody.assignedActorId=null;assert.equal(draftAssignee(nobody),null);assert.equal(taskEditChanged(w,nobody),true);
 assert.equal(applyTaskEdit(w,nobody).tasks[0].tags,undefined);
 // A task saved with a person and an older draft that kept that person leaves both as they are.
 const person=setup();person.personal={version:1,humanId:'human',fixtureId:'fixture'};person.tasks[0].assignedActorId='human';
 const {assigneeValue:_,...old}=createTaskEdit(person,person.tasks[0]);assert.equal(draftAssignee(old),'human');assert.equal(taskEditChanged(person,old),false);
 for(const bad of [false,1,'yes'])assert.throws(()=>parseTaskEdits({...emptyTaskEdits(w.id),drafts:[{...untouched,assigneeValue:bad}]},w.id),/unreadable/);
});
test('a workspace returned with sorted keys leaves a draft current, and a draft stored in the old key order too',async()=>{
 const {canonical,parseCanonical}=await import('../.test-output/e2ee.mjs'),w=setup();
 w.messages=[{id:'invented-message',taskId:w.tasks[0].id,author:'local',model:null,createdAt:1,text:'Invented note',replyTo:null}];
 const d=createTaskEdit(w,w.tasks[0]),old={...d,base:JSON.stringify([w.tasks[0],w.messages,[],[],[]])},sorted=parseCanonical(canonical(w));
 assert.notDeepEqual(Object.keys(sorted.tasks[0]),Object.keys(w.tasks[0]));assert.notEqual(old.base,d.base);
 for(const draft of [d,old]){
  assert.equal(taskEditStale(w,draft),false);assert.equal(taskEditStale(sorted,draft),false);
  draft.context='Invented packing note';assert.equal(applyTaskEdit(sorted,draft).tasks[0].context,'Invented packing note');
  const changed=structuredClone(sorted);changed.tasks[0].title='Changed elsewhere';assert.equal(taskEditStale(changed,draft),true);assert.deepEqual(taskEditReviewChanges(changed,draft).fields,['Title']);
 }
 assert.equal(taskEditStale(sorted,{...d,base:'old unknown base'}),true);
});
test('in the beta a draft is stale only when its title, notes or assignee changed underneath it',()=>{
 const w=setup(),d=createTaskEdit(w,w.tasks[0]),old={...d,base:JSON.stringify(JSON.parse(d.base))};d.context=old.context='Draft notes';
 const moved=structuredClone(w),t=moved.tasks[0];
 moved.messages=[{id:'invented-reply',taskId:t.id,author:'agent:claude',model:'invented-model',createdAt:2,text:'Invented reply',replyTo:null}];declareFeatures(moved);
 t.state='done';t.holdUntil=Date.now()+3600000;t.action='Invented next step';t.priority=1;
 for(const draft of [d,old]){
  assert.equal(taskEditStale(moved,draft),true,'the whole-task rule still sees the change');assert.equal(taskEditStale(moved,draft,true),false);
  const saved=applyTaskEdit(moved,draft,true),after=saved.tasks[0];
  assert.deepEqual([after.context,after.state,after.action,saved.messages.length],['Draft notes','done','Invented next step',1],'only the notes are written');
  assert.throws(()=>applyTaskEdit(moved,draft),/changed/);
 }
 const nfc=structuredClone(moved);nfc.tasks[0].title='Saved title'.normalize('NFD');assert.equal(taskEditStale(nfc,d,true),false);
 for(const change of [t=>{t.title='Changed elsewhere';},t=>{t.context='Changed elsewhere';},t=>{t.assignedActorId='invented-person';}]){
  const other=structuredClone(moved);change(other.tasks[0]);assert.equal(taskEditStale(other,d,true),true);assert.throws(()=>applyTaskEdit(other,d,true),/changed/);
 }
 for(const base of ['old unknown base','null','{}'])assert.equal(taskEditStale(moved,{...d,base},true),true);
});
