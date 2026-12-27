import{core,local,outlineMode,workspaceView}from'./state';
import type{Task}from'../model';
import{stopTimer}from'../model';
import type{OutlineDestination}from'../outline-moves';
import{chordText}from'../commands';
import{applePlatform,coarsePointer}from'../keyboard-shortcuts';
import{arrowGlyph,moreGlyph,moveGlyph,newBelowGlyph,newChildGlyph,orderGlyph}from'./bar-glyphs';
import{bulkHolding,bulkPicking,bulkStart}from'./bulk-select';
import{error,tell}from'./dom';
import{dropPlace,type Shown}from'./drop-place';
import{keyboardDestination}from'./outline-keyboard';
import{phoneOutline}from'./outline';
import{nameBelow,nameInside,namingNow,treeView}from'./row-naming';
import{shortTitle}from'./settle';
import{changeTask}from'./task-panel';
import{undoNotice}from'./undo';
import{NEED_GLYPHS}from'./need-glyphs';
import'./row-bar.css';
type Hooks={menu:(row:HTMLElement,origin:HTMLElement,level:'main'|'priority')=>void;move:(id:string,to:OutlineDestination,said:()=>void)=>void;step:(id:string,up:boolean)=>void;ranked:()=>boolean};
const STEP=18,HOUR=3600000;
let picked:string|null=null,view='',moving=false,held=false,hooks:Hooks|null=null,nav:HTMLElement|null=null,menuOpen=false,idle=true;
// Selected by the keyboard's focus, and so for as long as that is there; whether what was last pressed was a key.
let focused=false,keys=false,soon=0;
// What was under the finger as it came down: a browser gives a tap beside a small control to the control, and says it was there.
let down:Element|null=null;
const bar=globalThis.document?.createElement?.('div'),line=globalThis.document?.createElement?.('div');
const listShown=():boolean=>phoneOutline()?!!document.querySelector('.layout[data-phone-pane=outline]'):!!nav?.getClientRects().length;
const rowsOf=(id?:string):HTMLElement[]=>[...nav?.querySelectorAll<HTMLElement>(id===undefined?'[data-outline-task]':`[data-outline-task="${CSS.escape(id)}"]`)??[]];
const taskOf=(id:string|null):Task|undefined=>local.workspace.tasks.find(t=>t.id===id);
const inTree=():boolean=>treeView();

function pick(id:string|null,byFocus=false):void{
 clearTimeout(soon);focused=byFocus;if(id===picked)return;picked=id;view=workspaceView;moving=false;show();
 if(id&&!byFocus){tell(`${shortTitle(taskOf(id)?.title??'')}, selected`);if(!held)inView();}
}
// Clear of the bar; after a hold, once the finger is up, so nothing moves under it.
const inView=():void=>{if(picked)rowsOf(picked)[0]?.scrollIntoView({block:'nearest'});};
// Held (bulk-select.ts has the clock): false where several are being chosen.
export function holdRow(id:string):boolean{if(!listShown()||bulkPicking())return false;held=true;if(picked!==id)pick(id);return true;}

// Its keys, on a row that has the focus.
const KEYS:Record<string,string>={below:'Enter',more:'Shift+F10',up:'Alt+ArrowUp',down:'Alt+ArrowDown',out:'Alt+BracketLeft',in:'Alt+BracketRight'},apple=applePlatform();
const icon=(name:string,label:string,glyph:string,extra='')=>{
 const key=coarsePointer()?'':name==='child'?`${chordText('Enter',apple)}, ${chordText('Tab',apple)}`:KEYS[name]&&(inTree()||name!=='below')?chordText(KEYS[name]!,apple):'';
 return `<button type="button" data-row-bar="${name}" aria-label="${label}" title="${label}${key?` (${key})`:''}" ${extra}>${glyph}</button>`;
};
const MOVES=[['up','Move up'],['down','Move down'],['out','Move out a level'],['in','Move in a level']]as const;
function show():void{
 for(const row of rowsOf())if(row.classList.contains('row-picked')&&row.dataset.outlineTask!==picked){row.classList.remove('row-picked');row.removeAttribute('aria-owns');row.querySelector('.row-picked-says')?.remove();}
 nav?.toggleAttribute('data-row-picked',!!picked);
 if(!bar)return;
 if(!picked){bar.hidden=true;bar.replaceChildren();return;}
 // The row says it is selected, and has the bar straight after it for a screen reader.
 const row=rowsOf(picked)[0];if(row&&!row.classList.contains('row-picked')){row.classList.add('row-picked');row.setAttribute('aria-owns','row-bar');if(!focused)row.querySelector('[data-task]')?.insertAdjacentHTML('beforeend','<span class="visually-hidden row-picked-says"> Selected</span>');}
 const tree=inTree(),menu='aria-haspopup="menu"';
 const html=`<div class="row-bar-icons">${tree?icon('below','New task below',newBelowGlyph())+icon('child','New child task',newChildGlyph()):icon('importance','Importance',orderGlyph('importance'),menu)+icon('not-now','Not now',NEED_GLYPHS.aside)}${tree||hooks?.ranked()?icon('move','Move',moveGlyph(),`aria-expanded="${moving}" aria-controls="row-bar-move"`):''}${icon('more','More',moreGlyph(),menu)}</div>${moving?`<div id="row-bar-move" class="row-bar-icons" role="group" aria-label="Move">${MOVES.slice(0,tree?4:2).map(([name,label])=>icon(name,label,arrowGlyph(name),place(name)===null?'aria-disabled="true"':'')).join('')}</div>`:''}`;
 bar.setAttribute('aria-label',`${taskOf(picked)?.title||'Untitled task'}, selected`);
 if(bar.dataset.of!==html||!bar.firstChild){
  const at=bar.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset.rowBar:null;bar.dataset.of=html;bar.innerHTML=html;
  if(at)bar.querySelector<HTMLElement>(`[data-row-bar="${at}"]`)?.focus({preventScroll:true});
 }
 // A phone's is at the foot of the screen, a computer's at the foot of the list's panel.
 const home=phoneOutline()?document.querySelector('.workspace-shell'):document.getElementById('task-sidebar');if(home&&bar.parentElement!==home)home.append(bar);
 bar.hidden=false;
}
// Where a word of Move takes the selected task, among the rows shown; null where it can go no further. In the Importance order Up and Down always can.
function place(name:string,id=picked):OutlineDestination|null|undefined{
 if(!inTree())return undefined;const t=taskOf(id);if(!t)return null;
 const shown=new Set(rowsOf().map(r=>r.dataset.outlineTask!));
 if(name==='in'||name==='out')return keyboardDestination(local.workspace,t.id,name==='out',false,shown);
 // Its neighbours need not be drawn: a long branch can stand between.
 const beside=local.workspace.tasks.filter(x=>x.parent===t.parent&&(outlineMode()==='all'||x.state==='open'||x.state==='blocked'||x.id===t.id)),i=beside.findIndex(x=>x.id===t.id),other=beside[name==='up'?i-1:i+1];
 return other?{kind:name==='up'?'before':'after',sibling:other.id}:null;
}
async function notNow(id:string):Promise<void>{
 const until=Date.now()+HOUR,title=taskOf(id)?.title.trim()??'';
 await changeTask(id,workspaceView,(w,t)=>{if(w.timer?.taskId===t.id)stopTimer(w,core);t.holdUntil=until;},'set aside');
 undoNotice(`Set aside for an hour. Next leaves “${shortTitle(title)}” out until ${new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(until)}.`);
}
function press(e:MouseEvent):void{
 const button=(e.target as Element).closest<HTMLElement>('[data-row-bar]'),id=picked,name=button?.dataset.rowBar;if(!button||!id||!name||button.getAttribute('aria-disabled')==='true')return;
 // In the press itself, so that the keyboard comes up.
 if(name==='below'||name==='child'){pick(null);if(name==='below')nameBelow(id);else nameInside(id);return;}
 if(name==='move'){moving=!moving;show();return;}
 if(name==='more'||name==='importance'){const row=rowsOf(id)[0];if(row&&!menuOpen)hooks?.menu(row,button,name==='more'?'main':'priority');return;}
 if(name==='not-now'){void notNow(id).catch(error);return;}
 if(!inTree()){hooks?.step(id,name==='up');return;}
 const to=place(name);if(to)hooks?.move(id,to,()=>bar?.querySelector<HTMLElement>(`[data-row-bar="${name}"]`)?.focus({preventScroll:true}));
}

// Every time the rows are drawn.
export function bindRowBar(list:HTMLElement,on:Hooks,signal:AbortSignal):void{
 nav=list;hooks=on;
 if(bar&&!bar.id){bar.id='row-bar';bar.className='row-bar';bar.setAttribute('role','toolbar');bar.onclick=press;}
 if(picked&&(view!==workspaceView||!listShown()||!taskOf(picked)||bulkHolding()||namingNow()))picked=null;
 show();
 // Beside the circle is not on it, nor beside the twisty: such a tap does what is under the finger, a selection where that is the row alone.
 list.addEventListener('click',e=>{
  const CONTROLS='[data-row-complete],[data-branch],[data-task]',got=(e.target as Element).closest('[data-row-complete],[data-branch]'),at=down;if(!got||!at||!e.detail||!list.contains(at)||bulkPicking())return;
  const meant=at.closest<HTMLElement>(CONTROLS),id=got.closest<HTMLElement>('[data-outline-task]')?.dataset.outlineTask;if(meant===got||at===got||!id)return;
  e.preventDefault();e.stopImmediatePropagation();if(meant)meant.click();else pick(picked===id?null:id);
 },{signal,capture:true});
 list.addEventListener('click',e=>{
  if(held||!listShown()||bulkPicking()||(e.target as Element).closest('button,a,input,textarea,select,summary,label,.row-naming'))return;
  const x=list.getBoundingClientRect(),rows=rowsOf(),row=rows.find(r=>{const b=r.getBoundingClientRect();return e.clientY>=b.top-1&&e.clientY<=b.bottom+1;});
  if(row){const start=row.querySelector('.row-completion')?.getBoundingClientRect().left??x.left;if(e.clientX>start){pick(null);return;}e.stopPropagation();const id=row.dataset.outlineTask!;pick(picked===id?null:id);if(picked&&!coarsePointer())row.querySelector<HTMLElement>('[data-task]')?.focus({preventScroll:true});return;}
  // The empty place under the last row, with nothing else in hand: a new one there.
  const last=list.querySelector<HTMLElement>('.outline-window')?.getBoundingClientRect().bottom??0;
  if(picked)pick(null);else if(idle&&inTree()&&!namingNow()&&e.clientY>last){e.stopPropagation();nameInside(null);}
 },{signal});
 // The keyboard's focus selects a row too. A moment later, so that a row passed on the way, or named and gone on from, brings nothing up.
 list.addEventListener('focusin',e=>{const id=(e.target as Element).closest<HTMLElement>('[data-task]')?.dataset.task;clearTimeout(soon);if(!keys||!id||picked===id)return;if(picked&&focused){pick(id,true);return;}soon=window.setTimeout(()=>{if(listShown()&&!bulkHolding()&&!namingNow()&&(document.activeElement as HTMLElement|null)?.dataset?.task===id)pick(id,true);},250);},{signal});
 list.addEventListener('focusout',e=>{const to=e.relatedTarget as Element|null;if(focused&&to&&!list.contains(to)&&!to.closest('#row-bar,#outline-context-menu'))pick(null);},{signal});
 list.addEventListener('keydown',e=>{
  const id=(e.target as HTMLElement).dataset?.task,name=e.key==='ArrowUp'?'up':e.key==='ArrowDown'?'down':null;
  if(!id||!name||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.repeat||!inTree())return;
  e.preventDefault();e.stopPropagation();const to=place(name,id);if(to)hooks?.move(id,to,()=>{});
 },{signal,capture:true});
}
if((typeof document!=='undefined')&&typeof addEventListener==='function'){
 addEventListener('keydown',e=>{if(!['Shift','Alt','Control','Meta'].includes(e.key))keys=true;},true);
 addEventListener('pointerdown',e=>{if(e.pointerType!=='touch')down=null;clearTimeout(soon);keys=held=false;idle=!picked&&!namingNow()&&!bulkHolding();menuOpen=!!document.getElementById('outline-context-menu');},true);
 // A tap elsewhere ends it, and does what it does. The menu it opened, and a notice's Undo, belong to it, and Help says what is on it.
 addEventListener('touchstart',e=>{const t=e.touches[0];down=t?document.elementFromPoint(t.clientX,t.clientY):null;},{capture:true,passive:true});
 addEventListener('pointerup',()=>{if(held)inView();},true);
 addEventListener('click',e=>{
  const at=e.target as Element;if(!picked||held||at.closest?.('#row-bar,#outline-context-menu,#notice,dialog,#ask-help,#native-toolbar-more,[data-unfold=ask-help]'))return;
  if(nav?.contains(at)&&!at.closest('button,a,input,summary,label'))return;
  pick(null);
 },true);
 document.addEventListener('phone-pane',()=>{if(picked&&!listShown())pick(null);});
}
// From the row's menu.
export function selectSeveral(id:string):void{pick(null);bulkStart(id);}

// The drag a held row goes on to be, in the tree. The browser carries the row; where it lands is drawn here.
type Slide={id:string;x:number;rows:Shown[];gone:Set<string>;depth:number;levels:Map<string,number>;to:OutlineDestination|null};
let slide:Slide|null=null;
export function startSlide(id:string,x:number,rows:readonly Shown[]):void{
 slide=null;if(!listShown()||!inTree())return;
 const at=rows.findIndex(r=>r.id===id);if(at<0)return;let end=at+1;while(rows[end]&&rows[end]!.depth>rows[at]!.depth)end++;
 const gone=new Set(rows.slice(at,end).map(r=>r.id));slide={id,x,gone,depth:rows[at]!.depth,levels:new Map(rows.map(r=>[r.id,r.depth])),to:null,rows:rows.filter(r=>!gone.has(r.id))};
 // A moment later, so the picture under the finger still shows it as it was.
 setTimeout(()=>{if(slide)for(const row of rowsOf())if(gone.has(row.dataset.outlineTask!))row.dataset.outlineLifted='';});
}
export const sliding=():boolean=>!!slide;
export function overSlide(e:DragEvent):void{
 const s=slide;if(!s||!line||!nav)return;e.preventDefault();e.dataTransfer!.dropEffect='move';
 const drawn=rowsOf(),box=nav.getBoundingClientRect(),over=drawn.find(r=>e.clientY<r.getBoundingClientRect().bottom)??drawn.at(-1);if(!over)return;
 const r=over.getBoundingClientRect(),id=over.dataset.outlineTask!,late=e.clientY>r.top+r.height/2;
 // Over itself, or its steps, it keeps its place and changes its level alone.
 const mine=s.gone.has(id),first=drawn.find(x=>s.gone.has(x.dataset.outlineTask!)),near=mine?null:s.rows.findIndex(x=>x.id===id);
 let gap:number,y:number;
 if(near===null){const before=drawn[drawn.indexOf(first!)-1];gap=before?s.rows.findIndex(x=>x.id===before.dataset.outlineTask)+1:0;y=first!.getBoundingClientRect().top;}
 else{gap=near+(late?1:0);y=late?r.bottom:r.top;}
 const place=dropPlace(s.rows,gap,s.depth+Math.round((e.clientX-s.x)/STEP));s.to=place?.to??null;if(!place){line.hidden=true;return;}
 // Its ring is where the row's circle will be.
 const ring=(over.querySelector('.state-dot,.bulk-check')??over).getBoundingClientRect(),left=ring.left+ring.width/2+7+(place.depth-s.levels.get(id)!)*STEP;
 line.id='drop-line';line.dataset.level=String(place.depth);line.toggleAttribute('data-moved',near!==null||place.depth!==s.depth);line.style.left=`${left}px`;line.style.right=`${innerWidth-box.right+12}px`;line.style.top=`${Math.max(box.top,Math.min(y,box.bottom))}px`;if(!line.isConnected)document.body.append(line);line.hidden=false;
}
export function dropSlide(e:DragEvent):void{const s=slide;endSlide();if(!s)return;e.preventDefault();if(s.to)hooks?.move(s.id,s.to,()=>undoNotice(`Moved “${shortTitle(taskOf(s.id)?.title??'')}”.`));}
export function endSlide():void{slide=null;line?.remove();for(const row of rowsOf())row.removeAttribute('data-outline-lifted');}
