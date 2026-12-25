import{COMPLETED_UNITS,type CompletedWindow,completedLabel,completedTitle}from'../completed-window';
import{completedWindow,outlineMode}from'./state';
import{refreshOutlineMenu}from'./outline-menu';
// Beta: a right-click, a long press or the context-menu key (or Shift+F10) on Completed today opens its time window in
// place of the menu: Today, the last N units, or between N and M units ago. Each choice shows in the outline at once.
const LONG_PRESS=500,KINDS=[['today','Today'],['last','Last'],['between','Between']]as const;
let shown=false,focusedId='',outsideBound=false;
const plural=(w:CompletedWindow)=>(w.kind==='last'?w.n:Math.max(w.n,w.m))!==1;
const number=(id:string,value:number,min:number,name:string)=>`<input id="${id}" type="number" inputmode="numeric" min="${min}" max="999" step="1" value="${value}" aria-label="${name}" title="${name}">`;
function body(w:CompletedWindow):string {
 const kinds=`<fieldset class="b-segments"><legend class="visually-hidden">Completed</legend>${KINDS.map(([kind,name])=>`<label><input type="radio" id="completed-when-${kind}" name="completed-when" value="${kind}" ${w.kind===kind?'checked':''}>${name}</label>`).join('')}</fieldset>`;
 const unit=`<select id="completed-unit" aria-label="Unit" title="Unit">${COMPLETED_UNITS.map(u=>`<option value="${u}" ${u===w.unit?'selected':''}>${u}${plural(w)?'s':''}</option>`).join('')}</select>`;
 if(w.kind==='last')return `${kinds}<div class="completed-when-range">${number('completed-n',w.n,1,'How many')}${unit}</div>`;
 if(w.kind==='between')return `${kinds}<div class="completed-when-range">${number('completed-n',w.n,0,'From')}<span aria-hidden="true">–</span>${number('completed-m',w.m,0,'To')}${unit}<span>ago</span></div>`;
 return kinds;
}
export const completedWhen=():string=>`<div id="completed-when" class="completed-when" role="dialog" aria-label="Completed when" hidden>${body(completedWindow)}</div>`;
// The menu button's name while Completed today is the view, and the item's words, follow the window.
export const completedViewTitle=():string|undefined=>outlineMode()==='completed-today'?completedTitle(completedWindow):undefined;
export function markCompletedWhen():void {const words=document.querySelector('#outline-status input[value="completed-today"]')?.closest('label')?.lastChild;if(words)words.textContent=completedLabel(completedWindow);}
const panel=()=>document.getElementById('completed-when');
function hide(restore:boolean):void {
 const current=panel();shown=false;if(!current||current.hidden)return;current.hidden=true;
 if(restore)document.querySelector<HTMLButtonElement>('.outline-head .outline-menu-trigger')?.focus({preventScroll:true});
}
// The window opens under the menu button, moved right as far as it needs to stay on screen.
function place(current:HTMLElement):void {current.style.right='';const left=current.getBoundingClientRect().left;if(left<8)current.style.right=`${left-8}px`;}
function show():void {
 const current=panel();if(!current)return;
 refreshOutlineMenu();shown=true;current.hidden=false;place(current);
 current.querySelector<HTMLInputElement>('[name="completed-when"]:checked')?.focus({preventScroll:true});
}
export function bindCompletedWhen(choose:(w:CompletedWindow)=>void):void {
 const current=panel(),item=document.querySelector<HTMLInputElement>('#outline-status input[value="completed-today"]'),label=item?.closest('label');
 if(!current||!item||!label)return;
 item.onkeydown=e=>{if(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey){e.preventDefault();e.stopPropagation();show();}};
 label.oncontextmenu=e=>{e.preventDefault();show();};
 // A long touch opens the window; the click the touch ends with must not also choose Completed today.
 let timer=0,start:[number,number]|null=null,pressed=false;
 const cancel=()=>{clearTimeout(timer);start=null;};
 label.onpointerdown=e=>{pressed=false;cancel();if(e.pointerType!=='touch')return;start=[e.clientX,e.clientY];timer=window.setTimeout(()=>{start=null;pressed=true;show();},LONG_PRESS);};
 label.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>10)cancel();};
 label.onpointerup=label.onpointercancel=cancel;
 label.onclick=e=>{if(!pressed)return;pressed=false;e.preventDefault();e.stopPropagation();};
 current.addEventListener('focusin',e=>{focusedId=(e.target as HTMLElement).id;});
 current.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hide(true);}};
 current.onchange=e=>{
  const target=e.target as HTMLInputElement|HTMLSelectElement;
  if(target.name==='completed-when'){
   const next={...completedWindow,kind:target.value as CompletedWindow['kind']};
   current.innerHTML=body(next);place(current);choose(next);
   if(next.kind==='today')hide(true);else document.getElementById(`completed-when-${next.kind}`)?.focus({preventScroll:true});
  }else if(target.id==='completed-unit')choose({...completedWindow,unit:target.value as CompletedWindow['unit']});
 };
 current.oninput=e=>{
  const target=e.target as HTMLInputElement;if(target.id!=='completed-n'&&target.id!=='completed-m')return;
  const value=Number(target.value),valid=target.value!==''&&Number.isInteger(value)&&value>=Number(target.min)&&value<=999;
  if(!valid){target.setAttribute('aria-invalid','true');return;}
  target.removeAttribute('aria-invalid');
  const next={...completedWindow,[target.id==='completed-n'?'n':'m']:value};
  current.querySelectorAll('#completed-unit option').forEach(option=>{option.textContent=option.getAttribute('value')!+(plural(next)?'s':'');});
  place(current);
  choose(next);
 };
 if(!outsideBound){
  document.addEventListener('pointerdown',e=>{const open=panel();if(shown&&!open?.contains(e.target as Node))hide(false);});
  document.addEventListener('focusin',e=>{const open=panel();if(shown&&!open?.contains(e.target as Node))hide(false);});
  outsideBound=true;
 }
 // A redraw while the window is open keeps it open, with the field that had focus.
 if(shown&&current.hidden){current.hidden=false;place(current);if(document.activeElement===document.body)(focusedId&&document.getElementById(focusedId)||current.querySelector<HTMLElement>('[name="completed-when"]:checked'))?.focus({preventScroll:true});}
}
