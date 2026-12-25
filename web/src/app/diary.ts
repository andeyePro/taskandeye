import{nextCorner}from'./next-corner';
import{DIARY_GLYPH}from'./diary-mark';
import{diaryQuestion,readersSay}from'./diary-readers';
import{afterGesture,undoable,undoNotice}from'./undo';
import{NO_DIARY_FILTER,diaryAbout,diaryDay,diaryEntries,diaryFiltering,diaryMarkdown,diaryPlaces,diaryShown,diaryTask,diaryTaskId,diaryTime,dayOf,ensureDiaryTask,filterDiary,type DiaryFilter,type DiaryWhen}from'../diary';
import{beginMessageEdit,deleteMessage,discardMessageEdit,draftFor,editDraftFor,messageRevision,messageText,setDraftDiary,setDraftImages,setMessageDraft,setMessageWithdrawn,submitMessageDraft,submitMessageEdit,updateMessageEdit}from'../conversation';
import type{Message,Task,Workspace}from'../model';
import type{MessageImage}from'../message-images';
import{preview}from'../message-length';
import{measureCached}from'../measure-cache';
import{escapeHtml as esc}from'../plain-links';
import{taskLink}from'../navigation';
import{iso}from'../ui';
import{coarsePointer,isPlainEnter,isPrimaryShortcut}from'../keyboard-shortcuts';
import{DraftDelay}from'../draft-queue';
import{checklistHtml}from'./message-checks';
import{IMAGE_ACCEPT,attachStatus,attachStamp,bindImageForm,draftImages,endAttach,holdForAttach,messageImages,removed,showImages,viewImage}from'./conversation-images';
import{commit,local,onSaved,render,workspaceView}from'./state';
import{overStored,sentElsewhere,settled,shows,unseen}from'./typed-over';
import{download,plainError}from'./dom';
import{markWide}from'./wide';
import'./diary.css';
import{draftKept,editKept,messageKept,mostTyped,type Kept}from'../record-undo';
import type{Step}from'../undo-history';
import type{Local}from'../storage';

const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const I={close:icon('<path d="M5 5l10 10M15 5 5 15"/>'),send:icon('<path d="M10 16V4M5 9l5-5 5 5"/>'),picture:icon('<rect x="2.5" y="4" width="15" height="12" rx="2"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="m17.5 13-4-4-7 7"/>')};
// What is chosen on the page stays while this tab does. opened: the long entries shown whole.
const st={filter:NO_DIARY_FILTER as DiaryFilter,oldest:false,editing:null as string|null,opened:new Set<string>()};
type Page={dialog:HTMLDialogElement;shut:(restore?:boolean)=>void;refresh:()=>void;write:()=>void};
let page:Page|null=null;
const saving=new DraftDelay(600);

// A change to the workspace this page shows, refused once another has taken its place.
// step: what makes it one in the undo history, as a deletion or words discarded; else it is a save like any other.
function change(edit:(w:Workspace)=>boolean,step?:(before:Workspace,after:Workspace)=>Step|null):Promise<unknown>{
 const id=local.workspace.id,run=(c:Local):Local|null=>{if(c.workspace.id!==id)throw new Error('The workspace changed. Nothing was saved.');return edit(c.workspace)?{...c,dirty:true}:null;};
 return step?undoable('',null,run,{publish:true,commit:{view:workspaceView},step}):commit(run,true,{view:workspaceView});
}
const stepOf=(label:string,target:string|null,kept:Kept[]):Step|null=>kept.length?{label,target,tasks:[],kept}:null;

function entryHtml(w:Workspace,m:Message,newDay:boolean,home:Task|undefined,titles:ReadonlyMap<string,string>):string{
 const about=diaryAbout(m,home,titles),text=messageText(m),id=esc(m.id),long=measureCached(m.id,text,messageRevision(m)),open=st.opened.has(m.id),draft=editDraftFor(w,m.id);
 const where=!about?'':about.id===null?`<span class="diary-about">${esc(about.title)} <small>(deleted task)</small></span>`:`<a class="diary-about" href="${esc(taskLink(w.id,about.id,m.id))}">${esc(about.title||'Untitled task')}</a>`;
 const words=st.editing===m.id
  ?`<form class="diary-edit" data-edit="${id}"><label><span class="visually-hidden">Edit entry</span><textarea id="diary-edit-text" rows="4">${esc(draft?.text??text)}</textarea></label><div class="diary-edit-buttons"><button type="button" data-diary="cancel-edit">Cancel</button><button type="submit" class="primary">Save</button></div></form>`
  :`<div class="message-text">${checklistHtml(w,m.id,long.long&&!open?preview(text):text)}</div>${long.long?`<button type="button" class="message-more" data-diary-more="${id}" aria-expanded="${open}">${open?'Show less':'Show all · '+long.label}</button>`:''}`;
 const actions=st.editing===m.id?'':`<div class="diary-actions"><button type="button" data-diary-edit="${id}">${draft&&draft.text!==text?'Resume edit':'Edit'}</button><button type="button" data-diary-copy="${id}">Copy</button><button type="button" data-diary-delete="${id}">Delete</button></div>`;
 return `${newDay?`<h3 class="diary-day">${esc(diaryDay(m.createdAt))}</h3>`:''}<div class="diary-card"><header id="diary-head-${id}"><time datetime="${iso(m.createdAt)}">${esc(diaryTime(m.createdAt))}</time>${where}${actions}</header>${words}${m.images?messageImages(m.images):''}</div>`;
}

const option=(value:string,name:string,on:boolean)=>`<option value="${esc(value)}"${on?' selected':''}>${name}</option>`;
const WHENS=[['','Any time'],['day','A day'],['week','A week'],['month','A month'],['between','Between']] as const;
function filterHtml(w:Workspace,all:readonly Message[]):string{
 const{tasks,tags}=diaryPlaces(w,all),f=st.filter,when=f.when,date=(key:string,value:string,name:string)=>`<label><span>${name}</span><input type="date" data-diary-date="${key}" value="${esc(value)}"></label>`;
 // A task or tag chosen whose last entry has gone is still what is chosen.
 const gone=f.task!==null&&!tasks.some(t=>t.id===f.task),lost=f.tag!==null&&!tags.includes(f.tag);
 return `<select id="diary-task" aria-label="Task or project">${option('','Any task',f.task===null)}${gone?option(f.task!,esc(w.tasks.find(t=>t.id===f.task)?.title??'A task no longer here'),true):''}${tasks.map(t=>option(t.id,'&nbsp;'.repeat(Math.min(t.depth,8)*3)+esc(t.title||'Untitled task'),t.id===f.task)).join('')}</select>`
  +(tags.length||lost?`<select id="diary-tag" aria-label="Tag">${option('','Any tag',f.tag===null)}${lost?option(f.tag!,esc(f.tag!),true):''}${tags.map(t=>option(t,esc(t),t===f.tag)).join('')}</select>`:'')
  +`<select id="diary-when" aria-label="Dates">${WHENS.map(([v,name])=>option(v,name,(when?.kind??'')===v)).join('')}</select>`
  +(!when?'':when.kind==='between'?date('from',when.from,'From')+date('to',when.to,'To'):date('on',when.on,when.kind==='day'?'Day':when.kind==='week'?'Any day in the week':'Any day in the month'));
}

const AROUND=700;
class List{
 private rows:Message[]=[];private days:boolean[]=[];private tops=new Float64Array(1);private readonly heights=new Map<string,number>();
 private readonly live=new Map<string,HTMLElement>();private readonly seen:ResizeObserver;private frame=0;private width=0;private size='';
 constructor(private readonly host:HTMLElement,private readonly scroller:HTMLElement){
  scroller.addEventListener('scroll',()=>this.soon(),{passive:true});
  // A box that changed size (words shown whole, an edit, larger text, a turned phone) is measured again.
  this.seen=new ResizeObserver(()=>{const size=getComputedStyle(host).fontSize;if(host.clientWidth!==this.width||size!==this.size){this.width=host.clientWidth;this.size=size;this.heights.clear();}this.soon();});this.seen.observe(host);
 }
 private soon():void{this.frame||=requestAnimationFrame(()=>{this.frame=0;this.paint();});}
 stop():void{this.seen.disconnect();cancelAnimationFrame(this.frame);}
 private drop(id:string,e:HTMLElement):void{this.seen.unobserve(e);e.remove();this.live.delete(id);}
 private guess(i:number):number{const m=this.rows[i]!,text=messageText(m),wide=Math.max(20,this.width/7.5);return 72+(this.days[i]?48:0)+Math.min(40,Math.ceil(text.length/wide)+(text.match(/\n/g)?.length??0))*20+(m.images?240:0);}
 private place():void{
  const n=this.rows.length;if(this.tops.length!==n+1)this.tops=new Float64Array(n+1);
  for(let i=0;i<n;i++)this.tops[i+1]=this.tops[i]!+(this.heights.get(this.rows[i]!.id)??this.guess(i));
  this.host.style.height=`${this.tops[n]}px`;
 }
 // The first entry that ends below this height.
 private at(y:number):number{let a=0,b=this.rows.length;while(a<b){const mid=(a+b)>>1;if(this.tops[mid+1]!<=y)a=mid+1;else b=mid;}return a;}
 private offset():number{return this.host.getBoundingClientRect().top-this.scroller.getBoundingClientRect().top;}
 set(rows:Message[],again:boolean):void{
  this.rows=rows;this.days=rows.map((m,i)=>i===0||dayOf(rows[i-1]!.createdAt)!==dayOf(m.createdAt));
  if(again){for(const[id,e]of this.live)this.drop(id,e);}
  const here=new Set(rows.map(m=>m.id));for(const[id,e]of this.live)if(!here.has(id))this.drop(id,e);
  this.width=this.host.clientWidth;this.paint(true);
 }
 // redraw: what the entries say may have changed, not only which are near.
 paint(redraw=false):void{
  if(!this.host.isConnected)return;
  const w=local.workspace,home=diaryTask(w),titles=new Map(w.tasks.map(t=>[t.id,t.title])),index=new Map<string,number>();
  this.place();
  for(let tries=0;tries<6;tries++){
   const from=-this.offset(),first=this.at(from-AROUND),last=Math.min(this.rows.length,this.at(from+this.scroller.clientHeight+AROUND)+1),reading=this.at(from),within=from-this.tops[reading]!;
   const want=new Set<string>();for(let i=first;i<last;i++){want.add(this.rows[i]!.id);index.set(this.rows[i]!.id,i);}
   for(const[id,e]of this.live)if(!want.has(id)&&!e.contains(document.activeElement)&&st.editing!==id){this.drop(id,e);}
   let next:Element|null=null;
   for(let i=last-1;i>=first;i--){
    const m=this.rows[i]!,html=redraw&&tries===0||!this.live.has(m.id)?entryHtml(w,m,this.days[i]!,home,titles):null;let e=this.live.get(m.id);
    if(!e){
     e=document.createElement('article');e.className='diary-entry conversation-message';e.dataset.diaryEntry=m.id;e.tabIndex=-1;e.setAttribute('aria-labelledby',`diary-head-${m.id}`);
     this.live.set(m.id,e);this.host.insertBefore(e,next);this.seen.observe(e);
    }
    // Words being edited stay as they are typed; anything else is drawn again only where it says something else.
    if(html!==null&&e.dataset.html!==String(hash(html))&&!(st.editing===m.id&&e.querySelector('.diary-edit'))){
     const held=e.contains(document.activeElement)?(document.activeElement as HTMLElement).dataset:null;
     e.innerHTML=html;e.dataset.html=String(hash(html));showImages(e);markWide(e);
     if(held)(e.querySelector<HTMLElement>(Object.entries(held).filter(([k])=>k.startsWith('diary')).map(([k,v])=>`[data-${k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())}="${CSS.escape(v??'')}"]`).join('')||'.none')??e).focus({preventScroll:true});
    }
    e.setAttribute('aria-posinset',String(i+1));e.setAttribute('aria-setsize',String(this.rows.length));next=e;
   }
   let moved=false;
   for(const[id,e]of this.live){const tall=e.offsetHeight;if(tall&&this.heights.get(id)!==tall){this.heights.set(id,tall);moved=true;}}
   if(moved){this.place();const by=this.tops[reading]!+within-from;if(from>0&&Math.abs(by)>=1)this.scroller.scrollTop+=by;}
   for(const[id,e]of this.live){const i=index.get(id)??this.rows.findIndex(m=>m.id===id);if(i>=0)e.style.top=`${this.tops[i]}px`;}
   if(!moved)break;
  }
 }
 // Brings an entry to the screen and gives it the focus.
 show(id:string):void{
  const i=this.rows.findIndex(m=>m.id===id);if(i<0)return;
  this.scroller.scrollTop+=this.offset()+this.tops[i]!-60;this.paint();this.live.get(id)?.scrollIntoView({block:'nearest'});this.live.get(id)?.focus({preventScroll:true});
 }
 step(from:string,by:number):void{const i=this.rows.findIndex(m=>m.id===from),to=this.rows[i+by];if(to)this.show(to.id);}
 beside(id:string):string|undefined{const i=this.rows.findIndex(m=>m.id===id);return(this.rows[i+1]??this.rows[i-1])?.id;}
}
const hash=(s:string):number=>{let h=0;for(let i=0;i<s.length;i++)h=Math.imul(h,31)+s.charCodeAt(i)|0;return h;};

// Opens the page. write: from the command, with the cursor in the box. Not over another dialog.
function openDiary(write=false,invoker:Element|null=document.activeElement):void{
 if(page){if(write)page.write();return;}
 if(document.querySelector('dialog[open]'))return;
 const home=()=>diaryTask(local.workspace)?.id??diaryTaskId(local.workspace),stored=()=>draftFor(local.workspace,home());
 const dialog=document.createElement('dialog');dialog.id='diary-dialog';dialog.className='b-sheet diary-window';dialog.setAttribute('aria-labelledby','diary-title');
 dialog.innerHTML=`<header class="diary-top"><h2 id="diary-title" tabindex="-1">${DIARY_GLYPH}Diary</h2><button type="button" class="diary-close" data-diary="close" aria-label="Close" title="Close">${I.close}</button></header>
  <div class="diary-scroll"><form id="diary-form" class="diary-write"><div class="diary-asks"></div><label><span class="visually-hidden">Write in your diary</span><textarea id="diary-draft" rows="2" placeholder="Write in your diary"></textarea></label><div class="diary-pictures"></div>${attachStatus(home(),'diary-attach-status')}<div class="diary-write-buttons"><label class="file-button diary-picture" title="Add a picture">${I.picture}<input type="file" aria-label="Add a picture" accept="${IMAGE_ACCEPT}" multiple></label><button type="submit" class="diary-send" aria-label="Save entry" title="Save entry">${I.send}</button></div></form>
  <p class="diary-problem" role="alert" hidden></p>
  <div class="diary-find" role="search" aria-label="Filter the diary"><input id="diary-words" type="search" placeholder="Find words" aria-label="Find words" autocomplete="off" enterkeyhint="search"><div class="diary-filters"></div></div>
  <div class="diary-shown"><p role="status" aria-live="polite"></p><button type="button" data-diary="clear" hidden>Clear</button><span class="diary-tools"><select id="diary-order" aria-label="Order">${option('newest','Newest first',!st.oldest)}${option('oldest','Oldest first',st.oldest)}</select><button type="button" data-diary="copy" title="Copy the entries shown, as Markdown">Copy</button><button type="button" data-diary="save" title="Save the entries shown, as a Markdown file">Save</button></span></div>
  <div class="diary-list" role="feed" aria-label="Diary entries"></div><p class="diary-none"></p></div><p class="visually-hidden" data-diary-said role="status"></p>${nextCorner('diary-next')}`;
 const at=<T extends HTMLElement>(selector:string)=>dialog.querySelector<T>(selector)!;
 const form=at<HTMLFormElement>('#diary-form'),field=at<HTMLTextAreaElement>('#diary-draft'),words=at<HTMLInputElement>('#diary-words'),scroller=at('.diary-scroll'),list=new List(at('.diary-list'),scroller);
 let shown:Message[]=[],total=0,known=stored()?.text??'',filterDrawn='',picturesDrawn='',asked='',posting=false;
 field.value=known;shows(field,known);words.value=st.filter.words;
 const say=(text:string)=>{at('[data-diary-said]').textContent=text;},trouble=(e:unknown)=>{const p=at('.diary-problem');p.textContent=e?plainError(e).message:'';p.hidden=!e;if(e)p.scrollIntoView({block:'nearest'});};
 // again: the entries or their order are others than before, so all are drawn afresh, from the top.
 const draw=(again=false)=>{
  const w=local.workspace,all=diaryEntries(w,st.oldest);total=all.length;shown=diaryFiltering(st.filter)?filterDiary(w,all,st.filter):all;
  if(st.editing&&!shown.some(m=>m.id===st.editing))st.editing=null;
  const filters=filterHtml(w,all),box=at('.diary-filters');
  if(filters!==filterDrawn&&!box.contains(document.activeElement)||again){const held=box.contains(document.activeElement)?document.activeElement as HTMLElement:null,key=held?.id?`#${held.id}`:held?.dataset.diaryDate?`[data-diary-date=${held.dataset.diaryDate}]`:'';if(filters!==filterDrawn){box.innerHTML=filters;if(key)box.querySelector<HTMLElement>(key)?.focus({preventScroll:true});}filterDrawn=filters;}
  at('.diary-find').hidden=at('.diary-shown').hidden=!total&&!diaryFiltering(st.filter);
  const line=at('.diary-shown>p'),text=diaryShown(w,st.filter,shown.length,total);if(line.textContent!==text)line.textContent=text;
  at('[data-diary=clear]').hidden=!diaryFiltering(st.filter);for(const b of['copy','save'])at<HTMLButtonElement>(`[data-diary=${b}]`).disabled=!shown.length;
  const none=at('.diary-none');none.textContent=shown.length?'':total?'No entries match.':'Nothing here yet. What you write here, or send to Diary on any task, shows here by date.';none.hidden=!!shown.length;
  list.set(shown,again);
 };
 // The box shows the draft kept with the Diary task, and follows it when it changes elsewhere, unless words here are not saved yet.
 const box=()=>{
  const d=stored(),text=d?.text??'';if(field.value===known&&text!==known){field.value=text;shows(field,text);}if(field.value===text||field.value!==known)known=text;
  const asks=diaryQuestion();if(asks!==asked){at('.diary-asks').innerHTML=asks;asked=asks;}
  const pictures=draftImages(d?.images);if(pictures!==picturesDrawn){at('.diary-pictures').innerHTML=pictures;picturesDrawn=pictures;showImages(form);bind();}
 };
 const images=(next:(now:MessageImage[])=>MessageImage[])=>change(w=>{const id=ensureDiaryTask(w).id;setDraftImages(w,id,next(draftFor(w,id)?.images??[]));setDraftDiary(w,id,true);return true;},(before,after)=>removed(before,after,home())).then(()=>render());
 const bind=()=>bindImageForm(form,home(),local.workspace.id,images);
 const keep=()=>{
  const text=field.value,full=mostTyped('diary',stored()?.id,text);let kept=text;
  return change(w=>{const d=draftFor(w,diaryTask(w)?.id??'');if(!text.trim()&&!d)return false;const id=ensureDiaryTask(w).id;kept=overStored(field,text,d?.text??'');setMessageDraft(w,id,kept,null);setDraftDiary(w,id,true);return true;},full.trim()?(before,after)=>stepOf('cleared an unsent entry',null,draftKept(before,after,home(),full)):undefined).then(()=>{known=kept;settled(field,text,kept);},trouble);
 };
 const post=async()=>{
  const id=home(),text=field.value;if(posting||holdForAttach(id))return;
  if(!text.trim()&&!stored()?.images){field.focus();return;}
  posting=true;const waiting=saving.take('diary'),since=attachStamp(id);let saved='',theirs='';trouble(null);
  try{
   await change(w=>{
    const task=ensureDiaryTask(w).id,under=draftFor(w,task)?.text??'';if(sentElsewhere(field,text,under)){shows(field,under);throw new Error('Already saved or changed in another tab.');}
    theirs=unseen(field,text,under);setMessageDraft(w,task,text,null);saved=submitMessageDraft(w,task,Date.now(),'diary').id;if(theirs){setMessageDraft(w,task,theirs,null);setDraftDiary(w,task,true);}return true;
   });
   if(field.value===text)field.value=theirs;known=theirs;shows(field,theirs);endAttach(id,since);
   const m=local.workspace.messages!.find(m=>m.id===saved)!;
   // A filter that would hide what was just written goes, so it is seen to be there.
   const hides=!filterDiary(local.workspace,[m],st.filter).length;if(hides){st.filter=NO_DIARY_FILTER;words.value='';}
   box();draw(hides);if(st.oldest)scroller.scrollTop=scroller.scrollHeight;say('Saved in your diary.');render();
  }catch(e){if(waiting)saving.schedule('diary',waiting);trouble(e);}finally{posting=false;}
 };
 const filter=(next:Partial<DiaryFilter>)=>{st.filter={...st.filter,...next};draw(true);};
 const today=()=>dayOf(Date.now());
 const edited=()=>dialog.querySelector<HTMLTextAreaElement>('#diary-edit-text');
 // An edit is kept as it is typed, as in the message box, so nothing is lost if the page goes.
 const keepEdit=(id:string,text:string)=>change(w=>{const m=w.messages?.find(m=>m.id===id);if(!m)return false;updateMessageEdit(w,m.taskId,id,text);return true;}).catch(trouble);
 const edit=async(id:string)=>{
  await saving.flush();trouble(null);
  await change(w=>{const m=w.messages?.find(m=>m.id===id);if(!m)throw new Error('This entry is no longer here.');return beginMessageEdit(w,m.taskId,id);});
  st.editing=id;draw();const box=edited();box?.focus();box?.setSelectionRange(box.value.length,box.value.length);
 };
 const endEdit=(id:string,said='')=>{st.editing=null;draw();render();dialog.querySelector<HTMLElement>(`[data-diary-edit="${CSS.escape(id)}"]`)?.focus({preventScroll:true});if(said)say(said);};
 const saveEdit=async()=>{
  const id=st.editing,text=edited()?.value;if(!id||text===undefined)return;
  if(!text.trim()){trouble(new Error('Write some words, or press Delete to remove the entry.'));return;}
  saving.take('edit');trouble(null);
  await change(w=>{const m=w.messages?.find(m=>m.id===id);if(!m)throw new Error('This entry is no longer here.');updateMessageEdit(w,m.taskId,id,text);submitMessageEdit(w,m.taskId,id);return true;});endEdit(id,'Entry saved.');
 };
 const cancelEdit=async()=>{const id=st.editing,typed=edited()?.value;if(!id)return;saving.take('edit');let kept:Kept[]=[];await change(w=>{const m=w.messages?.find(m=>m.id===id);if(!m)return false;discardMessageEdit(w,m.taskId,id);return true;},before=>stepOf('discarded an edit',null,kept=editKept(before,id,typed)));endEdit(id);if(kept.length)undoNotice('Edit discarded.');};
 const remove=async(id:string)=>{
  const m=shown.find(m=>m.id===id);if(!m||!confirm('Delete this entry? Its words go from all your devices. Undo brings them back until you close or reload this tab.'))return;
  const beside=list.beside(id),expected={revision:messageRevision(m),text:messageText(m),withdrawnAt:m.withdrawnAt};trouble(null);
  await change(w=>{const now=w.messages?.find(x=>x.id===id);if(!now)return false;if(w.nativeImport)setMessageWithdrawn(w,now.taskId,id,true,Date.now(),expected);else deleteMessage(w,now.taskId,id,Date.now(),expected);return true;},(before,after)=>stepOf('deleted a diary entry',m.taskId,messageKept(before,after,id)));
  draw();render();undoNotice('Entry deleted.');if(beside)list.show(beside);else field.focus();
 };
 const copy=(text:string,button:HTMLElement)=>{
  if(!navigator.clipboard){trouble(new Error('This browser did not let Task&I copy. Select the text and copy it by hand.'));return;}
  navigator.clipboard.writeText(text).then(()=>{say('Copied.');const was=button.textContent;if(was==='Copied')return;button.textContent='Copied';setTimeout(()=>{button.textContent=was;},1500);},trouble);
 };
 const markdown=()=>diaryMarkdown(local.workspace,shown,st.filter,total);
 dialog.addEventListener('click',e=>{
  const el=e.target as Element,press=el.closest<HTMLElement>('[data-diary]')?.dataset.diary,button=el.closest<HTMLElement>('button');
  const link=el.closest<HTMLAnchorElement>('a[href^="#"]');
  // A task, or anything else in Task&I, opens under this page, which gets out of its way.
  if(link&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){shut(false);return;}
  if(press==='close')shut();
  else if(press==='clear'){words.value='';st.filter=NO_DIARY_FILTER;draw(true);words.focus();}
  else if(press==='copy')copy(markdown(),button!);
  else if(press==='save'){download(new Blob([markdown()],{type:'text/markdown'}),`Diary ${today()}.md`);say('Saved as a file.');}
  else if(press==='cancel-edit')void cancelEdit().catch(trouble);
  else if(button?.dataset.diaryEdit)void edit(button.dataset.diaryEdit).catch(trouble);
  else if(button?.dataset.diaryDelete)void remove(button.dataset.diaryDelete).catch(trouble);
  else if(button?.dataset.diaryCopy){const m=shown.find(m=>m.id===button.dataset.diaryCopy);if(m)copy(messageText(m),button);}
  else if(button?.dataset.diaryMore){const id=button.dataset.diaryMore;if(!st.opened.delete(id))st.opened.add(id);draw();}
  else if(button?.dataset.viewImage)viewImage(button.dataset.viewImage,button);
 });
 dialog.addEventListener('submit',e=>{const f=e.target as HTMLFormElement;if(f.method==='dialog')return;e.preventDefault();if(f===form)void post();else void saveEdit().catch(trouble);});
 dialog.addEventListener('input',e=>{
  if(e.target===field)saving.schedule('diary',keep);
  else if(e.target===words)filter({words:words.value});
  else if((e.target as Element).id==='diary-edit-text'&&st.editing){const id=st.editing,text=(e.target as HTMLTextAreaElement).value;saving.schedule('edit',()=>keepEdit(id,text).then(()=>{}));}
 });
 dialog.addEventListener('change',e=>{
  const el=e.target as HTMLInputElement;
  if(el.id==='diary-order'){st.oldest=el.value==='oldest';draw(true);}
  else if(el.id==='diary-task')filter({task:el.value||null});
  else if(el.id==='diary-tag')filter({tag:el.value||null});
  else if(el.id==='diary-when'){const kind=el.value as DiaryWhen['kind']|'',was=st.filter.when,day=was?was.kind==='between'?was.to||was.from||today():was.on||today():today();filter({when:!kind?null:kind==='between'?{kind,from:was&&was.kind!=='between'?was.on:'',to:was?day:''}:{kind,on:day}});}
  else if(el.dataset.diaryDate&&st.filter.when)filter({when:{...st.filter.when,[el.dataset.diaryDate]:el.value} as DiaryWhen});
 });
 dialog.addEventListener('keydown',e=>{
  const el=e.target as HTMLElement;
  if(el===field&&(isPrimaryShortcut(e,'Enter')||isPlainEnter(e)&&!coarsePointer())){e.preventDefault();void post();}
  else if(el.id==='diary-edit-text'&&(isPrimaryShortcut(e,'Enter')||isPlainEnter(e)&&!coarsePointer())){e.preventDefault();void saveEdit().catch(trouble);}
  else if((e.key==='PageDown'||e.key==='PageUp')&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&el.closest('.diary-entry')&&el.id!=='diary-edit-text'){e.preventDefault();list.step(el.closest<HTMLElement>('.diary-entry')!.dataset.diaryEntry!,e.key==='PageDown'?1:-1);}
 });
 const shut=(restore=true)=>{
  if(page?.dialog!==dialog)return;page=null;void saving.flush();list.stop();st.editing=null;if(dialog.open)dialog.close();dialog.remove();
  if(restore&&invoker instanceof HTMLElement&&invoker.isConnected)invoker.focus({preventScroll:true});
 };
 dialog.addEventListener('close',()=>shut(),{once:true});
 page={dialog,shut,refresh:()=>{if(posting)return;box();draw();},write:()=>field.focus()};
 document.body.append(dialog);dialog.showModal();box();bind();draw(true);
 if(write||!coarsePointer())field.focus({preventScroll:true});else at('#diary-title').focus({preventScroll:true});
}
let bound=false;
// Once, from app.ts: the View menu's Diary, and #diary in the address.
export function bindDiary():void{
 if(bound)return;bound=true;
 // Changes from anywhere (the message box behind, another device) show here as they land.
 document.addEventListener('command-diary',()=>openDiary(true));
 onSaved(()=>page?.refresh());afterGesture(readersSay);
 document.addEventListener('click',event=>{
  const item=(event.target as Element).closest?.('#open-diary');if(!item)return;
  const popup=item.closest<HTMLElement>('.outline-menu-popup');if(popup){popup.hidden=true;popup.parentElement?.querySelector('.outline-menu-trigger')?.setAttribute('aria-expanded','false');}
  openDiary(false,document.querySelector('.outline-menu-trigger'));
 });
 const route=()=>{if(!/^#diary\/?$/.test(location.hash))return;history.replaceState(history.state,'',location.pathname+location.search);openDiary();};
 addEventListener('hashchange',route);route();
}
