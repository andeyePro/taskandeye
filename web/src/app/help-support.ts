import{asText,inOrder,inWords,outgoing,partId,readsGuide,type Outgoing}from'../hosted/help-support';
import{FEEDBACK_MESSAGE_LIMIT,feedbackOf,leftWords,feedbackText,sendFeedback}from'../hosted/feedback';
import{MESSAGE_LIMIT,SAID,SUPPORT_CHAT_NOTICE,SUPPORT_FORM_URL,holdsRecoveryKey,messageLength,type Asked as Answered}from'../hosted/support-chat';
import type{Exchange}from'../support-chats';
import type{HelpSaid}from'../help-said';
import{saidOf}from'./help-panel';
import{trueNow}from'../clock';
import{escapeHtml as esc,plainLinks as linked}from'../plain-links';
import{tell}from'./dom';
import{helpSupport}from'./hosted-chip';

// kept: puts the answer with the tasks; false where it can't be, and the sheet then shows it. ended: where focus goes.
type Done={kept:(conversation:string,x:Exchange)=>Promise<boolean>;ended:()=>void};
// asked: the question and the ones it puts another way, the newest last; none where support is asked before Help is. Everything said of
// them, for whoever it goes to.
function gathered(asked:readonly HelpSaid[]){
 const x=asked.at(-1),earlier=[...new Set(asked.slice(0,-1).map(a=>a.question))].filter(q=>q!==x!.question);
 return{x,earlier,tried:inOrder([...asked].reverse().flatMap(a=>saidOf(a).flatMap(({f,why})=>{const id=partId(f.url);return id?[{id,name:f.opening?`${f.page} (its opening)`:f.page===f.head?f.head:`${f.head} (${f.page})`,reason:why,opening:f.opening}]:[];})))};
}
const preview=(title:string)=>`<h3 id="get-support-what">${title}</h3><pre id="get-support-send" tabindex="0" aria-labelledby="get-support-what"></pre><p id="get-support-links" class="get-support-fine">Each part of the guide goes with a link to it.</p>`;
// Everything that goes: the parts by their names, which go with their addresses.
function show(d:HTMLElement,o:Outgoing,comment=''):void{d.querySelector('#get-support-send')!.textContent=[inWords(o.asked,o.tried),comment].filter(Boolean).join('\n\n');d.querySelector<HTMLElement>('#get-support-links')!.hidden=!o.tried.length;}
const head=(title:string)=>`<header><h2 id="get-support-title">${title}</h2><button type="button" id="get-support-close" aria-label="Close" title="Close"><svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></header>`;
export function showGetSupport(asked:readonly HelpSaid[],{kept,ended}:Done):void{
 const{x,earlier,tried}=gathered(asked),conversation=crypto.randomUUID(),chat=!!helpSupport()?.send;
 const d=document.createElement('dialog');d.id='get-support';d.className='task-help b-sheet get-support';d.setAttribute('aria-labelledby','get-support-title');
 d.innerHTML=`${head('Get support')}<div class="task-help-content get-support-body">
  <label class="get-support-words">What’s wrong?<textarea id="get-support-words" rows="3">${esc(x?.question??'')}</textarea></label>
  ${preview(chat?'What will be sent':'What will be copied')}
  <p class="get-support-fine">${chat?`${SUPPORT_CHAT_NOTICE} Sending also shows support that you have Plus.`:'Support is by email. This is copied for you to paste into the form, which opens beside Task&amp;I.'}</p>
  <p id="get-support-said" role="status"></p>
  <div class="get-support-actions">${chat?`<a id="get-support-person" href="${SUPPORT_FORM_URL}" target="_blank" rel="noopener">Copy and ask a person</a><button type="button" id="get-support-go" class="primary">Send</button>`:`<a id="get-support-go" class="primary" href="${SUPPORT_FORM_URL}" target="_blank" rel="noopener">Copy and open the form</a>`}</div></div>`;
 const find=<T extends HTMLElement>(id:string)=>d.querySelector<T>(`#get-support-${id}`)!,said=find('said'),words=()=>find<HTMLTextAreaElement>('words').value.trim();
 const go=find('go'),ready=()=>!!words();
 let sending=false;
 const out=()=>outgoing(words(),tried,!chat||readsGuide(localStorage),earlier);
 const draw=()=>{show(d,out());go.setAttribute('aria-disabled',String(!ready()||sending));};
 // Said when Send is pressed too soon, so the button can always be reached and says what it waits for.
 const refusal=():string=>!ready()?'Say what’s wrong first.':holdsRecoveryKey(words())?SAID.recoveryKey:messageLength(out().message)>MESSAGE_LIMIT?'That’s too long. Shorten it first.':'';
 d.addEventListener('input',e=>{if((e.target as Element).id==='get-support-words')draw();});
 const send=async()=>{
  const support=helpSupport()?.send,no=refusal();if(sending)return;
  if(no||!support){said.textContent=no||SAID.off;return;}
  sending=true;draw();said.textContent='Sending…';
  const o=out(),answer:Answered=await support(conversation,o);sending=false;
  if('said' in answer){said.textContent=answer.said||(answer.pausedUntil?'Support chat is paused for now. Ask a person instead.':'Too soon after your last message. Wait a minute, then press Send again.');draw();return;}
  const at=trueNow(),got:Exchange={at,you:o.message,ai:answer.reply,...answer.notice?{notice:answer.notice}:{},...answer.person?{person:true}:{}};
  if(await kept(conversation,got).catch(()=>false)){d.close();tell(`Support answered: ${answer.reply}`);return;}
  // It could not be kept with the tasks, so it is shown here to read and copy.
  d.querySelector('.get-support-body')!.innerHTML=`${supportWords(got)}<p role="status">This answer couldn’t be kept with your tasks. Copy it before you close this.</p>`;
 };
 // The form takes nothing from its address, so what was drafted goes with the person by the clipboard.
 const byForm=(e:Event)=>{
  const no=refusal();if(no){e.preventDefault();said.textContent=no;return;}
  void navigator.clipboard.writeText(asText(out())).then(()=>{said.textContent='Copied. Paste it into the form.';},()=>{said.textContent='This browser wouldn’t copy it. Select it above and copy it by hand.';});
 };
 go.addEventListener('click',e=>{if(chat)void send();else byForm(e);});find('person')?.addEventListener('click',byForm);
 find('close').onclick=()=>d.close();
 d.addEventListener('close',()=>{d.remove();ended();},{once:true});
 draw();document.body.append(d);d.showModal();find('words').focus();
}
// One of support's answers, wherever it is shown.
export const supportWords=(x:Exchange):string=>`<p class="support-said">${linked(x.ai)}</p><p class="support-kind">An AI answered. It can be wrong.</p>${x.notice?`<p class="support-kind">${esc(x.notice)}</p>`:''}${x.person?`<p class="support-kind">For a person’s reply by email, use the <a href="${SUPPORT_FORM_URL}" target="_blank" rel="noopener">support form</a>.</p>`:''}`;
export function showFeedback(asked:readonly HelpSaid[],ended:(sent:boolean)=>void):void{
 const{x,earlier,tried}=gathered(asked),d=document.createElement('dialog');d.id='get-support';d.className='task-help b-sheet get-support';d.setAttribute('aria-labelledby','get-support-title');
 d.innerHTML=`${head('Send feedback')}<div class="task-help-content get-support-body">
  <label class="get-support-words">Anything to add? (optional)<textarea id="get-support-words" rows="3" aria-describedby="get-support-left"></textarea></label><p id="get-support-left" class="get-support-fine"></p>
  ${preview('What will be sent')}
  <p class="get-support-fine">Nothing else goes with it: not who you are, nor your tasks.</p>
  <p id="get-support-said" role="status"></p>
  <div class="get-support-actions"><button type="button" id="get-support-copy">Copy</button><button type="button" id="get-support-go" class="primary">Send</button></div></div>`;
 const find=<T extends HTMLElement>(id:string)=>d.querySelector<T>(`#get-support-${id}`)!,said=find('said'),go=find<HTMLButtonElement>('go'),words=find<HTMLTextAreaElement>('words'),all=()=>outgoing(x!.question,tried,true,earlier,FEEDBACK_MESSAGE_LIMIT);
 const draw=()=>{show(d,all(),words.value.trim());find('left').textContent=leftWords(words.value);};let state:'ready'|'sending'|'sent'='ready';
 words.oninput=draw;
 go.onclick=async()=>{
  if(state==='sent'){d.close();return;}if(state==='sending')return;
  const f=feedbackOf(all(),words.value);if(holdsRecoveryKey(feedbackText(all(),words.value))){said.textContent=SAID.recoveryKey;return;}
  if(leftWords(f.comment).startsWith('Too')){said.textContent='Shorten it first.';words.focus();return;}
  state='sending';words.readOnly=true;said.textContent='Sending…';
  const why=await sendFeedback(f);state=why?'ready':'sent';words.readOnly=!why;said.textContent=why||'Sent. Thank you.';if(!why)go.textContent='Done';
 };
 find('copy').onclick=()=>void navigator.clipboard.writeText(feedbackText(all(),words.value)).then(()=>{said.textContent='Copied.';},()=>{said.textContent='This browser wouldn’t copy it. Select it above and copy it by hand.';});
 find('close').onclick=()=>d.close();
 d.addEventListener('close',()=>{d.remove();ended(state==='sent');},{once:true});
 draw();document.body.append(d);d.showModal();words.focus();
}
