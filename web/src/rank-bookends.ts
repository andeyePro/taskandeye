import{type PriorityRanking,compareDecimal,isDecimalPriority,rankDrop,rankingTexts}from'./decimal-priority';
type Prioritised=Parameters<typeof rankDrop>[0][number];
// A place in the rank view's order without the moved task (a number: before that entry) or a bookend zone.
export type RankTarget=number|'above'|'inside'|'below';
type BookendMark='top'|'bottom'|'empty';
export const BOOKEND_LABEL='Importance 1 (default)';
const bar=(kind:string)=>`<div class="rank-bookend" role="separator" aria-label="${BOOKEND_LABEL}" data-rank-bookend="${kind}"><span aria-hidden="true">1 · default</span></div>`;
export const bookendHTML=(mark:BookendMark):string=>mark==='empty'?`<div class="rank-bookends-empty">${bar('top')}<div class="rank-bookend-slot" data-rank-bookend="slot" aria-hidden="true"></div>${bar('bottom')}</div>`:bar(mark);
// Which row each marker sits beside, for rows (ids) in view order with their ranking values: the top bookend before the first
// task at 1 and the bottom after the last; with none at 1, both together after the last task above 1 (or before the first row).
export function bookendMarks(ids:readonly string[],values:readonly string[]):Map<string,{before?:BookendMark;after?:BookendMark}>{
  const marks=new Map<string,{before?:BookendMark;after?:BookendMark}>(),n=ids.length,at=(i:number)=>{let m=marks.get(ids[i]);if(!m)marks.set(ids[i],m={});return m;};
  const first=values.findIndex(v=>compareDecimal(v,'1')<=0),end=values.findIndex(v=>compareDecimal(v,'1')<0),from=first<0?n:first,to=end<0?n:end;
  if(!n)return marks;
  if(from<to){at(from).before='top';at(to-1).after='bottom';}
  else if(from>0)at(from-1).after='empty';
  else at(0).before='empty';
  return marks;
}
// Where a drop on a row lands: on a task at 1, in the group; otherwise between its neighbours, except beside an empty slot,
// where the row's side says which bookend the task goes past.
export function rowDrop(order:readonly string[],value:(id:string)=>string,sibling:string,kind:'before'|'after'):RankTarget{
  if(value(sibling)==='1')return'inside';
  const at=order.indexOf(sibling)+(kind==='after'?1:0);
  return order.some(id=>value(id)==='1')||at!==order.filter(id=>compareDecimal(value(id),'1')>0).length?at:kind==='after'?'above':'below';
}
// Alt+Up / Alt+Down on a task: one step, and a bookend is a step. A task at 1 goes past the nearest bookend; one above or
// below 1 that reaches the group goes into it, as a drop on the row beyond would. Null at the very top or bottom.
export function rankStep(ranked:readonly string[],value:(id:string)=>string,id:string,up:boolean):RankTarget|null{
  const c=compareDecimal(value(id),'1'),next=ranked[ranked.indexOf(id)+(up?-1:1)];
  if(c===0)return up?'above':'below';
  if(next===undefined)return c>0===up?null:'inside';
  if(c>0&&!up&&compareDecimal(value(next),'1')<=0||c<0&&up&&compareDecimal(value(next),'1')>=0)return'inside';
  return rowDrop(ranked.filter(x=>x!==id),value,next,up?'before':'after');
}
// 1 divided by a canonical decimal, as a canonical decimal.
function reciprocal(v:string):string{
  const[whole,fraction='']=v.split('.'),m=BigInt(whole+fraction);
  if(m===0n)throw Error('A task under an importance 0 task always ranks last. Change the importance above it instead.');
  for(let places=0;places<=24;places++){
    const total=10n**BigInt(fraction.length+places);if(total%m)continue;
    const digits=(total/m).toString().padStart(places+1,'0'),text=places?`${digits.slice(0,-places)}.${digits.slice(-places)}`:digits;
    if(isDecimalPriority(text))return text;
  }
  throw Error('No importance ranks it at exactly 1 under its parent. Set its importance on the task instead.');
}
// The own number that ranks the task at exactly 1 (1 itself unless priorities multiply), as the change a drop makes.
function atOne(tasks:readonly Prioritised[],mode:PriorityRanking,moved:string):Map<string,string>{
  const task=tasks.find(t=>t.id===moved)!,texts=rankingTexts(tasks,mode),parent=mode==='multiplicative'?tasks.findIndex(t=>t.id===task.parent):-1;
  const own=parent<0?'1':reciprocal(texts[parent]);
  if(own===task.priority)return new Map();
  if(mode==='multiplicative'&&tasks.some(t=>t.parent===moved))throw Error('Its steps rank with it, so renumbering it would move them. Set its importance on the task instead.');
  return new Map([[moved,own]]);
}
export function bookendDrop(tasks:readonly Prioritised[],mode:PriorityRanking,order:readonly string[],moved:string,to:RankTarget):Map<string,string>{
  if(typeof to==='number')return rankDrop(tasks,mode,order,moved,to);
  if(to==='inside')return atOne(tasks,mode,moved);
  const texts=rankingTexts(tasks,mode),value=new Map(tasks.map((t,i)=>[t.id,texts[i]])),ones=order.filter(id=>value.get(id)==='1');
  if(ones.length)return rankDrop(tasks,mode,order,moved,to==='above'?order.indexOf(ones[0]):order.indexOf(ones[ones.length-1])+1);
  // Nothing else ranks 1: a stand-in at 1 marks the slot, so the drop lands strictly above or below it.
  const slot=order.filter(id=>compareDecimal(value.get(id)!,'1')>0).length,stand={id:'rank-bookend',parent:null,priority:'1'};
  return rankDrop([...tasks,stand],mode,[...order.slice(0,slot),stand.id,...order.slice(slot)],moved,to==='above'?slot:slot+1);
}
