import{ASSISTANT_MODELS,AssistantError,NO_ANSWER,costText,readStep,runAssistant,saveAnswer,unanswered,type AssistantModel,type AssistantRequest,type Step}from'../assistant';
import{HostedApiError}from'../hosted/errors';
import type{Message,Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{error,message}from'./dom';
import{arrivalRender,backgroundRender,local,workspaceView}from'./state';
import{flushTaskEditor}from'./task-editor';
import{undoNotice,undoable}from'./undo';
import{NOTICE,NOTICE_TITLE,costPounds,creditWords}from'../assistant-credit';
import{addCredit,assistantCredit,assistantOffered,assistantService}from'./assistant-offer';
import'./assistant.css';

export const ASSISTANT_GLYPH='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H9.5L6 17.5v-3H4A1.5 1.5 0 0 1 2.5 13V6A1.5 1.5 0 0 1 4 4.5ZM7 9.5h.01M10 9.5h.01M13 9.5h.01"/></svg>';

const MODEL_KEY='taskandeye.assistant-model',ASKED_KEY='taskandeye.assistant-asked',AGREED_KEY='taskandeye.assistant-agreed';
const read=(key:string):string|null=>{try{return localStorage.getItem(key);}catch{return null;}},keep=(key:string,value:string)=>{try{localStorage.setItem(key,value);}catch{/* Kept for this page only. */}};
let model:AssistantModel|null=null;
const chosen=():AssistantModel=>{const kept=model??read(MODEL_KEY);return kept!==null&&Object.hasOwn(ASSISTANT_MODELS,kept)?kept as AssistantModel:'opus';};
// The model, beside To: the chip shows its name, the menu over it what each is for.
export const assistantModels=():string=>`<span class="assistant-model"><span aria-hidden="true">${ASSISTANT_MODELS[chosen()].name}</span><select id="assistant-model" aria-label="Model">${Object.entries(ASSISTANT_MODELS).map(([id,m])=>`<option value="${id}"${id===chosen()?' selected':''}>${m.name} (${m.is})</option>`).join('')}</select></span>${creditLine()}`;

const creditInner=():string=>{const c=assistantCredit();if(!c)return'';const {words,short}=creditWords(c,chosen(),ASSISTANT_MODELS);return `<span${short?' data-short':''}>${esc(words)}</span>${c.packs.length?'<button type="button" data-add-credit>Add credit</button>':''}`;};
const creditLine=():string=>assistantCredit()?`<p class="assistant-credit" role="status">${creditInner()}</p>`:'';
const redrawCredit=():void=>{const line=document.querySelector('.assistant-credit');if(line)line.innerHTML=creditInner();};
export async function assistantReady():Promise<boolean>{
 const c=assistantCredit(),said=c&&creditWords(c,chosen(),ASSISTANT_MODELS);
 if(said?.short)throw new Error(`${said.words} Your question is kept here.`);
 if(read(AGREED_KEY))return true;
 const d=document.createElement('dialog'),back=document.activeElement as HTMLElement|null;
 d.id='assistant-notice';d.setAttribute('aria-labelledby','assistant-notice-title');
 d.innerHTML=`<h2 id="assistant-notice-title">${esc(NOTICE_TITLE)}</h2>${NOTICE.map(p=>`<p>${esc(p)}</p>`).join('')}<div class="tool-actions"><button type="button" value="no">Not now</button><button type="button" class="primary" value="yes">Ask</button></div>`;
 document.body.append(d);d.showModal();
 const yes=await new Promise<boolean>(done=>{d.addEventListener('cancel',e=>{e.preventDefault();done(false);});d.addEventListener('click',e=>{const b=(e.target as Element).closest('button');if(b)done(b.value==='yes');});});
 d.close();d.remove();if(back?.isConnected)back.focus({preventScroll:true});
 if(yes)keep(AGREED_KEY,'1');
 return yes;
}

// What each question is at in this page, and those this browser asked: a question from another device may still be being answered there.
const working=new Set<string>(),failed=new Map<string,string>(),ELSEWHERE_MS=5*60_000;
const asked=():string[]=>{try{const v:unknown=JSON.parse(read(ASKED_KEY)??'[]');return Array.isArray(v)?v.map(String):[];}catch{return[];}};
const lockName=(id:string)=>'assistant:'+id;
// Which questions another tab here is answering: it holds a lock for as long as it is open. Undefined until that is known.
let otherTabs:ReadonlySet<string>|undefined,looking=false;
function lookAtTabs():void{
 if(looking)return;looking=true;
 void Promise.resolve(navigator.locks?.query()).then(q=>{
  const held=new Set((q?.held??[]).map(l=>l.name??'').filter(n=>n.startsWith(lockName(''))&&!working.has(n.slice(lockName('').length)))),changed=!otherTabs||held.size!==otherTabs.size||[...held].some(n=>!otherTabs!.has(n));
  otherTabs=held;if(changed)backgroundRender();
 }).catch(()=>{otherTabs=new Set();}).finally(()=>{setTimeout(()=>{looking=false;},2000);});
}
let waking:ReturnType<typeof setTimeout>|undefined;
// Under a question to the Assistant until it is answered.
export function assistantState(w:Workspace,m:Message):string{
 if(!unanswered(w,m))return'';
 const line=(words:string,busy=false,button='')=>`<p class="assistant-state" role="status"${busy?' data-working':''}>${esc(words)}${button}</p>`;
 if(working.has(m.id))return line('Assistant is working. Keep Task&I open.',true);
 lookAtTabs();
 if(otherTabs?.has(lockName(m.id)))return line('Assistant is working in another tab.',true);
 const since=Date.now()-m.createdAt;
 if(!asked().includes(m.id)&&since<ELSEWHERE_MS){clearTimeout(waking);waking=setTimeout(backgroundRender,ELSEWHERE_MS-since+100);return line('Assistant is working on the device you asked from.',true);}
 if(!otherTabs)return'';
 const why=failed.get(m.id);
 return line(`Not answered.${why?` ${why}`:''}`,false,assistantOffered()?` <button type="button" data-assistant-again="${esc(m.id)}">Send again</button>`:'');
}
export const assistantCost=(m:Message):string=>m.assistant?`<p class="assistant-cost">Assistant · ${esc(ASSISTANT_MODELS[m.assistant.model as AssistantModel]?.name??m.assistant.model)} · ${esc(m.assistant.charged===undefined?costText(m.assistant.micros):costPounds(m.assistant.charged))}</p>`:'';

const SAID:Readonly<Record<string,string>>={
 assistant_limit:'Assistant has reached today’s spending limit. It works again tomorrow.',
 assistant_credit:'Assistant is off for now.',
 assistant_everyone:'Assistant has reached its limit for everybody today. It works again tomorrow.',
 assistant_country:'Assistant isn’t available where you are.',
 ai_credit:'There isn’t enough credit left.',
 assistant_refused:'Assistant isn’t set up properly.',
 assistant_busy:'Assistant is too busy just now.',
};
function why(e:unknown):AssistantError{
 if(e instanceof AssistantError)return e;
 if(!(e instanceof HostedApiError))return navigator.onLine===false?new AssistantError('You’re offline.',true):new AssistantError(NO_ANSWER,true);
 if(e.status===401)return new AssistantError('You’re signed out. Reload the page and sign in.');
 if(e.status===404)return new AssistantError('Assistant is off.');
 return new AssistantError(SAID[e.reason]??NO_ANSWER,e.status>=500&&e.reason!=='assistant_credit'&&e.reason!=='assistant_refused');
}
const visible=():Promise<void>=>document.visibilityState==='visible'?Promise.resolve():new Promise(done=>{const seen=()=>{if(document.visibilityState!=='visible')return;document.removeEventListener('visibilitychange',seen);done();};document.addEventListener('visibilitychange',seen);});
// A step that was lost goes again, up to twice in one question, as a phone that slept or changed network loses one. Nothing has been
// changed by then, so it does no harm.
function sender():(request:AssistantRequest)=>Promise<Step>{
 let again=2;
 return async request=>{
  for(;;){
   const send=assistantService();if(!send)throw new AssistantError('You’re signed out. Reload the page and sign in.');
   try{const response=await send(request);if(!response.body)throw new AssistantError(NO_ANSWER,true);const step=await readStep(response.body),c=assistantCredit();if(c&&step.balance!==undefined)c.balance=step.balance;return step;}
   catch(e){const problem=why(e);if(!problem.again||!again--)throw problem;await new Promise(r=>setTimeout(r,2000));await visible();}
  }
 };
}
async function answer(id:string):Promise<void>{
 const view=workspaceView,w=local.workspace,question=w.messages?.find(m=>m.id===id);if(!question||!unanswered(w,question))return;
 const using=chosen(),found=await runAssistant(w,question,using,sender());
 // What is typed in the task's notes and not yet saved goes in first, so the answer's lines join it.
 if(found.changes.length)await flushTaskEditor();
 let said:Message|null=null;const title=w.tasks.find(t=>t.id===question.taskId)?.title||'Untitled task';
 await undoable(`Assistant’s changes for “${title}”`,question.taskId,current=>{said=saveAnswer(current.workspace,id,found,using);return said?{...current,dirty:true}:null;},
  // The answer itself is not a change to undo: it stays and says what was done.
  {publish:true,repeats:true,commit:{view},without:before=>{if(said)before.messages=[...before.messages??[],said];}});
 if(said&&found.changes.length)undoNotice('Assistant has made its changes.');
}
export async function askAssistant(id:string):Promise<void>{
 if(working.has(id))return;
 working.add(id);failed.delete(id);keep(ASKED_KEY,JSON.stringify([...asked().filter(x=>x!==id),id].slice(-50)));backgroundRender();
 try{
  if(navigator.locks)await navigator.locks.request(lockName(id),{ifAvailable:true},async lock=>{if(lock)await answer(id);else message('Assistant is working on this in another tab.');});
  else await answer(id);
 }catch(e){failed.set(id,why(e).message);if(!(e instanceof AssistantError))console.error(e);}
 finally{working.delete(id);otherTabs=undefined;looking=false;arrivalRender();}
}
globalThis.document?.addEventListener?.('click',e=>{const id=(e.target as Element).closest?.<HTMLElement>('[data-assistant-again]')?.dataset.assistantAgain;if(id)void askAssistant(id).catch(error);});
globalThis.document?.addEventListener?.('click',e=>{if((e.target as Element).closest?.('[data-add-credit]'))addCredit();});
globalThis.document?.addEventListener?.('change',e=>{
 const select=e.target as HTMLSelectElement;if(select.id!=='assistant-model')return;
 model=select.value as AssistantModel;keep(MODEL_KEY,model);select.previousElementSibling!.textContent=ASSISTANT_MODELS[model].name;redrawCredit();
});
