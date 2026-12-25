import{QUESTIONS_BRIEF,addBrief,standingBrief}from'../brief';
import{setNextMode}from'../next-mode';
import{shortWhen}from'../priority-navigation';
import{escapeHtml as esc}from'../plain-links';
import{unblockWalk}from'../unblock';
import{local,render,viewCommit}from'./state';
import{error,message}from'./dom';
import{parseLocalInput}from'./local-date-input';
import'./unblock.css';

const waiting=():string=>{const n=unblockWalk(local.workspace).length;return n===0?'Nothing is waiting on you.':n===1?'1 thing is waiting on you.':`${n} things are waiting on you.`;};
const current=():string=>{
 const b=standingBrief(local.workspace);
 return b?`Current brief${b.until!==undefined?`, until ${shortWhen(b.until,Date.now())}`:''}: ${b.text}`:'No brief yet.';
};
async function write(text:string,until:number|undefined,questions:boolean):Promise<void>{
 const workspaceId=local.workspace.id;
 await viewCommit(c=>{
  if(c.workspace.id!==workspaceId)throw new Error('The workspace changed. Nothing was sent.');
  return addBrief(c.workspace,text,Date.now(),until,questions)?{...c,dirty:true}:null;
 },true);
}
export function openUnblock():void{
 if(document.querySelector('dialog[open]'))return;
 const restore=document.activeElement as HTMLElement|null,d=document.createElement('dialog');
 d.id='unblock-dialog';d.setAttribute('aria-labelledby','unblock-heading');
 d.innerHTML=`<h2 id="unblock-heading">Unblock agents</h2><p class="unblock-lead">Three steps, in this order. Each also works alone.</p>
  <ol class="unblock-steps">
   <li><h3>Ask agents for their questions</h3><p>Every connected agent posts every question it will need answered for the coming hours.</p><div class="unblock-row"><button type="button" id="unblock-ask">Ask agents</button><span id="unblock-asked" role="status"></span></div></li>
   <li><h3>Answer them</h3><p>Next walks only through what agents are waiting on you for, the most unblocked first.</p><p id="unblock-waiting">${esc(waiting())}</p><div class="unblock-row"><button type="button" id="unblock-answer">Start answering</button></div></li>
   <li><h3>Brief agents</h3><p id="unblock-current">${esc(current())}</p><label>What should agents do?<textarea id="unblock-text" rows="4" maxlength="4000"></textarea></label><label>Until (optional)<input type="datetime-local" id="unblock-until" value=""></label><p id="unblock-problem" role="alert" hidden></p><div class="unblock-row"><button type="button" id="unblock-send">Send brief</button><span id="unblock-sent" role="status"></span></div></li>
  </ol>
  <div class="unblock-actions"><button type="button" id="unblock-close">Close</button></div>`;
 document.body.append(d);
 const $=<T extends HTMLElement>(id:string)=>d.querySelector<T>(`#${id}`)!,problem=$('unblock-problem');
 const close=()=>{d.close();d.remove();if(restore?.isConnected)restore.focus({preventScroll:true});};
 d.addEventListener('cancel',e=>{e.preventDefault();close();});
 $('unblock-close').onclick=close;
 const ask=$<HTMLButtonElement>('unblock-ask'),send=$<HTMLButtonElement>('unblock-send');
 ask.onclick=()=>{
  ask.disabled=true;
  write(QUESTIONS_BRIEF,undefined,true).then(()=>{$('unblock-asked').textContent='Asked. Agents will post their questions.';message('Agents asked for their questions');}).catch(error).finally(()=>{ask.disabled=false;});
 };
 $('unblock-answer').onclick=()=>{
  close();setNextMode({kind:'unblock'});render();
  queueMicrotask(()=>document.getElementById('next')?.click());
 };
 send.onclick=()=>{
  const text=$<HTMLTextAreaElement>('unblock-text').value;let until:number|undefined;
  problem.hidden=true;
  try{
   if(!text.trim())throw new Error('Write what agents should do.');
   until=parseLocalInput($<HTMLInputElement>('unblock-until').value);
   if(until!==undefined&&until<=Date.now())throw new Error('Choose an end time in the future, or clear it.');
  }catch(x){problem.textContent=(x as Error).message;problem.hidden=false;return;}
  send.disabled=true;
  write(text,until,false).then(()=>{$<HTMLTextAreaElement>('unblock-text').value='';$<HTMLInputElement>('unblock-until').value='';$('unblock-current').textContent=current();$('unblock-sent').textContent='Sent. Agents get it when they next wait.';message('Agents briefed');}).catch(error).finally(()=>{send.disabled=false;});
 };
 d.showModal();$('unblock-ask').focus();
}
