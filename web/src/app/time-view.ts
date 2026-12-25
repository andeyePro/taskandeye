// The Time window: Time&I's timeline and donut (timeandeye TimelineView.swift, SpentView.swift, TimeViewChrome.swift,
// MonthCalendar.swift), drawn from Task&I's own entries: time counted while away, recorded by hand or sent by Time&I,
// and focused time. The two views flip in place; each one's small preview of the other is the way across.
// Read-only apart from deleting time recorded by hand, as the task's own log allows.
import{nextCorner}from'./next-corner';
import{trueNow}from'../clock';
import{type Period,PERIODS,type Selection,type Slice,DAY,addDays,angles,band,clampView,currentBlock,hm,indexAt,latestBlock,matchingPeriod,metrics,periodRange,polarAngle,projectColour,resolve,spentNodes,startOfDay,taskColour,tickStep,timeSlices,type Node}from'../time-view-data';
import{deletableTimeEntry,deleteTimeEntry}from'../model';
import{derivedColour,isHex}from'../participants';
import{mix}from'../themes';
import{escapeHtml as esc}from'../plain-links';
import{taskLink}from'../navigation';
import{local,render,workspaceView,onSaved}from'./state';
import{error}from'./dom';
import{undoable,undoNotice}from'./undo';
import{timeKept}from'../record-undo';
import{focusSession}from'./focus-time';
import{focusTimeOn}from'./focus-setting';
import{coarsePointer}from'../keyboard-shortcuts';
import'./time-view.css';

type View='timeline'|'spent';
const st={view:'timeline' as View,start:0,span:DAY,editing:null as string|null,selection:new Set<string>(),anchor:null as string|null,
 selStart:0,selEnd:0,preset:'today' as Period|null,calendar:true,calMonth:0,hover:{} as Selection,pinned:{} as Selection,hideFocused:false};
let dialog:HTMLDialogElement|null=null,barWidth=900,tick:ReturnType<typeof setInterval>|undefined,lastSpent=0;

const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const I={back:icon('<path d="M12.5 4 6.5 10l6 6"/>'),fwd:icon('<path d="m7.5 4 6 6-6 6"/>'),zoomOut:icon('<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4M6 8.5h5"/>'),zoomIn:icon('<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4M6 8.5h5M8.5 6v5"/>'),close:icon('<path d="M5 5l10 10M15 5 5 15"/>'),calendar:icon('<rect x="3" y="4.5" width="14" height="12" rx="1.5"/><path d="M3 8h14M7 2.5v4M13 2.5v4"/>'),trash:icon('<path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10"/>')};
const clock=(t:number):string=>new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const dayLabel=(t:number):string=>new Date(t).toLocaleDateString([],{day:'numeric',month:'short',year:'numeric'});
const title=(id:string):string=>local.workspace.tasks.find(t=>t.id===id)?.title||'Deleted task';
const rootOf=(id:string):string=>{const byId=new Map(local.workspace.tasks.map(t=>[t.id,t]));let t=byId.get(id);for(let i=0;t?.parent&&byId.has(t.parent)&&i<1000;i++)t=byId.get(t.parent);return t?.id??id;};
const chosen=(id:string)=>undefined;
const colour=(taskId:string):string=>chosen(taskId)??taskColour(rootOf(taskId),taskId);
const wedgeColour=(id:string):string=>chosen(id)??projectColour(id);
// Tasks side by side in the donut with one chosen colour are told apart by a lighter or darker shade of it.
const ringColour=(project:string,id:string):string=>{const c=chosen(id);return c?mix(c,id.charCodeAt(id.length-1)%2?'#ffffff':'#000000',.08*(id.charCodeAt(0)%4)):taskColour(project,id);};
const slices=(now=trueNow()):Slice[]=>{const f=focusTimeOn()?focusSession():null;return timeSlices(local.workspace,now,{focus:f&&{id:f.id,taskId:f.taskId,start:f.start}});};
const kindText=(s:Slice):string=>s.kind==='focused'?'Focused, while you worked here':s.live?'Counting while away':s.entry?.source==='manual'?'Recorded by hand':s.entry?.source==='time&i'?'From Time&I':'Counted while away';
// The readable label colour on a slice: dark on a light colour, white on a dark one (SpentView.readableText).
function readable(hsl:string):string{
 if(isHex(hsl))return derivedColour(hsl).on;
 const m=/hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)/.exec(hsl);if(!m)return'#fff';const h=+m[1],s=+m[2]/100,l=+m[3]/100;
 const f=(n:number)=>{const k=(n+h/30)%12;return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1));};
 return 0.299*f(0)+0.587*f(8)+0.114*f(4)>0.6?'#000':'#fff';
}

// ---- Timeline -------------------------------------------------------------------------------------------------
const viewEnd=()=>st.start+st.span;
function clamp():void{[st.start,st.span]=clampView(st.start,st.span,Date.now());}
function showToday():void{st.start=startOfDay(Date.now());st.span=addDays(st.start,1)-st.start;clamp();}
function zoomToLatestBlock():void{
 const now=Date.now(),b=latestBlock(slices(now).filter(s=>s.end>now-2*DAY));
 if(!b){showToday();return;}
 const pad=Math.max((b.end-b.start)*0.1,300_000);st.start=b.start-pad;st.span=b.end-st.start+pad;clamp();
}
function pan(days:number):void{st.start=addDays(st.start,days);st.editing=null;st.selection.clear();clamp();}
function zoomAround(anchor:number,factor:number):void{const frac=st.span?(anchor-st.start)/st.span:0.5;st.span*=factor;st.start=anchor-frac*st.span;clamp();}
function focusOn(s:Slice):void{const dur=Math.max(s.end-s.start,60_000),pad=Math.max(dur*0.5,300_000);st.start=s.start-pad;st.span=dur+2*pad;clamp();st.editing=s.id;st.selection=new Set([s.id]);st.anchor=s.id;}
const viewportLabel=():string=>{const a=startOfDay(st.start),b=startOfDay(viewEnd()-1);return a===b?dayLabel(st.start):`${new Date(st.start).toLocaleDateString([],{day:'numeric',month:'short'})} – ${dayLabel(viewEnd()-1)}`;};
const pct=(t:number):number=>(t-st.start)/st.span*100;
function ticks():string{
 // Time&I's step, widened until the labels have room on a narrow bar.
 let step=tickStep(st.span);while(st.span/step*48>barWidth&&step<7*DAY)step*=2;
 const anchor=startOfDay(st.start),first=anchor+Math.floor((st.start-anchor)/step)*step,out=[];
 for(let t=first;t<viewEnd()+step;t+=step){
  const d=new Date(t),midnight=d.getHours()===0&&d.getMinutes()===0;
  out.push(`<div class="tv-tick${midnight?' midnight':''}" data-css="left:${pct(t)}%"><span>${midnight?d.toLocaleDateString([],{day:'numeric',month:'short'}):clock(t)}</span></div>`);
 }
 return out.join('');
}
function sliceHtml(s:Slice):string{
 const x0=pct(s.start),w=Math.max((s.end-s.start)/st.span*100,0.3),px=w/100*barWidth,c=colour(s.taskId),selected=st.selection.has(s.id)||st.editing===s.id;
 return `<button type="button" class="tv-slice ${s.kind}${s.live?' live':''}${selected?' selected':''}" data-slice="${esc(s.id)}" data-css="left:${x0}%;width:${w}%;--c:${c};--fg:${readable(c)}" title="${esc(`${title(s.taskId)}  ${clock(s.start)} – ${clock(s.end)}\n${kindText(s)}`)}" aria-label="${esc(`${title(s.taskId)}, ${clock(s.start)} to ${clock(s.end)}, ${kindText(s)}`)}">${px>44?`<span>${esc(title(s.taskId))}</span>`:''}</button>`;
}
function miniPie(nodes:Node[],size:number):string{
 const total=nodes.reduce((a,n)=>a+n.ms,0),c=size/2;if(!total)return`<svg class="tv-mini" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${c-1}" class="tv-mini-empty"/></svg>`;
 const list=angles(nodes.map(n=>n.ms),total);
 return `<svg class="tv-mini" viewBox="0 0 ${size} ${size}" aria-hidden="true">${nodes.map((n,i)=>`<path d="${wedge(c,c,c,list[i][0],list[i][1])}" fill="${wedgeColour(n.id)}"/>`).join('')}<circle cx="${c}" cy="${c}" r="${size*0.28}" class="tv-hole"/></svg>`;
}
function timelineHtml(now:number):string{
 const all=slices(now),shown=all.filter(s=>s.end>st.start&&s.start<viewEnd());
 const tracked=shown.reduce((a,s)=>a+Math.min(s.end,viewEnd())-Math.max(s.start,st.start),0);
 const[t0,t1]=periodRange('today',now,now),today=spentNodes(local.workspace,all,t0,t1),todayTotal=today.reduce((a,n)=>a+n.ms,0);
 const editing=st.editing?all.find(s=>s.id===st.editing):undefined;
 const selected=all.filter(s=>st.selection.has(s.id));
 return `<header class="tv-head">
  <button type="button" data-k="back" aria-label="Back a day" title="Back a day (⌘[)">${I.back}</button><h2 id="time-title" class="tv-label">${esc(viewportLabel())}</h2><button type="button" data-k="fwd" aria-label="Forward a day" title="Forward a day (⌘])" ${viewEnd()>=now?'disabled':''}>${I.fwd}</button>
  <span class="tv-gap"></span>
  <button type="button" data-k="zoom-out" aria-label="Zoom out" title="Zoom out (⌘−)">${I.zoomOut}</button><button type="button" data-k="zoom-in" aria-label="Zoom in" title="Zoom in (⌘+)">${I.zoomIn}</button>
  <button type="button" data-k="block" class="tv-word" title="Zoom to the latest run of work (⌘B)">Block</button><button type="button" data-k="today" class="tv-word" title="Today, midnight to now (⌘0)">Today</button>
  <span class="tv-muted">tracked: ${hm(tracked)}</span><span class="tv-gap"></span>
  <button type="button" data-k="to-spent" class="tv-mini-button" aria-label="Today’s breakdown: open the donut" title="Today’s breakdown — click for the donut (⌘\\)">${miniPie(today,22)}</button><span class="tv-muted">today ${hm(todayTotal)}</span>
  <button type="button" data-k="close" class="tv-close" aria-label="Close" title="Close">${I.close}</button></header>
 <div class="tv-bar" data-k="bar" tabindex="0" role="group" aria-label="Timeline: arrows move between slices, Return opens one">${ticks()}${shown.map(sliceHtml).join('')}</div>
 ${selected.length>1&&!editing?selectionBar(selected):''}
 ${editing?editorHtml(editing):`<p class="tv-hint">${shown.length?coarsePointer()?'Press a slice for its task and times. Drag to move along; pinch to zoom.':'Click a slice for its task and times. Scroll or drag to move along; pinch or ⌘ scroll to zoom.':'Nothing tracked here. Time gathers while you work on a task, and while it counts for you away.'}</p>`}`;
}
function selectionBar(list:Slice[]):string{
 const total=list.reduce((a,s)=>a+s.end-s.start,0),deletable=list.every(s=>s.entry&&deletableTimeEntry(s.entry));
 return `<div class="tv-panel tv-selection"><strong>${list.length} slices</strong><span class="tv-muted">${hm(total)} selected</span>${deletable?`<button type="button" data-k="delete" class="tv-danger">${I.trash}Delete</button>`:''}<button type="button" data-k="clear" aria-label="Clear the selection" title="Clear the selection">${I.close}</button></div>`;
}
function editorHtml(s:Slice):string{
 const c=colour(s.taskId),deletable=!!s.entry&&deletableTimeEntry(s.entry);
 return `<section class="tv-panel tv-editor" aria-label="Slice">
  <div class="tv-editor-head"><span class="tv-swatch" data-css="--c:${c}"></span><a href="${esc(taskLink(local.workspace.id,s.taskId))}" data-k="open-task">${esc(title(s.taskId))}</a>${s.live?'<span class="tv-live">live</span>':''}<span class="tv-gap"></span><button type="button" data-k="close-editor" aria-label="Close" title="Close (esc)">${I.close}</button></div>
  <dl class="tv-times"><div><dt>Start</dt><dd>${clock(s.start)}</dd></div><div><dt>End</dt><dd>${s.live?'now':clock(s.end)}</dd></div><div><dt>Duration</dt><dd>${hm(s.end-s.start)}</dd></div></dl>
  <p class="tv-kind"><span class="tv-kind-mark ${s.kind}" data-css="--c:${c}"></span>${kindText(s)}</p>
  ${deletable?`<div class="tv-actions"><button type="button" data-k="delete" class="tv-danger" title="Delete this slice (⌘⌫)">${I.trash}Delete</button></div>`:''}</section>`;
}

// ---- Donut ----------------------------------------------------------------------------------------------------
const S=300,M=metrics(S),C=S/2;
const rad=(a:number)=>a*Math.PI/180,pt=(r:number,a:number)=>`${(C+Math.cos(rad(a))*r).toFixed(2)} ${(C+Math.sin(rad(a))*r).toFixed(2)}`;
function wedge(cx:number,cy:number,r:number,a0:number,a1:number):string{
 if(a1-a0>=359.99)return `M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
 const p=(a:number)=>`${(cx+Math.cos(rad(a))*r).toFixed(2)} ${(cy+Math.sin(rad(a))*r).toFixed(2)}`;
 return `M${cx} ${cy}L${p(a0)}A${r} ${r} 0 ${a1-a0>180?1:0} 1 ${p(a1)}Z`;
}
function ring(inner:number,outer:number,a0:number,a1:number):string{
 if(a1-a0>=359.99)return `M${C-outer} ${C}a${outer} ${outer} 0 1 0 ${2*outer} 0a${outer} ${outer} 0 1 0 ${-2*outer} 0ZM${C-inner} ${C}a${inner} ${inner} 0 1 1 ${2*inner} 0a${inner} ${inner} 0 1 1 ${-2*inner} 0Z`;
 const large=a1-a0>180?1:0;return `M${pt(outer,a0)}A${outer} ${outer} 0 ${large} 1 ${pt(outer,a1)}L${pt(inner,a1)}A${inner} ${inner} 0 ${large} 0 ${pt(inner,a0)}Z`;
}
// A whole-word label at an angle, upright, hidden when it cannot fit its segment (SpentView.drawAngledLabel).
function label(text:string,radius:number,a0:number,a1:number,radial:boolean,depth:number,bold:boolean,fill:string):string{
 const sweep=rad(a1-a0);if(sweep<=0.02||radius<=0)return'';
 const w=text.length*(bold?6.1:5.3),h=12,arc=radius*sweep;
 const fits=(r:boolean)=>w<=(r?depth:arc)*0.92&&h<=(r?arc:depth);
 let along=radial;if(!fits(along)){if(radial&&fits(false))along=false;else return'';}
 const mid=(a0+a1)/2;let rot=along?mid:mid+90;const n=((rot%360)+360)%360;if(n>90&&n<270)rot+=180;
 return `<text transform="translate(${pt(radius,mid)}) rotate(${rot.toFixed(1)})" class="${bold?'bold':''}" fill="${readable(fill)}">${esc(text)}</text>`;
}
const active=():Selection=>st.pinned.project?st.pinned:st.hover;
function spentRange():[number,number]{return[st.selStart,addDays(st.selEnd,1)];}
let nodesCache:Node[]=[];
function pieHtml(nodes:Node[]):string{
 const total=nodes.reduce((a,n)=>a+n.ms,0),pa=angles(nodes.map(n=>n.ms),total),r=resolve(active(),nodes),out:string[]=[];
 nodes.forEach((n,i)=>{const hi=r?.project===i,c=wedgeColour(n.id);out.push(`<path d="${wedge(C,C,hi?M.r1+3:M.r1,pa[i][0],pa[i][1])}" fill="${c}" opacity="${hi?1:0.88}"/>`);out.push(label(n.label,(M.hole+M.r1)/2,pa[i][0],pa[i][1],true,M.r1-M.hole,true,c));});
 out.push(`<circle cx="${C}" cy="${C}" r="${M.hole}" class="tv-hole"/>`);
 if(r){
  const p=nodes[r.project],ta=angles(p.children.map(n=>n.ms),p.ms,pa[r.project]);
  p.children.forEach((t,j)=>{const hi=r.task===j,c=ringColour(p.id,t.id);out.push(`<path d="${ring(M.r1+M.gap,M.r1+M.gap+M.ring+(hi?3:0),ta[j][0],ta[j][1])}" fill="${c}" opacity="${hi?1:0.85}"/>`);out.push(label(t.label,M.r1+M.gap+M.ring/2,ta[j][0],ta[j][1],false,M.ring,false,c));});
  if(r.task!==undefined){
   const t=p.children[r.task],c=ringColour(p.id,t.id),ka=angles(t.children.map(n=>n.ms),t.ms,ta[r.task]);
   t.children.forEach((k,j)=>{out.push(`<path d="${ring(M.r1+M.gap*2+M.ring,M.outer,ka[j][0],ka[j][1])}" fill="${c}" opacity="${k.id==='focused'?0.55:0.85}"${k.id==='focused'?' class="tv-focused-arc"':''}/>`);out.push(label(k.label,M.r1+M.gap*2+M.ring*1.5,ka[j][0],ka[j][1],false,M.ring,false,c));});
  }
 }
 // The centre says what is selected, or the total.
 let name='total',ms=total;
 if(r){const p=nodes[r.project];if(r.kind!==undefined&&r.task!==undefined){const k=p.children[r.task].children[r.kind];name=k.label;ms=k.ms;}else if(r.task!==undefined){const t=p.children[r.task];name=t.label;ms=t.ms;}else{name=p.label;ms=p.ms;}}
 const short=name.length>22?name.slice(0,21)+'…':name;
 out.push(`<text class="tv-centre" x="${C}" y="${C-6}">${esc(short)}</text><text class="tv-centre" x="${C}" y="${C+8}">${hm(ms)} · ${total?Math.round(ms/total*100):0}%</text>`);
 return `<svg class="tv-pie" viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(`Time by branch: ${nodes.map(n=>`${n.label} ${hm(n.ms)}`).join(', ')||'nothing tracked'}`)}" data-k="pie">${out.join('')}</svg>`;
}
function hitTest(x:number,y:number,nodes:Node[]):Selection{
 const total=nodes.reduce((a,n)=>a+n.ms,0),angle=polarAngle(x-C,y-C),r=Math.hypot(x-C,y-C),pa=angles(nodes.map(n=>n.ms),total),cur=resolve(active(),nodes);
 switch(band(r,M)){
  case 'wedge':{const i=indexAt(angle,pa);return i===null?{}:{project:nodes[i].id};}
  case 'taskRing':{if(!cur)return{};const p=nodes[cur.project],j=indexAt(angle,angles(p.children.map(n=>n.ms),p.ms,pa[cur.project]));return j===null?{project:p.id}:{project:p.id,task:p.children[j].id};}
  case 'kindRing':{if(!cur||cur.task===undefined)return{};const p=nodes[cur.project],ta=angles(p.children.map(n=>n.ms),p.ms,pa[cur.project]),t=p.children[cur.task],k=indexAt(angle,angles(t.children.map(n=>n.ms),t.ms,ta[cur.task]));return k===null?active():{project:p.id,task:t.id,kind:t.children[k].id};}
  default:return{};
 }
}
function legendHtml(nodes:Node[]):string{
 const r=resolve(active(),nodes);
 if(!nodes.length)return '<p class="tv-muted">nothing tracked in this period</p>';
 return nodes.map((n,i)=>{
  const open=r?.project===i;
  return `<button type="button" class="tv-legend-row" data-k="legend-${esc(n.id)}" data-project="${esc(n.id)}" aria-pressed="${st.pinned.project===n.id&&!st.pinned.task}"><span class="tv-swatch${open?' marked':''}" data-css="--c:${wedgeColour(n.id)}"></span><span class="tv-legend-name">${esc(n.label)}</span><span class="tv-muted">${hm(n.ms)}</span></button>${open?n.children.map((t,j)=>`<div class="tv-legend-task${r?.task===j?' active':''}"><button type="button" class="tv-legend-row" data-k="legend-${esc(t.id)}" data-project="${esc(n.id)}" data-task="${esc(t.id)}"><span class="tv-swatch small${r?.task===j?' marked':''}" data-css="--c:${ringColour(n.id,t.id)}"></span><span class="tv-legend-name">${esc(t.label)}</span><span class="tv-muted">${t.children.map(k=>k.id==='focused'?`<span class="tv-legend-focused" title="Focused">${hm(k.ms)}</span>`:`<span title="Away">${hm(k.ms)}</span>`).join(' + ')}</span></button><a class="tv-open" href="${esc(taskLink(local.workspace.id,t.id))}" data-k="open-${esc(t.id)}" aria-label="Open ${esc(t.label)}" title="Open the task">${I.fwd}</a></div>`).join(''):''}`;
 }).join('');
}
function calendarHtml(now:number):string{
 const today=startOfDay(now),m=new Date(st.calMonth);m.setDate(1);m.setHours(0,0,0,0);
 const first=m.getTime(),lead=(m.getDay()+6)%7,next=new Date(first);next.setMonth(next.getMonth()+1);
 const cells:string[]=[];for(let i=0;i<lead;i++)cells.push('<span></span>');
 for(let d=first;d<next.getTime();d=addDays(d,1)){const sel=d>=st.selStart&&d<=st.selEnd,future=d>today;cells.push(`<button type="button" class="tv-day${sel?' selected':''}${d===today?' today':''}" data-day="${d}" ${future?'disabled':''} aria-pressed="${sel}" aria-label="${esc(new Date(d).toLocaleDateString([],{weekday:'long',day:'numeric',month:'long'}))}">${new Date(d).getDate()}</button>`);}
 const weekdays=[...Array(7)].map((_,i)=>new Date(2024,0,1+i).toLocaleDateString([],{weekday:'narrow'}));
 return `<div class="tv-calendar"><div class="tv-cal-head"><button type="button" data-k="month-back" aria-label="Previous month" title="Previous month (⌘[)">${I.back}</button><strong>${esc(m.toLocaleDateString([],{month:'long',year:'numeric'}))}</strong><button type="button" data-k="month-fwd" aria-label="Next month" title="Next month (⌘])" ${next.getTime()>today?'disabled':''}>${I.fwd}</button><button type="button" data-k="cal-close" aria-label="Hide the calendar" title="Hide the calendar (⌘⇧C)">${I.close}</button></div><div class="tv-weekdays">${weekdays.map(w=>`<span>${w}</span>`).join('')}</div><div class="tv-days" data-k="days">${cells.join('')}</div></div>`;
}
function spentHtml(now:number):string{
 const all=slices(now),[from,to]=spentRange(),nodes=spentNodes(local.workspace,all,from,to,st.hideFocused);nodesCache=nodes;
 const total=nodes.reduce((a,n)=>a+n.ms,0),block=currentBlock(all,now);
 const strip=block&&block.slices.length?`<div class="tv-strip"><button type="button" class="tv-from" data-k="from">from ${clock(Math.min(...block.slices.map(s=>s.start)))}</button><div class="tv-mini-timeline" data-k="mini">${block.slices.map(s=>{const span=Math.max(block.end-block.start,1),c=colour(s.taskId);return `<button type="button" class="tv-mini-slice ${s.kind}" data-block-slice="${esc(s.id)}" data-css="left:${(s.start-block.start)/span*100}%;width:${Math.max((s.end-s.start)/span*100,0.4)}%;--c:${c}" title="${esc(`${title(s.taskId)}  ${clock(s.start)} – ${clock(s.end)}`)}" aria-label="${esc(`Open the timeline at ${title(s.taskId)}, ${clock(s.start)}`)}"></button>`;}).join('')}</div><button type="button" data-k="close" class="tv-close" aria-label="Close" title="Close">${I.close}</button></div>`:`<div class="tv-strip"><button type="button" class="tv-from" data-k="from">Timeline</button><span class="tv-gap"></span><button type="button" data-k="close" class="tv-close" aria-label="Close" title="Close">${I.close}</button></div>`;
 const picker=`<div class="tv-periods" role="group" aria-label="Period">${PERIODS.map(([p,name],i)=>`<button type="button" data-period="${p}" data-k="period-${p}" aria-pressed="${st.preset===p}" title="${name} (⌘${i+1})">${name}</button>`).join('')}</div>`;
 const cal=st.calendar?`${calendarHtml(now)}${picker}`:`<button type="button" class="tv-cal-show" data-k="cal-show" title="Show the calendar">${I.calendar}${esc(st.preset?PERIODS.find(([p])=>p===st.preset)![1]:'Custom')}</button>`;
 return `<h2 id="time-title" class="visually-hidden">Time spent</h2>${strip}
 <div class="tv-spent"><div class="tv-pie-wrap">${pieHtml(nodes)}<div class="tv-pie-foot"><span class="tv-muted">total: ${hm(total)}</span><label class="tv-check" title="Hide focused time (⌘⇧O)"><input type="checkbox" data-k="hide-focused" ${st.hideFocused?'checked':''}>Hide focused</label></div></div>
 <div class="tv-side"><div class="tv-legend">${legendHtml(nodes)}</div><div class="tv-cal-pane">${cal}</div></div></div>`;
}

// ---- Window ---------------------------------------------------------------------------------------------------
// The page's strict content security policy refuses style attributes in markup: positions and colours go in data-css
// and are set through the CSSOM, which it allows.
const applyCss=(root:ParentNode):void=>{for(const e of root.querySelectorAll<HTMLElement>('[data-css]'))e.style.cssText=e.dataset.css!;};
// A second's tick moves the live edge without replacing anything, so a press in progress is never lost to a redraw.
function tickTimeline():void{
 if(!dialog)return;const body=dialog.querySelector<HTMLElement>('.tv-body')!,fresh=document.createElement('div');fresh.innerHTML=timelineHtml(Date.now());
 const ids=(root:ParentNode)=>[...root.querySelectorAll<HTMLElement>('[data-slice]')].map(e=>e.dataset.slice).join(),old=[...body.querySelectorAll<HTMLElement>('[data-slice]')];
 if(ids(body)!==ids(fresh)||!!body.querySelector('.tv-editor')!==!!fresh.querySelector('.tv-editor')){draw();return;}
 [...fresh.querySelectorAll<HTMLElement>('[data-slice]')].forEach((e,i)=>{const o=old[i];for(const a of['data-css','class','title','aria-label'])if(o.getAttribute(a)!==e.getAttribute(a))o.setAttribute(a,e.getAttribute(a)!);if(o.innerHTML!==e.innerHTML)o.innerHTML=e.innerHTML;});
 applyCss(body.querySelector('.tv-bar')!);
 const muted=[...body.querySelectorAll('.tv-head .tv-muted')],now=[...fresh.querySelectorAll('.tv-head .tv-muted')];muted.forEach((m,i)=>{if(m.textContent!==now[i]?.textContent)m.textContent=now[i]?.textContent??'';});
 const times=body.querySelector('.tv-times'),t=fresh.querySelector('.tv-times');if(times&&t&&times.innerHTML!==t.innerHTML)times.innerHTML=t.innerHTML;
}
function draw():void{
 if(!dialog)return;const now=Date.now(),key=(document.activeElement as HTMLElement|null)?.closest?.('[data-k]')?.getAttribute('data-k');
 const body=dialog.querySelector<HTMLElement>('.tv-body')!;
 const bar=body.querySelector<HTMLElement>('.tv-bar');if(bar?.clientWidth)barWidth=bar.clientWidth;
 // The donut draws itself again each minute: its list stays where it was scrolled to.
 const listed=body.dataset.view===st.view?body.querySelector('.tv-legend')?.scrollTop:undefined;
 body.dataset.view=st.view;body.innerHTML=st.view==='timeline'?timelineHtml(now):spentHtml(now);
 const fresh=body.querySelector<HTMLElement>('.tv-bar');if(fresh?.clientWidth&&Math.abs(fresh.clientWidth-barWidth)>1){barWidth=fresh.clientWidth;body.innerHTML=timelineHtml(now);}
 applyCss(body);
 const legend=body.querySelector('.tv-legend');if(listed&&legend)legend.scrollTop=listed;
 if(key)body.querySelector<HTMLElement>(`[data-k="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
 if(st.view==='spent')lastSpent=now;
}
function flip(view:View):void{st.view=view;st.hover={};if(view==='timeline'&&!st.editing)zoomToLatestBlock();draw();dialog?.querySelector<HTMLElement>(view==='timeline'?'.tv-bar':'[data-k="from"]')?.focus({preventScroll:true});}
function applyPreset(p:Period):void{const now=Date.now(),[s,e]=periodRange(p,now,now);st.selStart=startOfDay(s);st.selEnd=startOfDay(e-1);st.preset=p;st.calMonth=st.selEnd;}
function snapToPreset(day:number):void{const now=Date.now();if(st.preset){const[s,e]=periodRange(st.preset,day,now);st.selStart=s;st.selEnd=startOfDay(e-1);}else{st.selStart=st.selEnd=day;}}
function selectDays(a:number,b:number):void{st.selStart=Math.min(a,b);st.selEnd=Math.max(a,b);st.preset=matchingPeriod(st.selStart,addDays(st.selEnd,1),Date.now());}
async function deleteSelected():Promise<void>{
 const all=slices(),list=all.filter(s=>st.selection.has(s.id)||s.id===st.editing).filter(s=>s.entry&&deletableTimeEntry(s.entry));if(!list.length)return;
 if(!confirm(list.length===1?'Delete this time entry? The logged total goes down by its length.':`Delete these ${list.length} time entries? The logged totals go down by their length.`))return;
 const view=workspaceView,wid=local.workspace.id;
 const label=list.length===1?'deleted a time entry':`deleted ${list.length} time entries`;
 await undoable(label,null,current=>{if(current.workspace.id!==wid)throw new Error('Workspace changed. Review the entries again.');let w=current.workspace;for(const s of list)w=deleteTimeEntry(w,s.id);return{...current,workspace:w,dirty:true};},{publish:true,commit:{view},step:(before,after)=>({label,target:null,tasks:[],kept:timeKept(before,after)})});
 st.editing=null;st.selection.clear();render();draw();undoNotice(list.length===1?'Time entry deleted.':`${list.length} time entries deleted.`);
}
function moveSelection(forward:boolean,extend:boolean):void{
 const list=slices().filter(s=>s.end>st.start&&s.start<viewEnd());if(!list.length)return;
 const at=list.findIndex(s=>s.id===st.anchor),next=list[at<0?(forward?0:list.length-1):Math.max(0,Math.min(list.length-1,at+(forward?1:-1)))];
 if(!extend)st.selection.clear();st.selection.add(next.id);st.anchor=next.id;st.editing=null;draw();dialog?.querySelector<HTMLElement>('.tv-bar')?.focus({preventScroll:true});
}
function bindWindow(d:HTMLDialogElement):void{
 const body=d.querySelector<HTMLElement>('.tv-body')!;
 let drag:{x:number;start:number;moved:boolean;id:number}|null=null,suppress=false,days:{origin:number;moved:boolean}|null=null;
 body.addEventListener('click',event=>{
  const target=event.target as Element,k=target.closest<HTMLElement>('[data-k]')?.dataset.k;
  // The click that ends a drag along the bar, or a press on the calendar (handled at pointerup), does nothing more.
  if(suppress){suppress=false;if(target.closest('.tv-bar,[data-day]')){event.preventDefault();return;}}
  const slice=target.closest<HTMLElement>('[data-slice]'),blockSlice=target.closest<HTMLElement>('[data-block-slice]'),legend=target.closest<HTMLElement>('.tv-legend-row'),period=target.closest<HTMLElement>('[data-period]');
  if(slice){
   const id=slice.dataset.slice!,me=event as MouseEvent;
   if(me.metaKey||me.ctrlKey){if(st.selection.has(id))st.selection.delete(id);else st.selection.add(id);st.editing=null;}
   else if(me.shiftKey&&st.anchor){const list=slices().filter(s=>s.end>st.start&&s.start<viewEnd()).map(s=>s.id),a=list.indexOf(st.anchor),b=list.indexOf(id);st.selection=new Set(list.slice(Math.min(a,b),Math.max(a,b)+1));st.editing=null;}
   else{st.selection=new Set([id]);st.editing=id;}
   st.anchor=id;draw();return;
  }
  if(blockSlice){const s=slices().find(x=>x.id===blockSlice.dataset.blockSlice);if(s){st.view='timeline';focusOn(s);draw();}return;}
  if(legend){const sel:Selection=legend.dataset.task?{project:legend.dataset.project,task:legend.dataset.task}:{project:legend.dataset.project};st.pinned=st.pinned.project===sel.project&&st.pinned.task===sel.task?{}:sel;draw();return;}
  if(period){applyPreset(period.dataset.period as Period);draw();return;}
  switch(k){
   case 'close':d.close();break;
   case 'back':pan(-1);draw();break;
   case 'fwd':pan(1);draw();break;
   case 'zoom-out':zoomAround(st.start+st.span/2,1.5);draw();break;
   case 'zoom-in':zoomAround(st.start+st.span/2,1/1.5);draw();break;
   case 'block':zoomToLatestBlock();draw();break;
   case 'today':showToday();draw();break;
   case 'to-spent':flip('spent');break;
   case 'from':case 'mini':st.editing=null;st.selection.clear();flip('timeline');break;
   case 'close-editor':case 'clear':st.editing=null;st.selection.clear();draw();break;
   case 'delete':void deleteSelected().catch(error);break;
   case 'open-task':d.close();break;
   case 'month-back':{const m=new Date(st.calMonth);m.setDate(1);m.setMonth(m.getMonth()-1);st.calMonth=m.getTime();draw();break;}
   case 'month-fwd':{const m=new Date(st.calMonth);m.setDate(1);m.setMonth(m.getMonth()+1);st.calMonth=m.getTime();draw();break;}
   case 'cal-close':st.calendar=false;draw();break;
   case 'cal-show':st.calendar=true;draw();break;
   case 'pie':if(st.hover.project===undefined||JSON.stringify(st.hover)===JSON.stringify(st.pinned))st.pinned={};else st.pinned={...st.hover};draw();break;
   default:if(k?.startsWith('open-'))d.close();
  }
 });
 body.addEventListener('change',event=>{if((event.target as HTMLElement).dataset.k==='hide-focused'){st.hideFocused=(event.target as HTMLInputElement).checked;draw();}});
 // The donut follows the pointer: hovering a wedge shows its tasks, a task its away and focused parts.
 body.addEventListener('pointermove',event=>{
  const svg=(event.target as Element).closest?.('.tv-pie');
  if(svg){const r=svg.getBoundingClientRect(),hit=hitTest((event.clientX-r.left)*S/r.width,(event.clientY-r.top)*S/r.height,nodesCache);if(JSON.stringify(hit)!==JSON.stringify(st.hover)){st.hover=hit;draw();}}
  else if(st.view==='spent'&&st.hover.project&&!(event.target as Element).closest?.('.tv-pie-wrap')){st.hover={};draw();}
  if(drag&&event.pointerId===drag.id){const dx=event.clientX-drag.x;if(Math.abs(dx)>6)drag.moved=true;if(drag.moved){st.start=drag.start-dx/barWidth*st.span;clamp();draw();}}
  if(days){const day=(document.elementFromPoint(event.clientX,event.clientY) as Element|null)?.closest<HTMLElement>('[data-day]');if(day&&!(day as HTMLButtonElement).disabled){const at=Number(day.dataset.day);if(at!==days.origin)days.moved=true;if(days.moved){selectDays(days.origin,at);draw();}}}
 });
 body.addEventListener('pointerleave',()=>{if(st.hover.project){st.hover={};draw();}});
 body.addEventListener('pointerdown',event=>{
  const day=(event.target as Element).closest<HTMLElement>('[data-day]');
  if(day&&!(day as HTMLButtonElement).disabled){const at=Number(day.dataset.day);if(event.shiftKey){selectDays(st.selStart,at);draw();suppress=true;return;}days={origin:at,moved:false};event.preventDefault();return;}
  if((event.target as Element).closest('.tv-bar')&&event.button===0)drag={x:event.clientX,start:st.start,moved:false,id:event.pointerId};
 });
 d.addEventListener('pointerup',()=>{suppress=!!drag?.moved;drag=null;if(days){if(!days.moved)snapToPreset(days.origin);days=null;suppress=true;draw();}});
 // Scroll pans the bar; a pinch, or ⌘ or Ctrl with the wheel, zooms on the time under the pointer.
 body.addEventListener('wheel',event=>{
  const bar=(event.target as Element).closest<HTMLElement>('.tv-bar');if(!bar)return;event.preventDefault();
  const r=bar.getBoundingClientRect();barWidth=r.width||barWidth;
  if(event.ctrlKey||event.metaKey)zoomAround(st.start+(event.clientX-r.left)/barWidth*st.span,Math.exp(event.deltaY*0.01));
  else{const dx=event.deltaX||event.deltaY;st.start+=dx/barWidth*st.span;clamp();}
  draw();
 },{passive:false});
 d.addEventListener('keydown',event=>{
  const mod=event.metaKey||event.ctrlKey,k=event.key;
  if(mod&&k==='\\'){event.preventDefault();flip(st.view==='timeline'?'spent':'timeline');return;}
  if(st.view==='timeline'){
   if(mod&&(k==='['||k===']')){event.preventDefault();pan(k===']'?1:-1);if(viewEnd()>Date.now()+st.span)clamp();draw();}
   else if(mod&&(k==='-'||k==='='||k==='+')){event.preventDefault();zoomAround(st.start+st.span/2,k==='-'?1.5:1/1.5);draw();}
   else if(mod&&k.toLowerCase()==='b'){event.preventDefault();zoomToLatestBlock();draw();}
   else if(mod&&k==='0'){event.preventDefault();showToday();draw();}
   else if((event.target as Element).closest?.('.tv-bar')&&(k==='ArrowLeft'||k==='ArrowRight')){event.preventDefault();moveSelection(k==='ArrowRight',event.shiftKey);}
   else if((event.target as Element).closest?.('.tv-bar')&&k==='Enter'&&st.anchor){event.preventDefault();st.editing=st.anchor;st.selection=new Set([st.anchor]);draw();}
   else if((k==='Delete'||k==='Backspace'&&(mod||(event.target as Element).closest?.('.tv-bar')))&&(st.selection.size||st.editing)){event.preventDefault();void deleteSelected().catch(error);}
  }else{
   const n=Number(k);
   if(mod&&!event.shiftKey&&n>=1&&n<=4){event.preventDefault();applyPreset(PERIODS[n-1][0]);draw();}
   else if(mod&&event.shiftKey&&k.toLowerCase()==='c'){event.preventDefault();st.calendar=!st.calendar;draw();}
   else if(mod&&event.shiftKey&&k.toLowerCase()==='o'){event.preventDefault();st.hideFocused=!st.hideFocused;draw();}
   else if(mod&&(k==='['||k===']')){event.preventDefault();const m=new Date(st.calMonth);m.setDate(1);m.setMonth(m.getMonth()+(k===']'?1:-1));st.calMonth=m.getTime();draw();}
  }
 });
 // Escape closes the slice or selection first, then the pinned wedge, then the window.
 d.addEventListener('cancel',event=>{
  if(st.editing||st.selection.size){event.preventDefault();st.editing=null;st.selection.clear();draw();}
  else if(st.view==='spent'&&st.pinned.project){event.preventDefault();st.pinned={};draw();}
 });
}
export function openTimeView(view:View='timeline',invoker:Element|null=document.activeElement):void{
 if(dialog){flip(view);return;}
 if(document.querySelector('dialog[open]'))return;
 const d=document.createElement('dialog');d.id='time-dialog';d.className='b-sheet time-window';d.setAttribute('aria-labelledby','time-title');
 d.innerHTML='<div class="tv-body"></div>'+(nextCorner('time-next'));dialog=d;
 st.view=view;st.editing=null;st.selection.clear();st.hover={};st.pinned={};applyPreset('today');st.calendar=true;zoomToLatestBlock();
 bindWindow(d);document.body.append(d);d.showModal();draw();
 d.querySelector<HTMLElement>(view==='timeline'?'.tv-bar':'[data-k="from"]')?.focus({preventScroll:true});
 // The live edge moves every second on the timeline; the donut reloads each minute, as Time&I's does.
 const live=()=>{if(st.view==='timeline'){if(slices().some(s=>s.live&&s.end>st.start))tickTimeline();}else if(Date.now()-lastSpent>=60_000)draw();};
 tick=setInterval(live,1000);
 d.addEventListener('close',()=>{clearInterval(tick);dialog=null;d.remove();if(invoker instanceof HTMLElement&&invoker.isConnected)invoker.focus({preventScroll:true});},{once:true});
}
let bound=false;
// Once, from app.ts: the outline menu's Time item, and #time or #time/donut in the address.
export function bindTimeView():void{
 if(bound)return;bound=true;
 // An Undo pressed in the window shows in it.
 onSaved(()=>draw());
 document.addEventListener('click',event=>{
  const item=(event.target as Element).closest?.('#open-time-view');if(!item)return;
  const popup=item.closest<HTMLElement>('.outline-menu-popup');if(popup){popup.hidden=true;popup.parentElement?.querySelector('.outline-menu-trigger')?.setAttribute('aria-expanded','false');}
  openTimeView('timeline',document.querySelector('.outline-menu-trigger'));
 });
 const route=()=>{const m=/^#time(?:\/(donut))?$/.exec(location.hash);if(!m)return;history.replaceState(history.state,'',location.pathname+location.search);openTimeView(m[1]?'spent':'timeline');};
 addEventListener('hashchange',route);route();
}
export const TIME_MENU_ITEM='<button type="button" role="menuitem" tabindex="-1" id="open-time-view" title="Where your time went: timeline and donut"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/></svg>Time</button>';
