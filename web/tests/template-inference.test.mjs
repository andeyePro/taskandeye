import {test} from 'node:test';
import assert from 'node:assert/strict';
const {inferTemplate,parseTrip,itemKey,clustersOf,THRESHOLDS}=await import('../.test-output/template-inference.mjs');

test('a trip title gives its date, its length in days and its purposes; anything else is not a trip',()=>{
 assert.deepEqual(parseTrip('Packing 05/03/2025 - 2n Invented Town conference'),{date:Date.UTC(2025,2,5),days:3,answers:['conference']},'nights count one more day');
 assert.deepEqual(parseTrip('Packing 19/02/2020 - 2-3w Invented Shire bus'),{date:Date.UTC(2020,1,19),days:21,answers:['business']},'"bus" is business, a range its longer end');
 assert.deepEqual(parseTrip('Packing 06/09/23 - 2d Invented Castle bus CarCamp wedding'),{date:Date.UTC(2023,8,6),days:2,answers:['business','camping','wedding']});
 assert.deepEqual(parseTrip('Packing 26/12/2025 - 11 days Invented Hol'),{date:Date.UTC(2025,11,26),days:11,answers:['holiday']});
 assert.deepEqual(parseTrip('Packing 01/08/2025 Invented Place'),{date:Date.UTC(2025,7,1),days:null,answers:[]},'no length given');
 for(const title of['Next','Old','Packing list','Pack 01/08/2025 - 2d'])assert.equal(parseTrip(title),null,title);
});

test('an item is known across trips by its title without the not-taking mark, a ? or a count',()=>{
 assert.deepEqual(itemKey('6 socks'),{key:'socks',count:6,excluded:false});
 assert.deepEqual(itemKey('2x Thermal blanket'),{key:'thermal blanket',count:2,excluded:false});
 assert.deepEqual(itemKey('xShaver'),{key:'shaver',count:null,excluded:true});
 assert.deepEqual(itemKey('X Spare Jeans'),{key:'spare jeans',count:null,excluded:true});
 assert.deepEqual(itemKey('?Check free data'),{key:'check free data',count:null,excluded:false});
 assert.deepEqual(itemKey('Xylophone'),{key:'xylophone',count:null,excluded:false},'an x that starts a word is not a mark');
});

// An invented history: a master list and eight trips, each a copy pruned to what was taken.
let n=0;
const id=()=>'t'+(n++);
function tree(title,children=[],parent=null,out=[]){
 const self={id:id(),parent,title,state:'open'};out.push(self);
 for(const c of children)typeof c==='string'?out.push({id:id(),parent:self.id,title:c,state:'open'}):tree(c[0],c[1],self.id,out);
 return out;
}
const TRIPS=[
 ['Packing 01/01/2025 - 3 days Invented Glen camping',['Toothbrush','4 socks',['Camping bag',['Tent']],'Laptop']],
 ['Packing 15/01/2025 - 2 days Invented Moor camping',['Toothbrush','3 socks',['Camping bag',['Tent']],'Laptop']],
 ['Packing 01/02/2025 - 3 days Invented City bus',['Suit','Toothbrush','4 socks','Laptop']],
 ['Packing 01/03/2025 - 2 days Invented Town bus',['Suit','Toothbrush','3 socks','Laptop','xTent']],
 ['Packing 01/04/2025 - 4 days Invented Port conference bus',['Suit','Toothbrush','5 socks','Laptop']],
 ['Packing 01/05/2025 - 8 days Invented Coast Hol',['Toothbrush','9 socks','Sunscreen','Thermals']],
 ['Packing 01/06/2025 - 10 days Invented Isle Hol',['Toothbrush','11 socks','Sunscreen','Thermals']],
 ['Packing 01/07/2025 - 5 days Invented Bay Hol',['Toothbrush','6 socks','Sunscreen',['Excluded',['Thermals','Suit']]]],
];
function history(trips=TRIPS){
 n=0;
 const tasks=tree('Next',[['Car',['Suit','Toothbrush','6 socks','Sunscreen','Thermals','Laptop',['Camping bag',['Tent','Stowed in car']],['Wallet',['Stowed in jacket']]]]]);
 for(const [title,items] of trips)tree(title,items,null,tasks);
 return {tasks,template:tasks[0].id,find:title=>tasks.find(t=>t.title===title&&tasks.indexOf(t)<14).id};
}

test('the rule that best explains each item, with its evidence; an item taken every time gets none',()=>{
 const h=history(),r=inferTemplate(h.tasks,h.template);
 assert.equal(r.trips.length,8);
 const of=title=>r.suggestions.filter(s=>s.task===h.find(title));
 assert.deepEqual(of('Suit').map(s=>[s.tags,s.evidence]),[[['if:business'],'In 3 of 3 business trips, 0 of 3 others.']],'left out on the Bay holiday counts as not taken');
 assert.deepEqual(of('Sunscreen').map(s=>s.tags),[['if:holiday']]);
 assert.deepEqual(of('Laptop').map(s=>s.tags),[['not:holiday']]);
 assert.deepEqual(of('Thermals').map(s=>s.tags),[['if:days>5']],'taken on the two trips over five days only');
 assert.deepEqual(of('Camping bag').map(s=>s.tags),[['if:camping']],'the container carries the rule');
 assert.deepEqual(of('Tent'),[],'left to its container, which has the same rule');
 assert.deepEqual(of('Toothbrush'),[],'taken every time');
 assert.deepEqual(of('6 socks').map(s=>[s.newTitle,s.evidence]),[['{days+1} socks',"The count was the trip's days + 1 on 8 of 8 trips with a count."]]);
 assert.deepEqual(of('Stowed in car').map(s=>s.tags),[['stowed']]);
 assert.deepEqual(of('Stowed in jacket').map(s=>s.tags),[['stowed']]);
});

test('thin evidence gives no rule: too few trips, too few of a kind, or an item seen once',()=>{
 const two=history(TRIPS.slice(0,2)),r=inferTemplate(two.tasks,two.template);
 assert.deepEqual([...new Set(r.suggestions.map(s=>s.tags?.[0]))],['stowed'],'only the stowed steps, which need no history');
 const once=history([...TRIPS.slice(0,7),['Packing 01/10/2025 - 2 days Invented Wedding Hall wedding',['Toothbrush','3 socks','Laptop','Kilt']]]);
 const k=inferTemplate(once.tasks,once.template);
 assert.ok(!k.suggestions.some(s=>s.tags?.some(t=>t.includes('wedding'))),'one wedding trip is not enough for a rule');
 assert.equal(THRESHOLDS.answerTrips,2);
});

test('an item counts only from the trip it first appeared on: a list that grows is not evidence against it',()=>{
 // A drone added in June, then taken on every trip after.
 const trips=TRIPS.map(([title,items],i)=>[title,i>=4?[...items,'Drone']:items]);
 const h=history(trips);
 h.tasks.push({id:'drone',parent:h.tasks[1].id,title:'Drone',state:'open'});
 const r=inferTemplate(h.tasks,h.template);
 assert.deepEqual(r.suggestions.filter(s=>s.task==='drone'),[],'taken on every trip since it first appeared');
});

test('a tag the template already has, or a closed item, gets no suggestion',()=>{
 const h=history(),suit=h.tasks.find(t=>t.id===h.find('Suit'));
 suit.tags=['if:business'];
 const sun=h.tasks.find(t=>t.id===h.find('Sunscreen'));sun.state='done';
 const r=inferTemplate(h.tasks,h.template);
 assert.ok(!r.suggestions.some(s=>s.task===suit.id||s.task===sun.id));
 assert.throws(()=>inferTemplate(h.tasks,'missing'),/no such template/);
});

test('suggestions are grouped into asks: one per rule, one for counts and one for stowed steps, largest first, each sendable as a cluster',()=>{
 const h=history(),r=inferTemplate(h.tasks,h.template);
 assert.deepEqual(r.clusters.map(c=>[c.items.length,c.question]),[
  [2,'Make these 2 items a step you tick once the container is back in its place?'],
  [1,"Count this item from the trip's length? Worked out from your 8 past trips."],
  [1,'Pack this item only on business trips? Worked out from your 8 past trips.'],
  [1,'Pack this item only on camping trips? Worked out from your 8 past trips.'],
  [1,'Pack this item only on trips over 5 days? Worked out from your 8 past trips.'],
  [1,'Pack this item only on holiday trips? Worked out from your 8 past trips.'],
  [1,"Pack this item only when the trip isn't holiday? Worked out from your 8 past trips."],
 ]);
 for(const c of r.clusters){
  assert.equal(c.kind,'edit');
  for(const i of c.items)assert.ok(i.reason.length<=500&&(Array.isArray(i.fields.add_tags)||typeof i.fields.title==='string'));
 }
 const many=Array.from({length:450},(_,i)=>({task:'x'+i,title:'x',tags:['if:camping'],evidence:'e',score:1}));
 assert.deepEqual(clustersOf(many,8).map(c=>c.items.length),[200,200,50],'at most 200 items an ask');
 assert.equal(clustersOf(Array.from({length:30},(_,i)=>({task:'y'+i,title:'y',tags:[`if:a${i}`],evidence:'e',score:1})),8).length,20,'at most 20 asks');
});
