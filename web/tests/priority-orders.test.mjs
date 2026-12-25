// The side panel's orders (src/priority-orders.ts): the open tasks by Priority, Importance or Urgency, each the same figure as the
// task's flag shows, read together in one go. Invented tasks only.
import{test}from'node:test';import assert from'node:assert/strict';
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const{loadApp}=await import('./helpers/app-module.mjs'),model=await import('../.test-output/model.mjs');
const{orderedBy,priorityFactors,rankOrder}=await loadApp("export * from './src/priority-orders.ts';export{priorityFactors}from'./src/priority-navigation.ts';export{rankOrder}from'./src/decimal-priority.ts';");
const now=Date.UTC(2026,11,1,10),open=t=>t.state==='open'||t.state==='blocked';
const task=(id,priority,extra={})=>({...model.newTask('Invented '+id),id,priority,...extra});
const workspace=tasks=>{const w=model.workspace('empty');w.tasks=tasks;w.priorityPolicy='decimal-v1';return w;};
const w=workspace([task('low','0.5'),task('top','3'),task('late','1',{due:now+3*3600000,estimate:120}),task('done','9',{state:'done'}),task('step','2',{parent:'top'})]);
test('each order puts its own highest first, closed tasks left out of the two that go by time',()=>{
 assert.deepEqual(orderedBy(w,'importance',open,now).ids,rankOrder(w.tasks,'multiplicative'));
 for(const by of ['priority','urgency']){
  const{ids,factors}=orderedBy(w,by,open,now),values=ids.map(id=>factors.get(id)[by]);
  assert.deepEqual([...ids].sort(),['late','low','step','top']);assert.ok(values.every((v,i)=>!i||values[i-1]>=v),`${by}: ${values}`);
 }
 assert.equal(orderedBy(w,'urgency',open,now).ids[0],'late');
});
test('the figures are those the flag reads one at a time',()=>{
 const{factors}=orderedBy(w,'priority',open,now);for(const[id,f]of factors)assert.deepEqual(f,priorityFactors(w,id,now,new Set()));
});
const DAY=86400000,ids=(w,by='urgency')=>orderedBy(w,by,open,now).ids;
test('Urgency: at the most it can be, the longest overdue first, then the nearest deadline; Importance plays no part',()=>{
 const w=workspace([task('today','90',{due:now-60000}),task('soon','50',{due:now+20*60000,estimate:60}),task('nine','0.1',{due:now-15*DAY}),task('zero','0',{hardDeadline:now-20*DAY}),task('none','99'),task('week','80',{due:now+7*DAY})]);
 assert.deepEqual(ids(w),['zero','nine','today','soon','week','none']);
 const f=orderedBy(w,'urgency',open,now).factors;for(const id of ['zero','nine','today','soon'])assert.equal(f.get(id).urgency,1000);
 for(const t of w.tasks)t.priority=String(100-Number(t.priority));assert.deepEqual(ids(w),['zero','nine','today','soon','week','none'],'the same whatever their Importance');
 assert.deepEqual(ids({...w},'priority').slice(0,1),['zero'],'Priority keeps its own rule: Importance decides among them');
});
test('a deadline taken from a parent counts as its parent’s date, and one a task is needed by as that',()=>{
 const w=workspace([task('mine','9',{due:now-3*DAY}),task('trip','1',{due:now-10*DAY}),task('pack','1',{parent:'trip',due:now-DAY}),task('ship','1',{hardDeadline:now-5*DAY,dependencies:['parts'],estimate:60}),task('parts','1',{estimate:30})]),{ids:order,factors}=orderedBy(w,'urgency',open,now);
 assert.deepEqual(order,['trip','pack','parts','ship','mine']);assert.equal(factors.get('pack').deadline.from.id,'trip');assert.equal(factors.get('pack').deadline.at,now-10*DAY);
 assert.equal(factors.get('parts').deadline.needed.id,'ship');assert.equal(factors.get('parts').deadline.at,now-5*DAY-60*60000);assert.equal(factors.get('mine').deadline.from,undefined);
});
test('where nothing tells them apart, the outline’s order, not Importance',()=>{
 const w=workspace([task('b','1'),task('a','1'),task('c','2'),task('under','9',{parent:'b'}),task('d','1',{due:now-DAY}),task('e','7',{due:now-DAY})]);assert.deepEqual(ids(w),['d','e','b','under','a','c']);assert.equal(ids(w,'priority')[0],'e');
});
