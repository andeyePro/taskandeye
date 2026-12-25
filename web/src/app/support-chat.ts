import{PAST_CHATS_NOTICE,SAID,SUPPORT_CHAT_NOTICE,SUPPORT_FORM_URL,MESSAGE_LIMIT,type ChatLine,type SupportChat,askSupport,chatText,exchangesOf,holdsRecoveryKey,keepSupportChat,messageLength,newSupportChat,pausedWords,readSupportChat,serviceForgot,slowWords,supportChatKey,wholeChat,withAnswer}from'../hosted/support-chat';
import{addToChat,deleteChat,supportChats,undeleteChat,type KeptChat}from'../support-chats';
import type{MessageCheck}from'../message-checks';
import{trueNow}from'../clock';
import{coarsePointer,isPlainEnter,isPrimaryShortcut}from'../keyboard-shortcuts';
import{escapeHtml as esc,plainLinks}from'../plain-links';
import{noteAccepts}from'../hosted/help-support';
import{hostedPastChats}from'./hosted-chip';
import{commit,local}from'./state';

export type SupportHost={account:string;sheet:(title:string,body:string)=>HTMLDialogElement;token:(()=>Promise<{token:string}>)|null;mine:()=>boolean;icons:{chat:string;trash:string}};
// The message being answered, which outlives the sheet: closed and opened again, the sheet shows it still waiting. `shown` is
// the sheet open now, whichever one sent the message.
let waiting:{account:string;text:string}|null=null,shown:{typed:()=>string;answered:(said:string)=>void;redraw:()=>void}|null=null;
const lineMarkup=(l:ChatLine)=>`<div class="hosted-chat-line" data-from="${l.from}"><strong>${l.from==='you'?'You':'AI'}</strong><p>${l.from==='you'?esc(l.text):plainLinks(l.text)}</p>${l.notice?`<small>${esc(l.notice)}</small>`:''}</div>`;
const keptChats=(host:Pick<SupportHost,'mine'>):KeptChat[]=>host.mine()?supportChats(local.workspace):[];
const whole=(host:SupportHost,chat:SupportChat):SupportChat=>wholeChat(chat,keptChats(host).find(k=>k.conversation===chat.conversation)?.exchanges??[]);

// Moves what only this device holds of its chat into the workspace: a chat from before chats were kept there, or an answer just
// given. A line leaves this device only once the workspace has it, and one there already is not added again.
export async function bringSupportChat(host:Pick<SupportHost,'account'|'mine'>):Promise<'kept'|'full'|'later'>{
 const chat=readSupportChat(host.account,localStorage),said=exchangesOf(chat);
 if(!said.length)return'kept';
 if(!host.mine())return'later';
 let room=true;
 try{
  await commit(current=>{
   if(!host.mine())throw new Error('The workspace changed.');
   const before=current.workspace.messageChecks;room=addToChat(current.workspace,chat.conversation,said);
   return current.workspace.messageChecks===before?null:{...current,dirty:true};
  },true);
 }catch{return'later';}
 if(!room)return'full';
 const now=readSupportChat(host.account,localStorage),n=chat.lines.length;
 if(now.conversation===chat.conversation&&JSON.stringify(now.lines.slice(0,n))===JSON.stringify(chat.lines))keepSupportChat(host.account,localStorage,{...now,lines:now.lines.slice(n)});
 return'kept';
}
// Another device's lines may have come in.
export const supportChatSynced=():void=>shown?.redraw();

// Every chat with something said in it, newest first.
function everyChat(host:SupportHost):SupportChat[]{
 const here=readSupportChat(host.account,localStorage),kept=keptChats(host).map(k=>k.conversation===here.conversation?whole(host,here):wholeChat({conversation:k.conversation,lines:[],at:k.at},k.exchanges));
 return[...kept,...here.lines.length&&!kept.some(k=>k.conversation===here.conversation)?[whole(host,here)]:[]].sort((a,b)=>b.at-a.at);
}
export const hasSupportChats=(host:SupportHost):boolean=>everyChat(host).length>0;
// Puts this device at another chat, or a new one, with what is typed. Refused, and why, while it holds the only copy of the one it is at.
async function moveTo(host:SupportHost,to:SupportChat):Promise<string>{
 const here=readSupportChat(host.account,localStorage);
 if(here.conversation===to.conversation)return'';
 if(waiting?.account===host.account)return SAID.waitFirst;
 const brought=await bringSupportChat(host);
 if(brought!=='kept')return brought==='full'?SAID.chatsFull:SAID.later;
 const{draft,slowUntil,pausedUntil}=readSupportChat(host.account,localStorage);
 keepSupportChat(host.account,localStorage,{...to,lines:[],...draft?{draft}:{},...slowUntil?{slowUntil}:{},...pausedUntil?{pausedUntil}:{}});
 return'';
}
// Goes on with a chat kept in the workspace, as one begun through Help (help-support.ts).
export async function openKeptChat(who:()=>SupportHost|null,conversation:string,closed:()=>void):Promise<void>{
 const host=who(),kept=host&&keptChats(host).find(k=>k.conversation===conversation);if(!kept)return;
 const refused=await moveTo(host,wholeChat({conversation,lines:[],at:kept.at},kept.exchanges));
 showSupportChat(who);const d=document.querySelector<HTMLDialogElement>('#hosted-dialog');if(!d)return;
 if(refused)d.querySelector('#hosted-chat-said')!.textContent=refused;
 d.addEventListener('close',closed,{once:true});
}
const when=(at:number):string=>new Date(at).toLocaleString('en-GB',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});

// The past chats, or one being read, opened before the account's plan was known (a page just loaded): once it is, they are drawn again.
let planWaits:{sheet:HTMLDialogElement;part:Element;again:()=>void}|null=null;
export function supportPlanKnown():void{const w=planWaits;if(w?.sheet.open&&w.part.isConnected){planWaits=null;w.again();}}

// `who`: the account as it is when asked.
// fresh: starts a new one, which goes through Help.
export function showPastChats(who:()=>SupportHost|null,fresh:()=>(()=>void)|null):void{
 const host=who();if(!host)return;
 shown=null;
 const chats=everyChat(host),kept=new Set(keptChats(host).map(k=>k.conversation));
 const d=host.sheet('Past chats',`<p class="hosted-fine">${PAST_CHATS_NOTICE}</p>${chats.length?`<ul class="hosted-list" id="hosted-past-chats">${chats.map(c=>{
  const title=c.lines[0]!.text.replace(/\s+/g,' ').trim(),go=host.token&&!c.over?'Continue':'Open';
  return`<li data-chat="${esc(c.conversation)}">${host.icons.chat}<span><strong class="hosted-chat-title">${esc(title)}</strong><small>${when(c.at)}${kept.has(c.conversation)?'':' · On this device only'}</small></span><span class="hosted-row-actions"><button type="button" data-go aria-label="${go}: ${esc(title.slice(0,80))}">${go}</button><button type="button" class="hosted-icon-button" data-delete-chat aria-label="Delete: ${esc(title.slice(0,80))}" title="Delete">${host.icons.trash}</button></span></li>`;}).join('')}</ul>`:'<p>No past chats.</p>'}
  <p id="hosted-past-said" class="hosted-chat-said" role="status"></p>${fresh()?'<div class="hosted-actions"><button id="hosted-past-new" type="button">Ask support</button></div>':''}`);
 const said=d.querySelector<HTMLElement>('#hosted-past-said')!,say=(words:string)=>{said.textContent=words;};
 // Not under a row that offers Undo, which would go; there the rows drawn stand.
 planWaits=host.token?null:{sheet:d,part:said,again:()=>{
  if(!who()?.token||d.querySelector('[data-undo-chat]'))return;
  const at=document.activeElement?.closest<HTMLElement>('[data-chat]')?.dataset.chat;showPastChats(who,fresh);
  if(at)d.querySelector<HTMLElement>(`[data-chat="${CSS.escape(at)}"] [data-go]`)?.focus();
 }};
 const open=async(to:SupportChat)=>{
  const host=who();if(!host)return;
  if(!host.token){readChat(who,to);return;}
  const refused=await moveTo(host,to);if(!said.isConnected)return;
  if(refused)say(refused);else showSupportChat(who);
 };
 d.querySelector<HTMLButtonElement>('#hosted-past-new')?.addEventListener('click',()=>fresh()?.());
 d.querySelectorAll<HTMLElement>('[data-chat]').forEach(row=>{
  const chat=chats.find(c=>c.conversation===row.dataset.chat)!,markup=row.innerHTML;
  const bind=()=>{
   row.querySelector<HTMLButtonElement>('[data-go]')!.onclick=()=>void open(chat);
   row.querySelector<HTMLButtonElement>('[data-delete-chat]')!.onclick=async()=>{
    if(waiting?.account===host.account){say(SAID.waitFirst);return;}
    let undo:()=>Promise<void>;
    try{undo=await removeChat(host,chat.conversation);}catch{say(SAID.later);return;}
    say('');row.innerHTML=`<span role="status">${SAID.deleted}</span><span class="hosted-row-actions"><button type="button" data-undo-chat>Undo</button></span>`;
    const back=row.querySelector('button')!;back.focus();
    back.onclick=async()=>{try{await undo();}catch{say(SAID.later);return;}row.innerHTML=markup;bind();row.querySelector<HTMLButtonElement>('[data-go]')!.focus();};
   };
  };
  bind();
 });
}
// Takes a chat off every device, and hands back what puts it back.
async function removeChat(host:SupportHost,conversation:string):Promise<()=>Promise<void>>{
 let lines:MessageCheck[]=[];
 if(keptChats(host).some(k=>k.conversation===conversation))await commit(current=>{if(!host.mine())throw new Error('The workspace changed.');lines=deleteChat(current.workspace,conversation,trueNow());return lines.length?{...current,dirty:true}:null;},true);
 const here=readSupportChat(host.account,localStorage);
 if(here.conversation===conversation)keepSupportChat(host.account,localStorage,{...newSupportChat(),...here.draft?{draft:here.draft}:{},...here.slowUntil?{slowUntil:here.slowUntil}:{},...here.pausedUntil?{pausedUntil:here.pausedUntil}:{}});
 return async()=>{
  if(lines.length)await commit(current=>{if(!host.mine())throw new Error('The workspace changed.');undeleteChat(current.workspace,lines,trueNow());return{...current,dirty:true};},true);
  if(here.conversation===conversation&&here.lines.length)keepSupportChat(host.account,localStorage,here);
 };
}
function readChat(who:()=>SupportHost|null,chat:SupportChat):void{
 const d=who()!.sheet('Support chat',`<div class="hosted-chat-log" role="log" aria-label="Conversation" tabindex="0">${chat.lines.map(lineMarkup).join('')}</div><div class="hosted-actions hosted-split"><button id="hosted-chat-past" type="button">Past chats</button><button id="hosted-chat-copy" type="button">Copy chat</button></div>`);
 d.querySelector<HTMLButtonElement>('#hosted-chat-past')!.onclick=()=>hostedPastChats()?.();
 planWaits={sheet:d,part:d.querySelector('.hosted-chat-log')!,again:()=>{const host=who();if(host?.token)void moveTo(host,chat).then(refused=>{if(!refused&&d.querySelector('#hosted-chat-past'))showSupportChat(who);});}};
 const copy=d.querySelector<HTMLButtonElement>('#hosted-chat-copy')!;copy.onclick=()=>void navigator.clipboard.writeText(chatText(chat)).then(()=>{copy.textContent='Copied';},()=>{copy.textContent='Select it to copy it';});
}

function showSupportChat(who:()=>SupportHost|null):void{
 const host=who();if(!host?.token)return;
 const{account,token}=host,read=()=>readSupportChat(account,localStorage);
 let chat=read(),refused='',timer:ReturnType<typeof setTimeout>|undefined,drawn:string[]=[];
 const d=host.sheet('Support chat',`<p class="hosted-fine" id="hosted-chat-notice"><span>${SUPPORT_CHAT_NOTICE}${hasSupportChats(host)?' <button type="button" class="hosted-inline" id="hosted-chat-past">Past chats</button>':''}</span></p>
  <div id="hosted-chat-log" class="hosted-chat-log" role="log" aria-label="Conversation" tabindex="0"></div>
  <p id="hosted-chat-said" class="hosted-chat-said" role="status"></p>
  <form id="hosted-chat-form"><label class="hosted-chat-field">Your message<textarea id="hosted-chat-message" rows="3" aria-describedby="hosted-chat-wait"></textarea></label>
  <p id="hosted-chat-wait" class="hosted-chat-said"></p>
  <div class="hosted-actions hosted-split"><span><a id="hosted-chat-person" class="hosted-quiet" href="${esc(SUPPORT_FORM_URL)}" target="_blank" rel="noopener">Ask a person</a><button id="hosted-chat-copy" type="button" class="hosted-quiet">Copy chat</button></span><span><button id="hosted-chat-new" type="button">New chat</button><button id="hosted-chat-send" type="submit" class="primary">Send</button></span></div></form>`);
 const find=<T extends HTMLElement>(id:string)=>d.querySelector<T>(`#hosted-chat-${id}`)!;
 const log=find('log'),said=find('said'),waits=find('wait'),box=find<HTMLTextAreaElement>('message'),send=find<HTMLButtonElement>('send'),fresh=find<HTMLButtonElement>('new'),copy=find<HTMLButtonElement>('copy');
 const pending=()=>waiting?.account===account?waiting.text:'',keep=()=>keepSupportChat(account,localStorage,chat);
 // Lines are added at the end, so a screen reader reads out the new ones and no others. Another chat, or lines from another
 // device among these, draws them all again.
 const draw=()=>{
  clearTimeout(timer);if(!log.isConnected)return;
  const view=whole(host,chat),keys=view.lines.map(l=>`${l.from}\n${l.text}`);
  if(drawn.some((k,i)=>k!==keys[i])){log.replaceChildren();drawn=[];}
  const asking=pending(),was=log.querySelector('[data-pending]');
  if(keys.length>drawn.length){
   const added=view.lines.slice(drawn.length);
   if(was&&!asking&&added[0]!.text===was.querySelector('p')!.textContent){was.removeAttribute('data-pending');added.shift();}
   if(was?.hasAttribute('data-pending'))was.remove();
   log.insertAdjacentHTML('beforeend',added.map(lineMarkup).join(''));drawn=keys;
   const last=log.lastElementChild as HTMLElement;log.scrollTop=last.offsetTop;
  }
  if(asking&&!log.querySelector('[data-pending]')){log.insertAdjacentHTML('beforeend',lineMarkup({from:'you',text:asking}));const line=log.lastElementChild as HTMLElement;line.dataset.pending='';log.scrollTop=line.offsetTop;}
  if(!asking)log.querySelector('[data-pending]')?.remove();
  log.hidden=!log.childElementCount;
  const paused=pausedWords(chat),slow=slowWords(chat),long=messageLength(box.value)-MESSAGE_LIMIT;
  // A pause can outlast the longest timer a browser keeps (about 24 days).
  if(paused)timer=setTimeout(draw,Math.min(chat.pausedUntil!-Date.now(),3_600_000));else if(slow)timer=setTimeout(draw,(chat.slowUntil!-Date.now())%1000||1000);
  const words=asking?'The AI is writing…':paused||refused||(view.over==='person'?SAID.person:view.over==='full'?SAID.full:serviceForgot(view)?SAID.forgotten:'');
  if(said.textContent!==words)said.textContent=words;
  // Not announced as it counts: the box names it as its description.
  waits.textContent=long>0?`Too long by ${long.toLocaleString('en-GB')} ${long===1?'character':'characters'}. Shorten it, or send it in parts.`:slow;
  if(long>0)box.setAttribute('aria-invalid','true');else box.removeAttribute('aria-invalid');
  fresh.hidden=!view.over;copy.hidden=!view.lines.length&&!box.value.trim();send.disabled=!!asking||!!paused||!!slow||!!view.over||long>0;
 };
 const redraw=()=>{const typed=chat.draft;chat={...read(),...typed===undefined?{}:{draft:typed}};draw();};
 const me=shown={typed:()=>box.value,redraw,answered:words=>{chat=read();refused=words;box.value=chat.draft??'';draw();}};
 const submit=async()=>{
  const text=box.value.trim();
  if(!text||send.disabled){if(text&&!pending()&&waits.textContent)said.textContent=waits.textContent;return;}
  if(holdsRecoveryKey(text)){refused=SAID.recoveryKey;draw();return;}
  refused='';box.value='';waiting={account,text};chat.draft=text;keep();draw();
  const outcome=await askSupport(chat.conversation,text,token);
  // Another tab may have written to the chat meanwhile, and signing out forgets it.
  waiting=null;
  if(!('said' in outcome))noteAccepts(outcome.accepts,localStorage);
  if(localStorage.getItem(supportChatKey(account))===null)return;
  const now=read();keepSupportChat(account,localStorage,withAnswer(now,text,outcome,shown?.typed()??(now.draft??'').slice(text.length).trimStart(),trueNow()));
  shown?.answered('said' in outcome?outcome.said:'');
  // An answer is kept on this device first, so nothing is lost if the workspace cannot take it.
  if(!('said' in outcome)&&await bringSupportChat(host)==='full')shown?.answered(SAID.chatsFull);else shown?.redraw();
 };
 box.oninput=()=>{refused='';chat.draft=pending()?`${pending()}\n\n${box.value}`:box.value;keep();draw();};
 box.onkeydown=event=>{if(!isPrimaryShortcut(event,'Enter')&&!(isPlainEnter(event)&&!coarsePointer()))return;event.preventDefault();void submit();};
 find<HTMLFormElement>('form').onsubmit=event=>{event.preventDefault();box.focus();void submit();};
 fresh.onclick=async()=>{refused=await moveTo(host,newSupportChat());chat=read();draw();box.focus();};
 d.querySelector<HTMLButtonElement>('#hosted-chat-past')?.addEventListener('click',()=>hostedPastChats()?.());
 copy.onclick=()=>void navigator.clipboard.writeText(chatText(whole(host,chat),pending()||box.value)).then(()=>{copy.textContent='Copied';setTimeout(()=>{copy.textContent='Copy chat';},2000);},()=>{refused='This browser wouldn’t copy it. Select the chat and copy it by hand.';draw();});
 const elsewhere=(event:StorageEvent)=>{if(event.key===supportChatKey(account)&&!pending())redraw();};
 addEventListener('storage',elsewhere);d.addEventListener('close',()=>{removeEventListener('storage',elsewhere);clearTimeout(timer);if(shown===me)shown=null;},{once:true});
 box.value=(chat.draft??'').slice(pending().length).trimStart();draw();box.focus();
}
