import{aiHidden}from'../hide-ai';
import{MOVE_MAX_BYTES,MoveProblem,count,dayText,momentText,moveIn,notesOf,readMove,refuse,titleOf,total,withoutFinished,type Move,type MoveApp,type MoveRow}from'../move-in';
import{interviewPrompt,readAnswer}from'../move-answer';
import{escapeHtml as esc}from'../plain-links';
import{plainError}from'./dom';
import{inNativeMode}from'./native-owner';
import{requireWorkspaceView,selectTask,workspaceView}from'./state';
import{undoNotice,undoable}from'./undo';
import'./move-in.css';

type Step='choose'|'files'|'ai'|'preview';
const THINGS='~/Library/Group Containers/JLMPQHK86H.com.culturedcode.ThingsMac';
const HOW:Record<MoveApp,string>={
 Todoist:'<ol><li>In Todoist on a computer, open a project, press ⋯ and export it as a CSV file.</li><li>Or get every project at once: Settings, Backups, Download (paid plans). Then open the ZIP.</li><li>Choose all the CSV files here.</li></ol>',
 Things:`<ol><li>On your Mac, quit Things.</li><li>In Finder, choose Go, Go to Folder, and paste this:<span class="move-path"><code>${THINGS}</code><button type="button" class="secondary" data-copy="path">Copy</button></span></li><li>Open the folder that starts ThingsData. Right-click Things Database and choose Show Package Contents.</li><li>Copy main.sqlite to your Desktop, and main.sqlite-wal if it is there. Copy, don’t move.</li><li>Choose the copies here.</li></ol>`,
 Reminders:'<ol><li>Newer Macs and iPhones can’t export Reminders. Ask Apple for a copy at <a href="https://privacy.apple.com" target="_blank" rel="noreferrer">privacy.apple.com</a>: iCloud Calendars and Reminders. It can take days.</li><li>On a Mac with macOS Mojave or older, choose a list, then File, Export.</li><li>Choose the .ics files here.</li></ol>',
};
const APPS=Object.keys(HOW) as MoveApp[],PAGE=200;
const plainMessage=(e:unknown):string=>e instanceof MoveProblem?e.message:plainError(e).message;
// What was pasted stays for this visit to the page, so closing the sheet loses nothing.
let pasted='';
export function openMoveIn():void{
 if(document.getElementById('move-in'))return;
 const dialog=document.createElement('dialog'),view=workspaceView;
 const first:Step=aiHidden()?'files':'choose';let step:Step=first,app:MoveApp='Todoist',move:Move|null=null,finished=true,shown=PAGE,problem='',busy=false;
 dialog.id='move-in';dialog.className='task-help';dialog.setAttribute('aria-labelledby','move-in-title');
 const chosen=():MoveRow[]=>finished?move!.rows:withoutFinished(move!.rows);
 const facts=(r:MoveRow):string=>[r.state==='done'?'Done':r.state==='dropped'?'Cancelled':'',r.due!==undefined?`Deadline ${momentText(r.due)}`:'',r.aim!==undefined?`Target ${momentText(r.aim)}`:'',r.start!==undefined?`Not before ${dayText(r.start)}`:'',r.importance?`Importance ${r.importance}`:'',r.estimate!==undefined?`${r.estimate} min`:'',...r.tags].filter(Boolean).map(esc).join(' · ');
 const list=(rows:MoveRow[]):string=>{
  let room=shown;
  const draw=(rows:MoveRow[]):string=>{const items:string[]=[];for(const r of rows){if(room--<=0)break;const notes=notesOf(r,move!.app,false),said=facts(r);items.push(`<li><span>${esc(titleOf(r).title)}</span>${said?`<small>${said}</small>`:''}${notes?`<details${move!.app?'':' open'}><summary>Notes</summary><p>${esc(notes)}</p></details>`:''}${draw(r.children)}</li>`);}return items.length?`<ul>${items.join('')}</ul>`:'';};
  return draw(rows);
 };
 const body:Record<Step,()=>string>={
  choose:()=>`<div class="move-ways"><button type="button" data-go="files"><strong>Everything</strong><span>All your tasks, from the other app’s own file.</span></button><button type="button" data-go="ai"><strong>Clean slate</strong><span>Your own AI asks what still matters. You bring only that.</span></button></div><p>You see the list before anything is added.</p>`,
  files:()=>`<div class="move-apps" role="group" aria-label="The app you’re leaving">${APPS.map(a=>`<button type="button" class="secondary" data-app="${a}" aria-pressed="${a===app}">${a}</button>`).join('')}</div>${HOW[app]}<p>The files are read on this device and sent nowhere.</p><p class="move-problem" role="alert">${esc(problem)}</p><footer>${first==='files'?'':'<button type="button" class="quiet" data-go="choose">Back</button>'}<label class="file-button primary">Choose files<input id="move-in-files" type="file" multiple></label></footer>`,
  ai:()=>`<ol><li>Copy the prompt into an AI you use, such as Claude or ChatGPT.<span class="move-path"><button type="button" class="secondary" data-copy="prompt">Copy the prompt</button></span><details><summary>Read the prompt</summary><pre tabindex="0">${esc(interviewPrompt())}</pre></details></li><li>Answer its questions. It knows only what you tell it: Task&amp;I sends it nothing.</li><li><label for="move-in-answer">Paste its answer here.</label><textarea id="move-in-answer" rows="6" spellcheck="false" autocapitalize="off" aria-describedby="move-in-problem">${esc(pasted)}</textarea></li></ol><p id="move-in-problem" class="move-problem" role="alert">${esc(problem)}</p><footer><button type="button" class="quiet" data-go="choose">Back</button><button type="button" class="primary" data-check>See the list</button></footer>`,
  preview:()=>{
   const rows=chosen(),n=total(rows),done=total(move!.rows,r=>r.state!=='open');
   return `${move!.app?`<p>They go in a new task, “From ${move!.app}”.</p>`:''}${move!.left.map(l=>`<p>${esc(l)}</p>`).join('')}${done?`<label class="move-finished"><input type="checkbox" id="move-in-finished"${finished?' checked':''}> Finished tasks too (${done.toLocaleString('en-GB')})</label>`:''}<div class="move-list" tabindex="0" role="region" aria-label="Tasks to add">${list(rows)}${n>shown?`<button type="button" class="secondary" data-more>Show more (${shown.toLocaleString('en-GB')} of ${n.toLocaleString('en-GB')})</button>`:''}</div><p class="move-problem" role="alert">${esc(problem)}</p><footer><button type="button" class="quiet" data-go="${move!.app?'files':'ai'}">Back</button><button type="button" class="primary" data-add${n&&!busy?'':' disabled'}>Add ${count(n,'task')}</button></footer>`;
  },
 };
 const title=():string=>step==='choose'?'Move in from another app':step==='files'?'Everything':step==='ai'?'Clean slate':`Add ${count(total(chosen()),'task')}?`;
 const draw=(focus='#move-in-title'):void=>{
  dialog.innerHTML=`<header><h2 id="move-in-title" tabindex="-1">${esc(title())}</h2><button type="button" data-close aria-label="Close" title="Close">×</button></header><div class="task-help-content">${body[step]()}</div>`;
  dialog.querySelector<HTMLElement>(focus)?.focus();
 };
 // One place for a refusal: under what caused it, read out, with what was chosen or pasted still there.
 const attempt=(read:()=>Move):void=>{
  problem='';
  try{move=read();finished=true;shown=PAGE;step='preview';draw();}
  catch(e){problem=plainMessage(e);draw(step==='ai'?'#move-in-answer':'#move-in-files');}
 };
 const add=():void=>{
  const rows=chosen(),n=total(rows),from=move!;busy=true;problem='';draw();
  let top='';
  void undoable(`added ${count(n,'task')}${from.app?` from ${from.app}`:''}`,null,current=>{
   if(inNativeMode())refuse('Move in to a Task&I workspace, not the Mac app’s.');
   const result=moveIn(current.workspace,{...from,rows});top=result.top;return{...current,workspace:result.workspace,dirty:true};
  },{publish:true,commit:{view}}).then(()=>{
   requireWorkspaceView(view);if(!from.app)pasted='';dialog.close();selectTask(top);undoNotice(`Added ${count(n,'task')}${from.app?` from ${from.app}`:''}.`);
  }).catch(e=>{busy=false;problem=plainMessage(e);if(dialog.open)draw('[data-add]');});
 };
 dialog.addEventListener('input',e=>{if((e.target as Element).id==='move-in-answer')pasted=(e.target as HTMLTextAreaElement).value;});
 dialog.addEventListener('change',e=>{
  const input=e.target as HTMLInputElement;
  if(input.id==='move-in-finished'){finished=input.checked;shown=PAGE;problem='';draw('#move-in-finished');return;}
  if(input.id!=='move-in-files'||!input.files?.length)return;
  const files=[...input.files];
  if(files.reduce((n,f)=>n+f.size,0)>MOVE_MAX_BYTES){attempt(()=>refuse('These files are larger than 200 MB together.'));return;}
  void Promise.all(files.map(async f=>({name:f.name,modified:f.lastModified,bytes:new Uint8Array(await f.arrayBuffer())}))).then(read=>{if(dialog.open&&step==='files')attempt(()=>readMove(read));},()=>{if(dialog.open&&step==='files')attempt(()=>refuse('This device could not read those files. Copy them to your Desktop and choose the copies.'));});
 });
 dialog.addEventListener('click',e=>{
  const b=(e.target as Element).closest('button');if(!b||b.disabled||busy)return;
  if(b.dataset.close!==undefined)dialog.close();
  else if(b.dataset.go){step=b.dataset.go as Step;problem='';draw();}
  else if(b.dataset.app){app=b.dataset.app as MoveApp;problem='';draw(`[data-app="${app}"]`);}
  else if(b.dataset.more!==undefined){const at=dialog.querySelector('.move-list')!.scrollTop;shown+=PAGE;draw('.move-list');dialog.querySelector('.move-list')!.scrollTop=at;}
  else if(b.dataset.check!==undefined)attempt(()=>readAnswer(pasted));
  else if(b.dataset.add!==undefined)add();
  else if(b.dataset.copy){
   const words=b.textContent;void navigator.clipboard.writeText(b.dataset.copy==='path'?THINGS:interviewPrompt()).then(()=>{b.textContent='Copied';setTimeout(()=>{b.textContent=words;},2000);},()=>{
    const by=b.dataset.copy==='path'?b.previousElementSibling!:b.closest('li')!.querySelector('pre')!;by.closest('details')?.setAttribute('open','');getSelection()?.selectAllChildren(by);b.textContent='Selected: copy it by hand';});
  }
 });
 // Nothing closes the sheet under an edit being saved.
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove());
 document.body.append(dialog);draw();dialog.showModal();dialog.querySelector<HTMLElement>('#move-in-title')!.focus();
}
