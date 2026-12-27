// Help on the page: a choice of who a message is for (conversation.ts), and a sheet of its own from Settings and an empty search.
// It answers here, from the guide the app carries (../help-bot.ts); nothing that is asked leaves the device or is logged.
import{aiHidden,mentionsAi}from'../hide-ai';
import{SELF}from'../participants';
import{HELP_NAME,answerHelp,aboutHelp,urgentHelp,withoutAi,helpFirst,HELP_GUESS,HELP_NONE,HELP_PLUS,HELP_THANKS,nearWords,type Found,type HelpIndex}from'../help-bot';
import{helpActions}from'../help-actions';
import{askedBefore,deleteHelp,helpSaid,helpSaidOn,keepHelp,keepSent,keepJudged,undeleteHelp,type Asked,type HelpSaid}from'../help-said';
import type{Workspace}from'../model';
import{trueNow}from'../clock';
import{chordText,commandById,commandKey}from'../commands';
import{applePlatform,coarsePointer,isPlainEnter}from'../keyboard-shortcuts';
import{escapeHtml as esc}from'../plain-links';
import{addToChat,supportChats,type Exchange}from'../support-chats';
import{connectedGrants}from'./agent-connections';
import{error,message,tell}from'./dom';
import{explain,onThisScreen}from'./explain';
import{assistantCredit,assistantOffered,canWake}from'./assistant-offer';
import{bindPanels,openParts,panelHtml,reopenParts,solved,whole,type Panel}from'./help-panel';
import{showFeedback,showGetSupport,supportWords}from'./help-support';
import{helpSupport,hostedPastChats}from'./hosted-chip';
import{plusLine}from'./plus';
import{focusField,holdStill,justSent}from'./scroll-keeper';
import{commit,local,render,workspaceView}from'./state';

const GUIDE='https://task.andeye.com/docs/',FORM='https://contact.andeye.com/?source=task.andeye.com&topic=support&product=taskandeye';
// A question mark: nobody, and not the diary's book.
export const helpAvatar='<span class="reply-avatar" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M6.8 7.2a3.2 3.2 0 1 1 4.8 2.8c-1 .6-1.6 1.1-1.6 2.2v.5M10 15.7v.1"/></svg></span>';
let index:Promise<HelpIndex>|null=null;
const fetchGuide=():Promise<HelpIndex>=>fetch(new URL('./help-index.json',import.meta.url)).then(r=>{if(!r.ok)throw Error();return r.json() as Promise<HelpIndex>;});
const allOfIt=():Promise<HelpIndex>=>index??=fetchGuide().catch(()=>new Promise(again=>setTimeout(again,1000)).then(fetchGuide)).then(index=>{for(const p of index.parts)if(p.text.some(l=>l[0]==='$'))whole.set(index.guide+p.url,p.text);return index;}).catch(()=>{index=null;throw new Error('Help could not open the guide. Reload Task&I and ask again.');});
let plain:Promise<HelpIndex>|null=null,plainOf:Promise<HelpIndex>|null=null;
const guide=():Promise<HelpIndex>=>{const all=allOfIt();if(!aiHidden())return all;if(plainOf!==all){plainOf=all;plain=all.then(withoutAi);}return plain!;};
// A plain press on a link to the guide, anywhere in Task&I, reads it here (guide-reader.ts), so nobody is sent to another tab or loses
// their place. A page of the site the guide does not have opens as itself, in this tab.
globalThis.document?.addEventListener?.('click',e=>{
 const a=e.target instanceof Element?e.target.closest<HTMLAnchorElement>('a[href]'):null;if(!a||e.defaultPrevented||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
 const at=a.href.startsWith(GUIDE)?a.href.slice(GUIDE.length):a.href.startsWith(`${location.origin}/docs/`)?a.href.slice(location.origin.length+6):null;if(at===null)return;
 e.preventDefault();void guide().then(async index=>{if(at&&!index.parts.some(p=>p.url.split('#')[0]===at.split('#')[0])){location.assign(a.href);return;}(await import('./guide-reader')).openGuide(index,at);}).catch(error);
});
// An answer kept from an earlier visit shows a sentence of a part with commands until the guide is here, then all of it.
const load=(found:readonly{url:string}[]|undefined,redraw:()=>void):void=>{if(!index&&found)void guide().then(()=>{if(found.some(f=>whole.has(f.url)))redraw();}).catch(error);};
const settings=()=>import('./settings');
// earlier: the wordings this one puts another way; what was said there not to be the question is not shown again.
export async function askHelp(question:string,earlier:readonly HelpSaid[]=[],said=helpSaid(local.workspace).length>0):Promise<Asked>{
 
 const about=aboutHelp(question),first={...said?{}:{first:true as const},...earlier.length?{after:earlier.at(-1)!.id}:{}},no=new Set(earlier.flatMap(x=>Object.entries(x.taps).flatMap(([url,t])=>t==='n'||t==='q'?[url]:[])));
 if(about)return{question,found:[],about,...first};
 const[parts,{settingShown}]=await Promise.all([guide(),settings()]);
 return{question,...answerHelp(parts,helpActions(settingShown),question,no),...urgentHelp(parts,question)?{urgent:true as const}:{},...first};
}
const firstWords=():string=>helpFirst(!!helpSupport(),!!helpSupport(),aiHidden());
const introduction=()=>`<p>${firstWords()}</p>${connectedGrants().length||helpSupport()||aiHidden()?'':`<p>${HELP_PLUS} ${plusLine()}</p>`}`;
// The guide opens here, the form is another site's.
const inGuide=(url:string,label:string)=>`<a href="${esc(url)}">${label}</a>`;
const outside=(href:string,label:string,cls='')=>`<a${cls?` class="${cls}"`:''} href="${esc(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
function offered(x:Asked):string{
 const o=x.offer;if(!o)return'';
 const c=o.kind==='command'?commandById(o.id):undefined,key=c&&!coarsePointer()&&commandKey(local.workspace,c);
 if(o.kind==='command'&&!c)return'';
 return `${x.found.length?'':`<p><strong>${esc(o.name)}</strong>${o.explain?`: ${esc(o.explain)}`:''}</p>`}<button type="button" data-help-offer="${esc(`${o.kind}:${o.id}`)}">${o.kind==='setting'?`Open ${esc(o.name)} in Settings`:`${esc(o.name)}${key?` (${esc(chordText(key,applePlatform()))})`:''}`}</button>`;
}
const answered=(x:Asked):boolean=>x.found.length>0||!!x.offer||!!x.about;
const told=new Set<string>();
const more=(title:string,body:string)=>`<details class="help-plain"><summary>${title}</summary><ul>${body}</ul></details>`;
function waysToUs(x?:HelpSaid):{support:string;under:string}{
 const plus=!!helpSupport(),form='<button type="button" data-help-support>Write to support</button>';
 if(!plus&&!(globalThis.TASKANDEYE_HOSTED&&globalThis.TASKANDEYE_FEEDBACK))return{support:form,under:''};
 const reply=`<span class="help-fine">${outside(FORM,'Something else')}: a payment, a gift, privacy or security. You’ll get a reply.</span>`;
 if(plus)return{support:`<button type="button" data-help-support${x?.urgent?' class="primary"':''}>Ask support</button>${reply}`,under:''};
 return{support:`${x&&told.has(x.id)?'<span>Feedback sent. Thank you.</span>':'<button type="button" data-help-feedback>Send feedback</button>'}${reply}`,
  under:`<p class="help-fine">We read all feedback when deciding how to improve Task&amp;I and its guide. Unfortunately, we can’t usually reply to free users.</p>${more('Need a better answer?',`<li>Plus: your tasks on all your devices, with some support included each month. ${plusLine()}</li>${''}${!aiHidden()&&globalThis.TASKANDEYE_SOURCE_PUBLIC?'<li>Clone the repo and have your own AI answer. <a href="/docs/agents/ask-your-own-ai/">This guide</a> may help.</li>':''}`)}`};
}
// The same ways, to ask us how to connect an agent the guide has no steps for (help-panel.ts).
const byFeedback=():boolean=>!helpSupport()&&!!globalThis.TASKANDEYE_HOSTED&&!!globalThis.TASKANDEYE_FEEDBACK;
const askForSteps=():string=>`<button type="button" data-help-${byFeedback()?'feedback':'support'}>Ask us for instructions</button>`;
const byAssistant=(x:HelpSaid):string=>!x.found[0]?.url.includes('/agents/connect-claude/')?'':`${assistantOffered()?`<p data-help-assistant><strong>Nothing to connect:</strong> on a task, choose <strong>Assistant</strong> under the <strong>Message</strong> box and ask. It answers at once, while Task&amp;I stays open. It isn’t your own Claude: Task&amp;I runs it with Anthropic, what it reads of your tasks goes there, and each answer shows what it cost${assistantCredit()?', from credit you add':''}.</p><p>To use your own Claude:</p>`:''}${canWake()?'<p data-help-wake><strong>With Claude Pro or higher:</strong> a message here can start your own Claude, with nothing to install. In Settings, choose Agents, Connected agents, then Claude on claude.ai and phone.</p>':''}`;
function answerHtml(said:HelpSaid,last:boolean,intro=!!said.first):string{
 // One given before AI was hidden can hold parts about it.
 const tell=(f:Found)=>!mentionsAi(f.head,f.page,f.url.replace(/\W/g,' '),...f.says),x=aiHidden()?{...said,found:said.found.filter(tell),...said.others?{others:said.others.filter(tell)}:{}}:said;
 const hello=intro||x.about==='help'?introduction():'';
 if(x.about)return hello||`<p>${HELP_THANKS}</p>`;
 const live=last&&!x.sent.length,{support,under}=waysToUs(x);
 return `${hello}${live&&x.urgent&&!solved(x)?`<p>This sounds like one for ${helpSupport()?'support':'a person'}.</p>`:''}${answered(x)?x.unsure?`<p>${HELP_GUESS}</p>`:'':`<p>${HELP_NONE}</p>`}${byAssistant(x)}${offered(x)}${panelHtml(x,live,`${support}${answered(x)?'':inGuide(GUIDE,'Open the guide')}`,under||(x.found.some(f=>/\bPlus\b/.test([f.head,f.page,...f.says].join(' ')))?`<p class="help-fine">${plusLine()}</p>`:''),askForSteps())}`;
}
// What a screen reader is told once an answer is there.
const spoken=(x:Asked):string=>x.about==='thanks'?HELP_THANKS:x.about?firstWords():!answered(x)?HELP_NONE:x.found.length?`Help found: ${x.found.map(f=>f.head).join(', ')}. Open one to read it.`:`Help found: ${x.offer!.name}.`;
async function runOffer(offer:string):Promise<void>{
 const at=offer.indexOf(':'),id=offer.slice(at+1);
 if(offer.slice(0,at)==='setting'){(await settings()).openSettings(id);return;}
 const c=commandById(id);if(c){const{available,runCommand}=await import('./commands');if(available(c))runCommand(c);else message(`${c.name} is on an open task.`);}
}

// The task whose message box is set to Help: for one question, so the next message is a note again (conversation.ts).
// after: the question it puts another way.
let asking:{workspace:string;task:string;after?:string|undefined}|null=null;
export const askingHelp=(workspace:string,task:string):boolean=>asking?.workspace===workspace&&asking.task===task;
export const setAskingHelp=(workspace:string,task:string,on:boolean,after?:string):void=>{asking=on?{workspace,task,after}:null;};
// The question in the message box, asked, with the wordings it follows.
export const askHere=(question:string,task:string):Promise<Asked>=>askHelp(question,asking?.after===undefined?[]:askedBefore(helpSaidOn(local.workspace,task),asking.after));
const TRASH='<svg class="message-action-icon" width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 4h12M6 2h4M4 4l.5 10h7L12 4M6.5 6v6M9.5 6v6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const actions=(id:string)=>`<div class="tool-actions message-actions"><button data-act type="button" data-help-delete="${esc(id)}" aria-label="Delete question and answer" title="Delete question and answer">${TRASH}</button></div>`;
const byHelp=`<header><span class="message-author">${helpAvatar}<span class="author-name">Help</span></span></header>`;
// What was sent to support from here and what it answered, which its chat in the workspace holds. Support has a name and mark of its own.
const SUPPORT='<span class="reply-avatar" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M3 4h14v9.5H8.5L5 16.5v-3H3Z"/></svg></span>';
const BEYOND:readonly{words:string;href:string}[]=[{words:'Help me set up my own agent for quicker future answers',href:`${GUIDE}agents/connecting-an-agent/`}];
const beyondSupport=():string=>BEYOND.length&&!aiHidden()?`<div class="help-beyond"><p>Still not right?</p><p class="help-ways">${BEYOND.map(b=>inGuide(b.href,b.words)).join('')}</p></div>`:'';
function supportCards(w:Workspace,id:string,conversation:string):HelpCard[]{
 if(aiHidden())return[];
 const list=supportChats(w).find(c=>c.conversation===conversation)?.exchanges??[];
 return list.flatMap((x,i):HelpCard[]=>[
  {id:`${id}:sent:${x.at}`,at:x.at,own:true,from:SELF,text:x.you,html:(you,time)=>`<article class="conversation-message message-local" data-help="${esc(id)}:sent:${x.at}" data-side="own" data-run-start tabindex="-1"><header><span class="message-author">${you}</span><span class="message-to" role="img" aria-label="To Support" title="To Support"><span class="avatar-arrow" aria-hidden="true">→</span>${SUPPORT}</span></header><div class="message-text">${esc(x.you)}</div>${time}</article>`},
  {id:`${id}:support:${x.at}`,at:x.at,own:false,from:'Support',text:x.ai,html:(_you,time)=>`<article class="conversation-message message-remote help-post support-post" data-help="${esc(id)}:support:${x.at}" data-side="other" data-run-start tabindex="-1"><header><span class="message-author">${SUPPORT}<span class="author-name">Support</span></span></header><div class="help-answer">${supportWords(x)}${i===list.length-1?`${helpSupport()?.open?`<button type="button" data-help-reply="${esc(conversation)}">Reply to support</button>`:''}${beyondSupport()}`:''}</div>${time}</article>`},
 ]);
}
type HelpCard={id:string;at:number;own:boolean;from:string;text:string;html:(you:string,time:string)=>string};
// A task's questions and answers for its conversation. The last answer offers another go, which sets the box to Help again.
export function helpCards(w:Workspace,task:string):HelpCard[]{
 const all=helpSaidOn(w,task),first=helpSaid(w).find(x=>x.first)?.id;
 return all.flatMap((x,i):HelpCard[]=>[
  {id:`${x.id}:asked`,at:x.at,own:true,from:SELF,text:x.question,html:(you,time)=>`<article class="conversation-message message-local" data-help="${esc(x.id)}:asked" data-side="own" data-run-start tabindex="-1"><header><span class="message-author">${you}</span><span class="message-to" role="img" aria-label="To Help" title="To Help"><span class="avatar-arrow" aria-hidden="true">→</span>${helpAvatar}</span></header><div class="message-text">${esc(x.question)}</div>${time}${actions(x.id)}</article>`},
  {id:x.id,at:x.at,own:false,from:HELP_NAME,text:spoken(x),html:(_you,time)=>`<article class="conversation-message message-remote help-post" data-help="${esc(x.id)}" data-side="other" data-run-start tabindex="-1">${byHelp}<div class="help-answer">${answerHtml(x,i===all.length-1&&!askingHelp(w.id,task),x.id===first)}</div>${time}${actions(x.id)}</article>`},
  ...x.sent.flatMap(c=>supportCards(w,x.id,c)),
 ]);
}
// Before the first question of all, what Help is, in its own words.
export const helpHello=(w:Workspace,task:string):string=>askingHelp(w.id,task)&&!helpSaid(w).length?`<article class="conversation-message message-remote help-post" data-help="hello" data-side="other" data-run-start tabindex="-1">${byHelp}<div class="help-answer">${introduction()}</div></article>`:'';
export function keepAsked(w:Workspace,task:string,asked:Asked):string{
 const id=crypto.randomUUID(),at=trueNow();keepHelp(w,id,task,asked,at);return id;
}
async function keepAnswer(conversation:string,x:Exchange,more?:(w:Workspace)=>void):Promise<boolean>{
 if(!helpSupport()?.mine())return false;
 let room=false;
 await commit(current=>{room=addToChat(current.workspace,conversation,[x]);if(!room)return null;more?.(current.workspace);return{...current,dirty:true};},true);
 return room;
}
// The guide's words near to what was asked, leaving out what was shown for it.
const near:Panel['words']=async x=>nearWords(await guide(),x.question,new Set([...x.found,...x.others??[]].map(f=>f.url))).filter(w=>!aiHidden()||!mentionsAi(w));
export const announceHelp=(x:Asked):void=>tell(spoken(x));
export function bindHelpCards(task:string):void{
 const workspace=local.workspace.id,view=workspaceView,change=(f:(w:Workspace)=>boolean)=>commit(current=>{if(current.workspace.id!==workspace)throw new Error('The workspace changed. Nothing was changed.');return f(current.workspace)?{...current,dirty:true}:null;},true,{view});
 const item=(id:string)=>helpSaidOn(local.workspace,task).find(x=>x.id===id),cardOf=(id:string)=>document.querySelector<HTMLElement>(`[data-help="${CSS.escape(id)}"]`);
 // A question asked from the card itself, by one of the guide's words.
 const askAgain=async(question:string,after:string)=>{
  const asked=await askHelp(question,askedBefore(helpSaidOn(local.workspace,task),after));let id='';
  await change(w=>{id=keepAsked(w,task,asked);return true;});justSent(id);render();focusField(cardOf(id),'help-word');announceHelp(asked);
 };
 const list=document.getElementById('conversation-messages');
 const panel:Panel={item,load:id=>load(item(id)?.found,()=>holdStill(cardOf(id),render,'help-panel',()=>cardOf(id))),failed:error,words:near,offer:o=>void runOffer(o).catch(error),
  save:(id,taps,opened)=>change(w=>keepJudged(w,id,taps,opened,trueNow())),
  redraw:(id,focus)=>{holdStill(cardOf(id),render,'help-panel',()=>cardOf(id));focusField(cardOf(id)?.querySelector<HTMLElement>(focus)??cardOf(id),'help-panel','nearest');},
  search:(word,id)=>void askAgain(word,id).catch(error),
  again:id=>{
   const x=item(id);if(!x)return;setAskingHelp(workspace,task,true,id);render();
   const box=document.querySelector<HTMLTextAreaElement>('#message-draft');if(!box)return;
   if(!box.value.trim()){box.value=x.question;box.dispatchEvent(new Event('input',{bubbles:true}));}
   focusField(box,'help-again');
  },
  feedback:id=>{if(globalThis.TASKANDEYE_HOSTED&&globalThis.TASKANDEYE_FEEDBACK)showFeedback(askedBefore(helpSaidOn(local.workspace,task),id),sent=>{if(sent)told.add(id);render();focusField(cardOf(id)?.querySelector<HTMLElement>('[data-help-feedback]')??cardOf(id),'help-feedback','nearest');});},
  support:id=>{
   showGetSupport(askedBefore(helpSaidOn(local.workspace,task),id),{kept:(conversation,said)=>keepAnswer(conversation,said,w=>keepSent(w,id,conversation,said.at)),ended:()=>{
    render();const at=[...document.querySelectorAll<HTMLElement>('#conversation-messages>.support-post')].find(e=>e.dataset.help!.startsWith(`${id}:support:`))??cardOf(id)?.querySelector<HTMLElement>('[data-help-support]');
    if(at)focusField(at,'help-support','nearest');
   }});
  },ways:id=>panel[byFeedback()?'feedback':'support'](id)};
 if(list)bindPanels(list,panel);
 document.querySelectorAll<HTMLButtonElement>('#conversation-messages [data-help-reply]').forEach(b=>b.onclick=()=>helpSupport()?.open?.(b.dataset.helpReply!,()=>render()));
 document.querySelectorAll<HTMLButtonElement>('[data-help-delete]').forEach(b=>b.onclick=()=>{
  let rows:ReturnType<typeof deleteHelp>=[];
  void change(w=>!!(rows=deleteHelp(w,b.dataset.helpDelete!,trueNow())).length).then(()=>{
   render();if(!rows.length)return;
   const undo=Object.assign(document.createElement('button'),{type:'button',textContent:'Undo'}),bar=document.createElement('div');bar.className='next-prompt-actions';bar.append(undo);
   undo.onclick=()=>{message('');void change(w=>{undeleteHelp(w,rows,trueNow());return true;}).then(()=>render()).catch(error);};
   message('Question and answer deleted.',{actions:bar,ms:10000});
  }).catch(error);
 });
}

// From the top bar's ? (help-button.ts), a search that found no task (outline.ts), an empty workspace and the first steps (welcome.ts), and
// the ways to connect an agent (hosted-agents.ts).
globalThis.document?.addEventListener?.('click',e=>{const b=e.target instanceof Element?e.target.closest<HTMLElement>('[data-ask-help]'):null;if(!b)return;
 // From a sheet, as the ways to connect an agent are, it takes the sheet's place.
 document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d=>d.close());
 openHelp(b.dataset.askHelp,()=>{const back=b.id?document.getElementById(b.id):document.getElementById('search');[back,document.getElementById('ask-help'),document.getElementById('native-toolbar-more')].find(e=>e?.getClientRects().length)?.focus({preventScroll:true});});});
// The sheet's last question and answer, on this device until another is asked or it is cleared, so that Help opens again where it was
// left: its steps send people to Settings and to other windows. No task keeps it, and another workspace never sees it.
// Signing out forgets it with the tasks (hosted.ts).
const LAST='taskandeye-help-last-v1';
type Last={workspace:string;said:HelpSaid;open:string[];top:number};
const forget=():void=>{try{localStorage.removeItem(LAST);}catch{/* Nothing kept, then. */}};
function lastSaid():Last|null{
 try{const kept=JSON.parse(localStorage.getItem(LAST)??'null') as Last|null;if(!kept)return null;if(kept.workspace===local.workspace.id&&Array.isArray(kept.said.found))return kept;}catch{/* As if nothing were kept. */}
 forget();return null;
}
// A step's own way to its place in Settings. Help comes back once everything opened from there is closed.
globalThis.document?.addEventListener?.('click',e=>{
 const to=e.target instanceof Element?e.target.closest<HTMLElement>('[data-guide-go]')?.dataset.guideGo:undefined;if(!to)return;
 const sheet=document.querySelector<HTMLDialogElement>('#help-sheet');sheet?.close();
 void settings().then(m=>{
  if(!sheet){m.openSettings(to);return;}
  // Closed there and then, or once the sheet a row of Settings opened, and any after it, has gone.
  let seen=false,quiet=0;
  const stop=()=>clearInterval(watch),watch=setInterval(()=>{
   if(document.querySelector('dialog[open]')){seen=seen||!document.querySelector('#settings-dialog');quiet=0;return;}
   if(++quiet>(seen?3:60)){stop();if(seen)openHelp();}
  },150);
  m.openSettings(to,()=>{stop();openHelp();});
 }).catch(error);
});
// Help in a sheet of its own. There is no task to keep what is said here with, so only the last of it is kept, as above. support: opened by a way to support, so Ask
// support is there before anything is asked, and the chats kept.
export function openHelp(question='',closed?:()=>void,support=false):void{
 if(document.querySelector('dialog[open]'))return;
 // What is on the screen, first, while it still shows. Its list is closed once there is an answer to read.
 const back=()=>[document.getElementById('ask-help'),document.getElementById('native-toolbar-more')].find(e=>e?.getClientRects().length)?.focus({preventScroll:true});
 const screen=support?null:onThisScreen(!!question||!!lastSaid(),()=>{const after=closed??back;closed=undefined;d.close();explain(after);},ring=>{d.close();ring();});
 const d=document.createElement('dialog');d.id='help-sheet';d.className='task-help b-sheet help-sheet';d.setAttribute('aria-labelledby','help-sheet-title');
 d.innerHTML=`<header><h2 id="help-sheet-title">Help</h2><button type="button" id="help-clear" hidden>Clear</button><button type="button" id="help-close" aria-label="Close" title="Close"><svg class="sheet-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15"/></svg></button></header><div class="task-help-content help-log" tabindex="-1"></div><form id="help-form"><label class="visually-hidden" for="help-question">Your question</label><textarea id="help-question" rows="1" placeholder="Ask about Task&amp;I" enterkeyhint="send"></textarea><button type="submit" class="primary">Ask</button></form>`;
 const log=d.querySelector<HTMLElement>('.help-log')!,box=d.querySelector<HTMLTextAreaElement>('#help-question')!;
 // What was asked while the sheet is open, each with its taps, as a task keeps them.
 const last=support?null:lastSaid(),said:HelpSaid[]=last?[last.said]:[];let after:string|undefined;
 if(last)reopenParts(last.said.id,last.open);
 // Read as it scrolls: a closed sheet has no place to read. Less what was asked before the last question, which is not there next time.
 let top=last?.top??0;log.addEventListener('scroll',()=>{if(!d.open)return;const asked=log.querySelectorAll<HTMLElement>('.help-asked');top=Math.max(0,log.scrollTop-(asked.length>1?asked[asked.length-1]!.offsetTop-asked[0]!.offsetTop:0));});
 const keepLast=()=>{const x=said.at(-1);if(support||!x)return;try{localStorage.setItem(LAST,JSON.stringify({workspace:local.workspace.id,said:x,open:openParts(x.id),top} satisfies Last));}catch{/* It is not there next time. */}};
 const draw=()=>{d.querySelector<HTMLButtonElement>('#help-clear')!.hidden=!said.length;log.innerHTML=`<div class="help-answer" data-help="">${introduction()}${support&&!said.length?`<div class="help-ways">${waysToUs().support}${hostedPastChats()?'<button type="button" data-past-chats>Past chats</button>':''}</div>`:''}</div>${replies.get('')??''}${said.map((x,i)=>`<p class="help-asked">${esc(x.question)}</p><div class="help-answer" data-help="${esc(x.id)}">${answerHtml(x,i===said.length-1,false)}</div>${replies.get(x.id)??''}`).join('')}`;if(screen)log.prepend(screen);bindPanels(log,panel);const past=log.querySelector<HTMLButtonElement>('[data-past-chats]');if(past)past.onclick=()=>{d.close();hostedPastChats()?.();};log.querySelectorAll<HTMLButtonElement>('[data-help-reply]').forEach(b=>b.onclick=()=>helpSupport()?.open?.(b.dataset.helpReply!,()=>{}));};
 const replies=new Map<string,string>(),toEnd=()=>{const e=log.querySelector<HTMLElement>(`[data-help="${CSS.escape(said.at(-1)!.id)}"]`)!;log.scrollTop=(e.previousElementSibling as HTMLElement).offsetTop-log.offsetTop-12;};
 const ask=async(text=box.value.trim())=>{
  if(!text)return;
  try{
   const x=await askHelp(text,after===undefined?[]:askedBefore(said,after),true);if(!d.isConnected)return;
   after=undefined;said.push({...x,id:crypto.randomUUID(),task:'',at:trueNow(),taps:{},opened:[],sent:[]});screen?.querySelector('details')?.removeAttribute('open');draw();if(box.value.trim()===text)box.value='';toEnd();announceHelp(x);
  }catch(e){log.insertAdjacentHTML('beforeend',`<p role="alert">${esc((e as Error).message)}</p>`);}
 };
 d.querySelector<HTMLFormElement>('#help-form')!.onsubmit=e=>{e.preventDefault();void ask();};
 box.onkeydown=e=>{if(isPlainEnter(e)){e.preventDefault();void ask();}};
 const panel:Panel={item:id=>said.find(x=>x.id===id),load:id=>load(said.find(x=>x.id===id)?.found,()=>panel.redraw(id,'')),words:near,failed:error,
  save:(id,taps,opened)=>{Object.assign(said.find(x=>x.id===id)!,{taps,opened});},
  redraw:(id,focus)=>{const top=log.scrollTop;draw();log.scrollTop=top;log.querySelector<HTMLElement>(`[data-help="${CSS.escape(id)}"]`)?.querySelector<HTMLElement>(focus||':scope')?.focus();},
  search:(word,id)=>{after=id;void ask(word);},
  again:id=>{after=id;if(!box.value.trim())box.value=said.find(x=>x.id===id)!.question;box.focus();},
  offer:o=>{closed=undefined;d.close();void runOffer(o).catch(error);},
  feedback:id=>{if(globalThis.TASKANDEYE_HOSTED&&globalThis.TASKANDEYE_FEEDBACK)showFeedback(askedBefore(said,id),sent=>{if(sent){told.add(id);draw();}box.focus();});},
  support:id=>{
   showGetSupport(askedBefore(said,id),{kept:async(conversation,got)=>{
    const kept=await keepAnswer(conversation,got);
    if(kept){const x=said.find(x=>x.id===id);if(x)x.sent=[conversation];replies.set(id,`<div class="help-answer support-answer"><p class="support-name">Support</p>${supportWords(got)}${helpSupport()?.open?`<button type="button" data-help-reply="${esc(conversation)}">Reply to support</button>`:''}<p class="support-kind">Kept in Past chats: Settings, Help & support.</p>${beyondSupport()}</div>`);draw();log.scrollTop=log.scrollHeight;}
    return kept;
   },ended:()=>box.focus()});
  },ways:id=>panel[byFeedback()?'feedback':'support'](id)};
 d.querySelector<HTMLButtonElement>('#help-close')!.onclick=()=>d.close();
 d.querySelector<HTMLButtonElement>('#help-clear')!.onclick=()=>{said.length=0;after=undefined;forget();draw();box.focus();};
 // As it closes, and as the page goes away, since a step can be to leave this window.
 addEventListener('pagehide',keepLast);
 d.addEventListener('close',()=>{removeEventListener('pagehide',keepLast);keepLast();d.remove();closed?.();},{once:true});
 draw();document.body.append(d);d.showModal();box.focus({preventScroll:true});
 if(last){log.scrollTop=last.top;load(last.said.found,()=>{draw();log.scrollTop=last.top;});}
 if(question){box.value=question;void ask();}
}
