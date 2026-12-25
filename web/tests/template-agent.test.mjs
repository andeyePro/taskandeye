import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
const h=await import('../.test-output/hosted.mjs');
const model=await import('../.test-output/model.mjs');
const{applyAction,undoAction}=await import('../.test-output/agent-exchange.mjs');
const{reviewLines,answersSummary}=await import('../.test-output/agent-review.mjs');
const{inferTemplate}=await import('../.test-output/template-inference.mjs');
const{checkProjection,problem}=await import('../scripts/hosted-agent/projection.mjs');
const{guide}=await import('../scripts/hosted-agent/guide.mjs');

const NOW=Date.UTC(2027,1,10,9);
const task=(id,extra={})=>({id,parent:null,title:'Invented '+id,context:'',action:'',priority:2,estimate:15,due:null,state:'open',holdUntil:0,dependencies:[],...extra});
function setup(){
 const w=model.workspace('empty');
 w.personal={version:1,humanId:'human',fixtureId:'fixture'};
 const trips=[['b1','Packing 01/02/2026 - 3 days Invented City bus',['Suit','Socks']],['b2','Packing 01/03/2026 - 2 days Invented Town bus',['Suit','Socks']],
  ['h1','Packing 01/04/2026 - 7 days Invented Coast Hol',['Socks','Sunscreen']],['h2','Packing 01/05/2026 - 9 days Invented Isle Hol',['Socks','Sunscreen']]];
 w.tasks=[task('templates',{title:'Templates'}),task('packing',{parent:'templates',title:'Packing list'}),task('suit',{parent:'packing',title:'Suit'}),task('socks',{parent:'packing',title:'Socks'}),
  task('sunscreen',{parent:'packing',title:'Sunscreen',tags:['agent:claude']}),task('done-item',{parent:'packing',title:'Old item',state:'done'}),
  ...trips.flatMap(([id,title,items])=>[task(id,{parent:'templates',title}),...items.map((x,i)=>task(`${id}-${i}`,{parent:id,title:x}))]),task('private',{title:'Invented private'})];
 model.declareFeatures(w);model.validate(w);
 let n=0;
 const x={journal:h.emptyJournal(),workspace:w,version:1,now:()=>NOW,order:()=>n++},c={account:'owner-account',workspace:'ws',id:'grant',root:'templates',personas:['claude']};
 const call=r=>h.applyAgentCall(x,c,{agent:'claude',...r});
 const owner=r=>h.ownerCall(x,c,r);
 const projection=()=>checkProjection(JSON.parse(JSON.stringify({...h.agentSnapshot(x,c),exchange:h.exchangeState(x,c),images:[],at:new Date(NOW).toISOString()})));
 return {x,c,call,owner,projection};
}
function ownerApplies(s){
 const done=[],dropped=[];
 for(const a of s.owner({action:'exchange'}).actions.filter(a=>a.applied_at===null)){const v=applyAction(s.x.workspace,a);if(v)done.push({id:a.id,...v});else dropped.push(a.id);}
 model.declareFeatures(s.x.workspace);s.x.workspace=model.validate(s.x.workspace);
 if(done.length)s.owner({action:'actions-applied',items:done});
 if(dropped.length)s.owner({action:'actions-dropped',ids:dropped});
 return {done,dropped};
}
const tags=(s,id)=>s.x.workspace.tasks.find(t=>t.id===id).tags;

test('Claude reads its suggestions from the projection and sends one as a cluster; Change all adds the rule tags, and Undo takes them off',()=>{
 const s=setup(),p=s.projection(),r=inferTemplate(p.tasks,'packing');
 assert.deepEqual(r.trips.map(t=>t.task).sort(),['b1','b2','h1','h2']);
 const business=r.clusters.find(c=>c.items.some(i=>i.task==='suit'));
 assert.deepEqual(business.items,[{task:'suit',fields:{add_tags:['if:business']},reason:'In 2 of 2 business trips, 0 of 2 others.'}]);
 assert.equal(problem({action:'cluster',...business},()=>NOW),null,'the CLI sends it as it is');
 const {cluster_id}=s.call({action:'cluster',...business,request_id:crypto.randomUUID()});
 const e=s.owner({action:'exchange'});
 assert.deepEqual(reviewLines(e,s.x.workspace).map(l=>[l.title,l.summary]),[['Change this one?',business.question],['Suit','In 2 of 2 business trips, 0 of 2 others.']]);
 assert.equal(s.owner({action:'cluster-resolve',cluster_id,decision:'apply'}).applied,1);
 const {done}=ownerApplies(s);
 assert.deepEqual(tags(s,'suit'),['if:business']);
 assert.deepEqual(done.map(d=>[d.before,d.after]),[[{},{tags:['if:business']}]]);
 const action=Object.values(s.x.journal.actions)[0];
 assert.equal(undoAction(s.x.workspace,{...action,before:done[0].before,after:done[0].after}),true);
 assert.equal(tags(s,'suit'),undefined,'Undo takes the tag off again');
 // A task with tags of its own keeps them; a tag it has already is not added twice.
 const t=setup(),sun=t.call({action:'cluster',question:'Invented: holidays only',kind:'edit',items:[{task:'sunscreen',fields:{add_tags:['if:holiday','not:business']}}]}).cluster_id;
 t.x.workspace.tasks.find(x=>x.id==='sunscreen').tags.push('not:business');
 t.owner({action:'cluster-resolve',cluster_id:sun,decision:'apply'});
 assert.equal(t.x.journal.clusters[sun].items[0].state,'skipped','changed since the ask was accepted, so it is skipped');
 const u=setup(),again=u.call({action:'cluster',question:'Invented',kind:'edit',items:[{task:'sunscreen',fields:{add_tags:['if:holiday']}}]}).cluster_id;
 u.owner({action:'cluster-resolve',cluster_id:again,decision:'apply'});ownerApplies(u);
 assert.deepEqual(tags(u,'sunscreen'),['agent:claude','if:holiday']);
});

test('an edit cluster adds only template rule tags: an agent tag, any other tag or another field beside them is refused, here and on the owner device',()=>{
 const s=setup(),edit=fields=>({action:'cluster',question:'Invented',kind:'edit',items:[{task:'suit',fields}]});
 for(const fields of[{add_tags:['agent:claude']},{add_tags:['urgent']},{add_tags:[]},{add_tags:'if:business'},{add_tags:['if:business','if:business']},{add_tags:Array.from({length:11},(_,i)=>`if:a${i}`)},{tags:['if:business']},{add_tags:['if:business'],priority:'now'}]){
  assert.throws(()=>s.call(edit(fields)),e=>e.code==='invalid_request',JSON.stringify(fields));
  assert.equal(problem(edit(fields),()=>NOW)?.field,'items',JSON.stringify(fields));
 }
 for(const ok of[['if:business'],['not:camping'],['if:days>7'],['if:days<3'],['stowed'],['check'],['if:family event']])assert.ok(s.call(edit({add_tags:ok})).cluster_id,ok[0]);
 assert.ok(s.call(edit({title:'{days+1} socks'})).cluster_id,'a count is a title change');
 assert.throws(()=>s.call({...edit({add_tags:['if:business']}),kind:'schedule'}),e=>e.code==='invalid_request','add_tags is an edit field only');
});

test('an edit cluster may also set the device a task needs: on:<device> replaces its device need, on:any clears it, and Undo puts it back',()=>{
 const s=setup(),edit=(task,add_tags)=>({action:'cluster',question:'Invented: needs a Mac',kind:'edit',items:[{task,fields:{add_tags}}]});
 for(const bad of[['on:toaster'],['On:Mac'],['on:null'],['on:mac','on:iphone'],['on:mac','on:any']]){
  assert.throws(()=>s.call(edit('suit',bad)),e=>e.code==='invalid_request',bad.join());
  assert.equal(problem(edit('suit',bad),()=>NOW)?.field,'items',bad.join());
 }
 for(const ok of[['on:mac'],['on:any'],['if:business','on:computer']])assert.equal(problem(edit('suit',ok),()=>NOW),null,ok.join());
 s.x.workspace.tasks.find(t=>t.id==='suit').tags=['if:business','on:iphone'];
 const mac=s.call(edit('suit',['on:mac'])).cluster_id;s.owner({action:'cluster-resolve',cluster_id:mac,decision:'apply'});
 const {done}=ownerApplies(s);
 assert.deepEqual(tags(s,'suit'),['if:business','on:mac'],'the device need is replaced; the rule stays');
 const any=s.call(edit('suit',['on:any'])).cluster_id;s.owner({action:'cluster-resolve',cluster_id:any,decision:'apply'});ownerApplies(s);
 assert.deepEqual(tags(s,'suit'),['if:business'],'on:any clears it and is not kept');
 const t=setup(),both=t.call(edit('sunscreen',['if:holiday','on:phone'])).cluster_id;t.owner({action:'cluster-resolve',cluster_id:both,decision:'apply'});ownerApplies(t);
 assert.deepEqual(tags(t,'sunscreen'),['agent:claude','if:holiday','on:phone']);
 const action=Object.values(s.x.journal.actions).find(a=>a.fields.add_tags[0]==='on:mac');
 s.x.workspace.tasks.find(t=>t.id==='suit').tags=['if:business','on:mac'];
 assert.equal(undoAction(s.x.workspace,{...action,before:done[0].before,after:done[0].after}),true);
 assert.deepEqual(tags(s,'suit'),['if:business','on:iphone'],'Undo puts the old need back');
 assert.match(guide('node agent.mjs'),/"add_tags":\["on:mac"\]\}; "on:any" clears it/);
});

test('fill_template: Claude fills in a template form, which creates nothing; the owner opens it from Review, or dismisses it',()=>{
 const s=setup(),request_id=crypto.randomUUID(),answers={place:'Invented City',days:4,purpose:'business',transport:'car',activities:['swimming'],partner:false};
 const fill={action:'fill_template',template:'packing',answers,title:'Packing 01/06/2027 - 4 days Invented City bus',session:'s1',request_id};
 assert.equal(problem(fill,()=>NOW),null);
 const before=s.x.workspace.tasks.length,first=s.call(fill);
 assert.deepEqual(Object.keys(first),['fill_id']);
 assert.deepEqual(s.call(fill),first,'a retry replays it');
 assert.equal(s.x.workspace.tasks.length,before,'nothing is created');
 const row=s.x.journal.fills[first.fill_id];
 assert.deepEqual([row.template,row.answers,row.agent,row.resolved_at],['packing',answers,'claude',null]);
 assert.deepEqual(s.projection().review.fills,[{fill_id:first.fill_id,template:'packing',state:'open'}]);
 const e=s.owner({action:'exchange'});
 assert.deepEqual(e.fills,[{id:first.fill_id,template:'packing',answers,title:fill.title,agent:'claude',at:NOW}]);
 const [line]=reviewLines(e,s.x.workspace);
 assert.deepEqual([line.group,line.verb,line.title,line.summary,line.task,line.fill,line.approve,line.reopen,line.undo],['waiting','Filled in',fill.title,'Invented City · 4 days · business · car · swimming','packing',first.fill_id,false,false,false]);
 for(const bad of[{action:'fill-resolve',fill_id:first.fill_id,decision:'created'},{action:'fill-resolve',fill_id:first.fill_id,decision:'dismissed',task:'trip'},{action:'fill-resolve',fill_id:first.fill_id,decision:'kept'},{action:'fill-resolve',fill_id:'missing',decision:'dismissed'}])
  assert.throws(()=>s.owner(bad),e=>e.code==='invalid_request',JSON.stringify(bad));
 assert.deepEqual(s.owner({action:'fill-resolve',fill_id:first.fill_id,decision:'created',task:'trip'}),{fill_id:first.fill_id,decision:'created'});
 assert.deepEqual(s.owner({action:'fill-resolve',fill_id:first.fill_id,decision:'dismissed'}),{fill_id:first.fill_id,decision:'created'},'decided once');
 assert.deepEqual(s.projection().review.fills,[{fill_id:first.fill_id,template:'packing',state:'created',task:'trip'}]);
 assert.deepEqual(s.owner({action:'exchange'}).fills,[]);
 const other=s.call({action:'fill_template',template:'packing',answers:{days:2}}).fill_id;
 assert.deepEqual(s.owner({action:'fill-resolve',fill_id:other,decision:'dismissed'}),{fill_id:other,decision:'dismissed'});
 assert.equal(s.projection().review.fills[1].state,'dismissed');
});

test('fill_template checks: a template in scope and open, answers named in lower case and short, and at most 20 waiting',()=>{
 const s=setup(),fill=r=>s.call({action:'fill_template',template:'packing',answers:{days:3},...r});
 assert.throws(()=>fill({template:'private'}),e=>e.code==='wrong_scope');
 assert.throws(()=>fill({template:'done-item'}),e=>e.code==='invalid_request');
 const bad=[{Place:'x'},{place:''},{place:'x'.repeat(501)},{days:-1},{days:1.5},{activities:['x'.repeat(61)]},{activities:[1]},{nested:{a:1}},Object.fromEntries(Array.from({length:41},(_,i)=>['a'+i,1]))];
 for(const answers of bad){
  assert.throws(()=>fill({answers}),e=>e.code==='invalid_request',JSON.stringify(answers).slice(0,60));
  assert.equal(problem({action:'fill_template',template:'packing',answers},()=>NOW)?.field,'answers',JSON.stringify(answers).slice(0,60));
 }
 assert.throws(()=>fill({title:''}),e=>e.code==='invalid_request');
 assert.throws(()=>fill({extra:1}),e=>e.code==='invalid_request');
 for(let i=0;i<20;i++)fill();
 assert.throws(()=>fill(),e=>e.code==='invalid_request'&&e.detail.limit==='open_fills');
});

test('the agent learns both calls from help, and its answers read back in words',()=>{
 const help=guide('node agent.mjs');
 assert.match(help,/template_suggestions \{template\}/);
 assert.match(help,/fill_template \{template,answers,title\?\}/);
 assert.match(help,/"add_tags":\["if:camping"\]/);
 assert.equal(answersSummary({place:'Invented Glen',nights:2,camping:true,swimming:false,activities:[]}),'Invented Glen · 2 nights · camping');
 assert.equal(answersSummary({days:4,place:'Invented City',purpose:'business',transport:'car'}),'Invented City · 4 days · business · car','the exchange sorts the names; the form’s order comes back');
 assert.equal(problem({action:'template_suggestions',template:'packing'},()=>NOW),null);
 assert.equal(problem({action:'template_suggestions'},()=>NOW).field,'template');
});
