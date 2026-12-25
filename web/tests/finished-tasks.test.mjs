import{test}from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs');
const m=await loadApp("export * from './src/priority-navigation.ts';export{blockedTasks}from'./src/blocked.ts';export{finishedLines}from'./src/agent-review.ts';export{dismissAwaiting}from'./src/awaiting.ts';export{mergeWorkspaces}from'./src/merge.ts';export{newTask,workspace,declareFeatures,validate}from'./src/model.ts';");
const core=(await WebAssembly.instantiate(readFileSync(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports,NOW=new Date(2026,11,24,22).getTime(),H=3600000,DAY=24*H;
const task=(id,priority='1',extra={})=>({...m.newTask('Invented '+id),id,priority,...id==='it'?{originSource:'agent:claude'}:{},...extra});
const space=(tasks,messages=[],extra={})=>{const w=Object.assign(m.workspace('empty'),{tasks,messages,priorityPolicy:'decimal-v1'},extra);m.declareFeatures(w);return m.validate(w);};
const his=(extra={})=>({id:'h',taskId:'it',author:'local',model:null,createdAt:NOW-8*DAY,text:'Please fix the invented page.',replyTo:null,to:'agent:claude',...extra});
const post=(extra={})=>({id:'p',taskId:'it',author:'agent:claude',model:'invented',createdAt:NOW-6*DAY,text:'The invented page is fixed.',replyTo:'h',answers:['h'],needsYou:false,...extra});
const talk=(extra={})=>({replies:[],marks:[],review:true,seen:{base:-Infinity,tasks:new Map()},...extra}),read=()=>talk({seen:{base:-Infinity,tasks:new Map([['it',NOW]])}});
const ids=(w,c=talk(),drafts=[])=>m.nextCandidates(core,w,drafts,NOW,0,0,new Set(),0,c,null,false,null).map(x=>x.task.id),wait=(w,c=talk())=>m.nextWaits(core,w,[],NOW,0,new Set(),0,c,null,null).get('it'),finished=(w,c=talk())=>[...m.delegatedTasks(w,c,NOW).finished.keys()];
const other=task('other','1');

test('it leaves ›, read or not and however old, and waits in Review; the row says so',()=>{
 for(const c of[talk(),read()])for(const at of[NOW-H,NOW-6*DAY,NOW-60*DAY]){
  const w=space([task('it','50'),other],[his({createdAt:at-H}),post({createdAt:at})]);
  assert.deepEqual(ids(w,c),['other']);assert.equal(wait(w,c),'review');assert.equal(m.blockedTasks(w,m.nextWaits(core,w,[],NOW,0,new Set(),0,c,null,null),{holds:new Map(),here:null,place:null},NOW).get('it')[0].kind,'review');
  const[line]=m.finishedLines(m.delegatedTasks(w,c,NOW).finished,w);assert.deepEqual([line.key,line.group,line.agent,line.task,line.approve,line.reopen,line.message],['finished:p','waiting','claude','it',true,true,'p']);
 }
});
test('a pressing deadline does not bring it back: there is nothing to do but close it',()=>{const w=space([task('it','50',{hardDeadline:NOW-H})],[his(),post()]);assert.deepEqual(ids(w),[]);});
test('only on a task an agent made that is his: “Call the bank” stays his when an agent answers with the number, asked or not',()=>{
 const own=()=>{const t=task('it','50');delete t.originSource;return t;},note=post({replyTo:null,text:'Here is the invented bank’s number.'});delete note.answers;
 for(const messages of[[note],[his({text:'What is the bank’s number?'}),post({text:'Here it is.'})]])assert.deepEqual(finished(space([own()],messages)),[]);
 assert.deepEqual(ids(space([own(),other],[note])),['it','other']);assert.ok(ids(space([own(),other],[his(),post()]),read()).includes('it'),'nor does reading the answer lose it');
 for(const[t,said]of[[own(),undefined],[task('it','50'),'theirs']]){const has=space([{...t,tags:['agent:claude']}],[note]);assert.equal(finished(has).length,0);assert.equal(wait(has),said,'an agent’s own work asks him nothing; his, with an agent’s name on it, is his');}
 const theirs=space([task('it','50')],[note]);theirs.tasks[0].assignedActorId='someone';assert.deepEqual(finished(theirs),[],'not one with another person');
});
test('an agent’s complete on his own task takes it out of › until he says yes or keeps it; a day before its deadline it comes back to be answered',()=>{
 const own=(extra={})=>{const t=task('it','50',extra);delete t.originSource;return t;},c=talk({awaiting:new Set(['it'])}),w=space([own(),other],[his(),post()]);
 for(const messages of[[],[his(),post()],[his()]]){const w=space([own(),other],messages);assert.deepEqual(ids(w,c),['other']);assert.equal(wait(w,c),'review');}
 assert.ok(ids(w).includes('it'),'kept, it is back');assert.deepEqual(ids(w,c,['it']),['it','other'],'words he has begun there bring it');
 assert.deepEqual(ids(space([own({due:NOW+H}),other]),c),['it','other']);assert.deepEqual(ids(space([own(),other],[post({id:'q',needsYou:true,replyTo:null})].map(p=>{delete p.answers;return p;})),c),['it','other'],'a question there is still his');
});
test('it is judged by what the post says of itself: true, or nothing said, changes nothing, nor does a progress post',()=>{
 const unsaid=post();delete unsaid.needsYou;
 for(const p of[unsaid,post({needsYou:true}),post({answers:[],replyTo:null})])assert.deepEqual(finished(space([task('it','50')],[his(),p])),[]);
 assert.deepEqual(finished(space([task('it','50')],[his(),post({text:'done, resolved, complete',needsYou:true})])),[],'its words count for nothing');
 assert.deepEqual(finished(space([task('it','50')],[his(),post({assistant:{model:'invented',micros:1}})].map(x=>x))),[],'the Assistant only answers');
});
test('a post that answers nothing counts where no message of his waits, as an agent’s program marks each one so; work under way still does not',()=>{
 const last=post({id:'z',answers:[],replyTo:null,createdAt:NOW-H});
 for(const messages of[[last],[his(),post(),last]]){const w=space([task('it','50'),other],messages);assert.deepEqual(finished(w),['it']);assert.deepEqual(ids(w),['other']);}
 assert.deepEqual(finished(space([task('it','50')],[his(),last])),[],'his message still waits');
 assert.deepEqual(finished(space([task('it','50')],[{...last,text:'On it.'}])),[]);
});
test('anything there that is his keeps it: a question, a step, a draft, his timer, a later message, a Deny',()=>{
 const kept=(tasks,messages,extra)=>assert.deepEqual(finished(space(tasks,messages,extra)),[]);
 kept([task('it','50')],[his(),post({id:'q',createdAt:NOW-7*DAY,needsYou:true,answers:undefined,replyTo:null}),post()].map(p=>{const x={...p};if(x.answers===undefined)delete x.answers;return x;}));
 kept([task('it','50'),task('step','1',{parent:'it'})],[his(),post()]);assert.deepEqual(finished(space([task('it','50'),task('step','1',{parent:'it',state:'done'})],[his(),post()])),['it'],'a closed step does not');
 kept([task('it','50')],[his(),post()],{timer:{taskId:'it',startedAt:NOW-H}});kept([task('it','50')],[his(),post(),his({id:'h2',createdAt:NOW-H})]);
 kept([task('it','50')],[his(),post(),his({id:'d',createdAt:NOW-H,text:'Deny: invented.',replyTo:'p'})]);
 assert.deepEqual(ids(space([task('it','50')],[his(),post()]),talk(),['it']),['it'],'words typed and not saved bring it');
});
test('one at work, one it asked to close and closed ones are left to what already says so',()=>{
 for(const extra of[{state:'done'},{state:'dropped'},{state:'blocked'}])assert.deepEqual(finished(space([task('it','50',extra)],[his(),post()])),[]);
 const w=space([task('it','50')],[his(),post()]);assert.deepEqual(finished(w,talk({working:new Set(['it'])})),[]);assert.deepEqual(finished(w,talk({awaiting:new Set(['it'])})),[]);assert.deepEqual(finished(w,talk({review:false})),[],'nor where Review cannot show it');
});
test('Keep brings it back by its Priority until a newer such post, on every device, and an older build can read it',()=>{
 const w=space([task('it','50'),other],[his(),post()]),kept=structuredClone(w);assert.equal(m.dismissAwaiting(kept,'p',NOW),true);m.validate(kept);
 assert.deepEqual(finished(kept),[]);for(const c of[talk(),read()])assert.deepEqual(ids(kept,c),['it','other']);assert.deepEqual(finished(m.mergeWorkspaces(w,kept,w).workspace),[],'merged');
 const again=space([task('it','50'),other],[his(),post(),post({id:'p2',createdAt:NOW-H})],{awaitingDismissals:kept.awaitingDismissals});assert.deepEqual(finished(again),['it']);
 const own=space([task('it','50',{originSource:'agent:claude'}),other],[post({replyTo:null,answers:[]})].map(p=>{const x={...p};delete x.answers;return x;}));assert.deepEqual(ids(own),['other']);m.dismissAwaiting(own,'p',NOW);assert.deepEqual(ids(own),['it','other']);
});
