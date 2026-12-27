import{AXES,TOUCH_MS,heldText,nextRise,offerable,refuse,riseIn,setBreak,setLevel,setRise,touch,HOUR,breakMs,riseMs,standing,type Axis}from'../energy';
import type{Workspace}from'../model';
import{error,message}from'./dom';
import{commit,local,render,selected,workspaceView}from'./state';
import{bodyGlyph,mindGlyph}from'./bar-glyphs';
import{menuName}from'./hold-tip';
import'./energy.css';

const GLYPH:Record<Axis,(level:number|null)=>string>={body:bodyGlyph,mind:mindGlyph};
const NAME:Record<Axis,string>={body:'Tired body',mind:'Tired brain'},KEY:Record<Axis,string>={body:'Option-,',mind:'Option-/'},CODE:Record<Axis,string>={body:'Alt+Comma',mind:'Alt+Slash'};
export const buttonId=(axis:Axis):string=>`energy-${axis}`;
const FLASH_MS=150,flashUntil=new Map<string,number>();
// A shortcut in Next's area flashes its button in inverted colours for about 150 ms. A redraw in that time keeps it, because
// the toolbar asks flashing().
export function flash(id:string):void{
 flashUntil.set(id,Date.now()+FLASH_MS);document.getElementById(id)?.setAttribute('data-flash','');
 setTimeout(()=>document.getElementById(id)?.removeAttribute('data-flash'),FLASH_MS);
}
export const flashing=(id:string):string=>(flashUntil.get(id)??0)>Date.now()?'data-flash="" ':'';
// The two buttons, drawn with Next's toolbar. The picture shows the person's level (bar-glyphs.ts), the tooltip says it exactly.
export function energyButtons(w:Workspace):string{
 
 const now=Date.now();
 return AXES.map(axis=>{
  const level=standing(w.energy,axis,now)?.level??null,words=`${NAME[axis]} (${KEY[axis]})`,said=level===null?'full':`level ${level}`;
  return`<button id="${buttonId(axis)}" ${flashing(buttonId(axis))}class="toolbar-icon energy-btn" type="button" aria-haspopup="menu" aria-keyshortcuts="${CODE[axis]}" aria-label="${words}, ${said}" title="${words}, ${said}. Right-click or hold to set your level.">${GLYPH[axis](level)}</button>`;
 }).join('');
}
// The tasks energy leaves Next free to offer, without counting what it holds back: the finished parents Next falls back to.
export const withinEnergy=(tasks:Workspace['tasks'],now:number):Workspace['tasks']=>(!local.workspace.energy)?tasks:offerable(local.workspace,tasks.map(task=>({task})),now).offers.map(o=>o.task);
// What the last filtering held back, for the line Next ends with.
let held={all:0,today:0};
export function energyOffers<T extends{task:Workspace['tasks'][number]}>(list:T[],now:number):T[]{
 if(!local.workspace.energy){held={all:0,today:0};return list;}
 const r=offerable(local.workspace,list,now);held={all:r.held,today:r.dueToday};return r.offers;
}
// How many offers the last press of Next held back for energy, and the quiet line that says so (nothing when none).
export const energyHeld=():number=>held.all;
export function energyNote():void{if(held.today)message(heldText(held.today),{quiet:true});}
export const energyEmptyText=():string=>`${held.all} task${held.all===1?'':'s'} held back: ${held.all===1?'it needs':'they need'} more energy than you have. Hold a tired button down to change your level.`;
// A press of Next keeps the session going, written at most every TOUCH_MS and only where energy is already in use.
export function energyTouch(now:number):void{
 const e=local.workspace.energy;if((!e)||now-e.at<TOUCH_MS)return;
 void commit(current=>touch(current.workspace,now)?{...current,dirty:true}:null,false,{view:workspaceView}).catch(()=>{});
}
// Next's moving on from a task, given by task-panel.ts: importing it here would change the order of the page's style sheets.
// guideEnds: whether that was the last thing the guide waited for (guide-end.ts), which then shows what comes next itself.
let moveOnFrom:(id:string)=>void=()=>{},guideEnds=async():Promise<boolean>=>false;
export const provideMoveOn=(f:(id:string)=>void,ends:()=>Promise<boolean>):void=>{moveOnFrom=f;guideEnds=ends;};
export async function pressEnergy(axis:Axis):Promise<void>{
 flash(buttonId(axis));
 const id=selected,t=local.workspace.tasks.find(x=>x.id===id);
 if(!id||!t||t.state==='done'||t.state==='dropped'){message(t?'This task is closed. Open another, then say it is too much.':'Open a task first, then say it is too much.');return;}
 const now=Date.now(),workspace=local.workspace.id;
 await commit(current=>current.workspace.id===workspace&&refuse(current.workspace,axis,id,now)?{...current,dirty:true}:null,false,{view:workspaceView});
 if(await guideEnds())return;
 moveOnFrom(id);document.getElementById('next')?.click();
}
async function change(write:(w:Workspace,now:number)=>void):Promise<void>{
 const now=Date.now(),workspace=local.workspace.id;
 await commit(current=>{if(current.workspace.id!==workspace)return null;write(current.workspace,now);return{...current,dirty:true};},false,{view:workspaceView});
 render();
}
const LEVELS=[0,1,2,3,4,5,6,7,8,9],RISE_IN=[[15,'15 minutes'],[30,'30 minutes'],[60,'1 hour'],[120,'2 hours']] as const,RISE_EVERY=[1,2,3,4],BREAKS=[3,6,12];
let menu:HTMLElement|null=null,menuFor:HTMLElement|null=null;
// A redraw while the menu is open draws its button again: focus goes back to the one on screen.
function closeMenu(focus:boolean):void{menu?.remove();menu=null;const b=menuFor?.isConnected?menuFor:menuFor&&document.getElementById(menuFor.id);b?.setAttribute('aria-expanded','false');if(focus)b?.focus({preventScroll:true});menuFor=null;}
function openMenu(button:HTMLElement,axis:Axis):void{
 closeMenu(false);
 const now=Date.now(),e=local.workspace.energy,s=standing(e,axis,now),at=s?.level??null,next=nextRise(e,axis,now);
 const item=(act:string,label:string,on=false,off=false)=>`<button type="button" role="menuitemradio" aria-checked="${on}" data-energy="${act}"${off?' disabled':''}>${label}</button>`;
 const group=(title:string,body:string,cls='')=>`<div class="energy-group ${cls}" role="group" aria-label="${title}"><p aria-hidden="true">${title}</p><div>${body}</div></div>`;
 menu=document.createElement('div');menu.id='energy-menu';menu.className='energy-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',`${NAME[axis]} level`);menu.dataset.axis=axis;
 menu.innerHTML=menuName(button)+group('Your level',item('level:full','Full',at===null)+LEVELS.map(n=>item('level:'+n,String(n),at===n)).join(''),'energy-levels')
  +group('Next goes up in',RISE_IN.map(([m,l])=>item('in:'+m,l,false,next===null)).join(''))
  +group('Goes up every',RISE_EVERY.map(h=>item('every:'+h,h===1?'1 hour':h+' hours',(e?riseMs(e):2*HOUR)===h*HOUR)).join(''))
  +group('New session after a break of',BREAKS.map(h=>item('break:'+h,h+' hours',(e?breakMs(e):6*HOUR)===h*HOUR)).join(''));
 document.body.append(menu);
 const r=button.getBoundingClientRect();menu.style.top=`${Math.round(r.bottom+6)}px`;menu.style.left=`${Math.round(Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8)))}px`;
 menuFor=button;button.setAttribute('aria-expanded','true');
 (menu.querySelector<HTMLElement>('[aria-checked=true]:not(:disabled)')??menu.querySelector<HTMLElement>('button:not(:disabled)'))?.focus({preventScroll:true});
 menu.addEventListener('click',ev=>{
  const b=(ev.target as Element).closest<HTMLElement>('button[data-energy]');if(!b||(b as HTMLButtonElement).disabled)return;
  const[kind,value]=b.dataset.energy!.split(':');closeMenu(true);
  void change((w,t)=>{
   if(kind==='level')setLevel(w,axis,value==='full'?null:Number(value),t);
   else if(kind==='in')riseIn(w,axis,Number(value)*60000,t);
   else if(kind==='every')setRise(w,Number(value)*HOUR,t);
   else setBreak(w,Number(value)*HOUR,t);
  }).catch(error);
 });
 menu.addEventListener('keydown',ev=>{
  const items=[...menu!.querySelectorAll<HTMLElement>('button:not(:disabled)')],i=items.indexOf(document.activeElement as HTMLElement);
  if(ev.key==='Escape'||ev.key==='Tab'){ev.preventDefault();ev.stopPropagation();closeMenu(true);return;}
  const to={ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:items.length-1}[ev.key];if(to===undefined)return;
  ev.preventDefault();items[(to+items.length)%items.length].focus();
 });
}
if(typeof document!=='undefined'){
 const onButton=(e:Event)=>(e.target as Element).closest?.('.energy-btn') as HTMLElement|null,axisOf=(b:HTMLElement):Axis=>b.id==='energy-mind'?'mind':'body';
 let timer:ReturnType<typeof setTimeout>|undefined,at={x:0,y:0},swallow=false;
 document.addEventListener('click',e=>{const b=onButton(e);if(!b)return;e.preventDefault();void pressEnergy(axisOf(b)).catch(error);});
 document.addEventListener('contextmenu',e=>{const b=onButton(e);if(!b)return;e.preventDefault();clearTimeout(timer);if(!menu)openMenu(b,axisOf(b));});
 // A held press on a touch screen opens the menu; the click it ends in must not press the button.
 document.addEventListener('pointerdown',e=>{
  clearTimeout(timer);swallow=false;
  if(menu&&!(e.target as Element).closest?.('#energy-menu,.energy-btn'))closeMenu(false);
  const b=onButton(e);if(!b||e.pointerType==='mouse')return;
  at={x:e.clientX,y:e.clientY};timer=setTimeout(()=>{swallow=true;openMenu(b,axisOf(b));},500);
 });
 document.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-at.x,e.clientY-at.y)>10)clearTimeout(timer);});
 for(const type of['pointerup','pointercancel'])document.addEventListener(type,()=>clearTimeout(timer));
 window.addEventListener('click',e=>{if(!swallow||!onButton(e))return;swallow=false;e.preventDefault();e.stopImmediatePropagation();},true);
 document.addEventListener('keydown',e=>{const b=onButton(e);if(!b||!(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey))return;e.preventDefault();e.stopPropagation();openMenu(b,axisOf(b));});
}
