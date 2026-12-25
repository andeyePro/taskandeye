// Why Next came here (../why-next.ts), under the title after a press of › that passed over tasks of higher Priority, and behind the ⓘ: those
// tasks in Priority order, each with its reason, which is the button that changes it. A blocked one opens the editor its row does.
import{blockedNow,blockerChange,blockerGlyph,blockerWords,waitsNow}from'./blocked-rows';
import{agentOf,taskAssignee}from'../agent-exchange';
import type{Blocker}from'../blocked';
import type{Task,Workspace}from'../model';
import{setNextMode,nextMode}from'../next-mode';
import{focusLimited,inFocus,nextWaits,priorities,priorityFactors,priorityFigures,type NextCandidate}from'../priority-navigation';
import{escapeHtml as esc}from'../plain-links';
import{setQuickFirst}from'../quick-first';
import{sharing}from'../share-work';
import{currentStrategy}from'../strategy';
import{aboveNext,notNow,type Above,type After,type NotNow}from'../why-next';
import{withinEnergy}from'./energy';
import{agentName}from'./agent-connections';
import{unkeptOwnerTasks}from'./agent-exchange';
import{nextConversation}from'./browser-agent-connection';
import{error}from'./dom';
import{NEED_GLYPHS}from'./need-glyphs';
import{core,local,raisedByNext,render,selectTask,workspaceView}from'./state';
import{taskEditorDraftIDs}from'./task-editor';
import'./why-next.css';
const PAGE=30,CLOSE='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg>';
type Press={available:number;passed:ReadonlySet<string>;anyTime:()=>void};
let press=():Press=>({available:0,passed:new Set(),anyTime:()=>{}});
export function providePress(f:typeof press):void{press=f;}
// The task Next has just chosen: the line is for that one, and goes when another opens.
let chosen='';
export function nextChose(id:string|null):void{chosen=id??'';}
let shown:{id:string;why:string;candidates:readonly NextCandidate[]}|null=null;
function above(w:Workspace,id:string,candidates:readonly NextCandidate[],now:number):Above[]{
 const unkept=unkeptOwnerTasks(),priority=priorities(w,now,unkept);if(!priority)return [];
 const{available,passed}=press(),waits=!available?waitsNow():nextWaits(core,w,taskEditorDraftIDs(),now,available,unkept,currentStrategy().deadlineMargin,nextConversation()),within=new Set(withinEnergy(candidates.map(c=>c.task),now).map(t=>t.id));
 return aboveNext(w,id,{candidates,offered:candidates.filter(c=>within.has(c.task.id)),waits,blocked:blockedNow(false),priority,inFocus,focused:focusLimited(),mode:nextMode().kind!=='all',passed,raised:raisedByNext===id});
}
const said=(n:number):string=>`${n} above this can’t be done now`;
// `why`: the sum it ranked by. Drawn with the task; keeps what the panel shows.
export function whyThis(w:Workspace,t:Task,why:string,candidates:readonly NextCandidate[],now:number):{line:string;tip:string}{
 if(chosen!==t.id)chosen='';shown=why?{id:t.id,why,candidates}:null;if(!why)return{line:'',tip:''};
 const n=chosen===t.id?notNow(above(w,t.id,candidates,now)).length:0,open=!!panel?.isConnected;
 return{line:n?`<p class="next-above"><button type="button" class="quiet" data-why-next aria-haspopup="dialog" aria-expanded="${open}">${said(n)}</button></p>`:'',
  tip:`<button type="button" class="info-tip" data-why-next aria-haspopup="dialog" aria-expanded="${open}" aria-label="Why this one" title="Why this one">ⓘ</button>`};
}
const WORDS:Record<Exclude<NotNow['kind'],'blocked'|'theirs'>,[string,string,string]>={
 steps:['Its steps come first',NEED_GLYPHS.needs,'Open it'],time:['Needs more time than you have',NEED_GLYPHS.needs,'Offer any length'],
 focus:['Outside your focus',NEED_GLYPHS.blocked,'End the focus'],mode:['Not in what › is set to offer',NEED_GLYPHS.blocked,'Offer all tasks'],energy:['Needs more energy than you have',NEED_GLYPHS.aside,'Change your energy'],
};
const AFTER:Record<After['why'],string>={passed:'You just went past it',quick:'Quick wins are first now',live:'A live answer is first',raised:'An agent that hasn’t answered is first',focus:'Holds up less in this focus',mode:'Later in what › is set to offer',last:'Left until last: someone else has it',off:'Its schedule is off now',first:'You could do this one too'};
function reason(w:Workspace,a:Above,now:number):string{
 const id=esc(a.task.id),button=(attributes:string,glyph:string,words:string,change:string)=>`<button type="button" ${attributes} aria-label="${esc(`${words}. ${change}`)}" title="${esc(change)}">${glyph}<span>${esc(words)}</span></button>`;
 if(a.why.kind==='after')return a.why.why==='quick'?button('data-why-act="quick"',NEED_GLYPHS.needs,AFTER.quick,'Put Priority first'):`<p>${esc(AFTER[a.why.why])}</p>`;
 if(a.why.kind==='theirs')return button('data-why-act="open"',NEED_GLYPHS.agent,`${agentName(agentOf(taskAssignee(a.task))!,a.task.id,false)}’s own task`,'Open it');
 if(a.why.kind!=='blocked'){const[words,glyph,change]=WORDS[a.why.kind];return button(`data-why-act="${a.why.kind}"`,glyph,words,change);}
 const by=a.why.by,b:Blocker=by[0];
 return button(`data-row-blocker="${id}"`,blockerGlyph(b),blockerWords(w,a.task,b,now),blockerChange(b))+(by.length>1?`<small title="${esc(by.slice(1).map(b=>blockerWords(w,a.task,b,now)).join('\n'))}">+${by.length-1}</small>`:'');
}
let panel:HTMLElement|null=null,opener:'line'|'tip'='tip',full=false;
function body():string{
 const w=local.workspace,now=Date.now(),{id,why,candidates}=shown!,list=above(w,id,candidates,now),not=notNow(list),after=list.filter(a=>a.why.kind==='after'),unkept=unkeptOwnerTasks();
 const row=(a:Above)=>{const f=a.lifted?null:priorityFactors(w,a.task.id,now,unkept),name=a.task.title.trim().split('\n')[0]||'Untitled task';return `<li data-why-task="${esc(a.task.id)}"><button type="button" class="why-title" data-why-act="open"><span>${esc(name)}</span>${f?`<small>${esc(priorityFigures(f))}</small>`:''}</button><div class="why-reason">${reason(w,a,now)}</div></li>`;};
 const part=(name:string,items:readonly Above[])=>items.length?`<h3>${name}</h3><ul>${items.slice(0,full?undefined:PAGE).map(row).join('')}</ul>${!full&&items.length>PAGE?`<button type="button" class="quiet" data-why-act="all">Show ${items.length-PAGE} more</button>`:''}`:'';
 return sharing(()=>`<header><h2 id="why-next-title" tabindex="-1">Why this one</h2><button type="button" data-why-act="close" aria-label="Close" title="Close">${CLOSE}</button></header><div class="why-body"><p>${esc(why)}</p>${list.length?part(said(not.length),not)+part('Higher, but later',after):'<p>Nothing you could do now is above it.</p>'}</div>`);
}
const trigger=():HTMLElement|null=>document.querySelector<HTMLElement>(`${opener==='line'?'.next-above ':'.task-why '}[data-why-next]`)??document.querySelector<HTMLElement>('[data-why-next]');
function mark(open:boolean):void{for(const b of document.querySelectorAll('[data-why-next]'))b.setAttribute('aria-expanded',String(open));}
function close(focus=true):void{if(!panel)return;const inside=panel.contains(document.activeElement);panel.remove();panel=null;mark(false);if(focus&&inside)trigger()?.focus({preventScroll:true});}
// Drawn again as the page is, with focus on the same control. Another task open ends it.
export function paintWhy():void{
 if(!panel)return;if(!shown||panel.dataset.task!==shown.id||panel.dataset.view!==workspaceView){close(false);return;}
 const controls=()=>[...panel!.querySelectorAll<HTMLElement>('button,h2')],at=controls().indexOf(document.activeElement as HTMLElement),top=panel.querySelector('.why-body')?.scrollTop??0;
 panel.innerHTML=body();panel.querySelector('.why-body')!.scrollTop=top;mark(true);
 if(at>=0)(controls()[at]??controls()[0])?.focus({preventScroll:true});
}
function open(from:HTMLElement):void{
 if(!shown)return;opener=from.closest('.next-above')?'line':'tip';full=false;
 panel=Object.assign(document.createElement('div'),{id:'why-next'});panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','why-next-title');
 Object.assign(panel.dataset,{task:shown.id,view:workspaceView});panel.innerHTML=body();
 // Beside what the row editor is, after the page: that opens over this one.
 document.body.append(panel);place(from);mark(true);panel.querySelector<HTMLElement>('h2')!.focus({preventScroll:true});
}
// Under what was pressed; a phone's is a sheet at the foot (why-next.css). A strict Content-Security-Policy allows a constructed style sheet.
const placement=typeof CSSStyleSheet==='undefined'?null:new CSSStyleSheet();
function place(from:HTMLElement|null):void{
 const box=from?.getBoundingClientRect();if(!placement||!panel||!box)return;
 const width=Math.min(460,innerWidth-16),left=Math.max(8,Math.min(box.left,innerWidth-width-8)),top=Math.max(8,Math.min(box.bottom+4,innerHeight-240));
 placement.replaceSync(`@media(min-width:760px){#why-next{left:${Math.round(left)}px;top:${Math.round(top)}px;max-height:${Math.round(innerHeight-top-8)}px}}`);
}
function act(what:string,id:string|undefined):void{
 if(what==='close'){close();return;}
 if(what==='all'){full=true;paintWhy();return;}
 if(what==='open'||what==='steps'){close(false);if(id)selectTask(id);return;}
 if(what==='energy'){close(false);const b=document.querySelector<HTMLElement>('.energy-btn');b?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));return;}
 if(what==='focus'){void import('./focus').then(m=>m.stopFocus()).catch(error);return;}
 if(what==='time')press().anyTime();else if(what==='mode')setNextMode({kind:'all'});else if(what==='quick')setQuickFirst(false);
 render();
}
if(typeof document!=='undefined'){
 if(placement)document.adoptedStyleSheets=[...document.adoptedStyleSheets,placement];
 addEventListener('resize',()=>place(trigger()));
 document.addEventListener('click',e=>{
  const target=e.target as Element,from=target.closest<HTMLElement>('[data-why-next]');
  if(from){if(panel)close();else open(from);return;}
  const button=panel?.contains(target)?target.closest<HTMLElement>('[data-why-act]'):null;
  if(button)act(button.dataset.whyAct!,button.closest<HTMLElement>('[data-why-task]')?.dataset.whyTask);
 });
 // The editor a reason opens, and a box over the page, are not presses outside it.
 document.addEventListener('pointerdown',e=>{const t=e.target as Element;if(panel&&!panel.contains(t)&&!t.closest('#row-edit,[data-why-next],dialog'))close(false);});
 document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented||!panel||document.querySelector('dialog[open]'))return;e.preventDefault();close();});
}
