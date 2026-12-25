import{test}from'node:test';import assert from'node:assert/strict';
const{workspace,newTask,validate,declareFeatures}=await import('../.test-output/model.mjs');
const{parseCondition,formatCondition,isConditionTag,answerKey,renderQuantities,hasQuantity}=await import('../.test-output/template-conditions.mjs');
const{templates,templatesFolder,isTemplate,templateForm,givenAnswers,tripLength,copyTitle,previewCount,fromTemplate}=await import('../.test-output/templates.mjs');

// An invented packing template: luggage with pockets and items, some conditional, inside a Templates folder.
function fixture(){
 const w=workspace('empty'),tasks=[];
 const add=(title,parent,tags)=>{const t=newTask(title,parent?.id??null,w);if(tags)t.tags=tags;tasks.push(t);return t;};
 const folder=add('Templates'),pack=add('Packing list',folder),other=add('Weekly review',folder);
 const prep=add('Preparation',pack);add('Charge phone',prep);add('?Check spare battery',prep,['check']);
 const bag=add('Invented holdall',pack),main=add('Main compartment',bag);
 add('{days+1} socks',main);add('{nights} shirts',main);add('{days max 3} jumpers',main);add('{days-3} spare towels',main);
 add('Swimming kit',main,['if:swimming']);add('Suit',main,['if:business','if:family event']);add('Sandals',main,['not:camping']);
 add('Big coat',main,['if:days>5']);add('Day pack',main,['if:days<3']);add('Invented charger',main,['if:train','if:plane']);
 add('Check passport',main,['check']);
 const tent=add('Camping box',pack,['if:camping']);add('Tent',tent);add('Stove',tent);
 const pocket=add('Front pocket',bag);add('Snorkel',pocket,['if:swimming']);
 const car=add('In car',pack),kit=add('Car kit',car);add('Torch',kit);add('Stowed in car',kit,['stowed']);
 add('Step one',other);
 const done=add('Old done item',main);done.state='done';const dropped=add('Dropped item',main);dropped.state='dropped';
 add('Unrelated task');
 w.tasks=tasks;declareFeatures(w);
 return{w:validate(w),folder,pack,other,prep,bag,main,tent,car,kit};
}
const ANSWERS={date:'2030-06-14',length:4,unit:'days',place:'Invented Bay',purpose:'holiday',transport:'car',activities:[],people:''};
const titles=(w,root)=>{const out=[],walk=(id,d)=>{for(const t of w.tasks.filter(t=>t.parent===id)){out.push('  '.repeat(d)+t.title);walk(t.id,d+1);}};walk(root,0);return out;};

test('the tag grammar parses and formats every condition, and leaves other tags alone',()=>{
 assert.deepEqual(parseCondition('if:camping'),{kind:'if',answer:'camping'});
 assert.deepEqual(parseCondition('not:Family  Event'),{kind:'not',answer:'family event'});
 assert.deepEqual(parseCondition('if:days>7'),{kind:'length',unit:'days',op:'>',n:7});
 assert.deepEqual(parseCondition('if: nights < 2'),{kind:'length',unit:'nights',op:'<',n:2});
 assert.deepEqual(parseCondition('check'),{kind:'check'});assert.deepEqual(parseCondition('stowed'),{kind:'stowed'});
 for(const tag of['agent:claude','if:','not:  ','camping','Check','if:days>','urgent'])assert.equal(parseCondition(tag),null,tag);
 for(const tag of['if:camping','not:family event','if:days>7','if:nights<2','check','stowed'])assert.equal(formatCondition(parseCondition(tag)),tag);
 assert.equal(formatCondition({kind:'if',answer:' Swimming '}),'if:swimming');
 assert.equal(isConditionTag('if:car'),true);assert.equal(isConditionTag('agent:codex'),false);
 assert.equal(answerKey('  Family\tEvent '),'family event');
});

test('quantity placeholders work out from the trip length, cap with max, and drop a task that comes to nothing',()=>{
 const l={days:4,nights:3};
 assert.equal(renderQuantities('{days+1} socks',l),'5 socks');assert.equal(renderQuantities('{nights} shirts',l),'3 shirts');
 assert.equal(renderQuantities('{days + 2 max 5} pairs',l),'5 pairs');assert.equal(renderQuantities('{days max 3} jumpers',l),'3 jumpers');
 assert.equal(renderQuantities('{days-4} towels',l),null);assert.equal(renderQuantities('{nights-1} {days} mixed',l),'2 4 mixed');
 assert.equal(renderQuantities('Braces {kept} and {weeks}',l),'Braces {kept} and {weeks}','other braces stay as typed');
 assert.equal(hasQuantity('{days} socks'),true);assert.equal(hasQuantity('{kept}'),false);
});

test('Templates is a top-level task, and its direct children are the templates',()=>{
 const{w,folder,pack,other,main}=fixture();
 assert.equal(templatesFolder(w).id,folder.id);
 assert.deepEqual(templates(w).map(t=>t.id),[pack.id,other.id]);
 assert.equal(isTemplate(w,pack.id),true);assert.equal(isTemplate(w,main.id),false);
 const x=structuredClone(w);x.tasks.find(t=>t.id===folder.id).title='  templates ';assert.equal(templatesFolder(validate(x)).id,folder.id,'any case and spacing');
 x.tasks.find(t=>t.id===folder.id).archivedAt=1;assert.deepEqual(templates(validate(x)),[],'an archived folder holds no templates');
});

test('the form offers purpose and transport, and an activity for every other answer the template uses',()=>{
 const{w,pack,other}=fixture(),form=templateForm(w,pack.id);
 assert.equal(form.packing,true);assert.equal(form.title,'Packing list');
 assert.deepEqual(form.purposes,['business','holiday','family event']);assert.deepEqual(form.transports,['car','train','plane','bus']);
 assert.deepEqual(form.activities,['camping','swimming']);
 const plain=templateForm(w,other.id);assert.equal(plain.packing,false);assert.deepEqual(plain.activities,[]);
 assert.throws(()=>templateForm(w,crypto.randomUUID()),/no longer in Templates/);
});

test('the answers given include ticked and typed activities and the people coming',()=>{
 assert.deepEqual([...givenAnswers({...ANSWERS,purpose:'Business',transport:'Train',activities:['Swimming','kayaking, Astro'],people:'Jo & Sam and Alex'})].sort(),
  ['alex','astro','business','jo','kayaking','sam','swimming','train']);
 assert.deepEqual(tripLength({length:4,unit:'days'}),{days:4,nights:3});assert.deepEqual(tripLength({length:2,unit:'nights'}),{days:3,nights:2});
 assert.deepEqual(tripLength({length:0,unit:'days'}),{days:0,nights:0});
});

test('the copy is named as the packing lists are, and another template gets its own name and the date',()=>{
 assert.equal(copyTitle({title:'Packing list',packing:true},{...ANSWERS,purpose:'family event',people:'Jo'}),'Packing 14/06/2030 - 4 days Invented Bay Family event with Jo');
 assert.equal(copyTitle({title:'Packing list',packing:true},{...ANSWERS,length:1,unit:'nights',place:'',purpose:''}),'Packing 14/06/2030 - 1 night');
 assert.equal(copyTitle({title:'Weekly review',packing:false},{...ANSWERS,purpose:''}),'Weekly review 14/06/2030 Invented Bay');
});

test('a holiday by car keeps untagged items, works out quantities and drops what does not fit',()=>{
 const{w,pack,folder}=fixture(),before=JSON.stringify(w);
 const{workspace:out,rootId,count}=fromTemplate(w,pack.id,ANSWERS);
 assert.equal(JSON.stringify(w),before,'the input is unchanged');
 const root=out.tasks.find(t=>t.id===rootId);
 assert.equal(root.title,'Packing 14/06/2030 - 4 days Invented Bay Holiday');assert.equal(root.parent,folder.parent,'beside the Templates folder');
 assert.deepEqual(titles(out,rootId),[
  'Preparation','  Charge phone','  ?Check spare battery','  Check passport',
  'Invented holdall','  Main compartment','    5 socks','    3 shirts','    3 jumpers','    1 spare towels','    Sandals','    Old done item',
  'In car','  Car kit','    Torch','    Stowed in car',
 ]);
 assert.equal(count,titles(out,rootId).length);assert.equal(previewCount(w,pack.id,ANSWERS),count);
 const copies=out.tasks.filter(t=>!w.tasks.some(x=>x.id===t.id));
 assert.equal(copies.length,count+1);
 for(const t of copies){assert.equal(t.state,'open');assert.equal(t.tags,undefined);assert.equal(t.assignedActorId,undefined);}
 assert.equal(out.tasks.find(t=>t.title==='Stowed in car'&&copies.includes(t)).state,'open','a stowed step starts unticked');
 assert.equal(out.tasks.filter(t=>t.title==='Front pocket').length,1,'a pocket whose items were all left out is left out of the copy');
 assert.equal(out.tasks.filter(t=>t.title==='Dropped item').length,1,'dropped template tasks are not copied');
});

test('answers bring in tagged items: activities, purposes, transport, length and not: tags',()=>{
 const{w,pack}=fixture();
 const got=a=>{const r=fromTemplate(w,pack.id,{...ANSWERS,...a});return titles(r.workspace,r.rootId).map(s=>s.trim());};
 const camp=got({activities:['camping','swimming'],length:7});
 for(const t of['Camping box','Tent','Stove','Swimming kit','Front pocket','Snorkel','Big coat','8 socks'])assert.ok(camp.includes(t),t);
 assert.ok(!camp.includes('Sandals'),'not:camping leaves sandals out');assert.ok(!camp.includes('Day pack'));
 const work=got({purpose:'Business',transport:'train',length:2});
 for(const t of['Suit','Invented charger','Day pack','3 socks','1 shirts','2 jumpers'])assert.ok(work.includes(t),t);
 assert.ok(!work.includes('1 spare towels')&&!work.some(t=>t.endsWith('spare towels')),'a quantity of 0 or less leaves the item out');
 assert.ok(got({purpose:'family event'}).includes('Suit'),'any one of several if: tags is enough');
 assert.ok(got({people:'Camping'}).includes('Tent'),'people are answers too');
});

test('the copy goes where it is put, and refuses a place or template that has gone',()=>{
 const{w,pack,other,main}=fixture();
 const into=fromTemplate(w,pack.id,ANSWERS,main.id);assert.equal(into.workspace.tasks.find(t=>t.id===into.rootId).parent,main.id);
 const top=fromTemplate(w,pack.id,ANSWERS,null);assert.equal(top.workspace.tasks.find(t=>t.id===top.rootId).parent,null);
 assert.throws(()=>fromTemplate(w,pack.id,ANSWERS,crypto.randomUUID()),/no longer there/);
 assert.throws(()=>fromTemplate(w,main.id,ANSWERS),/no longer in Templates/);
 const plain=fromTemplate(w,other.id,{...ANSWERS,place:''});
 assert.deepEqual(titles(plain.workspace,plain.rootId),['Step one']);assert.equal(plain.workspace.tasks.find(t=>t.id===plain.rootId).title,'Weekly review 14/06/2030 Holiday');
});

test('a copy whose title would be longer than a task title can hold is refused and adds nothing',()=>{
 const{w,pack,main}=fixture(),long='Invented long item '.repeat(30);
 assert.throws(()=>fromTemplate(w,pack.id,{...ANSWERS,place:long}),/can’t be a task’s title.*Nothing has been added/);
 const item=newTask(long,main.id,w),held=validate({...w,tasks:[...w.tasks,item]});
 assert.throws(()=>fromTemplate(held,pack.id,ANSWERS),/“Invented long item Invented long item In…” can’t be/);
});

test('a template without a Preparation step keeps its check tasks where they are',()=>{
 const{w,pack,prep}=fixture(),x=structuredClone(w);x.tasks.find(t=>t.id===prep.id).title='Before leaving';
 const{workspace:out,rootId}=fromTemplate(validate(x),pack.id,ANSWERS),list=titles(out,rootId);
 assert.ok(list.includes('    Check passport'),'still in the main compartment');
});

test('copied tasks keep notes, kind and estimate, and use the workspace priority policy',()=>{
 const{w,pack}=fixture(),x=structuredClone(w),charge=x.tasks.find(t=>t.title==='Charge phone');
 charge.context='Invented note';charge.kind='step';charge.estimate=5;charge.completable=true;declareFeatures(x);
 const{workspace:out,rootId}=fromTemplate(validate(x),pack.id,ANSWERS),copy=out.tasks.find(t=>t.title==='Charge phone'&&t.id!==charge.id);
 assert.equal(copy.context,'Invented note');assert.equal(copy.kind,'step');assert.equal(copy.estimate,5);assert.equal(copy.completable,true);
 assert.equal(out.tasks.find(t=>t.id===rootId).priority,newTask('x',null,out).priority);
});
