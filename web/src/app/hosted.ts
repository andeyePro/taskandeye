import{aiHidden}from'../hide-ai';
import{settleHideAi}from'./no-ai';
import{settleGuide}from'./guide-end';
import{type Keyring,RECOVERY_LETTERS,blobEid,decodeRecoveryKey,missingPrimitives,newBackupKey,printRecoveryKey}from'../e2ee';
import{count,posts}from'../busy';
import{type HostedSession,addPasskey,createAccount,deleteAccount,keptKeys,openSession}from'../hosted/account';
import{ExchangeError,keepsTime}from'../hosted/agent-journal';
import{type AgentGrant,AgentHost,AgentRounds,SETTLE_MS,agentGrants,deviceReader}from'../hosted/agents';
import{type Archive,archiveOf,exportArchive}from'../hosted/archive';
import{type BackupFolder,type BackupPlan,backupDue,backupFile,writeToFolder}from'../hosted/backups';
import{afterSignOut,onlySample,signOutCopies,signOutQuestion,throwaway}from'../sample';
import{createHostedWorkspace,fetchImage as fetchHostedImage,loadKeyring,uploadImage}from'../hosted/doc-channel';
import{type VerifiedEntry,live,protection}from'../hosted/directory';
import{HostedApiError,HostedFlowError,hostedProblem,syncProblem,transientFailure}from'../hosted/errors';
import{forgetAllTyped}from'./typed-log';
import{logProblem}from'../hosted/problem-log';
import{noteProblem,ruleOf,sendReports}from'../hosted/problem-report';
import{IndexedDbDeviceStore}from'../hosted/idb-store';
import{setPlus}from'./plus';
import{CREDIT_WAITING,plusSays,presentOpened,type BillingView,type Buy,CHOICE_LABELS,CONTACT_URL,copyNotice,GIFT_LINK_BROKEN,INSTEAD_LABELS,MANAGE,NOTHING_CHARGED,NOT_A_CODE,NOT_OPENED,NOT_PAID,OFFER_NAME,OWN_PRICE,PRICES,GIFT_STATES,PAID_ALREADY,PAID_BY_LINK,PAID_WAITING,type Paid,PAYMENT_LATE,PAYMENT_NOTICE,RECEIPTS,REFUNDS_URL,SWITCHED,START_NOTICE,TERMS_URL,YEAR_BECAME_GIFT,abroad,brokenRedeemLink,canSubscribe,choices,deleteQuestion,giftCode,money,switchWords,giftLink,giftsBought,paidLinkQuestion,offerOver,paidArrived,paymentLink,paymentRefused,planWords,plusOn,purchase,readBuyLink,readPaid,readRedeemLink,subscribes,tellOfPayment,untilPaid}from'../hosted/billing';
import{PRESENT_PAGE,giveCodes}from'../hosted/presents';
import{sendToSupport}from'../hosted/help-support';
import{chatGoesWithTasks,chatOnlyHere,chatText,forgetSupportChat,offersHelp,offersSupportChat,readSupportChat}from'../hosted/support-chat';
import{closeCheckout,openCheckout,openPaymentLink}from'../hosted/paddle';
import{type PurgeNotice,type UsageLevel,purgeNotices,untold,usageLevels,usageWords}from'../hosted/notices';
import{type PairingDisplay,type PairingLink,approvePairing,pairAsNewDevice,pairingLink,qrModules,readPairingLink}from'../hosted/pairing';
import{recoverAccount,reopenWorkspace,revokeDevices,rotateRecovery,settleRevocation}from'../hosted/recovery';
import{type DocLink,HostedSyncError,deviceRequired,docRequest,forgetFirstSend,keptBase,recordCreated,restoredDoc,serviceBusy,signedOut,storageFull,withSigners}from'../hosted/sync-adapter';
import{FetchTransport,lifecycle,type GrantModel}from'../hosted/transport';
import{keysChanged,resumeSession,signInAndUnlock}from'../hosted/unlock';
import{type Authenticator,BrowserAuthenticator}from'../hosted/webauthn';
import{askAboutImagesAgain,keepOnlyImages,setImageRemote}from'../image-store';
import{referencedImages}from'../message-images';
import{holdsUnsavedInput}from'../unsaved-input';
import{escapeHtml as esc}from'../plain-links';
import{type MessageRecipient,type Workspace,stopTimer,validate}from'../model';
import{dropGoneDevices,linkQuestion,linkUnlinkedDevice,removeUnlinkedDevice,renameProblem,renameUnlinkedDevice,setDeviceName,unlinkedDevices,unlinkedQuestion}from'../device-names';
import{choosableDevices,deviceName as ownName,ownDevices,setOwnDevices,takenNames,unknownTies,unlinkedTie}from'../priority-navigation';
import{legacyRecipientsRun,withAgentPosts,withLegacyRecipients,workedWithClaude}from'../conversation';
import{backupName,backupStamp,onOtherTabSave}from'../storage';
import{GATHER,docWait,large}from'../gather';
import{sharing}from'../share-work';
import{JOIN,LATER,type Need,needOf,orIdle,sendAt}from'../send-pace';
import{whenQuiet}from'../pace';
import{fullExport}from'../incremental';
import{isIOS}from'../platform';
import{Conflict,EditsArrived,type Head,type Restored,caughtUp,neverAgreed}from'../sync';
import{downloadAll,message,noticeVersion,plainError}from'./dom';
import{pressedNow}from'./refused';
import{redraw as redrawDevices}from'./settings-devices';
import{hostedState,setHostedDevices,setHostedFailingHook,setHostedOpener,setHostedStatus as status,setHostedSupport,setHelpSupport,type HelpSupport}from'./hosted-chip';
import{pullAgentExchange,setCaughtUp,setOwnerCall,showLeases}from'./agent-exchange';
import{agentOf,connectionFor,recipientOf,taskAssignee}from'../agent-exchange';
import{forgetGone,setConnections,setContacts,setModels}from'./agent-connections';
import{awaitingItems,readdressGone}from'./awaiting';
import{heardTimeAndI,setTimeConnections}from'./time-and-i';
import{agentSection,bindAgentSection,dropAgentTickets,initAgentSheets,refreshModels,resumeAgentTickets,watchAgentTickets}from'./hosted-agents';
import{UpdateNeeded,reloadIfStale,reloadWhenIdle,staleBuild}from'./newer-build';
import{type Reply,showReplies}from'./browser-agent-connection';
import{Freshness}from'../fresh-next';
import{provideNextSource}from'./next-press';
import{backgroundRender,commit,core,local,onSaved,pendingWrites,render,resetSelection,saveFailure,saveQueue,selected,workspaceView}from'./state';
import{imageBytes,imagesRefused,imagesWaiting,runSync,setHostedLink,busy as syncBusy}from'./sync-account';
import{forgetBackup,heldInput,lastBackupText,noteBackup,openBackups,sentText,setHostedBackups}from'./workspace-tools';
import{flushTaskEditor,hasTaskEditDrafts}from'./task-editor';
import{flushMessageDrafts}from'./conversation';
import{bindFolds,findRows,foldButton,foldOpen,openFoldOf}from'./sheet-folds';
import{scrollLogOn}from'./scroll-keeper';
import{setAssistant,setAssistantCredit,setCanWake}from'./assistant-offer';
import{initWake,wakeRound}from'./wake';
import{packGives,packName,pounds}from'../assistant-credit';
import{type SupportHost,bringSupportChat,hasSupportChats,openKeptChat,showPastChats,supportChatSynced,supportPlanKnown}from'./support-chat';
import{bindEmailSection,emailRow,inboxForSheet,readInbox,watchInbox}from'./hosted-email';
import'./hosted.css';
setHostedFailingHook(backgroundRender);
const freshness=new Freshness();

const transport=new FetchTransport(),store=new IndexedDbDeviceStore();
type Link={session:HostedSession;ws:string;scope:string;keyring:Keyring;signers:Pick<DocLink,'session'|'reloadSession'>;socket?:WebSocket;heard?:number;head:Head;firstPull?:{keep:boolean;sample:boolean};pinned?:number};
let link:Link|null=null,levels:UsageLevel[]=[],purges:PurgeNotice[]=[],syncing=false,billing:BillingView|null=null,payNoticed=false,payNoticeAt=-1;

const icon=(paths:string)=>`<svg class="hosted-icon" viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const I={
 passkey:icon('<circle cx="7" cy="7" r="3"/><path d="M2.5 16.5c0-2.6 2-4.5 4.5-4.5s4.5 1.9 4.5 4.5"/><circle cx="14.5" cy="9.5" r="2"/><path d="M14.5 11.5v5l1.2-1.2M14.5 14.5h1.5"/>'),
 key:icon('<circle cx="6.5" cy="10" r="3.5"/><path d="M10 10h7.5M15 10v3M17.5 10v2"/>'),
 lock:icon('<rect x="4" y="9" width="12" height="8.5" rx="1.5"/><path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9"/>'),
 shield:icon('<path d="M10 2.5 4 5v4.5c0 3.8 2.6 6.9 6 8 3.4-1.1 6-4.2 6-8V5Z"/><path class="hosted-shield-mark" d="M7.3 10l2 2 3.5-3.7"/>'),
 laptop:icon('<rect x="4" y="4.5" width="12" height="8.5" rx="1"/><path d="M2 15.5h16"/>'),
 phone:icon('<rect x="6" y="2.5" width="8" height="15" rx="1.5"/><path d="M9 15h2"/>'),
 pair:icon('<rect x="2.5" y="5" width="7" height="10" rx="1"/><rect x="12.5" y="7" width="5" height="8" rx="1"/><path d="M9.5 10h3"/>'),
 copy:icon('<rect x="6.5" y="6.5" width="10" height="10" rx="1.5"/><path d="M13.5 6.5V4.5a1 1 0 0 0-1-1h-8a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2"/>'),
 print:icon('<path d="M5.5 7.5V3h9v4.5"/><rect x="3" y="7.5" width="14" height="6.5" rx="1"/><path d="M5.5 11.5h9V17h-9Z"/>'),
 download:icon('<path d="M10 3v9.5M6 9l4 4 4-4M3.5 16.5h13"/>'),
 sync:icon('<path d="M16 8a6 6 0 0 0-11-2M4 12a6 6 0 0 0 11 2"/><path d="M5 2.5V6h3.5M15 17.5V14h-3.5"/>'),
 out:icon('<path d="M8 3.5H4.5v13H8M12 6.5l3.5 3.5-3.5 3.5M15.5 10H7.5"/>'),
 trash:icon('<path d="M4 6h12M8 6V4h4v2M5.5 6l.8 10.5h7.4L14.5 6"/>'),
 plus:icon('<path d="M10 4v12M4 10h12"/>'),
 image:icon('<rect x="3" y="4" width="14" height="12" rx="1.5"/><circle cx="7.5" cy="8.5" r="1.5"/><path d="m3.5 15 4.5-4 3 2.5 2-1.5 3.5 3"/>'),
 alert:icon('<path d="M10 3 2.5 16.5h15Z"/><path d="M10 8v4M10 14.2v.3"/>'),
 info:icon('<circle cx="10" cy="10" r="7.5"/><path d="M10 9v5M10 6.2v.3"/>'),
 check:icon('<path d="m4.5 10.5 3.5 3.5 7.5-8"/>'),
 agent:icon('<rect x="4" y="6.5" width="12" height="9" rx="2"/><path d="M10 3.5v3M7.5 10.5v.5M12.5 10.5v.5M8 13.5h4M2.5 10v2.5M17.5 10v2.5"/>'),
 close:icon('<path d="m5 5 10 10M15 5 5 15"/>'),
 eye:icon('<path d="M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10Z"/><circle cx="10" cy="10" r="2.5"/>'),
 rotate:icon('<path d="M15.5 6.5A6.5 6.5 0 1 0 16.5 11"/><path d="M16 3v3.8h-3.8"/><circle cx="8.5" cy="10.5" r="1.6"/><path d="M10 10.5h3"/>'),
 folder:icon('<path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1Z"/>'),
 calendar:icon('<rect x="3" y="4.5" width="14" height="12" rx="1.5"/><path d="M3 8.5h14M7 2.5v4M13 2.5v4"/>'),
 clock:icon('<circle cx="10" cy="10" r="7.5"/><path d="M10 6v4l2.5 2"/>'),
 offline:icon('<path d="M6 15.5h8.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 6 15.5Z"/><path d="M3 3l14 14"/>'),
 merge:icon('<path d="M5 3v3.5c0 2.5 5 3 5 6.5v4M15 3v3.5c0 2.5-5 3-5 6.5"/><path d="M7.5 14.5 10 17l2.5-2.5"/>'),
 cloud:icon('<path d="M6 15.5h8.5a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A2.9 2.9 0 0 0 6 15.5Z"/>'),
 edit:icon('<path d="M4 16l.8-3.6L13 4.2l2.8 2.8-8.2 8.2Z"/><path d="M11.2 6l2.8 2.8"/>'),
 search:icon('<circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/>'),
 open:icon('<path d="m7.5 4 6 6-6 6"/>'),
 gift:icon('<rect x="3" y="7.5" width="14" height="4" rx="1"/><path d="M4.5 11.5v5h11v-5M10 7.5v9M10 7.5C8.5 4 5.5 4 6 6s4 1.5 4 1.5ZM10 7.5c1.5-3.5 4.5-3.5 4-1.5s-4 1.5-4 1.5Z"/>'),
 chat:icon('<path d="M3 4h14v9.5H8.5L5 16.5v-3H3Z"/>'),
 share:icon('<path d="M10 12.5V3M6.5 6.5 10 3l3.5 3.5M6 9.5H4.5v7h11v-7H14"/>'),
};

function deviceName():string{
 const ua=navigator.userAgent,browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/Chrome\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Browser';
 const os=/iPhone/.test(ua)?'iPhone':/iPad/.test(ua)?'iPad':/Mac OS X/.test(ua)?'Mac':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Linux/.test(ua)?'Linux':'device';
 return `${browser} on ${os}`;
}

let dialog:HTMLDialogElement|null=null,onClose:(()=>void)|null=null;
let sheets=0;
const titled=(title:string)=>title.startsWith('Task&I')?`${esc(title)} <span class="beta-mark">Beta</span>`:esc(title);
function sheet(title:string,body:string,closable=true,closeLabel='Close'):HTMLDialogElement{
 sheets++;
 if(!dialog?.open){
  const d=dialog=document.createElement('dialog');d.id='hosted-dialog';d.className='task-help hosted-dialog';d.setAttribute('aria-labelledby','hosted-title');
  d.addEventListener('close',()=>{d.remove();if(dialog!==d)return;dialog=null;const done=onClose;onClose=null;done?.();});
  d.addEventListener('cancel',event=>{if(d.dataset.closable==='false')event.preventDefault();});
  d.addEventListener('click',event=>{if((event.target as Element).closest('[data-support-chat]'))supportChat()?.();});
  document.body.append(d);d.showModal();
 }
 dialog.dataset.closable=String(closable);
 dialog.innerHTML=`<header><h2 id="hosted-title">${titled(title)}</h2>${closable?`<button id="hosted-close" type="button" aria-label="${esc(closeLabel)}" title="${esc(closeLabel)}">${I.close}</button>`:''}</header><div class="task-help-content hosted-content">${body}<p id="hosted-problem" class="hosted-problem" role="alert"></p></div>`;
 dialog.querySelector<HTMLButtonElement>('#hosted-close')?.addEventListener('click',()=>dialog?.close());
 dialog.querySelector<HTMLElement>('.hosted-content button.primary')?.focus();
 return dialog;
}
const closeSheet=()=>dialog?.close();
const $=<T extends HTMLElement>(selector:string)=>dialog?.querySelector<T>(selector)??null;
const SHORT:Record<string,string>={pairing:'Code not found',pair_code:'Code not found',ticket_used:'Already used'};
const short=(e:unknown)=>e instanceof HostedApiError?SHORT[e.reason==='not_found'?String(e.details.kind):e.reason]:undefined;
function said(e:unknown):{glyph:string;message:string;detail:string}{
 const h=hostedProblem(e);if(h)return{glyph:h.kind==='busy'?I.clock:I.alert,message:h.message,detail:h.detail};
 const p=plainError(e);return{glyph:/network/i.test(p.message)?I.offline:I.alert,message:p.message,detail:p.detail??''};
}
const error=(e:unknown)=>{const s=said(e);message(s.message,{sticky:true,at:pressedNow(),...(s.detail?{detail:s.detail}:{})});};
function problem(e:unknown):void{
 const p=$<HTMLElement>('#hosted-problem');if(!p||!dialog){error(e);return;}
 const known=short(e),{glyph,message:text,detail}=known?{glyph:I.alert,message:known,detail:''}:said(e);
 p.innerHTML=`${glyph}<span>${esc(text)}</span>`;p.setAttribute('role','alert');
 const by=pressedNow(),row=by&&dialog.contains(by)?by.parentElement!==dialog&&/flex|grid/.test(getComputedStyle(by.parentElement!).display)?by.parentElement!:by:null;if(row&&row!==dialog)row.after(p);
 if(detail){const more=document.createElement('details'),summary=document.createElement('summary'),code=document.createElement('code');summary.innerHTML=I.info;summary.setAttribute('aria-label','Details');summary.title='Details';code.textContent=detail;more.append(summary,code);p.append(more);}
 if(dialog.dataset.closable==='false'){dialog.dataset.closable='true';const done=document.createElement('button');done.id='hosted-close';done.type='button';done.innerHTML=I.close;done.setAttribute('aria-label','Close');done.title='Close';done.onclick=()=>dialog?.close();dialog.querySelector('header')?.append(done);}
}
function choose<T extends string>(ids:T[]):Promise<T>{
 return new Promise((resolve,reject)=>{
  for(const id of ids)$<HTMLButtonElement>('#'+id)?.addEventListener('click',()=>resolve(id),{once:true});
  onClose=()=>reject(new HostedFlowError('pairing_failed','Cancelled.'));
 });
}
const busy=(title:string,text:string)=>sheet(title,`<p class="hosted-wait" role="status">${I.sync}<span>${esc(text)}</span></p>`,false);

class ClickedAuthenticator implements Authenticator{
 private ready=true;private clicked=false;
 constructor(private readonly inner:Authenticator,private readonly createStep:string){}
 private async gate(step:string):Promise<void>{
  const active=(navigator as Navigator&{userActivation?:{isActive:boolean}}).userActivation?.isActive;
  const first=this.ready;this.ready=false;
  if(active??first)return;
  await this.click(step);
 }
 private async click(step:string):Promise<void>{
  sheet('Passkey',`<p class="hosted-lead">${I.passkey}<span>${esc(step)}</span></p><div class="hosted-actions"><button id="hosted-continue" type="button" class="primary">${I.passkey}Continue</button></div>`,false);
  await choose(['hosted-continue']);this.clicked=true;busy('Passkey','Waiting for your passkey…');
 }
 private async asked<T>(step:string,ask:()=>Promise<T>):Promise<T>{
  this.clicked=false;await this.gate(step);
  try{return await ask();}catch(e){if(this.clicked||(e as Error)?.name!=='NotAllowedError')throw e;await this.click(step);return ask();}
 }
 async create(...a:Parameters<Authenticator['create']>){return this.asked(this.createStep,()=>{if(dialog)busy('Passkey','Waiting for your passkey…');return this.inner.create(...a);});}
 forget(...a:Parameters<NonNullable<Authenticator['forget']>>){return this.inner.forget?.(...a)??Promise.resolve();}
 async get(...a:Parameters<Authenticator['get']>){return this.asked('Use your passkey once more to finish.',()=>this.inner.get(...a));}
}
const passkeyName=()=>`Task&I, ${new Date().toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}`;
const authenticator=(createStep='Create your passkey.')=>new ClickedAuthenticator(new BrowserAuthenticator(),createStep);

let keyShown='',keyLead='Your new recovery key.';
const KEY_LOSS='If you lose your devices, this key and any passkey that unlocks your tasks, they are gone for good. Nobody can get them back, not even us.';
const KEY_HELP='Print it or save it in a password manager, not only on this device. It’s shown once.';
const KEY_WAY_IN='Lost your passkey? Use your recovery key';
const REPLACED_KEY='Your new recovery key. Keep the old one until this is finished.';
function keyGroups(key:string):string{return printRecoveryKey(key).split('-').map((g,i)=>i===0?`<span class="hosted-key-prefix">${esc(g)}</span>`:`<span><b>${esc(g[0])}</b>${esc(g.slice(1))}</span>`).join('');}
async function showKey(key:string):Promise<void>{
 sheet('Save your recovery key',`${keyLead?`<p class="hosted-lead">${I.key}<span>${esc(keyLead)}</span></p>`:''}
  <div class="hosted-kit"><p class="hosted-kit-title">Task&amp;I Emergency Kit</p><p class="hosted-kit-site">${esc(location.host)} · ${esc(new Date().toLocaleDateString())}</p>
  <p class="hosted-key-loss">${esc(KEY_LOSS)}</p>
  <div class="hosted-key" id="hosted-key" aria-label="Recovery key">${keyGroups(key)}</div>
  <p class="hosted-kit-help">${esc(KEY_HELP)}</p>
  <p class="hosted-kit-site">To get back in, open ${esc(location.host)}/app, press the cloud icon (on a phone, ⋯ then Sign in) and choose “${KEY_WAY_IN}”.</p></div>
  <div class="hosted-actions hosted-center hosted-noprint"><button id="hosted-copy" type="button">${I.copy}<span>Copy</span></button><button id="hosted-print" type="button" title="Print, or choose Save as PDF">${I.print}<span>Print or save PDF</span></button></div>
  <div class="hosted-actions hosted-stack hosted-noprint"><button id="hosted-saved" type="button" class="primary">I’ve saved it</button></div>`,false);
 $('#hosted-copy')!.onclick=()=>void navigator.clipboard.writeText(printRecoveryKey(key)).then(()=>{const b=$('#hosted-copy')!;b.innerHTML=`${I.check}<span>Copied. Now paste it somewhere safe.</span>`;}).catch(problem);
 const paper=document.createElement('div');paper.id='hosted-paper';paper.append($('.hosted-kit')!.cloneNode(true));paper.querySelector('#hosted-key')!.removeAttribute('id');document.body.append(paper);
 $('#hosted-print')!.onclick=()=>print();
 try{await choose(['hosted-saved']);}finally{paper.remove();}
}
async function confirmKey(key:string,group:number,again:boolean):Promise<string|null>{
 if(keyShown!==key){keyShown=key;await showKey(key);}
 const letter=RECOVERY_LETTERS[group-1];
 for(;;){
  sheet('Type it back',`<div class="hosted-key hosted-key-quiz" aria-hidden="true">${key.split('-').map((g,i)=>i===0?`<span class="hosted-key-prefix">${esc(g)}</span>`:`<span${i===group?' class="hosted-key-ask"':''}><b>${RECOVERY_LETTERS[i-1]}</b>${i===group?'????':'····'}</span>`).join('')}</div>
   <p class="hosted-type-back">Type group ${letter} from the copy you saved.</p><label class="hosted-field"><input id="hosted-group" aria-label="Group ${letter}" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${letter}…"${again?' aria-invalid="true"':''}></label><p class="hosted-field-error" role="alert">${again?`${I.alert}<span>Didn’t match</span>`:''}</p>
   <div class="hosted-actions hosted-split"><span><button id="hosted-cancel-key" type="button" class="hosted-quiet">Cancel</button><button id="hosted-show" type="button" class="hosted-icon-button" aria-label="Show key" title="Show key">${I.eye}</button></span><button id="hosted-check" type="button" class="primary">Check</button></div>`,false);
  const input=$<HTMLInputElement>('#hosted-group')!;input.focus();
  input.addEventListener('keydown',e=>{if(e.key==='Enter')$<HTMLButtonElement>('#hosted-check')?.click();});
  const chosen=await choose(['hosted-check','hosted-show','hosted-cancel-key']);
  if(chosen==='hosted-check'){const typed=input.value;busy('Recovery key','Checking…');return typed;}
  if(chosen==='hosted-cancel-key')return null;
  await showKey(key);
 }
}

async function refresh():Promise<void>{
 if(!link)return;
 link.session=await openSession(transport,link.session.u,link.session.device);
 noteDevices(link,true);
 if(agents&&agentsOf===link){const g=await agentGrants(link.session,link.keyring);agents.setGrants(g);void forgetGone(g).catch(()=>{});void readdressGone(g).catch(()=>{});}
 const view=await transport.account();levels=usageLevels(view.usage);tellLimits();
 const plus=!!helpPlan(),had=billing?.assistant===true;billing=await transport.billing().catch(()=>billing);keepChat();supportPlanKnown();if(plus!==!!helpPlan()&&document.querySelector('.help-post')||had!==(billing?.assistant===true))backgroundRender();
 purges=await lifecycle(transport,link.ws).then(v=>purgeNotices(v)).catch(()=>[]);
 tellCopy();
}
const COPY_KEY='taskandeye-copy-told-v1';
function tellCopy(held=false):void{
 const n=copyNotice(billing);if(!n||n.gone&&billing?.entitled&&!held||document.visibilityState!=='visible')return;
 let told:string[]=[];
 try{told=JSON.parse(localStorage.getItem(COPY_KEY)??'[]') as string[];}catch{}
 if(told.includes(n.key))return;
 const saidIt=()=>{try{localStorage.setItem(COPY_KEY,JSON.stringify([...told,n.key].slice(-20)));}catch{}};
 message(n.words,{sticky:true,...canSubscribe(billing)&&!waiting()?{actions:subscribeButton()}:{}});
 if(n.gone)saidIt();else void transport.copyNoticeSeen().then(saidIt).catch(()=>{});
}

const TOLD_KEY='taskandeye-limits-told-v1';
let usageHeard='ok';
transport.onUsage=usage=>{
 if(usage===usageHeard)return;usageHeard=usage;
 if(usage==='ok'){levels=levels.map(l=>({...l,level:'ok'}));return;}
 const current=link;if(current)void transport.account().then(view=>{if(link!==current)return;levels=usageLevels(view.usage);tellLimits();showLevel();}).catch(()=>{usageHeard='';});
};
const needMore=():HTMLAnchorElement=>{const a=document.createElement('a');a.href=CONTACT_URL;a.target='_blank';a.rel='noopener';a.textContent='Need more?';return a;};
function tellLimits():void{
 let told:string[]=[];
 try{told=JSON.parse(localStorage.getItem(TOLD_KEY)??'[]') as string[];}catch{}
 const next=untold(levels,told);if(!next)return;
 try{localStorage.setItem(TOLD_KEY,JSON.stringify([...told,next.key].slice(-50)));}catch{}
 if(!limitNoticed)message(next.words,{sticky:true,actions:needMore()});
}
const worst=():UsageLevel|undefined=>levels.find(l=>l.level!=='ok');
function showLevel():void{const l=worst();if(l&&hostedState()==='synced')status('warning',`Synced. ${usageWords(l)}`);}
let limitNoticed=false,limitNoticeAt=-1;
function limitNotice(words:string):void{
 if(limitNoticed)return;limitNoticed=true;
 message(words,{sticky:true,actions:needMore()});limitNoticeAt=noticeVersion;
}
function endLimitNotice():void{if(limitNoticed&&noticeVersion===limitNoticeAt)message('');limitNoticed=false;}

let granting=false,grantingAgain=false;
async function refreshGrants(current:Link):Promise<void>{
 if(granting){grantingAgain=true;return;}
 granting=true;
 try{
  do{
   grantingAgain=false;
   const session=await openSession(transport,current.session.u,current.session.device);
   if(link!==current)return;
   current.session=session;noteDevices(current,true);
   if(agents&&agentsOf===current){const g=await agentGrants(session,current.keyring);agents.setGrants(g);void forgetGone(g).catch(()=>{});wantAgentRound();}
   backgroundRender();
  }while(grantingAgain);
 }catch{}finally{granting=false;}
}
const scopeOf=(session:HostedSession,ws:string)=>JSON.stringify(['hosted',session.u.acct,ws]);
async function attach(session:HostedSession,arrived?:()=>void):Promise<void>{
 await transport.bindDevice(session.device.id,session.device.keys.ds.privateKey).catch(()=>false);
 const known=session.directory.workspaces;
 let ws=known.find(w=>local.syncScope===scopeOf(session,w)),keyring:Keyring,mode:'sync'|'pull'='sync',keep:'both'|'account'|null=null;
 if(ws)keyring=await loadKeyring(session,transport,ws,store);
 else if(known.length){
  const discard=throwaway(local);
  if(discard&&local.workspace.timer)await commit(c=>{if(!c.workspace.timer)return null;stopTimer(c.workspace,core);return{...c,dirty:true};});
  keep=discard?null:await useAccount();ws=known[0];keyring=await loadKeyring(session,transport,ws,store);mode='pull';
 }
 else ({ws,keyring}=await createHostedWorkspace(session,transport));
 const current=bind(session,ws,keyring);
 if(mode==='pull')current.firstPull={keep:keep==='both',sample:keep===null};
 await syncNow(mode,keep==='both');
 if(link!==current)return;
 if(keep==='both'&&local.syncScope===current.scope&&local.dirty)await syncNow();
 if(link!==current)return;
 arrived?.();
 await showPlan();
 if(keep)toast(I.download,'Backup saved');
 listen(current);
 await refresh().catch(()=>{});
 const unseen=paidHere(current);if(unseen)void paid(current,unseen).catch(error);else if(!waiting())void askForKey().catch(error);
 void readInbox(transport,inboxLink(current),true);
 setTimeout(()=>void backupIfDue(),5000);
 const kept=await store.load();
 if(!kept?.unverifiedArk)return;
 message('A device was removed from your account since you last opened Task&I here. If that wasn’t you, look at Settings › Devices on another device.',{ms:30000});
 await store.save({...kept,unverifiedArk:undefined});session.device={...session.device,unverifiedArk:undefined};
}
const inboxLink=(current:Link)=>({u:()=>current.session.u,scope:current.scope,live:()=>link===current,offered:()=>current.session.directory.emailInbox});
watchInbox(()=>{if(link)void readInbox(transport,inboxLink(link));});
async function useAccount():Promise<'both'|'account'>{
 sheet('Which tasks?',`<div class="hosted-tiles"><button id="hosted-both" type="button" class="hosted-tile" title="Add this device’s tasks to the account">${I.merge}<span>Both</span></button><button id="hosted-use-account" type="button" class="hosted-tile" title="This device’s tasks download as a backup first">${I.download}<span>Account’s tasks</span></button></div>`);
 $('#hosted-both')?.focus();
 let chosen:string;
 try{chosen=await choose(['hosted-both','hosted-use-account']);}catch(e){await transport.logout().catch(()=>{});detach();throw e;}
 busy('Sign in','Syncing…');
 await downloadAll((await fullExport(structuredClone(local.workspace),'taskandeye-this-device',imageBytes)).files);
 return chosen==='hosted-both'?'both':'account';
}
function bind(session:HostedSession,ws:string,keyring:Keyring):Link{
 link?.socket?.close();rebinding=true;
 let reading:Promise<HostedSession>|undefined;
 const signers={session:()=>current.session,reloadSession:()=>reading??=openSession(transport,current.session.u,current.session.device).then(s=>current.session=s).finally(()=>reading=undefined)};
 const current:Link=link={session,ws,scope:scopeOf(session,ws),keyring,signers,head:{version:0,synced:false}};
 noteDevices(current,false);
 startAgents(current);
 resumeAgentTickets();sendLater();
 const keys={keyring:async()=>current.keyring,reloadKeyring:async()=>current.keyring=await loadKeyring(current.session,transport,ws,store)};
 setHostedLink({scope:current.scope,created:id=>recordCreated(current.scope,localStorage,id),request:docRequest({transport,ws,scope:current.scope,firstSends:localStorage,...signers,...keys,landed:version=>{current.pinned=version;}}),base:version=>keptBase({transport,ws,...signers,...keys},version),restored:version=>restoredDoc({transport,ws,...signers,...keys},version),news:()=>current.head.version>local.syncVersion?true:current.head.synced?false:null,
  typedIn:async()=>{await flushMessageDrafts().catch(()=>{});await flushTaskEditor().catch(()=>{});await saveQueue;return!(pendingWrites||saveFailure||holdsUnsavedInput(heldInput())||hasTaskEditDrafts());}});
 setImageRemote({scope:current.scope,
  missing:async shas=>{const eids=await Promise.all(shas.map(s=>blobEid(current.keyring.wik,s))),{missing}=await transport.missingBlobs(ws,eids);return new Set(shas.filter((_,i)=>missing.includes(eids[i])));},
  upload:async(sha,b)=>{await uploadImage(current.session,transport,current.keyring,ws,sha,b).catch(e=>{throw storageFull(e)?new HostedSyncError('limit',(e as Error).message,e):e;});if(agents?.grants.length){agents.imagesStored();agentsUrgent=true;soonAgentRound();}},
  fetch:sha=>withSigners(signers,s=>fetchHostedImage(s,transport,current.keyring,ws,sha))});
 return current;
}

function tellService(rule?:string):void{
 if(billing?.entitled===false)return;
 if(rule!==undefined&&!noteProblem(rule,local.workspace))return;
 void sendReports(r=>transport.reportProblem(r));
}
async function syncNow(mode:'sync'|'pull'='sync',keep=false,retried=false):Promise<void>{
 if(!link||syncing||updateNeeded||syncBusy)return;
 const current=link,{restore,syncVersion:held}=local;let again=false;
 if(current.firstPull){mode='pull';keep=current.firstPull.keep||current.firstPull.sample&&!throwaway(local);}
 syncing=true;syncedAt=Date.now();sendDue=Infinity;if(gathers()&&waitingNeed()==='soon')soonAt=Date.now();if(local.dirty)document.dispatchEvent(new Event('sending'));clearTimeout(docTimer);docTimer=undefined;status('syncing','Syncing…');link.heard=undefined;
 try{
  count('sync');await runSync(mode,'',link.scope,true,false,keep);
  if(local.restore!==restore){current.head.version=local.syncVersion;current.pinned=undefined;agents?.restored();askAboutImagesAgain();current.heard=-1;
   void transport.billing().then(view=>{if(link!==current)return;billing=view;tellCopy(held>0);}).catch(()=>{});}
  void pinBase(current);
  endPayNotice();current.firstPull=undefined;
  if(unpaid&&!local.dirty){unpaid=false;void refresh().then(backgroundRender).catch(()=>{});}
  keepChat();supportChatSynced();void settleHideAi().then(settleGuide).catch(error);
  const waiting=local.dirty||local.outgoing||imagesWaiting();
  status(waiting?'pending':'synced',waiting?'Changes waiting to sync':'Synced, end-to-end encrypted');showLevel();
  const full=imagesRefused();if(full){status('full',full);limitNotice(full);}else endLimitNotice();
  if(unknownTies(local.workspace).length)void rereadDevices(unknownTies(local.workspace));
  tellService();
  current.head.synced=true;freshness.pulled(syncedAt);oversize=null;syncRetry=2000;syncAfter=0;rebinding=true;soonAgentRound();
  clearTimeout(pullTimer);pullTry=0;
  if(imagesWaiting()){imageAfter=Date.now()+imageRetry;imageRetry=Math.min(imageRetry*2,300_000);}else imageRetry=2000;
 }catch(e){
  current.head.synced=false;freshness.failed();sendDue=0;
  syncAfter=Date.now()+syncRetry;syncRetry=Math.min(syncRetry*2,300_000);
  if(e instanceof EditsArrived){status('pending','Changes waiting to sync');syncRetry=2000;syncAfter=neverAgreed(local)?Date.now()+5000:0;return;}
  if(e instanceof Conflict){status('pending','Changes waiting to sync');logProblem('The service refused this device’s changes, and they could not be merged yet. They are kept here and sent again shortly.','stale_version');tellService('not_merged');void reloadIfStale().catch(()=>{});return;}
  if(e instanceof UpdateNeeded){tellService('update_required');updateNeeded=true;status('update',e.message);updateWhenAway();return;}
  if(e instanceof HostedSyncError&&e.code==='too_large'){await releaseOversized();oversize=local.generation;syncAfter=Date.now()+5000;status('error',e.message);message(said(e).message,{sticky:true,at:null});tellService('too_large');return;}
  if(e instanceof HostedSyncError&&e.code==='limit'){status('full',e.message);limitNotice(e.message);return;}
  if(paymentRefused(e)){if(paidHere(current)){status('pending','Paid. Waiting for Paddle to tell us');return;}unpaid=true;status('error','Sync needs Plus, which this account doesn’t have');payNotice();return;}
  if(signedOut(e)){ended(current);return;}
  const next=retried?null:keysChanged(e)?await reopen(current):deviceRequired(e)?await rebind(current):null;
  if(next==='again'){again=true;syncRetry=2000;syncAfter=0;}
  else if(next!=='signed-out'){
   const text=said(e).message;
   if(next==='offline'||/network/i.test(text)||['TimeoutError','AbortError'].includes((e as Error)?.name))status('offline','Offline: changes are saved here');
   else if(serviceBusy(e))status('offline','The service is busy: changes are saved here and are sent when it answers');
   else{const p=syncProblem(e);status('error',p.message);logProblem(p.message,p.detail);tellService(ruleOf(e));void reloadIfStale().catch(()=>{});}
  }
 }finally{
  syncing=false;sendLater();
  if(agentsWanted){if(agentsHeard)agentsUrgent=true;soonAgentRound();}
  if(heardPosts.size)void lookAtPosts();
 }
 if(again&&link===current)return syncNow(mode,keep,true);
 const heard=link?.heard;
 if(heard!==undefined&&heard!==local.syncVersion){if(heard===-1)await syncNow();else hearDoc(current);}
}
async function pinBase(current:Link):Promise<void>{
 const b=local.base,version=b?.version;
 if(version===undefined||version<1||version===current.pinned||version!==local.syncVersion||b!.workspace.id!==local.workspace.id||local.syncScope!==current.scope)return;
 await transport.putDocBase(current.ws,version).then(()=>{current.pinned=version;},()=>{});
}
async function reopen(current:Link):Promise<'again'|'offline'|'signed-out'|null>{
 const before=current.session.u.arkVersion;
 await removing;
 if(link!==current)return 'signed-out';
 if(current.session.u.arkVersion!==before)return 'again';
 try{
  const opened=await reopenWorkspace({transport,store},current.session,current.ws);
  if(!opened)return null;
  if(opened==='pending')return 'offline';
  if(link!==current)return 'signed-out';
  current.session=opened.session;current.keyring=opened.keyring;noteDevices(current,true);return 'again';
 }catch(e){
  if(transientFailure(e))return 'offline';
  if(signedOut(e))ended(current);else signInAgain(current,said(e).message);
  return 'signed-out';
 }
}
let rebinding=true;
async function rebind(current:Link):Promise<'again'|'offline'|null>{
 if(!rebinding)return null;
 rebinding=false;
 try{return await transport.bindDevice(current.session.device.id,current.session.device.keys.ds.privateKey)&&link===current?'again':null;}
 catch(e){if(!transientFailure(e))return null;rebinding=true;return 'offline';}
}
const ENDED='Your sign-in ended. Sign in again; your tasks and unsent changes stay here.';
function signInAgain(current:Link,why:string):void{
 if(link!==current)return;
 detach();showWelcome(true);
 $('#hosted-problem')!.innerHTML=`${I.passkey}<span>${esc(why)}</span>`;
}
let asking=false;
function ended(current:Link):void{
 if(asking)return;asking=true;
 void deletedElsewhere(current.scope).then(gone=>{if(link!==current)return;if(gone)return accountDeleted(current.scope);signInAgain(current,ENDED);}).catch(error).finally(()=>{asking=false;});
}
async function deletedElsewhere(scope:string):Promise<boolean>{
 const device=await store.load();
 if(!device||!scope.startsWith(`["hosted",${JSON.stringify(device.acct)},`))return false;
 return transport.bindDevice(device.id,device.keys.ds.privateKey).then(()=>false,e=>e instanceof HostedApiError&&e.reason==='account_deleted');
}
let updateNeeded=false,oversize:number|null=null,awayTimer:ReturnType<typeof setInterval>|undefined;
function updateWhenAway():void{awayTimer??=setInterval(()=>void reloadWhenIdle().catch(()=>false),60_000);}
let unpaid=false;
let lastPull=0,syncRetry=2000,syncAfter=0,imageRetry=2000,imageAfter=0,pulling=false,pullTry=0,pullTimer:ReturnType<typeof setTimeout>|undefined,refusedAt=-Infinity,forcedAt=-Infinity;
const PULL_RETRY=[2000,5000,15000];
let sendTimer:ReturnType<typeof setTimeout>|undefined;
const waitingToSend=():boolean=>!!link&&!updateNeeded&&!(oversize!==null&&oversize===local.generation)&&(local.dirty||!!local.outgoing||imagesWaiting());
let sendDue=Infinity,sendsAt=Infinity,soonAt=-Infinity,leftAt=-Infinity,touchedAt=-Infinity;
for(const kind of['keydown','pointerdown','touchstart'])addEventListener(kind,()=>{touchedAt=Date.now();},{capture:true,passive:true});
const dueAt=(now:number):number=>gathers()?orIdle(sendDue,touchedAt,now):sendDue;
function waitingNeed():Need|null{
 const b=local.base;
 if(local.outgoing||!local.syncBound||local.syncScope!==link?.scope||b?.version!==local.syncVersion||b.workspace.id!==local.workspace.id)return'now';
 return local.dirty?needOf(b.workspace,local.workspace,document.activeElement?.id==='edit-context'):'now';
}
function sendLater():void{
 if(syncing)return;
 if(!waitingToSend()){sendDue=Infinity;allSent();return;}
 const now=Date.now();
 if((document.visibilityState==='hidden'||!document.hasFocus())&&now-leftAt<10_000&&!syncBusy&&local.dirty&&now>=syncAfter){sendWaiting();return;}
 if(sendDue>now)sendDue=Math.min(sendDue,sendAt(gathers()?waitingNeed()??'later':'now',now,soonAt));
 const due=dueAt(now),at=due>now?due:now+2000;
 if(sendTimer!==undefined&&sendsAt<=at)return;
 clearTimeout(sendTimer);sendsAt=at;sendTimer=setTimeout(sendTick,at-now);
}
document.addEventListener('undone',()=>{sendDue=Math.min(sendDue,Date.now()+JOIN);sendLater();});
function sendTick():void{
 sendTimer=undefined;sendsAt=Infinity;if(!waitingToSend()){sendLater();return;}
 const now=Date.now();
 if(now>=dueAt(now)&&(local.dirty||local.outgoing||now>=imageAfter)&&now>=syncAfter)void sendNow();
 sendLater();
}
function allSent():void{if(link?.head.synced&&!syncing&&!local.dirty&&!local.outgoing&&!imagesWaiting()&&hostedState()==='pending'){status('synced','Synced, end-to-end encrypted');showLevel();}}
onOtherTabSave(()=>void setTimeout(()=>{if(!waitingToSend()){sendLater();return;}if(sendTimer!==undefined)return;sendsAt=sendDue=Date.now()+LATER+10_000;sendTimer=setTimeout(sendTick,LATER+10_000);},1000));
async function sendNow():Promise<void>{
 const current=link;
 if(!current||syncing||syncBusy||!current.head.synced||!local.dirty||imagesWaiting()||waitingNeed()!==null)return syncNow();
 await commit(c=>c.dirty&&!c.outgoing&&c.base?.version===c.syncVersion&&needOf(c.base.workspace,c.workspace)===null?{...c,dirty:false}:null,true);
 if(local.dirty)return syncNow();
}
async function pullIfChanged(kind:'event'|'forced'|'retry'|'press'='event'):Promise<void>{
 const now=Date.now();
 if(!link||syncing||pulling||updateNeeded||local.dirty||local.outgoing||now-refusedAt<15000)return;
 if(kind==='event'&&now-lastPull<15000||kind==='forced'&&now-forcedAt<7000)return;
 const current=link;let version:number,restores:Restored[]|undefined;
 pulling=true;clearTimeout(pullTimer);lastPull=now;if(kind==='forced')forcedAt=now;
 try{({version,restores}=await transport.getDoc(current.ws));}
 catch(e){
  freshness.failed();
  if(e instanceof HostedApiError){refusedAt=Date.now();if(signedOut(e))ended(current);return;}
  if(link===current&&document.visibilityState==='visible'&&pullTry<PULL_RETRY.length)pullTimer=setTimeout(()=>{if(link===current)void pullIfChanged('retry');},PULL_RETRY[pullTry++]);
  return;
 }
 finally{pulling=false;}
 pullTry=0;
 if(link!==current)return;
 current.head.version=Math.max(current.head.version,version);
 if(version!==local.syncVersion||restores?.at(-1)?.id!==local.restore)await syncNow();else freshness.pulled(now);
}
let liveRetry=5000,liveAt=-Infinity,heardAt=0;
const modelRows=new Map<string,GrantModel>();
const gathers=():boolean=>large(local.workspace);
let syncedAt=-Infinity,docTimer:ReturnType<typeof setTimeout>|undefined,docsHeard:number[]=[];
function hearDoc(current:Link):void{
 const now=Date.now();docsHeard=[...docsHeard.filter(t=>now-t<60_000),now];
 const wait=gathers()?docWait(docsHeard,now,syncedAt):0;
 if(wait<=0){void syncNow();return;}
 docTimer??=setTimeout(()=>{docTimer=undefined;if(link===current&&current.head.version!==local.syncVersion)void syncNow();},wait);
}
const waitingPosts=new Set<string>(),heardPosts=new Set<string>();
let postsTimer:ReturnType<typeof setTimeout>|undefined;
function takePosts():void{clearTimeout(postsTimer);postsTimer=undefined;agentsMoved(waitingPosts);agentsMoved(heardPosts);waitingPosts.clear();heardPosts.clear();}
function heardAgent(gid:string|null):void{
 agentsHeard=true;
 if(gid===null||!gathers()){takePosts();agentsMoved(gid===null?null:[gid]);wantAgentRound();return;}
 heardPosts.add(gid);postsTimer??=setTimeout(()=>{takePosts();wantAgentRound();},GATHER);
 void lookAtPosts();
}
async function lookAtPosts():Promise<void>{
 const host=agents;if(!host||syncing||rounds.busy)return;
 const began=rounds.begin();if(!began)return;
 let now=false;
 try{
  while(heardPosts.size&&agents===host&&rounds.current(began.round)){const gids=[...heardPosts];await host.read(gids);for(const g of gids){heardPosts.delete(g);waitingPosts.add(g);}}
  now=document.visibilityState==='visible'&&selected!==null&&host.pendingTasks(waitingPosts).has(selected);
 }finally{rounds.end(began.round);}
 if(agents!==host)return;
 if(now){takePosts();wantAgentRound();}else if(agentsWanted)void agentRound();
}
const REST=1000,REST_FACTOR=30;
let restTimer:ReturnType<typeof setTimeout>|undefined,restAt=-Infinity,resting=false;
async function publishRest(host:AgentHost):Promise<void>{
 if(resting||agents!==host)return;
 if(Date.now()<restAt){restTimer??=setTimeout(()=>{restTimer=undefined;void publishRest(host);},restAt-Date.now());return;}
 resting=true;
 let left=false;
 try{const r=await host.publishRest(REST);left=r.left&&r.spent>0;if(r.spent>=250)restAt=Date.now()+Math.min(300_000,r.spent*REST_FACTOR);}finally{resting=false;}
 if(left)void publishRest(host);
}
function listen(current:Link):void{
 clearTimeout(liveTimer);liveAt=heardAt=Date.now();heartbeat();
 if(current.socket&&current.socket.readyState<=WebSocket.OPEN)current.socket.close();
 const url=new URL(`/v1/w/${current.ws}/live`,location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';
 const socket=current.socket=new WebSocket(url);
 let opening=true;
 socket.onopen=()=>{liveRetry=5000;clearTimeout(pullTimer);pullTry=0;};
 socket.onmessage=event=>{heardAt=Date.now();clearTimeout(pongWait);if(event.data==='pong'){answersPing=true;for(const heard of pongs.splice(0))heard();return;}try{
  const{doc,agent,gid,xchg,lease,dir,restore,time,models}=JSON.parse(String(event.data));
  if(time!==undefined){heardTimeAndI(time);if(doc===undefined)return;}
  if(Array.isArray(models)){for(const row of models as GrantModel[])modelRows.set(row.gid,row);void agents?.heardModels(models);if(doc===undefined)return;}
  if(typeof dir==='number')void refreshGrants(current);
  if(opening){opening=false;agentsMoved(xchg&&typeof xchg==='object'&&agents?agents.behind(xchg):null);agentsHeard=true;wantAgentRound();}
  if(typeof agent==='number'){if(lease===true)void readLeaseRings();else heardAgent(typeof gid==='string'?gid:null);}
  if(typeof doc==='number')current.head.version=Math.max(current.head.version,doc);
  if(typeof doc==='number'&&(doc!==local.syncVersion||restore!==local.restore)){if(syncing)current.heard=restore===local.restore?doc:-1;else hearDoc(current);}
 }catch{}};
 socket.onclose=event=>{
  if(link!==current)return;
  if(event.code===1008&&event.reason==='account_deleted'){void accountDeleted(current.scope).catch(error);return;}
  if(event.code===1008&&['logout','passkey_removed','revoked'].includes(event.reason)){detach();if(event.reason==='revoked')message('Device removed. Your tasks stay here.',{sticky:true});else toast(I.cloud,'Signed out');return;}
  if(current.socket!==socket)return;
  liveTimer=setTimeout(()=>{if(link===current)listen(current);},liveRetry);
  liveRetry=Math.min(liveRetry*2,300_000);
 };
}
let liveTimer:ReturnType<typeof setTimeout>|undefined;
function wake():void{
 const current=link,down=!!current?.socket&&current.socket.readyState>WebSocket.OPEN,now=Date.now();
 if(down&&now-liveAt>=15000&&now-refusedAt>=15000)listen(current!);
 void pullIfChanged(down?'forced':'event');
}
function takeNews():boolean{
 if(!link||link.head.version<=local.syncVersion||!link.head.synced)return false;
 void syncNow();return true;
}
const sendWaiting=()=>{if(link&&!(oversize!==null&&oversize===local.generation)&&(local.dirty||local.outgoing)){syncRetry=2000;syncAfter=0;void sendNow();}};
async function releaseOversized():Promise<void>{await commit(c=>c.outgoing?{...c,outgoing:null,dirty:true}:null);}
function publishOnHide():void{
 const host=agents,current=link;
 if(!host||!current||agentsOf!==current||!host.grants.length||local.syncScope!==current.scope)return;
 if(!agentsWanted&&!agentsUrgent&&agentsSoon===undefined)return;
 clearTimeout(agentsSoon);agentsSoon=undefined;
 for(const sent of host.publishNext())void sent.catch(()=>{wantAgentRound();});
 void publishRest(host);
}
window.addEventListener('online',()=>{sendWaiting();if(document.visibilityState==='visible')wake();else void pullIfChanged();readAgents();});
window.addEventListener('focus',()=>{if(unpaid&&Date.now()-syncedAt>=5000)sendWaiting();if(!takeNews())void pullIfChanged();readAgents();});
window.addEventListener('blur',()=>{if(link&&gathers()){leftAt=Date.now();sendWaiting();}});
window.addEventListener('pagehide',()=>{leftAt=Date.now();sendWaiting();publishOnHide();});
document.addEventListener('read-marks-kept',sendWaiting);
document.addEventListener('visibilitychange',()=>{heartbeat();if(document.visibilityState==='hidden')leftAt=Date.now();if(document.visibilityState==='visible'){freshness.shown();sendWaiting();takeNews();wake();readAgents(true);if(agents)watchSeen(agents,true);}else{clearTimeout(pullTimer);clearTimeout(seenTimer);seenTimer=undefined;sendWaiting();publishOnHide();}});
onSaved(()=>{if(link&&!syncing&&(local.dirty||local.outgoing)&&['synced','warning'].includes(hostedState()))status('pending','Changes waiting to sync');sendLater();noticeAgentMail();if(agents?.timerMoved()){agentsUrgent=true;soonAgentRound();}});
function toast(glyph:string,text:string):void{
 document.querySelector('.hosted-toast')?.remove();
 const t=document.createElement('div');t.className='hosted-toast';t.setAttribute('role','status');t.innerHTML=`${glyph}<span>${esc(text)}</span>`;
 document.body.append(t);setTimeout(()=>t.remove(),4000);
}

let unusedKey=false;
async function signUp():Promise<void>{
 const later=!!waiting();
 keyShown='';keyLead=unusedKey?'This is a new key. Throw away the one you saved before: it opens nothing.':'';
 let created;
 try{created=await createAccount({transport,name:passkeyName(),authenticator:authenticator(later?undefined:'Recovery key saved. Now make your passkey.'),store,deviceLabel:deviceName(),confirmRecoveryKey:(...a)=>{if(later)return Promise.resolve(null);unusedKey=true;return confirmKey(...a);},requireRecoveryConfirmation:!later});}
 catch(e){if(!keptKeys(e))throw e;await forgetKeys(e,signUp);return;}
 unusedKey=false;busy('Create account','Encrypting and syncing this workspace…');
 await attach(created.session);
 if(!link)return;
 const note=created.prf==='created'?undefined:'This passkey can’t unlock. Add another passkey or device.';
 if(!waiting()){await openPanel(note);return;}
 closeSheet();if(note)message(note);offerWaiting();
}

async function askForKey():Promise<void>{
 const current=link;
 if(!current||dialog?.open||protection(current.session.directory).recovery==='confirmed')return;
 keyShown='';keyLead='One last thing, and it takes a minute: save your recovery key.';
 try{current.session=(await rotateRecovery(current.session,transport,confirmKey)).session;}catch(e){
  if(!(e instanceof HostedFlowError&&['recovery_unconfirmed','pairing_failed'].includes(e.code))){if(link===current){closeSheet();remindOfKey();logProblem('The recovery key could not be saved.',String((e as Error)?.message));}return;}
  if(link===current){closeSheet();remindOfKey();}
  return;
 }
 closeSheet();message('Recovery key saved.');
}
function remindOfKey(before=''):void{
 const save=document.createElement('button');save.type='button';save.id='hosted-save-key';save.textContent='Save it now';save.onclick=()=>{message('');void askForKey().catch(error);};
 message(`${before}Your recovery key isn’t saved yet.`,{sticky:true,actions:save});
}

async function signIn():Promise<void>{
 busy('Sign in','Waiting for your passkey…');keyShown='';keyLead=REPLACED_KEY;
 let pairing=false;
 const result=await signInAndUnlock({transport,authenticator:authenticator(),store,deviceLabel:deviceName(),
  recovery:{confirmRecoveryKey:confirmKey,requireRecoveryConfirmation:true,key:async()=>{
   sheet('Unlock this device',`<div class="hosted-tiles"><button id="hosted-use-pairing" type="button" class="hosted-tile" title="Approve it from a device that is already unlocked">${I.pair}<span>Another device</span></button><button id="hosted-use-recovery" type="button" class="hosted-tile">${I.key}<span>Recovery key</span></button></div>`);
   if(await choose(['hosted-use-pairing','hosted-use-recovery'])==='hosted-use-pairing'){pairing=true;return null;}
   const typed=await askRecoveryKey('Unlock');busy('Recovery key','Unlocking…');return typed;
  }}});
 if(result.status==='unlocked'){busy('Sign in','Syncing…');await attach(result.session,()=>{closeSheet();message(result.via==='prf'?'Unlocked with your passkey.':result.via==='recovery'?'Unlocked. Your new recovery key replaces the old one.':'Unlocked.');});offerPairLink();offerWaiting();return;}
 if(pairing){await pairHere(result.acct);return;}
 const refused=result.attempts.map(a=>a.error).find(keptKeys);
 if(refused){await forgetKeys(refused);return;}
 throw result.attempts.at(-1)?.error??new HostedFlowError('device_unlock_failed','This device could not be unlocked.');
}
async function forgetKeys(e:HostedFlowError,again:()=>Promise<void>=signIn):Promise<void>{
 const other=e.code==='other_account';
 sheet(other?'Another account':'Keys not verified',`<p class="hosted-lead">${I.shield}<span>${esc(e.message)}</span></p><p>${other?'If you meant to use or create another account here, make this device forget the keys it holds and go on. To use the first account here again, add this device to it again. Tasks on this device go to the account you open next.':'Check Settings › Devices on another of your devices first. If you removed a device there and this one was left behind, you can make this device forget its keys and sign in again.'}</p><div class="hosted-actions"><button id="hosted-forget" type="button">Forget this device’s keys</button></div>`);
 await choose(['hosted-forget']);
 sheet('Forget this device’s keys?',`<p>This device will stop checking new account keys against the ones it holds, and will take whatever keys the service gives it next. ${other?'Do this only if you meant to use another account here.':'Do this only if your other device shows nothing wrong.'} Your tasks stay on this device.</p><div class="hosted-actions"><button id="hosted-forget-no" type="button" class="hosted-quiet">Cancel</button><button id="hosted-forget-yes" type="button" class="hosted-verb" data-tone="danger">Forget and go on</button></div>`);
 if(await choose(['hosted-forget-yes','hosted-forget-no'])!=='hosted-forget-yes'){closeSheet();return;}
 await store.clear();await again();
}
async function askRecoveryKey(go:string):Promise<string>{
 sheet('Recovery key',`<label class="hosted-field hosted-key-entry"><input id="hosted-recovery" aria-label="Recovery key" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TI1-…">${I.check}</label><p class="hosted-fine">The key you saved when you created your account. It starts with TI1.</p><div class="hosted-actions"><button id="hosted-unlock" type="button" class="primary">${esc(go)}</button></div>`);
 const input=$<HTMLInputElement>('#hosted-recovery')!;input.focus();
 input.oninput=()=>{const typed=input.value;$('#hosted-problem')!.replaceChildren();void decodeRecoveryKey(typed).then(()=>true,()=>false).then(ok=>{if(input.value===typed)input.parentElement!.dataset.valid=String(ok);});};
 input.addEventListener('keydown',e=>{if(e.key==='Enter')$<HTMLButtonElement>('#hosted-unlock')?.click();});
 for(;;){await choose(['hosted-unlock']);try{await decodeRecoveryKey(input.value);return input.value;}catch(e){$('#hosted-problem')!.innerHTML=`${I.alert}<span>${esc((e as Error).message)}</span>`;input.focus();}}
}
async function recover():Promise<void>{
 const typed=await askRecoveryKey('Continue');
 busy('Recovery key','Checking your key…');keyShown='';keyLead=REPLACED_KEY;
 let result;
 try{result=await recoverAccount({transport,passkeyName:passkeyName(),authenticator:authenticator(),store,deviceLabel:deviceName(),confirmRecoveryKey:confirmKey,requireRecoveryConfirmation:true,recoveryKey:typed});}
 catch(e){if(!keptKeys(e))throw e;await forgetKeys(e,recover);return;}
 busy('Recovery key','Syncing…');await attach(result.session);if(link)await openPanel('You’re back in. If a device was lost or stolen, remove it under Devices.');
}
const qrSvg=(text:string)=>{const m=qrModules(text),n=m.length+8;let d='';m.forEach((row,y)=>row.forEach((dark,x)=>{if(dark)d+=`M${x+4} ${y+4}h1v1h-1z`;}));return `<svg class="hosted-qr" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="Pairing QR code"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;};
async function pairHere(acct:string):Promise<void>{
 let session:HostedSession;
 try{session=await pairAsNewDevice({transport,store,acct,show:(d:PairingDisplay)=>{
  const shown=$('#hosted-pair-check');if(shown&&d.check){shown.textContent=d.check;return;}
  sheet('Add this device',`<div class="hosted-qr-box" title="Scan with a signed-in phone">${qrSvg(pairingLink(location.origin+location.pathname,d,deviceName()))}</div>
   <p class="hosted-check-label">Check number</p><div class="hosted-check" id="hosted-pair-check" aria-label="Check number" aria-live="polite">${esc(d.check??'…')}</div>
   <p class="hosted-wait hosted-center" role="status">${I.sync}<span>Waiting for approval…</span></p>
   <details class="hosted-noscan"><summary>Can’t scan</summary><div class="hosted-noscan-body"><div class="hosted-code" aria-label="Pairing code" title="Account › Add › Device, on a signed-in device">${esc(d.code)}</div></div></details>`);
 }});}
 catch(e){if(!keptKeys(e))throw e;await forgetKeys(e);return;}
 busy('Add this device','Syncing…');await attach(session,()=>{
  if(unlinkedDevices(local.workspace).length&&!local.workspace.deviceNames?.some(d=>d.id===session.device.id)){askIsThis=true;void openPanel('This device is paired and unlocked.').catch(problem);return;}
  closeSheet();message('This device is paired and unlocked.');});
}
async function approve():Promise<void>{
 const current=link!;
 sheet('Add device',`<label class="hosted-field">Code on the new device<input id="hosted-code" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="hosted-code-error"></label><p id="hosted-code-error" class="hosted-field-error" role="alert"></p><div class="hosted-actions"><button id="hosted-find" type="button" class="primary">Continue</button></div>`);
 const input=$<HTMLInputElement>('#hosted-code')!,refusal=$<HTMLElement>('#hosted-code-error')!,find=$<HTMLButtonElement>('#hosted-find')!;input.focus();
 input.addEventListener('keydown',e=>{if(e.key==='Enter')find.click();});
 input.addEventListener('input',()=>{input.removeAttribute('aria-invalid');refusal.textContent='';});
 for(;;){
  await choose(['hosted-find']);find.disabled=true;find.textContent='Waiting for the new device…';
  try{
   await approvePairing(current.session,transport,{code:input.value},{label:'New device',confirmCheck:async check=>{
    sheet('Check number',`<p class="hosted-lead">${I.shield}<span>Does the new device show this number?</span></p><div class="hosted-check">${esc(check)}</div><div class="hosted-actions"><button id="hosted-mismatch" type="button">No</button><button id="hosted-match" type="button" class="primary">Yes, it matches</button></div>`);
    return await choose(['hosted-match','hosted-mismatch'])==='hosted-match';
   }});
   break;
  }catch(e){
   if(!input.isConnected||!short(e))throw e;
   find.disabled=false;find.textContent='Continue';
   refusal.innerHTML=`${I.alert}<span>${esc(short(e)!)}</span>`;input.setAttribute('aria-invalid','true');input.classList.remove('hosted-shake');void input.offsetWidth;input.classList.add('hosted-shake');input.select();
  }
 }
 await openPanel('Device added');
}
async function approveLink(p:PairingLink):Promise<void>{
 const current=link!,name=p.name||'New device';
 busy(`Add ${name}?`,'Checking…');
 await approvePairing(current.session,transport,{qr:p.qr},{label:name,confirmCheck:async check=>{
  sheet(`Add ${name}?`,`<div class="hosted-hero">${/iPhone|Android/.test(name)?I.phone:I.laptop}</div><p class="hosted-lead">${I.shield}<span>Does the new device show this number?</span></p><div class="hosted-check">${esc(check)}</div><p class="hosted-fine" id="hosted-pair-warning">${I.info}<span><strong>Only a device in front of you.</strong> It will open all your tasks.</span></p><div class="hosted-actions"><button id="hosted-mismatch" type="button">No</button><button id="hosted-match" type="button" class="primary">Yes, it matches</button></div>`);
  if(await choose(['hosted-match','hosted-mismatch'])==='hosted-mismatch')return false;
  busy('Add device','Adding…');return true;
 }});
 await openPanel(`${name} added`);
}
let pairLink=readPairingLink(location.hash);
const clearHash=()=>history.replaceState(history.state,'',location.pathname+location.search);
if(pairLink)clearHash();
addEventListener('hashchange',()=>{const p=readPairingLink(location.hash);if(!p)return;clearHash();pairLink=p;offerPairLink();});
function offerPairLink():void{
 const p=pairLink;if(!p||!link)return;
 pairLink=null;void approveLink(p).catch(e=>{if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(dialog)problem(e);else error(e);});
}
type Waiting={buy:Exclude<Buy,'gift'>}|{redeem:string}|{broken:string};
const WAITING='taskandeye-purchase';
function waiting():Waiting|null{try{return JSON.parse(sessionStorage.getItem(WAITING)??'null') as Waiting|null;}catch{return null;}}
function noteLink():boolean{
 const buy=readBuyLink(location.hash),code=readRedeemLink(location.hash),broken=brokenRedeemLink(location.hash);
 if(!buy&&!code&&broken===null)return false;
 if(buy==='gift'){location.replace(PRESENT_PAGE);return false;}
 clearHash();sessionStorage.setItem(WAITING,JSON.stringify(buy?{buy}:code?{redeem:code}:{broken}));return true;
}
noteLink();
addEventListener('hashchange',()=>{if(noteLink())offerWaiting();});
function offerWaiting():void{
 const w=waiting();if(!w)return;
 if(!link&&(resumeWaiting||dialog?.open))return;
 if('broken' in w){
  sessionStorage.removeItem(WAITING);
  if(link){askGiftCode(w.broken);problem(new HostedFlowError('sign_in_failed',GIFT_LINK_BROKEN));}
  else sheet('Gift code',`<p class="hosted-lead" id="hosted-buy-problem">${I.info}<span>${esc(GIFT_LINK_BROKEN)} ${contactUs()}</span></p>`);
  return;
 }
 if(!link){void welcomeTo(w).catch(error);return;}
 sessionStorage.removeItem(WAITING);
 void('buy' in w?buy(w.buy):redeem(w.redeem)).catch(e=>{if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(dialog?.open)problem(e);else error(e);});
}

async function welcomeTo(w:Exclude<Waiting,{broken:string}>):Promise<void>{
 const year='buy' in w&&w.buy==='year',ended=year?(await transport.checkout().catch(()=>null))?.offer_ended_at:null,saved=await store.load().catch(()=>null);
 const state='redeem' in w?await transport.giftState(w.redeem).then(g=>g.state,()=>null):null,gift=state===null?undefined:GIFT_STATES[state];
 if(link||dialog?.open)return;
 if(gift){sessionStorage.removeItem(WAITING);sheet('Gift code',`<p class="hosted-lead" id="hosted-buy-problem">${I.info}<span>${esc(gift)} ${contactUs()}</span></p>`);return;}
 if(ended){sessionStorage.removeItem(WAITING);buyProblem({problem:offerOver(false),contact:true,instead:['yearly','monthly']});return;}
 giftSure='redeem' in w&&state==='ready';showWelcome(!!saved);
}

let agents:AgentHost|null=null,agentsOf:Link|null=null,agentsWanted=true,agentsRetry=30_000;
const rounds=new AgentRounds();
let agentsRead:AgentHost|null=null;
let moved:Set<string>|null=null;
function agentsMoved(gids:Iterable<string>|null):void{if(gids===null)moved=null;else if(moved)for(const g of gids)moved.add(g);}
const trace=(what:string,data:Record<string,unknown>={})=>{if(scrollLogOn())console.info(`Task&I agents: ${what}`,JSON.stringify(data));};
let fullReadAt=0;
function readAgents(shown=false):void{
 if(!shown&&Date.now()-fullReadAt<15000)return;
 takePosts();agentsMoved(null);wantAgentRound();
}
let beat:ReturnType<typeof setInterval>|undefined,pongWait:ReturnType<typeof setTimeout>|undefined,answersPing=false,fallbackAt=Date.now();
function heartbeat():void{
 clearInterval(beat);clearTimeout(pongWait);
 beat=link&&document.visibilityState==='visible'?setInterval(ping,60_000):undefined;
}
function ping():void{
 const current=link,socket=current?.socket;
 if(!current||!socket||socket.readyState!==WebSocket.OPEN)return;
 const sent=Date.now();
 socket.send('ping');
 clearTimeout(pongWait);
 pongWait=setTimeout(()=>{
  if(link!==current||current.socket!==socket||heardAt>=sent||document.visibilityState!=='visible')return;
  if(answersPing)trace('no pong: socket dead, reopened',{silent:sent-heardAt});
  else if(sent-fallbackAt>=900_000){fallbackAt=sent;trace('no pong ever: the service has no heartbeat, so the socket is reopened at most every 15 minutes');}
  else return;
  listen(current);takePosts();agentsMoved(null);wantAgentRound();
 },10_000);
}
let pongs:(()=>void)[]=[];
function answers(current:Link):Promise<boolean>{
 const socket=current.socket;if(socket?.readyState!==WebSocket.OPEN)return Promise.resolve(false);
 return new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),500);pongs.push(()=>{clearTimeout(timer);resolve(current.socket===socket);});socket.send('ping');});
}
async function checkNow():Promise<boolean>{
 const began=Date.now(),until=async(done:()=>boolean)=>{while(!done()&&Date.now()-began<10_000)await new Promise(r=>setTimeout(r,50));},rest=()=>until(()=>!syncing&&!pulling&&!syncBusy);
 await until(()=>!!link||!resuming);const current=link;if(!current)return false;
 await rest();if(freshness.fresh())return true;
 const asked=Date.now(),answered=await answers(current);await rest();
 if(freshness.fresh())return true;
 if(link!==current)return false;
 const behind=current.head.version>local.syncVersion;
 if(answered&&!behind){freshness.pulled(asked);return true;}
 if(behind||local.dirty||local.outgoing)await syncNow();else await pullIfChanged('press');
 await rest();return freshness.fresh();
}
function startAgents(current:Link):void{
 takePosts();clearTimeout(restTimer);restTimer=undefined;restAt=-Infinity;moved=null;
 const host=agents=new AgentHost({stale:staleBuild,behind:()=>current.head.version>local.syncVersion,ws:current.ws,transport,...current.signers,keyring:()=>current.keyring,workspace:()=>local.workspace,version:()=>local.syncVersion,devices:()=>[...choosableDevices(local.workspace),...unlinkedDevices(local.workspace).map(({id,name})=>({id,name,unlinked:true as const}))],knownDevices:()=>{const d=ownDevices();return d?new Set([...d.devices.map(x=>x.id),...(local.workspace.unlinkedDevices??[]).filter(x=>!x.removed).map(x=>x.id)]):undefined;},goneDevices:()=>ownDevices()?.gone,rereadDevices,olderChanged:redrawDevices});
 agentsOf=current;
 setOwnerCall(async input=>{try{const result=await host.owner(input);if(input?.action==='reply'||input?.action==='thread-done')showReplies(current.scope,local.workspace.id,host.replies() as Reply[],current.session.u.acct,host.threads(),agentsRead!==host);if(!rounds.busy)soonAgentRound();return result;}catch(e){if(e instanceof ExchangeError)throw Object.assign(Error(e.code==='ask_answered'?'This question was already answered.':'The agent request could not be saved. Your text is kept.'),{code:e.code});throw e;}});
 setCaughtUp((since=-Infinity)=>!syncing&&caughtUp(current.head,local.syncVersion)&&Date.now()-since>=SETTLE_MS);
 void agentGrants(current.session,current.keyring).then(g=>{if(agents===host){host.setGrants(g);wantAgentRound();void forgetGone(g).catch(()=>{});void readdressGone(g).catch(()=>{});}}).catch(()=>{});
 setConnections(()=>agents===host?host.grants.filter(g=>!keepsTime(g)):[],c=>host.active((c as AgentGrant).gid));
 setTimeConnections(()=>agents===host&&host.granted?host.grants.filter(keepsTime).map(({gid,created})=>({gid,created})).sort((a,b)=>a.created<b.created?-1:1):undefined);
 host.modelsChanged=()=>{if(agents===host){refreshModels();backgroundRender();}};
 void host.heardModels([...modelRows.values()]);
 setModels(()=>agents===host?host.models:new Map(),(gid,allowed)=>host.allowModel(gid,allowed));
 contactsFailed=false;
 setContacts(gid=>{
  if(agents!==host||contactsFailed)return undefined;
  const c=host.contactOf(gid);
  const stale=c===undefined||c.listening&&Date.now()-c.read>120_000;
  if((stale||seenTimer===undefined)&&!watching){drawStale||=stale;if(!drawQueued){drawQueued=true;setTimeout(()=>{const drawn=drawStale;drawQueued=drawStale=false;watchSeen(host,false,drawn);},0);}}
  return stale?undefined:c;
 });
 clearTimeout(seenTimer);seenTimer=undefined;seenWasNeeded=false;seenReadAt=0;
 watchSeen(host);
}
let seenTimer:ReturnType<typeof setTimeout>|undefined,seenWasNeeded=false,seenReadAt=0;
const seenOnScreen=()=>[...document.querySelectorAll<HTMLElement>('.to-health,.to-warning,.hosted-agent-health')].some(e=>e.checkVisibility?.()??true);
const YOUNG_WAIT=10*60_000;
let watching=false,drawQueued=false,drawStale=false;
function seenAsked():{waiting:boolean;shown:boolean}{
 watching=true;
 try{return sharing(()=>{const now=Date.now();return{waiting:awaitingItems(now).some(i=>now-i.createdAt<YOUNG_WAIT),shown:seenOnScreen()};});}
 finally{watching=false;}
}
function watchSeen(host:AgentHost,shown=false,drawn=false):void{
 clearTimeout(seenTimer);seenTimer=undefined;
 if(agents!==host||!host.grants.length||document.visibilityState!=='visible')return;
 const {waiting,shown:onScreen}=seenAsked(),needed=waiting||onScreen,began=needed&&!seenWasNeeded;
 seenWasNeeded=needed;
 if(waiting){const timer=seenTimer=setTimeout(()=>void whenQuiet().then(()=>{if(seenTimer===timer)watchSeen(host);}),5000);}
 if(!needed&&!shown)return;
 const due=began||shown||drawn?5000:waiting?45_000:Infinity;
 if(Date.now()-seenReadAt<due)return;
 seenReadAt=Date.now();void readContacts(host);
}
let contactsFailed=false;
function readContacts(host:AgentHost):Promise<void>{return host.readSeen().then(changed=>{const was=contactsFailed;contactsFailed=false;if((changed||was)&&agents===host)backgroundRender();},()=>{if(agents===host&&!contactsFailed){contactsFailed=true;backgroundRender();}});}
async function agentRound():Promise<void>{
 const host=agents,current=link;
 if(!host||!current||agentsOf!==current||!host.grants.length||local.syncScope!==current.scope||syncing)return;
 if(await reloadWhenIdle().catch(()=>false))return;
 const stuckFor=rounds.age(),began=rounds.begin();
 if(!began)return;
 const {round,abandoned}=began,live=()=>rounds.current(round),start=Date.now();
 if(abandoned!==null){moved=null;trace('round given up',{round:abandoned,busy:stuckFor});}
 agentsWanted=false;agentsUrgent=false;agentsHeard=false;
 const reading=moved;moved=new Set();
 if(!reading)fullReadAt=start;
 trace('round start',{round,read:reading?reading.size:'all',heard:start-heardAt});
 let ok=false;
 try{
  const was=host.failureKey(),{applied}=await host.sync(reading??undefined,{paced:true,later:waitingPosts});posts(applied);if(!live())return;
  void publishRest(host);
  if(host.failureKey()!==was)backgroundRender();
  if(host.failing){moved=null;agentsRetrying??=setTimeout(()=>{agentsRetrying=undefined;wantAgentRound();},agentsRetry);agentsRetry=Math.min(agentsRetry*2,300_000);}
 if(!reading||leasesOf!==host){await host.readLeases();if(!live())return;leasesOf=host;}
  if(host.catchingUp){clearTimeout(agentsHeld);agentsHeld=setTimeout(()=>{agentsHeld=undefined;wantAgentRound();},10_000);void pullIfChanged('forced');}
  else if(host.holding)agentsHeld??=setTimeout(()=>{agentsHeld=undefined;wantAgentRound();},60_000);
  if(agents!==host||local.syncScope!==current.scope)return;
  if(host.renamed())backgroundRender();
  await keepPosts(current,host,live);if(!live())return;
  if(await pullAgentExchange(current.scope,local.workspace.id,live)){
   moved=null;
   if(caughtUp(current.head,local.syncVersion)&&!local.dirty&&!local.outgoing)agentsHeld??=setTimeout(()=>{agentsHeld=undefined;wantAgentRound();},SETTLE_MS);
  }
  if(!live())return;
  await keepPosts(current,host,live);if(!live())return;
  await addressLegacyMessages(current,host,live);if(!live())return;
  showReplies(current.scope,local.workspace.id,host.replies() as Reply[],current.session.u.acct,host.threads());agentsRead=host;
  await watchAgentTickets();
  if(!host.failing)agentsRetry=30_000;
  ok=true;void wakeRound();
 }catch{
  if(!live())return;
  moved=null;
  agentsRetrying??=setTimeout(()=>{agentsRetrying=undefined;wantAgentRound();},agentsRetry);agentsRetry=Math.min(agentsRetry*2,300_000);
 }finally{rounds.end(round);trace('round end',{round,ok,ms:Date.now()-start,current:live()});}
 if(live()&&agentsWanted)void agentRound();else if(heardPosts.size)void lookAtPosts();
}
async function keepPosts(current:Link,host:AgentHost,live:()=>boolean):Promise<void>{
 const w=local.workspace.id,view=workspaceView,owner=current.session.u.acct;
 let posts=host.replies() as Reply[],marks=host.threads();
 const next=withAgentPosts(local.workspace,posts,owner,marks);
 if(next&&JSON.stringify(next.threadsDone)!==JSON.stringify(local.workspace.threadsDone)){await host.sync(undefined,{paced:true});posts=host.replies() as Reply[];marks=host.threads();}
 if(!withAgentPosts(local.workspace,posts,owner,marks))return;
 await whenQuiet();
 await commit(c=>{
  if(!live()||c.workspace.id!==w)return null;
  const next=withAgentPosts(c.workspace,posts,owner,marks);
  return next?{...c,workspace:next,dirty:true}:null;
 },true,{view});
}
async function addressLegacyMessages(current:Link,host:AgentHost,live:()=>boolean):Promise<void>{
 const w=local.workspace,view=workspaceView;
 const run=legacyRecipientsRun(w,current.scope,host.grants.some(g=>g.personas.includes('claude'))||workedWithClaude(w),localStorage);
 if(!run)return;
 if(run.next)await commit(c=>{
  if(!live()||c.workspace.id!==w.id)return null;
  const next=withLegacyRecipients(c.workspace,'agent:claude');
  return next?{...c,workspace:validate(next),dirty:true}:null;
 },true,{view});
 if(live())run.mark();
}
let agentsSoon:ReturnType<typeof setTimeout>|undefined,agentsRetrying:ReturnType<typeof setTimeout>|undefined,agentsHeld:ReturnType<typeof setTimeout>|undefined;
function wantAgentRound():void{agentsWanted=true;void agentRound();}
let agentsHeard=false;
let leasesReading=false,leasesAgain=false,leasesOf:AgentHost|null=null;
async function readLeaseRings():Promise<void>{
 if(leasesReading){leasesAgain=true;return;}
 const host=agents,current=link;
 if(!host||!current||agentsOf!==current||!host.grants.length||local.syncScope!==current.scope)return;
 leasesReading=true;
 try{
  do{
   leasesAgain=false;
   const leases=await host.readLeases();
   if(agents!==host||link!==current)return;
   leasesOf=host;
   if(!showLeases(current.scope,local.workspace.id,leases,host.lapsed))wantAgentRound();
  }while(leasesAgain);
 }catch{wantAgentRound();}finally{leasesReading=false;}
}
let agentsUrgent=false,agentsDue=0,agentMail:{workspace:string;keys:Set<string>;seen:Set<string>}|null=null;
function soonAgentRound():void{
 const wait=agentsUrgent?200:4000,due=Date.now()+wait;
 if(agentsSoon!==undefined){if(due>=agentsDue)return;clearTimeout(agentsSoon);}
 agentsDue=due;agentsSoon=setTimeout(()=>{agentsSoon=undefined;wantAgentRound();},wait);
}
function noticeAgentMail():void{
 const w=local.workspace,keys=new Set<string>(),seen=new Set(w.tasks.map(t=>t.id));
 const to=new Map<string,[MessageRecipient,string]>();
 for(const m of w.messages??[])if(m.withdrawnAt===undefined){seen.add(m.id);if(recipientOf(m.to)===null||agentOf(m.author)!==null)continue;keys.add('m:'+m.id);to.set('m:'+m.id,[m.to!,m.taskId]);}
 for(const t of w.tasks)if(agentOf(taskAssignee(t))!==null){const k='t:'+t.id+':'+taskAssignee(t);keys.add(k);to.set(k,[taskAssignee(t) as MessageRecipient,t.id]);}
 const before=agentMail?.workspace===w.id?agentMail:null;
 agentMail={workspace:w.id,keys,seen};
 const mail=before&&agents?.grants.length?[...keys].filter(k=>!before.keys.has(k)):[];
 const gone=!!before&&!!agents?.grants.length&&[...before.seen].some(id=>!seen.has(id));
 if(gone)for(const g of agents!.grants)agents!.address(g.gid,3);
 for(const k of mail){
  const [r,task]=to.get(k)!,{persona,gid}=recipientOf(r)??{persona:agentOf(r)!,gid:undefined},one=gid??connectionFor(w,agents!.grants,persona,task)?.gid;
  for(const g of agents!.grants)if(one===undefined?g.personas.includes(persona):g.gid===one)agents!.address(g.gid,3);
 }
 if(mail.length||gone){agentsUrgent=true;soonAgentRound();}
}
initAgentSheets({transport,link:()=>link,host:()=>agents,round:agentRound,I,message,sheet,choose,busy,problem,sure,openPanel,wakes:()=>billing?.wake===true});
setCanWake(()=>billing?.wake===true);
initWake({host:()=>agentsOf===link?agents:null,on:()=>billing?.wake===true,send:call=>transport.wake(call),contacts:readContacts,publish:wantAgentRound});

const row=(icon:string,title:string,note:string,actions='',attrs='',warn=false)=>`<li${attrs}>${icon}<span><strong>${esc(title)}</strong>${note?`<small${warn?' class="hosted-warn"':''}>${esc(note)}</small>`:''}</span>${actions?`<span class="hosted-row-actions">${actions}</span>`:''}</li>`;
const confirmBar=(question:string,yes:string,tone:'danger'|'accent'='danger')=>`<strong class="hosted-ask">${esc(question)}</strong><span class="hosted-row-actions"><button type="button" class="hosted-quiet" id="hosted-confirm-no">Cancel</button><button type="button" class="hosted-verb" data-tone="${tone}" id="hosted-confirm">${esc(yes)}</button></span>`;
function sure(at:HTMLElement,question:string,yes:string,tone:'danger'|'accent'='danger',lasting=false):Promise<boolean>{
 const li=at.closest('li')!;
 li.className='hosted-confirming';li.innerHTML=confirmBar(question,yes,tone);
 li.querySelector<HTMLButtonElement>(lasting?'#hosted-confirm-no':'#hosted-confirm')!.focus();
 return new Promise(resolve=>{
  li.querySelector<HTMLButtonElement>('#hosted-confirm')!.onclick=()=>resolve(true);
  li.querySelector<HTMLButtonElement>('#hosted-confirm-no')!.onclick=()=>{resolve(false);void openPanel().catch(problem);};
 });
}
const shownName=(e:VerifiedEntry)=>ownName(local.workspace,e.entry.id)??e.label?.name??'Device';
const deviceIcon=(e:VerifiedEntry)=>/iPhone|Android/.test(e.label?.name??'')?I.phone:I.laptop;
const renamed=(e:VerifiedEntry)=>!!local.workspace.deviceNames?.some(d=>d.id===e.entry.id);
function entryRow(e:VerifiedEntry,current:Link,same=false):string{
 const own=e.entry.id===current.session.device.id,name=shownName(e);
 return row(deviceIcon(e),name,(own?'This device':'Added '+new Date(e.entry.created).toLocaleDateString())+(same?' · same name':''),
  `<button type="button" class="hosted-icon-button" data-rename="${esc(e.entry.id)}" aria-label="Rename ${esc(name)}" title="Rename">${I.edit}</button>${own?'':`<button type="button" class="hosted-icon-button hosted-danger" data-revoke="${esc(e.entry.id)}" aria-label="Remove ${esc(name)}" title="Remove">${I.trash}</button>`}`);
}
function deviceRows(devices:VerifiedEntry[],current:Link):string{
 const groups=new Map<string,VerifiedEntry[]>();
 for(const e of devices){const key=e.entry.id===current.session.device.id||renamed(e)?e.entry.id:'label:'+(e.label?.name??'Device');groups.set(key,[...groups.get(key)??[],e]);}
 const names=[...groups.values()].filter(g=>g.length===1).map(g=>shownName(g[0])),same=(e:VerifiedEntry)=>names.filter(n=>n===shownName(e)).length>1;
 const self=devices.find(e=>e.entry.id===current.session.device.id),stands=self&&!renamed(self)?self:undefined;
 return [...groups.values()].map(g=>{
  if(g.length===1)return entryRow(g[0],current,same(g[0]));
  const name=shownName(g[0]),newest=g.reduce((a,b)=>b.entry.created>a.entry.created?b:a),days=[...new Set(g.map(e=>e.entry.created).sort().map(c=>new Date(c).toLocaleDateString()))];
  const left=stands&&stands.label?.name===newest.label?.name&&newest.entry.created<stands.entry.created;
  return row(deviceIcon(g[0]),name,`${g.length} sign-ins · ${days.length>1?`${days[0]} – ${days.at(-1)}`:days[0]}`,
   `${left?'':`<button type="button" class="hosted-icon-button" data-rename="${esc(newest.entry.id)}" aria-label="Rename the newest ${esc(name)}" title="Rename the newest">${I.edit}</button>`}<button type="button" class="hosted-icon-button hosted-danger" data-revoke-group="${esc(g.map(e=>e.entry.id).join(' '))}" aria-label="Remove all ${g.length} ${esc(name)}" title="Remove all">${I.trash}</button>`);
 }).join('')+unlinkedDevices(local.workspace).map(({id,name})=>`<li class="hosted-unlinked">${I.laptop}<span><strong>${esc(name)}</strong><small>Not linked yet</small><button type="button" class="hosted-quiet hosted-link" data-link="${esc(id)}">This device is ${esc(name)}</button></span><span class="hosted-row-actions"><button type="button" class="hosted-icon-button" data-rename="${esc(id)}" aria-label="Rename ${esc(name)}" title="Rename">${I.edit}</button><button type="button" class="hosted-icon-button hosted-danger" data-remove-unlinked="${esc(id)}" aria-label="Remove ${esc(name)}" title="Remove">${I.trash}</button></span></li>`).join('');
}
async function linkHere(at:HTMLElement,id:string,asked=false):Promise<void>{
 const w=local.workspace,here=link!.session.device.id;
 if(!asked&&!await sure(at,linkQuestion(ownName(w,here)!,ownName(w,id)!),'Yes','accent',true))return;
 await changeDeviceNames(x=>linkUnlinkedDevice(x,id,here,Date.now()));await openPanel();
}
function isThis(nudge:HTMLElement):void{
 nudge.innerHTML=`${unlinkedDevices(local.workspace).map(({id,name})=>`<span class="hosted-is-this"><span>Is this <strong>${esc(name)}</strong>?</span><button type="button" class="hosted-verb" data-tone="accent" data-link="${esc(id)}">Yes</button></span>`).join('')}<button type="button" class="hosted-quiet" id="hosted-name-other">No, name it something else</button>`;
 nudge.querySelectorAll<HTMLButtonElement>('[data-link]').forEach(b=>b.onclick=()=>void linkHere(b,b.dataset.link!,true).catch(problem));
 nudge.querySelector<HTMLButtonElement>('#hosted-name-other')!.onclick=()=>{nudge.remove();$<HTMLButtonElement>(`[data-rename="${link!.session.device.id}"]`)?.click();};
 nudge.querySelector<HTMLButtonElement>('#hosted-name-other')!.focus();
}

function planSection():string{
 const words=planWords(billing),copy=copyNotice(billing);
 if(!words)return'';
 if(canSubscribe(billing))return`<section class="hosted-alert" data-level="warning">${I.cloud}<span><strong>${esc(words)}</strong>${copy?`<small id="hosted-copy-notice">${esc(copy.words)}</small>`:''}</span><button id="hosted-subscribe" type="button" class="primary">Subscribe</button></section>`;
 if(billing?.configured&&billing.state==='past_due')return`<section class="hosted-alert" data-level="warning">${I.alert}<span><strong>${withLinks(words)}</strong></span>${supportChat()?'<button type="button" data-support-chat>Ask support</button>':''}</section>`;
 return`<p class="hosted-plan">${I.cloud}<span>${withLinks(words)}</span></p>${subscribes(billing)&&billing?.configured&&billing.state==='paid'?`<p class="hosted-fine hosted-manage"><span>${withLinks(billing.renews_at?MANAGE:RECEIPTS)}</span></p>`:''}${billing?.configured&&billing.can_switch?'<div class="hosted-actions hosted-manage"><button id="hosted-switch" type="button">Switch to yearly…</button></div>':''}`;
}
function payNotice():void{
 if(payNoticed||waiting())return;payNoticed=true;
 message(copyNotice(billing)?.words??PAYMENT_NOTICE,{sticky:true,actions:subscribeButton()});payNoticeAt=noticeVersion;
}
function subscribeButton():HTMLButtonElement{
 const b=document.createElement('button');b.type='button';b.id='hosted-pay';b.textContent='Subscribe';b.onclick=()=>void subscribe().catch(error);return b;
}
function endPayNotice():void{if(payNoticed&&noticeVersion===payNoticeAt)message('');payNoticed=false;}
const accountOf=(scope:string):string=>(JSON.parse(scope) as string[])[1]!;
const supportHost=():SupportHost|null=>{
 const own=local.syncBound&&local.syncScope?accountOf(local.syncScope):null,account=link?.session.u.acct??own;
 return account?{account,sheet,token:link&&offersSupportChat(billing)?()=>transport.supportToken():null,mine:()=>!!local.syncBound&&!!local.syncScope&&accountOf(local.syncScope)===account,icons:I}:null;
};
const supportChat=():(()=>void)|null=>supportHost()?.token&&!aiHidden()?()=>{dialog?.close();void import('./help-bot').then(m=>m.openHelp('',undefined,true)).catch(problem);}:null;
const helpPlan=():HelpSupport|null=>{
 const host=supportHost();if(!host||!offersHelp(billing))return null;
 return{send:host.token&&!aiHidden()?(conversation,o)=>sendToSupport(conversation,o,host.token!,localStorage):null,mine:host.mine,open:host.token&&!aiHidden()?(conversation,closed)=>void openKeptChat(supportHost,conversation,closed):null};
};
const keepChat=():void=>{const host=supportHost();if(host?.token)void bringSupportChat(host);};
const pastChats=():(()=>void)|null=>{const host=supportHost();return host&&!aiHidden()&&hasSupportChats(host)?()=>showPastChats(supportHost,supportChat):null;};
const contactUs=()=>`<a href="${esc(CONTACT_URL)}" target="_blank" rel="noopener">Contact us</a>${supportChat()?' or <button type="button" class="hosted-inline" data-support-chat>ask support</button>':''}`;
const withLinks=(words:string)=>esc(words).replace(/paddle\.net/g,'<a href="https://paddle.net" target="_blank" rel="noopener">paddle.net</a>');
const buyTerms=(pounds=true)=>`${pounds&&abroad(Intl.DateTimeFormat().resolvedOptions().timeZone)?`<p class="hosted-fine">${esc(OWN_PRICE)}</p>`:''}<p class="hosted-fine" id="hosted-buy-terms"><span>${esc(START_NOTICE)} <a href="${TERMS_URL}" target="_blank" rel="noopener">Terms</a> · <a href="${REFUNDS_URL}">Refunds</a></span></p>`;
function buyProblem(said:{problem:string;contact:boolean;instead?:Buy[];change?:true}):void{
 sheet('Task&I Plus',`<p class="hosted-lead" id="hosted-buy-problem">${I.info}<span>${withLinks(said.problem)}${said.contact?` ${contactUs()}`:''}</span></p>${said.instead?.length?`<div class="hosted-actions hosted-stack">${said.instead.map((c,i)=>`<button type="button" data-buy-instead="${c}"${i?'':' class="primary"'}>${esc(INSTEAD_LABELS[c])}</button>`).join('')}</div>${buyTerms()}`:''}${said.change?'<div class="hosted-actions"><button id="hosted-switch" type="button" class="primary">Switch to yearly…</button></div>':''}`);
 bindSwitch();
 dialog?.querySelectorAll<HTMLButtonElement>('[data-buy-instead]').forEach(b=>b.onclick=()=>{
  const choice=b.dataset.buyInstead as Buy;
  if(link||choice==='gift'){void buy(choice).catch(problem);return;}
  sessionStorage.setItem(WAITING,JSON.stringify({buy:choice}));void store.load().catch(()=>null).then(saved=>showWelcome(!!saved));
 });
}
function bindSwitch():void{const b=$<HTMLButtonElement>('#hosted-switch');if(b)b.onclick=()=>void switchYearly().catch(problem);}
async function switchYearly(again?:unknown):Promise<void>{
 busy('Switch to yearly','Asking Paddle for the price…');
 let s;
 try{s=await transport.switchPreview();}catch(e){sheet('Switch to yearly',`<p class="hosted-lead" id="hosted-switch-words">${I.alert}<span>${withLinks(said(again??e).message)} ${contactUs()}</span></p>`);return;}
 sheet('Switch to yearly',`<p class="hosted-lead" id="hosted-switch-words">${I.info}<span>${esc(switchWords(s))}</span></p><div class="hosted-actions hosted-stack"><button id="hosted-switch-pay" type="button" class="primary">Switch and pay ${esc(money(s.amount,s.currency))}</button></div>${buyTerms(false)}`);
 if(again)problem(again);
 $<HTMLButtonElement>('#hosted-switch-pay')!.onclick=()=>{
  busy('Switch to yearly','Paying…');
  void transport.switchToYearly({amount:s.amount,currency:s.currency}).then(async()=>{billing=await transport.billing().catch(()=>billing);await openPanel(undefined,SWITCHED,I.check);},
   switchYearly).catch(problem);
 };
}
function alreadyPaid(current:Link,again:()=>Promise<void>):boolean{
 const p=paidHere(current);
 if(!p||paidArrived(billing,p))return false;
 sheet('Task&I Plus',`<p class="hosted-lead" id="hosted-paid-already">${I.clock}<span>${esc(PAID_ALREADY)} ${contactUs()}</span></p><div class="hosted-actions"><button id="hosted-pay-again" type="button" class="hosted-quiet">Pay again anyway</button></div>`);
 $<HTMLButtonElement>('#hosted-pay-again')!.onclick=()=>{localStorage.removeItem(PAID);void again().catch(problem);};
 return true;
}
async function subscribe():Promise<void>{
 const current=link;
 if(!current)return;
 billing=await transport.billing();
 if(alreadyPaid(current,subscribe))return;
 const options=choices(billing),view=billing;
 if(!options.length||!view.configured){if(view.entitled){endPayNotice();syncRetry=2000;syncAfter=0;void syncNow();}await buy('monthly');return;}
 sheet('Task&I Plus',`<div class="hosted-tiles">${options.map(c=>`<button id="hosted-buy-${c}" type="button" class="hosted-tile" data-offer="${c==='offer'}"><span>${esc(c==='offer'?OFFER_NAME:c==='monthly'?'Monthly':'Yearly')}</span><span>${esc(CHOICE_LABELS[c])}</span></button>`).join('')}</div>${view.offer_ends_at?`<p class="hosted-fine">${esc(OFFER_NAME)} for ${PRICES.offer} is on sale until ${esc(new Date(view.offer_ends_at).toLocaleDateString('en-GB',{day:'numeric',month:'short'}))}.</p>`:''}${buyTerms()}`);
 options.forEach(c=>$<HTMLButtonElement>(`#hosted-buy-${c}`)!.addEventListener('click',()=>{closeSheet();void checkout(current,view,view.prices[c]!,subscribe);}));
}
async function checkout(current:Link,view:BillingView&{configured:true},price:string,again:()=>Promise<void>):Promise<void>{
 const account=current.session.u.acct;
 await openCheckout(view,price,{account_id:account},{
  paid:transaction=>void paid(current,{account,transaction,at:Date.now(),until:view.paid_until,had:giftsBought(view)}).catch(error),
  closed:()=>notPaid(again),failed:()=>notOpened(again),
 }).catch(()=>notOpened(again));
}
function notPaid(again:()=>Promise<void>):void{
 const retry=document.createElement('button');
 retry.type='button';retry.id='hosted-buy-again';retry.textContent='Try again';retry.onclick=()=>{message('');void again().catch(error);};
 message(NOT_PAID,{sticky:true,actions:retry});
}
function notOpened(again:()=>Promise<void>):void{
 void closeCheckout().catch(()=>{});
 sheet('Task&I Plus',`<p class="hosted-lead" id="hosted-not-opened">${I.alert}<span>${esc(NOT_OPENED)} ${contactUs()}</span></p><div class="hosted-actions"><button id="hosted-buy-again" type="button" class="primary">Try again</button></div>`);
 $<HTMLButtonElement>('#hosted-buy-again')!.onclick=()=>{closeSheet();void again().catch(error);};
}
function tell(id:string,glyph:string,words:string,contact=false,then?:()=>void):void{
 sheet('Task&I Plus',`<p class="hosted-lead" id="${id}" role="status">${glyph}<span>${withLinks(words)}${contact?` ${contactUs()}`:''}</span></p><div class="hosted-actions"><button id="hosted-told" type="button" class="primary">OK</button></div>`);
 $<HTMLButtonElement>('#hosted-told')!.onclick=closeSheet;
 onClose=then??null;
}
async function buy(choice:Buy):Promise<void>{
 if(choice==='gift'){location.href=PRESENT_PAGE;return;}
 const current=link;
 if(!current)return;
 billing=await transport.billing();
 if(alreadyPaid(current,()=>buy(choice)))return;
 const p=purchase(billing,choice),view=billing;
 if('problem' in p||!view.configured){buyProblem('problem' in p?p:{problem:'Buying Plus isn’t open yet.',contact:true});return;}
 closeSheet();payNoticed=true;
 await checkout(current,view,p.price,()=>buy(choice));
}
function creditRow():string{
 const c=billing?.ai_credit;if(!c||aiHidden())return'';
 return row(I.chat,'Assistant credit',`${pounds(c.balance)} left`,c.packs.length?`<button id="hosted-add-credit" type="button" class="hosted-icon-button" aria-label="Add credit" title="Add credit">${I.plus}</button>`:'',' data-find="assistant ai credit balance buy money pay"');
}
function creditSheet(glyph:string,words:string,more=''):void{sheet('Assistant credit',`<p class="hosted-lead" id="hosted-credit" role="status">${glyph}<span>${esc(words)}</span></p>${more}`);}
async function addCredit():Promise<void>{
 const current=link;if(!current)return;
 billing=await transport.billing();
 const view=billing,c=view.ai_credit;if(!c)return;
 if(!view.configured||!view.client_token||!c.packs.length){creditSheet(I.info,'Buying credit isn’t open yet.');return;}
 creditSheet(I.chat,`You have ${pounds(c.balance)}. Each answer says what it cost: most take a few pence, and long ones or web searches more. Credit doesn’t run out with time, and you don’t need Plus.`,`<div class="hosted-tiles">${c.packs.map((p,i)=>`<button type="button" class="hosted-tile" data-credit-pack="${i}"><span>${esc(packName(p))}</span><span>${esc(packGives(p))}</span></button>`).join('')}</div><p class="hosted-fine"><span><a href="${TERMS_URL}" target="_blank" rel="noopener">Terms</a> · <a href="${REFUNDS_URL}">Refunds</a></span></p>`);
 dialog?.querySelectorAll<HTMLButtonElement>('[data-credit-pack]').forEach(b=>b.onclick=()=>{
  const price=c.packs[Number(b.dataset.creditPack)]!.price;closeSheet();
  void openCheckout(view,price,{account_id:current.session.u.acct,kind:'credit'},{paid:id=>void creditPaid(current,id,c.bought).catch(error),closed:()=>notPaid(addCredit),failed:()=>notOpened(addCredit)}).catch(()=>notOpened(addCredit));
 });
}
async function creditPaid(current:Link,transaction:string,had:number):Promise<void>{
 await closeCheckout().catch(()=>{});creditSheet(I.sync,CREDIT_WAITING);
 let check=0;
 const seen=await untilPaid(async()=>{if(tellOfPayment(check++))await transport.paymentMade(transaction).catch(()=>null);billing=await transport.billing().catch(()=>billing);return(billing?.ai_credit?.bought??0)>had;},()=>link===current);
 if(link!==current)return;
 if(seen)creditSheet(I.check,`Thank you. You have ${pounds(billing!.ai_credit!.balance)} of Assistant credit. Paddle emails your receipt.`);else creditSheet(I.clock,PAYMENT_LATE);
 backgroundRender();
}
async function redeem(code:string):Promise<void>{
 if(!link)return;
 busy('Gift','Adding a year of Plus…');
 let r;
 try{r=await transport.redeemGift(code);}catch(e){askGiftCode(code);throw e;}
 endPayNotice();syncRetry=2000;syncAfter=0;void syncNow();
 billing=await transport.billing().catch(()=>billing);
 const words=presentOpened(r.redeemed==='now',r.paid_until,billing);
 const also=r.credit&&r.redeemed==='now'&&!aiHidden()?`${words} You also have £${(r.credit/100).toFixed(2)} of Assistant credit.`:words;
 if(protection(link.session.directory).recovery==='confirmed')await openPanel(undefined,also);
 else tell('hosted-lead',I.gift,also,false,()=>void askForKey().catch(error));
}
function askGiftCode(typed=''):void{
 sheet('Gift code',`<label class="hosted-field">Gift code<input id="hosted-gift-code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" aria-describedby="hosted-gift-error"></label><p id="hosted-gift-error" class="hosted-field-error" role="alert"></p><div class="hosted-actions"><button id="hosted-redeem-code" type="button" class="primary">Redeem</button></div><p class="hosted-fine"><span>Need help? ${contactUs()}</span></p>`);
 const input=$<HTMLInputElement>('#hosted-gift-code')!;input.value=typed;input.focus();
 input.addEventListener('keydown',e=>{if(e.key==='Enter')$<HTMLButtonElement>('#hosted-redeem-code')?.click();});
 $<HTMLButtonElement>('#hosted-redeem-code')!.onclick=()=>{
  const code=giftCode(input.value);
  if(!code){input.setAttribute('aria-invalid','true');$<HTMLElement>('#hosted-gift-error')!.innerHTML=`${I.alert}<span>${esc(NOT_A_CODE)}</span>`;input.focus();return;}
  void redeem(code).catch(problem);
 };
}
const appUrl=()=>`${location.origin}/app`;
function giftRows():string{
 if(!billing?.configured)return'';
 const day=(iso:string)=>new Date(iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
 return (billing.gifts??[]).map(g=>row(I.gift,g.code,g.refunded?'Refunded':g.redeemed?'Redeemed':`Gift: redeem by ${day(g.expires_at)}`,g.refunded||g.redeemed?'':`<button type="button" class="hosted-icon-button" data-copy-gift="${esc(g.code)}" aria-label="Copy code" title="Copy code">${I.copy}</button><button type="button" class="hosted-icon-button" data-share-gift="${esc(g.code)}" aria-label="Share link" title="${esc(giftLink(appUrl(),g.code))}">${I.share}</button>`,' class="hosted-gift" data-find="gift code present give share redeem plus"')).join('')
  +(billing.owner_gifts?row(I.gift,'Presents from you','Give Plus that nobody pays for',`<a class="hosted-icon-button" href="${PRESENT_PAGE}#owner" aria-label="Presents from you" title="Presents from you">${I.open}</a>`,' data-find="gift present give free owner plus"'):'')
  +row(I.gift,'Gift code','Redeem a year of Plus',`<button id="hosted-redeem" type="button" class="hosted-icon-button" aria-label="Redeem a gift code" title="Redeem a gift code">${I.open}</button>`,' data-find="gift code present redeem plus"');
}
function bindGifts():void{
 dialog?.querySelectorAll<HTMLButtonElement>('[data-copy-gift]').forEach(b=>b.onclick=()=>void(giveCodes([b.dataset.copyGift!]),navigator.clipboard.writeText(b.dataset.copyGift!)).then(()=>toast(I.copy,'Code copied')).catch(problem));
 dialog?.querySelectorAll<HTMLButtonElement>('[data-share-gift]').forEach(b=>b.onclick=()=>void(async()=>{
  const url=giftLink(appUrl(),b.dataset.shareGift!);giveCodes([b.dataset.shareGift!]);
  if(navigator.share&&matchMedia('(pointer: coarse)').matches){try{await navigator.share({title:'A present for you: a year of Task&I Plus. Nothing to pay.',url});}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))throw e;}return;}
  await navigator.clipboard.writeText(url);toast(I.copy,'Link copied');
 })().catch(problem));
 const more=$<HTMLButtonElement>('#hosted-add-credit');if(more)more.onclick=()=>void addCredit().catch(problem);
 const redeemNow=$<HTMLButtonElement>('#hosted-redeem');
 if(redeemNow)redeemNow.onclick=()=>askGiftCode();
}
const PAID='taskandeye-paid';
const paidHere=(current:Link)=>readPaid(localStorage.getItem(PAID),current.session.u.acct);
async function paid(current:Link,p:Paid):Promise<void>{
 localStorage.setItem(PAID,JSON.stringify(p));
 await closeCheckout().catch(()=>{});
 tell('hosted-paid',I.sync,PAID_WAITING);
 const mine=sheets,waitingHere=()=>!!dialog?.open&&sheets===mine;
 let check=0;
 const seen=await untilPaid(async()=>{if(tellOfPayment(check++))await transport.paymentMade(p.transaction).catch(()=>null);billing=await transport.billing().catch(()=>billing);return paidArrived(billing,p);},()=>link===current);
 if(link!==current)return;
 if(!seen){if(waitingHere()||!dialog?.open)tell('hosted-paid',I.clock,PAYMENT_LATE,true);else message(PAYMENT_LATE,{sticky:true});return;}
 localStorage.removeItem(PAID);
 if(billing?.entitled){payNoticed=false;syncRetry=2000;syncAfter=0;void syncNow();}
 if(giftsBought(billing)>p.had){await openPanel(undefined,YEAR_BECAME_GIFT);return;}
 const unsaved=protection(current.session.directory).recovery!=='confirmed';
 if(waitingHere())tell('hosted-paid',I.check,plusOn(billing),false,()=>void askForKey().catch(error));
 else if(unsaved)remindOfKey('Thank you, Plus is on. ');else message(plusOn(billing),{ms:15000});
}
let tooOld=false;
async function openPanel(note?:string,lead?:string,glyph=I.gift):Promise<void>{
 if(tooOld){sheet('Sign in',`<p class="hosted-lead" id="hosted-too-old">${I.info}<span>This browser is too old to sign in. Your tasks are saved here. To use them on other devices, open Task&amp;I in an up-to-date browser.</span></p>`);return;}
 if(!link&&resumeWaiting)await resume();
 if(!link){if(resumeWaiting)toast(I.offline,'Offline');else showWelcome(!!(await store.load().catch(()=>null)));return;}
 const asked=sheets;await refresh().catch(problem);if(link)await inboxForSheet(transport,inboxLink(link));
 if(sheets!==asked&&dialog?.open)return;
 if(note)message(note);
 const current=link,d=current.session.directory,p=protection(d),entries=live(d),grants=agents?.grants??[];
 const devices=entries.filter(e=>e.entry.kind==='account'),prf=new Set(entries.filter(e=>e.entry.path_kind==='prf').map(e=>e.label?.credential));
 const recovery=entries.find(e=>e.entry.path_kind==='recovery');
 const next={recovery_key:'add a recovery key',confirm_recovery_key:'type your recovery key back',passkey_or_device:'add a passkey or device'};
 const warn=levels.find(l=>l.level==='limit')??levels.find(l=>l.level==='warning'),plan=planSection(),query=$<HTMLInputElement>('#hosted-find')?.value??'';
 const fold=(id:string,head:string,body:string,byDefault:boolean,find:string,attrs='')=>{const open=foldOpen('account',id,byDefault);return `<section class="sheet-fold-group hosted-fold" data-find="${find}"><h3${attrs}>${foldButton(id,`hosted-fold-${id}`,head,open)}</h3><div class="sheet-fold-body" id="hosted-fold-${id}"${open?'':' hidden'}>${body}</div></section>`;};
 sheet('Account',`${lead?`<p class="hosted-lead" id="hosted-lead" role="status">${glyph}<span>${withLinks(lead)}</span></p>`:''}<label class="hosted-find">${I.search}<input id="hosted-find" type="search" placeholder="Search" aria-label="Search Account" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
  ${warn?`<section class="hosted-alert" data-level="${warn.level}">${I.alert}<span><strong>${usageWords(warn)}</strong></span><button type="button" class="hosted-icon-button" data-export aria-label="Export" title="Export">${I.download}</button></section>`:''}
  ${purges.map(n=>`<section class="hosted-alert" data-level="warning">${I.image}<span><strong>${n.images} archived ${n.images===1?'image':'images'} removed ${esc(new Date(n.date).toLocaleDateString())}</strong></span><button type="button" class="hosted-icon-button" data-export aria-label="Download" title="Download">${I.download}</button></section>`).join('')}
  ${plan?`<div class="hosted-find-row" data-find="billing subscription subscribe pay payment price upgrade sync cloud storage">${plan}</div>`:''}
  <ul class="hosted-list">${supportChat()?row(I.chat,'Help & support','Find it in the guide, or ask support',`<button type="button" class="hosted-icon-button" data-support-chat aria-label="Help & support" title="Help & support">${I.open}</button>`,' data-find="help support chat ai question problem contact billing refund"'):''}${creditRow()}${giftRows()}${row(I.download,'Backups','Download, restore and automatic backups',`<button id="hosted-backups" type="button" class="hosted-icon-button" aria-label="Backups" title="Download, restore and automatic backups">${I.open}</button>`,' class="hosted-backups" data-find="backup export download restore import file copy automatic"')}${emailRow(row,I,current.session.directory.emailInbox)}</ul>
  ${fold('security',`${I.shield}<span>${p.protected?'Protected':'Not protected'}</span>`,`<ul class="hosted-list hosted-passkeys">
   ${row(I.key,'Recovery key',!recovery?'Missing':recovery.label?.confirmed?'':'Not typed back',recovery?`<button id="hosted-rotate-recovery" type="button" class="hosted-icon-button" aria-label="Replace recovery key" title="Make a new recovery key. The old one stops working.">${I.rotate}</button>`:'',' data-way="recovery"',!recovery?.label?.confirmed)}
   ${d.passkeys.map((id,i)=>row(I.passkey,d.passkeys.length>1?`Passkey ${i+1}`:'Passkey',prf.has(id)?'':'Signs in only, can’t unlock','',' data-way="passkey"',!prf.has(id))).join('')}
  </ul>`,!p.protected,'security sign in login passkey recovery key password protect lost',` class="hosted-protect" data-protected="${p.protected}"${p.protected?'':` title="${esc(p.add.map(a=>next[a]).join(', '))}"`}`)}
  ${fold('devices','Devices',`${devices.some(e=>e.entry.id===current.session.device.id&&!renamed(e))?`<p class="hosted-nudge"><button id="hosted-name-this" type="button">${I.edit}<span><strong>Name this device</strong> so tasks can be tied to it.</span></button></p>`:''}
  <ul class="hosted-list hosted-devices">
   ${deviceRows(devices,current)}
   <li class="hosted-add"><span class="hosted-add-items"><button id="hosted-add-passkey" type="button" title="Add a passkey">${I.plus}Passkey</button><button id="hosted-pair" type="button" title="Approve a new device">${I.plus}Device</button></span></li></ul>`,true,'device mac iphone phone laptop computer pair add rename remove link')}
  ${fold('agents',aiHidden()?'You':'People and agents',agentSection(grants),true,'agent claude codex ai assistant connect permission allowed eta people you name colour color photo avatar')}
  <div class="hosted-footer hosted-find-row" data-find="log out logout leave"><button id="hosted-signout" type="button" class="hosted-icon-button" aria-label="Sign out" title="Sign out. Your tasks leave this device and come back when you sign in">${I.out}</button></div>
  <div class="hosted-delete hosted-find-row" data-find="delete account close erase remove cancel subscription"><button id="hosted-delete-account" type="button" class="hosted-quiet hosted-danger">Delete account</button></div>`);
 const content=dialog!.querySelector<HTMLElement>('.hosted-content')!,field=$<HTMLInputElement>('#hosted-find')!,find=()=>findRows(content,field.value,'.hosted-list>li,.hosted-find-row');
 bindFolds(content,'account');field.value=query;if(query)find();
 field.addEventListener('input',()=>{find();});
 field.addEventListener('keydown',event=>{if(event.key!=='Enter'||event.isComposing)return;const found=find();if(found.length===1){event.preventDefault();found[0]!.querySelector<HTMLElement>('button')?.click();}});
 content.addEventListener('keydown',event=>{if(event.key!=='Escape'||event.isComposing||!field.value)return;event.preventDefault();event.stopPropagation();field.value='';find();field.focus();});
 $<HTMLButtonElement>('#hosted-backups')!.onclick=()=>{closeSheet();openBackups();};
 const act=(id:string,run:(b:HTMLButtonElement)=>Promise<void>)=>{const b=$<HTMLButtonElement>('#'+id);if(b)b.onclick=()=>{b.disabled=true;void run(b).catch(e=>{if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(dialog)problem(e);else error(e);}).finally(()=>{b.disabled=false;});};};
 act('hosted-add-passkey',async()=>{const added=await addPasskey(transport,authenticator(),current.session.u,passkeyName());await openPanel(added.prf==='created'?'Passkey added.':'Passkey added. It signs in only.');});
 act('hosted-pair',approve);
 act('hosted-rotate-recovery',rotateKey);
 bindAgentSection(act);
 bindEmailSection(transport,()=>current.session.u,act,openPanel);
 const subscribeNow=$<HTMLButtonElement>('#hosted-subscribe');
 if(subscribeNow)subscribeNow.onclick=()=>void subscribe().catch(problem);
 bindGifts();bindSwitch();
 dialog?.querySelectorAll<HTMLButtonElement>('[data-export]').forEach(b=>b.onclick=()=>void exportNow().catch(problem));
 const signOut=$<HTMLButtonElement>('#hosted-signout');
 if(signOut)signOut.onclick=()=>{
  const foot=signOut.parentElement!,account=current.session.u.acct,leaves=()=>local.syncScope===current.scope&&!!local.syncBound;
  const losesChat=leaves()&&!supportHost()?.token&&chatOnlyHere(account,localStorage);
  foot.classList.add('hosted-confirming');foot.innerHTML=confirmBar(signOutQuestion(local,current.scope,losesChat),'Sign out');
  if(losesChat){
   foot.querySelector('.hosted-row-actions')!.insertAdjacentHTML('afterbegin','<button type="button" class="hosted-quiet" id="hosted-save-chat">Save chat</button>');
   $<HTMLButtonElement>('#hosted-save-chat')!.onclick=()=>void downloadAll([{blob:new Blob([chatText(readSupportChat(account,localStorage))],{type:'text/plain'}),name:`taskandeye-support-chat-${backupStamp(Date.now())}.txt`}]).catch(problem);
  }
  $<HTMLButtonElement>('#hosted-confirm-no')!.onclick=()=>void openPanel().catch(problem);
  if(signOutCopies(local,current.scope)){
   foot.querySelector('.hosted-row-actions')!.insertAdjacentHTML('afterbegin','<button type="button" class="hosted-quiet" id="hosted-see-copies">See them</button>');
   $<HTMLButtonElement>('#hosted-see-copies')!.onclick=()=>{closeSheet();openBackups();const copies=document.querySelector<HTMLDetailsElement>('#workspace-tools .recovery-panel');if(!copies)return;copies.open=true;copies.querySelector('summary')?.focus();};
  }
  act('hosted-confirm',async()=>{
   const host=supportHost();if(host?.token)await bringSupportChat(host);
   if(leaves()&&!losesChat&&chatOnlyHere(account,localStorage))throw new Error('Not signed out: a support chat is only on this device. Copy or delete it in Past chats first.');
   const leaving=await sendBeforeLeaving(current);await transport.logout().catch(e=>{if(transientFailure(e))throw e;});detach();if(leaving)await forgetAccount(current.scope);closeSheet();toast(I.cloud,'Signed out');});
  $<HTMLButtonElement>('#hosted-confirm')!.focus();
 };
 $<HTMLButtonElement>('#hosted-delete-account')!.onclick=()=>confirmDelete(current);
 dialog?.querySelectorAll<HTMLButtonElement>('[data-rename]').forEach(b=>b.onclick=()=>renameDevice(b,b.dataset.rename!));
 dialog?.querySelectorAll<HTMLButtonElement>('.hosted-devices [data-link]').forEach(b=>b.onclick=()=>void linkHere(b,b.dataset.link!).catch(problem));
 dialog?.querySelectorAll<HTMLButtonElement>('[data-remove-unlinked]').forEach(b=>b.onclick=()=>void(async()=>{const id=b.dataset.removeUnlinked!;if(!await sure(b,unlinkedQuestion(local.workspace,id),'Remove','danger',true))return;await changeDeviceNames(w=>removeUnlinkedDevice(w,id,Date.now()));await openPanel();})().catch(problem));
 const nameThis=$<HTMLButtonElement>('#hosted-name-this');
 if(nameThis)nameThis.onclick=()=>{const nudge=nameThis.closest<HTMLElement>('.hosted-nudge')!;if(unlinkedDevices(local.workspace).length){isThis(nudge);return;}nudge.remove();$<HTMLButtonElement>(`[data-rename="${current.session.device.id}"]`)?.click();};
 if(askIsThis){askIsThis=false;openFoldOf('account',nameThis);nameThis?.click();}
 dialog?.querySelectorAll<HTMLButtonElement>('[data-revoke]').forEach(b=>b.onclick=()=>void revoke([b.dataset.revoke!],b).catch(problem));
 dialog?.querySelectorAll<HTMLButtonElement>('[data-revoke-group]').forEach(b=>b.onclick=()=>void revoke(b.dataset.revokeGroup!.split(' '),b).catch(problem));
}
function noteDevices(current:Link,forget:boolean,asked:readonly string[]=[]):void{
 const devices=live(current.session.directory).filter(e=>e.entry.kind==='account'),ids=new Set(devices.map(e=>e.entry.id));
 const before=ownDevices()?.gone??[],next={here:current.session.device.id,devices:devices.map(e=>({id:e.entry.id,label:e.label?.name??'Device',created:e.entry.created})),gone:new Set<string>()};
 setOwnDevices(next);for(const id of [...before,...asked,...unknownTies(local.workspace)])if(!ids.has(id))next.gone.add(id);
 const seen=ownSeen;ownSeen=JSON.stringify({...next,gone:[...next.gone]});if(ownSeen!==seen){backgroundRender();redrawDevices();}
 if(forget&&local.syncScope===current.scope&&local.workspace.deviceNames?.some(d=>!ids.has(d.id)))void changeDeviceNames(w=>dropGoneDevices(w,ids)).catch(()=>{});
}
let ownSeen='',askIsThis=false;
const rereadDevices=deviceReader(async asked=>{
 const current=link;if(!current)throw new Error('Not signed in.');
 current.session=await openSession(transport,current.session.u,current.session.device);
 if(link===current)noteDevices(current,true,asked);
});
async function changeDeviceNames(change:(w:Workspace)=>boolean):Promise<void>{
 const w=local.workspace.id,view=workspaceView;
 await commit(c=>{if(c.workspace.id!==w)return null;const next=structuredClone(c.workspace);return change(next)?{...c,workspace:validate(next),dirty:true}:null;},true,{view});
 backgroundRender();
}
function renameDevice(at:HTMLElement,id:string):void{
 const li=at.closest('li')!,before=ownName(local.workspace,id)!,taken=takenNames(local.workspace,id);
 li.className='hosted-confirming';
 li.innerHTML=`<input id="hosted-device-name" class="hosted-device-name" aria-label="Device name" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(before)}" aria-describedby="hosted-device-name-error"><span class="hosted-row-actions"><button type="button" class="hosted-quiet" id="hosted-confirm-no">Cancel</button><button type="button" class="hosted-verb" data-tone="accent" id="hosted-confirm">Save</button></span><p id="hosted-device-name-error" class="hosted-field-error" role="alert"></p>`;
 const input=li.querySelector<HTMLInputElement>('#hosted-device-name')!,cancel=()=>void openPanel().catch(problem);
 const say=(text:string)=>{input.setAttribute('aria-invalid','true');li.querySelector('#hosted-device-name-error')!.innerHTML=`${I.alert}<span>${esc(text)}</span>`;input.focus();};
 const save=()=>{
  const name=input.value.trim(),wrong=renameProblem(name,taken);
  if(name===before)cancel();else if(wrong)say(wrong);
  else void changeDeviceNames(w=>unlinkedTie(w,id)?renameUnlinkedDevice(w,id,name,Date.now()):setDeviceName(w,id,name,Date.now())).then(()=>openPanel()).catch(problem);
 };
 li.querySelector<HTMLButtonElement>('#hosted-confirm')!.onclick=save;li.querySelector<HTMLButtonElement>('#hosted-confirm-no')!.onclick=cancel;
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();save();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}});
 input.focus();input.select();
}
let removing:Promise<void>|null=null;
const removeQuestion=(ids:string[])=>ids.length>1?`Remove all ${ids.length}? Any of these still signed in will be signed out and need the passkey.`:`Remove ${liveName(link!,ids[0])}?`;
async function revoke(ids:string[],at:HTMLElement):Promise<void>{
 if(await sure(at,removeQuestion(ids),'Remove'))await removeDevices(ids,openPanel);
}
async function removeDevices(ids:string[],done:(note?:string)=>Promise<void>):Promise<void>{
 const current=link!,name=liveName(current,ids[0]),many=ids.length>1;
 busy('Remove',many?`Removing 1 of ${ids.length}…`:`Removing ${name}…`);
 let removed=0,finished!:()=>void;
 const run=removing=new Promise<void>(resolve=>finished=resolve);
 const adopt=async(session:HostedSession)=>{if(link!==current||session.u.arkVersion<current.session.u.arkVersion)return;const keyring=await loadKeyring(session,transport,current.ws,store).catch(()=>null);if(keyring){current.session=session;current.keyring=keyring;}};
 await readInbox(transport,inboxLink(current),true);
 try{
  await adopt(await revokeDevices(current.session,transport,store,ids,{removed:(count,total,result)=>{
   removed++;current.session=result.session;current.keyring=result.keyrings.find(k=>k.ws===current.ws)??current.keyring;
   const text=$('.hosted-wait span');if(text&&count<total)text.textContent=`Removing ${count+1} of ${total}…`;
  }}));
  if(link===current)noteDevices(current,true);
  await done(many?`${removed} removed`:`${name} removed`);
 }catch(e){
  const kept=await resumeSession({transport,store}).catch(()=>null);
  if(kept)await adopt(kept);
  if(link===current)noteDevices(current,true);
  await done(removed?`${removed} removed, then it stopped`:undefined).catch(()=>{});if(dialog)problem(e);else error(e);
 }finally{finished();if(removing===run)removing=null;}
}
async function rotateKey(at:HTMLElement):Promise<void>{
 const current=link!;
 if(!await sure(at,'Replace recovery key?','Replace','accent'))return;
 keyShown='';keyLead=REPLACED_KEY;
 const result=await rotateRecovery(current.session,transport,confirmKey);
 current.session=result.session;
 await openPanel('New recovery key saved.');
}
const liveName=(current:Link,id:string)=>{const e=live(current.session.directory).find(e=>e.entry.id===id);return e?shownName(e):'this device';};
async function exportNow():Promise<void>{
 const current=link!;
 const {archive,unsent}=await currentArchive(current);
 const stem=`taskandeye-archive-${backupStamp(Date.now())}`;await downloadAll([{blob:archive.file,name:backupName(archive.file,stem)},...archive.imageFiles.map((f,i)=>({blob:f,name:backupName(f,`${stem}-images-${String(i+1).padStart(3,'0')}`)}))]);noteBackup(Date.now(),true);
 message(`${sentText(1+archive.imageFiles.length,0)}${unsent?' It has the changes on this device that have not synced yet.':''}${archive.missing.length?` ${archive.missing.length} ${archive.missing.length===1?'image is':'images are'} ${unsent?'not on this device':'no longer stored'}.`:''}`);
}
async function currentArchive(current:Link|null):Promise<{archive:Archive;unsent:boolean}>{
 const mine=()=>!!current&&local.syncScope===current.scope&&local.syncBound,waiting=()=>local.dirty||!!local.outgoing||imagesWaiting();
 await flushMessageDrafts().catch(()=>{});await flushTaskEditor().catch(()=>{});await saveQueue;
 if(mine()&&waiting()&&navigator.onLine!==false){await syncsEnded();if(waiting())await syncNow().catch(()=>{});}
 if(current&&!(mine()&&(waiting()||navigator.onLine===false)))return{archive:await exportArchive(current.signers,transport,current.keyring,current.ws),unsent:false};
 return{archive:await archiveOf(structuredClone(local.workspace),local.syncVersion,imageBytes),unsent:waiting()};
}
const plans=store.record<BackupPlan>('backups');
const tasksOf=():string|null=>local.syncBound&&local.syncScope?accountOf(local.syncScope):null;
const myPlan=async():Promise<BackupPlan|null>=>{const p=await plans.load().catch(()=>null);return p&&(p.account==null||p.account===tasksOf())?p:null;};
const keepPlan=(p:BackupPlan)=>plans.save({...p,account:tasksOf()});
const canPickFolder=()=>typeof (window as Window&{showDirectoryPicker?:unknown}).showDirectoryPicker==='function';
let shownPlan:BackupPlan|null=null;
async function showPlan():Promise<void>{shownPlan=await myPlan();if(shownPlan?.last)noteBackup(shownPlan.last,!shownPlan.folder);render();}
const planButtons=(p:BackupPlan|null)=>p?`<button id="hosted-backup-setup" type="button" aria-label="Change automatic backups" title="${esc(planText(p))}">${I.calendar}${p.every==='week'?'Weekly':'Daily'}${p.encrypt?I.lock:''}</button><button id="hosted-backup-now" type="button" class="tool-icon" aria-label="Back up now" title="Back up now">${I.sync}</button>`:`<button id="hosted-backup-setup" type="button" aria-label="Set up automatic backups" title="Set up automatic backups">${I.calendar}Back up every day or week</button>`;
setHostedBackups({
 markup:()=>`<section class="backup-group" aria-label="Automatic backups"><div class="tool-actions">${planButtons(shownPlan)}</div>${shownPlan?`<p class="backup-last" id="backup-plan">${esc(planText(shownPlan))}</p>`:''}</section>`,
 open:()=>void setUpBackups().catch(e=>{if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(dialog)problem(e);else error(e);}),
 bind:()=>{
  const act=(id:string,run:()=>Promise<void>)=>{const b=document.getElementById(id);if(b)b.onclick=()=>void run().catch(e=>{if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(dialog)problem(e);else error(e);});};
  act('hosted-backup-setup',setUpBackups);
  act('hosted-backup-now',async()=>{const p=await myPlan();if(!p)return;const done=await runBackup(p,true);closeSheet();await showPlan();sayBackup(done);});
 },
});
const planText=(p:BackupPlan)=>`${p.folder?`Every ${p.every} to “${p.folder.name}”, while Task&I is open`:`Every ${p.every}, Task&I asks you to press Back up`}${p.encrypt?'. Locked with a password':''}.`;
const pickFolder=()=>(window as unknown as {showDirectoryPicker(o:object):Promise<BackupFolder>}).showDirectoryPicker({id:'taskandeye-backups',mode:'readwrite'});
async function setUpBackups():Promise<void>{
 const before=await myPlan(),folders=canPickFolder();let folder=before?.folder??null;
 const week=before?before.every==='week':!folders,hint=before?.encrypt?'Unchanged':'',password=(id:string,label:string,hint='')=>`<span class="hosted-password"><input id="${id}" type="password" autocomplete="new-password" aria-label="${label}" placeholder="${esc(hint||label)}"><button type="button" class="hosted-icon-button" data-reveal="${id}" aria-label="Show ${label.toLowerCase()}" title="Show">${I.eye}</button></span>`;
 const locks=isIOS()?`<span class="hosted-lock-word"><input id="hosted-backup-lock" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Password" placeholder="${hint||'Password'}"></span>`:password('hosted-backup-password','Password',hint)+password('hosted-backup-password2','Password again','Again');
 sheet('Automatic backups',`<p id="hosted-backup-how">${folders?'Task&amp;I saves a copy of your tasks to a folder you choose, by itself, whenever it is open and a backup is due. If the browser asks on another day, choose <strong>Allow on every visit</strong>.':'This browser doesn’t let Task&amp;I save files by itself. When a backup is due, Task&amp;I asks the next time you open it: press <strong>Back up</strong>, and the copy goes to your downloads.'}</p>
  <div class="hosted-backup-plan">
   <span class="hosted-segment" role="radiogroup" aria-label="How often"><label title="Every day"><input type="radio" name="hosted-every" value="day" ${week?'':'checked'}>Day</label><label title="Every week"><input type="radio" name="hosted-every" value="week" ${week?'checked':''}>Week</label></span>
   ${folder?`<button id="hosted-backup-folder" type="button" class="hosted-folder" title="Folder, for example in iCloud Drive or on a backup disk. Saved there while Task&amp;I is open.">${I.folder}<span id="hosted-backup-folder-name">${esc(folder.name)}</span></button>`:''}
   <label class="hosted-lock" title="Encrypt with a password. A lost password can’t be recovered; without one, anyone with the file can read it."><input type="checkbox" role="switch" id="hosted-backup-encrypt" aria-label="Encrypt with a password" ${before?.encrypt?'checked':''}>${I.lock}Password</label></div>
  <div class="hosted-passwords" id="hosted-backup-passwords">${locks}</div>
  <p class="hosted-fine" id="hosted-backup-last"><span>${esc(lastBackupText()||'No backup yet')}. Each backup is complete.${before?.encrypt?'':' Anyone who has the file can read it, unless you set a password.'}</span></p>
  <div class="hosted-actions${before?' hosted-split':''}">${before?'<button id="hosted-backup-off" type="button" class="hosted-link hosted-danger" title="Files already saved stay where they are">Turn off</button>':''}<button id="hosted-backup-save" type="button" class="primary">${folders&&!folder?'Choose a folder and start':before?'Save and back up':'Start, and back up now'}</button></div>`);
 const encrypt=$<HTMLInputElement>('#hosted-backup-encrypt')!,fields=[...dialog!.querySelectorAll<HTMLInputElement>('#hosted-backup-passwords input')];
 const sync=()=>{$('#hosted-backup-passwords')!.hidden=!encrypt.checked;fields.forEach(f=>{f.disabled=!encrypt.checked;});};sync();encrypt.onchange=sync;
 dialog?.querySelectorAll<HTMLButtonElement>('[data-reveal]').forEach(b=>b.onclick=()=>{const f=$<HTMLInputElement>('#'+b.dataset.reveal)!;f.type=f.type==='password'?'text':'password';});
 fields.at(-1)!.addEventListener('keydown',e=>{if(e.key==='Enter')$<HTMLButtonElement>('#hosted-backup-save')?.click();});
 const pick=$<HTMLButtonElement>('#hosted-backup-folder');
 if(pick)pick.onclick=()=>void pickFolder().then(f=>{folder=f;$('#hosted-backup-folder-name')!.textContent=f.name;}).catch(e=>{if((e as Error)?.name!=='AbortError')problem(e);});
 for(;;){
  if(await choose(before?['hosted-backup-save','hosted-backup-off']:['hosted-backup-save'])==='hosted-backup-off'){await plans.clear();closeSheet();await showPlan();return;}
  const every=$<HTMLInputElement>('input[name="hosted-every"]:checked')?.value==='week'?'week':'day',password=fields[0].value;
  const keep=encrypt.checked&&!password&&before?.encrypt?before.encrypt:null;
  const wrong=keep?'':encrypt.checked&&password.length<8?'At least 8 characters.':encrypt.checked&&password!==fields.at(-1)!.value?'Passwords differ.':'';
  if(wrong){$('#hosted-problem')!.textContent=wrong;continue;}
  if(folders&&!folder)try{folder=await pickFolder();}catch(e){if((e as Error)?.name!=='AbortError')problem(e);continue;}
  if(folder&&await folder.queryPermission({mode:'readwrite'})!=='granted'&&await folder.requestPermission({mode:'readwrite'})!=='granted'){$('#hosted-problem')!.textContent=`Allow Task&I to save to “${folder.name}”, or choose another folder.`;continue;}
  busy('Automatic backups',encrypt.checked?'Preparing the password key…':'Saving…');
  const plan:BackupPlan={every,encrypt:keep??(encrypt.checked?await newBackupKey(password):null),folder,last:before?.last??null};
  await keepPlan(plan);
  const done=await runBackup(plan,true);closeSheet();await showPlan();sayBackup(done);
  return;
 }
}
type Made={plan:BackupPlan;at:number;name:string};
async function runBackup(plan:BackupPlan,interactive:boolean):Promise<Made>{
 const current=link,lapsed=()=>new Error(`Task&I may no longer save to “${plan.folder!.name}”. Choose Back up now and allow it.`);
 if(plan.folder&&interactive&&await plan.folder.queryPermission({mode:'readwrite'})!=='granted'&&await plan.folder.requestPermission({mode:'readwrite'})!=='granted')throw lapsed();
 if(interactive)busy('Back up now','Making the backup…');
 const {archive}=await currentArchive(current),now=Date.now(),{name,file}=await backupFile(plan,archive.file,now),files=[{name,blob:file}];
 if(plan.folder&&await writeToFolder(plan.folder,name,file)==='permission')throw lapsed();
 for(const [i,part] of archive.imageFiles.entries()){
  const kept=await backupFile(plan,part,now,`-images-${String(i+1).padStart(3,'0')}`);
  if(plan.folder){if(await writeToFolder(plan.folder,kept.name,kept.file)==='permission')throw lapsed();}else files.push({name:kept.name,blob:kept.file});
 }
 if(!plan.folder)await downloadAll(files);
 await keepPlan({...plan,last:now});noteBackup(now,!plan.folder);
 return{plan,at:now,name};
}
function sayBackup({plan,at,name}:Made):void{
 if(plan.folder){message(`Backup saved to “${plan.folder.name}” as ${name}`);return;}
 const actions=document.createElement('div');actions.className='next-prompt-actions';actions.innerHTML='<button type="button" id="hosted-backup-lost">Didn’t save</button>';
 actions.querySelector('button')!.onclick=()=>void(async()=>{
  const now=await myPlan();if(now?.last===at)await keepPlan({...now,last:plan.last});
  forgetBackup(at,plan.last);await showPlan();askBackup(plan);
 })().catch(error);
 document.querySelector<HTMLDialogElement>('dialog#workspace-tools[open]')?.close();
 message(`Sent to your downloads as ${name}`,{actions,sticky:true});
}
let backupAsked=false,backingUp=false;
async function backupIfDue():Promise<void>{
 if(syncing||dialog||backupAsked||backingUp||onlySample(local.workspace))return;
 backingUp=true;
 try{await(navigator.locks?.request('taskandeye-backup',{ifAvailable:true},lock=>lock?backUpDue():undefined)??backUpDue());}finally{backingUp=false;}
}
async function backUpDue():Promise<void>{
  const plan=await myPlan();
  if(!plan||!backupDue(plan,Date.now()))return;
  if(plan.folder&&await plan.folder.queryPermission({mode:'readwrite'}).catch(()=>'denied')==='granted'){
   await runBackup(plan,false).then(({name})=>message(`Backup saved to “${plan.folder!.name}” as ${name}.`,{quiet:true})).catch(e=>message(said(e).message,{sticky:true}));return;
  }
  askBackup(plan);
}
function askBackup(plan:BackupPlan):void{
 backupAsked=true;
 message(`${plan.every==='week'?'Weekly':'Daily'} backup due`,{sticky:true});
 const go=document.createElement('button');go.type='button';go.id='hosted-backup-go';go.innerHTML=`${I.download}Back up`;
 go.onclick=()=>{go.disabled=true;void runBackup(plan,true).then(async done=>{closeSheet();await showPlan();sayBackup(done);}).catch(e=>{if(dialog)problem(e);else error(e);});};
 document.querySelector('#notice span')?.append(go);
}
setInterval(()=>void backupIfDue(),30*60_000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void backupIfDue();});

document.addEventListener('click',event=>{
 if(!link||!(event.target as Element).closest?.('#export'))return;
 event.stopImmediatePropagation();void exportNow().catch(error);
},true);
async function sendBeforeLeaving(current:Link):Promise<boolean>{
 if(local.syncScope!==current.scope||!local.syncBound)return false;
 await flushMessageDrafts().catch(()=>{});await flushTaskEditor().catch(()=>{});await saveQueue;await syncsEnded();
 if(local.dirty||local.outgoing||imagesWaiting())await syncNow();
 if(link!==current||syncing||syncBusy||pendingWrites||saveFailure||holdsUnsavedInput(heldInput())||hasTaskEditDrafts()||local.dirty||local.outgoing||imagesWaiting())
  throw new Error('Not signed out: changes on this device haven’t reached your account yet. Try again when the cloud icon shows Synced.');
 return true;
}
async function syncsEnded():Promise<void>{for(const until=Date.now()+30000;(syncing||syncBusy)&&Date.now()<until;)await new Promise(r=>setTimeout(r,100));}
async function forgetAccount(scope:string,deleted=false):Promise<void>{
 await syncsEnded();
 let gone:ReturnType<typeof afterSignOut>=null;
 const left=await commit(c=>gone=afterSignOut(c,scope,deleted),true,{replaceWorkspace:true});
 chatGoesWithTasks(accountOf(scope),localStorage,gone);if(gone){forgetAllTyped();localStorage.removeItem('taskandeye-help-last-v1');}
 await keepOnlyImages(new Set([left.workspace,...(left.recoveries??[]).flatMap(r=>[r.device,r.remote.workspace])].flatMap(w=>referencedImages(w).map(i=>i.sha256))));
 resetSelection();render();
}
function confirmDelete(current:Link):void{
 sheet('Delete account',`<p class="hosted-lead">${I.alert}<span>${esc(deleteQuestion(billing))}</span></p>
  <div class="hosted-actions hosted-split"><button id="hosted-delete-backup" type="button">${I.download}Download backup</button><span><button id="hosted-confirm-no" type="button" class="hosted-quiet">Cancel</button><button id="hosted-confirm" type="button" class="hosted-verb" data-tone="danger">Delete account</button></span></div>`);
 const backup=$<HTMLButtonElement>('#hosted-delete-backup')!;
 backup.onclick=()=>{backup.disabled=true;void exportNow().catch(problem).finally(()=>{backup.disabled=false;});};
 $<HTMLButtonElement>('#hosted-confirm-no')!.onclick=()=>void openPanel().catch(problem);
 $<HTMLButtonElement>('#hosted-confirm')!.onclick=()=>{busy('Delete account','Deleting your account…');void deleteAccount(transport,authenticator(),current.session.directory.passkeys).then(()=>accountDeleted(current.scope),e=>{confirmDelete(current);problem(e);}).catch(error);};
 $<HTMLButtonElement>('#hosted-confirm-no')!.focus();
}
let deleting:Promise<void>|null=null;
function accountDeleted(scope:string):Promise<void>{
 return deleting??=(async()=>{
  detach();closeSheet();
  await store.clear();await plans.clear();forgetSupportChat(accountOf(scope),localStorage);await forgetAccount(scope,true);
  message('Account deleted.',{sticky:true});
 })().finally(()=>{deleting=null;});
}
function detach():void{updateNeeded=false;clearInterval(awayTimer);awayTimer=undefined;oversize=null;dropAgentTickets();clearTimeout(pullTimer);pullTry=0;setOwnDevices(null);ownSeen='';link?.socket?.close();if(link)forgetFirstSend(link.scope,localStorage);link=null;resumeWaiting=false;clearTimeout(resumeTimer);shownPlan=null;agents=null;setOwnerCall(null);setHostedLink(null);setImageRemote(null);status('signed-out','Not signed in');}

const BUYING:Record<Exclude<Buy,'gift'>,string>={monthly:`${PRICES.monthly} every month until you cancel`,yearly:`${PRICES.yearly} every year until you cancel`,year:`${PRICES.offer} once, for one year`};
let giftSure=false;
function showWelcome(returning:boolean):void{
 const w=waiting(),then=!w||'broken' in w?'':'buy' in w?`This link is for buying Plus. It is not a present: you pay ${BUYING[w.buy]}. First make a free account, or sign in.${abroad(Intl.DateTimeFormat().resolvedOptions().timeZone)?` ${OWN_PRICE}`:''}`:giftSure?'There is nothing to pay, now or later: it is a present, and it won’t renew. Make a free account, or sign in, and your year begins.':'We couldn’t check this code just now. If it is a present, there is nothing to pay. Make a free account, or sign in, and we check it again.',present=!!w&&'redeem' in w;
 sheet(present?giftSure?'A present for you':'Gift code':w&&'buy' in w?'Buy Task&I Plus':'Task&I',`<div class="hosted-hero">${present?`${I.gift}<p>A year of Task&amp;I Plus</p><p class="hosted-fine">Your tasks on every device, encrypted so that only you can read them.</p>${aiHidden()?'':'<p class="hosted-fine" id="hosted-gift-ai">If you use an AI, it can help you here too.</p>'}`:`${I.lock}<p>Your tasks on every device, end-to-end encrypted.</p>`}</div>${then?`<p class="hosted-fine" id="hosted-then">${esc(then)}</p>`:''}
  <div class="hosted-actions hosted-stack">${returning?'<button id="hosted-signin" type="button" class="primary">Sign in</button><button id="hosted-signup" type="button">Create account</button>':'<button id="hosted-signup" type="button" class="primary">Create account</button><button id="hosted-signin" type="button">Sign in</button>'}</div>
  <div class="hosted-actions hosted-center"><button id="hosted-recover" type="button" class="hosted-quiet">${KEY_WAY_IN}</button></div>`,true,'Not now');
 if(w)onClose=()=>sessionStorage.removeItem(WAITING);
 const start=(id:string,run:()=>Promise<void>)=>{$<HTMLButtonElement>('#'+id)!.onclick=()=>{onClose=null;void run().catch(e=>{
  if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;
  showWelcome(returning);
  if((e as Error)?.name!=='NotAllowedError'){problem(e);return;}
  $<HTMLButtonElement>('#'+id)?.classList.add('hosted-shake');$('#hosted-problem')!.innerHTML=`${I.passkey}<span>No passkey used</span>`;
 });};};
 start('hosted-signup',signUp);start('hosted-signin',signIn);start('hosted-recover',recover);
}

async function payFromEmail():Promise<void>{
 const done=()=>history.replaceState(history.state,'',location.pathname+location.hash),again=async()=>location.reload();
 const question=link?paidLinkQuestion(billing):null;
 if(question){
  sheet('Task&I Plus',`<p class="hosted-lead" id="hosted-link-question">${I.info}<span>${withLinks(question)}</span></p><div class="hosted-actions"><button id="hosted-carry-on" type="button">Carry on</button></div>`);
  try{await choose(['hosted-carry-on']);}catch{done();return;}
  closeSheet();
 }
 await openPaymentLink(await transport.checkout(),{
  paid:(transaction,total,_,claim)=>void(async()=>{
   if(claim){location.replace(`${PRESENT_PAGE}#paid=${transaction}&claim=${claim}`);return;}
   done();
   if(total===0){await closeCheckout();message(NOTHING_CHARGED);return;}
   const current=link;
   if(current&&await transport.paymentMade(transaction).then(()=>true,()=>false)){
    await paid(current,{account:current.session.u.acct,transaction,at:Date.now(),until:billing?.configured?billing.paid_until:null,had:giftsBought(billing)});return;
   }
   await closeCheckout();tell('hosted-paid',I.check,PAID_BY_LINK);
  })().catch(error),
  closed:()=>notPaid(again),failed:()=>notOpened(again),
 }).catch(()=>notOpened(again));
}
export async function startHosted():Promise<void>{
 void showPlan().then(backupIfDue).catch(error);
 provideNextSource(()=>updateNeeded||!link&&!(resuming&&local.syncBound)?null:{fresh:()=>freshness.fresh(),landed:ms=>freshness.landed(ms),reach:()=>navigator.onLine!==false&&!freshness.failing(),check:checkNow});
 setPlus(()=>plusSays(billing,!!link||!!local.syncBound));
 setHostedOpener(()=>void openPanel().catch(error));setHostedSupport(supportChat,pastChats);setHelpSupport(helpPlan);
 setAssistant(()=>link&&billing?.assistant===true&&!aiHidden()?request=>transport.assistant(request):null);
 setAssistantCredit(()=>link?billing?.ai_credit??null:null,()=>void addCredit().catch(error));
 setHostedDevices({change:changeDeviceNames,question:removeQuestion,older:()=>agents?.olderDevices()??new Set(),remove:ids=>removeDevices(ids,async note=>{closeSheet();if(note)message(note);})});
 const lacking=await missingPrimitives(),paying=paymentLink(location.search);
 if(lacking.length){if(paying)void payFromEmail().catch(error);tooOld=!local.syncBound;if(!tooOld)status('error',`This browser lacks ${lacking.join(', ')}; hosted sync cannot run here`);if(waiting())message('Plus can’t be bought or redeemed in this browser, because it can’t run Sync. Open this link in another browser.',{sticky:true});return;}
 try{await resume();}finally{if(paying)void payFromEmail().catch(error);}
}
let resuming:Promise<void>|null=null,resumeWaiting=false,resumeRetry=5000,resumeTimer:ReturnType<typeof setTimeout>|undefined;
function resume():Promise<void>{
 return resuming??=(async()=>{
  const wait=(e:unknown)=>{
   resumeWaiting=true;clearTimeout(resumeTimer);
   const passing=transientFailure(e);
   if(passing){resumeTimer=setTimeout(resumeAgain,resumeRetry);resumeRetry=Math.min(resumeRetry*2,300_000);}
   if(e instanceof HostedApiError||!passing){const p=syncProblem(e);status('error',p.message);logProblem(p.message,p.detail);if(e instanceof HostedFlowError)tellService(ruleOf(e));}else status('offline','Offline: changes are saved here');
  };
  let session:HostedSession|null=null;
  try{await settleRevocation(transport,store).catch(()=>false);session=await resumeSession({transport,store});}catch(e){
   if(transientFailure(e)){wait(e);return;}
   const p=syncProblem(e);logProblem(p.message,p.detail);
   if(keptKeys(e))message(said(e).message,{sticky:true,at:null});
  }
  resumeWaiting=false;clearTimeout(resumeTimer);resumeRetry=5000;
  if(session){status('syncing','Unlocking…');try{await attach(session);}catch(e){if(e instanceof HostedFlowError&&e.message==='Cancelled.')return;if(!link){wait(e);return;}throw e;}offerPairLink();offerWaiting();return;}
  const scope=local.syncBound?local.syncScope:undefined;
  if(scope&&await deletedElsewhere(scope).catch(()=>false)){await accountDeleted(scope);return;}
  status('signed-out','Not signed in');
  offerWaiting();
 })().finally(()=>{resuming=null;});
}
const resumeAgain=()=>{if(resumeWaiting&&!link)void resume().catch(error);};
window.addEventListener('online',resumeAgain);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resumeAgain();});
