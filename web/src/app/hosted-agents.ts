import{aiHidden}from'../hide-ai';
import{type AgentTicket,type Keyring,agentTicketKeys,decodeAgentTicket,encodeAgentTicket,newAgentTicket}from'../e2ee';
import{type HostedSession,openSession}from'../hosted/account';
import{PERSONAS,TIME_PERSONA,connectionPersonas,keepsTime}from'../hosted/agent-journal';
import{type AgentGrant,type AgentHost,type ConnectRequest,agentGrants,grantAgent,revokeGrant,ticketPairing}from'../hosted/agents';
import{makeSkillConnection,skillZip}from'../hosted/skill';
import{HostedApiError,HostedFlowError}from'../hosted/errors';
import type{HostedTransport,PairingView}from'../hosted/transport';
import{escapeHtml as esc}from'../plain-links';
import type{AgentActionRecord}from'../agent-exchange';
import{DESTRUCTIVE_KINDS,GRANT_KINDS,type AuthorityGrant,type AuthorityKind,KIND_ORDER,grantLine,grantWords,kindWords,reviews}from'../agent-authority';
import{changeGrants,changeReviewers,participantAvatar,setAgentMadeConnections,undoAgentActions}from'./agent-exchange';
import{type Shown,allowModel,changeParticipant,etaAfter,healthText,modelFor,participantsShown,previewColour,previewPhoto,setEtaAfter}from'./agent-connections';
import{IMAGE_ACCEPT,participantPhoto}from'./conversation-images';
import{reasonOf,reasons}from'../attach-report';
import{SELF,AGENT_COLOURS,COLOURS,SWATCH_HEX,colourWarnings,initials,isHex,participant,validEmoji,validName,type Hex,type Swatch,parseHex}from'../participants';
import{local,selected}from'./state';
import{timeAndISeen}from'./time-and-i';
import{tryAgain,wakes,setWakeKey}from'./wake';
import{message as refused}from'./dom';
import{connectWake}from'./wake-setup';
import'./hosted-agents.css';

type Current={session:HostedSession;ws:string;keyring:Keyring};
type Persona='claude'|'codex'|typeof TIME_PERSONA;
const CONNECTS:readonly Persona[]=['claude','codex',TIME_PERSONA];
export type AgentSheets={
 transport:HostedTransport;link:()=>Current|null;host:()=>AgentHost|null;round:()=>Promise<void>;
 I:Record<'copy'|'check'|'sync'|'alert',string>;message:(text:string,options?:{quiet?:boolean})=>void;
 sheet:(title:string,body:string,closable?:boolean)=>HTMLDialogElement;choose:(ids:string[])=>Promise<string>;busy:(title:string,text:string)=>unknown;
 problem:(e:unknown)=>void;sure:(at:HTMLElement,question:string,yes:string)=>Promise<boolean>;openPanel:(note?:string)=>Promise<void>;
 wakes:()=>boolean;
};
let ui:AgentSheets;
export const initAgentSheets=(sheets:AgentSheets)=>{ui=sheets;setAgentMadeConnections({list:agentMade,disconnect});};

const icon=(paths:string)=>`<svg class="hosted-icon" viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const G={
 claude:icon('<path d="M10 2.5c.6 3.9 3.6 6.9 7.5 7.5-3.9.6-6.9 3.6-7.5 7.5-.6-3.9-3.6-6.9-7.5-7.5 3.9-.6 6.9-3.6 7.5-7.5Z"/>'),
 codex:icon('<path d="M7.5 3.5C5.5 3.5 5 4.5 5 6v2c0 1-.6 2-2 2 1.4 0 2 1 2 2v2c0 1.5.5 2.5 2.5 2.5M12.5 3.5c2 0 2.5 1 2.5 2.5v2c0 1 .6 2 2 2-1.4 0-2 1-2 2v2c0 1.5-.5 2.5-2.5 2.5"/>'),
 timeandi:icon('<circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.5 1.5"/>'),
 terminal:icon('<rect x="2.5" y="3.5" width="15" height="13" rx="1.5"/><path d="m5.5 8 2.5 2-2.5 2M10 12.5h4"/>'),
 unplug:icon('<path d="M6 7h8v2.5a4 4 0 0 1-8 0ZM8 7V3.5M12 7V3.5M10 13.5V17M3 3l14 14"/>'),
 arrow:icon('<path d="M3.5 10h12M11.5 6l4 4-4 4"/>'),
 plus:icon('<path d="M10 4.5v11M4.5 10h11"/>'),
 trash:icon('<path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6"/>'),
 review:icon('<path d="M3 11.5h4.5l1.5 2h2l1.5-2H17M3 11.5l2-7h10l2 7v4H3z"/><path d="m7.5 7.5 2 2 3.5-4"/>'),
};
const $=<T extends HTMLElement>(selector:string)=>document.querySelector<T>(`#hosted-dialog ${selector}`);
const scopeTitle=(root:string|null)=>root===null?'Whole workspace':local.workspace.tasks.find(t=>t.id===root)?.title??'A removed task';
function scopeSelect(label:string,chosen:string|null,id='hosted-agent-scope'):string{
 const tasks=local.workspace.tasks.filter(t=>t.id===chosen||t.parent===null&&!t.archivedAt&&(t.state==='open'||t.state==='blocked'));
 return `<select id="${id}" aria-label="${esc(label)}"><option value="">Whole workspace</option>${tasks.map(t=>`<option value="${esc(t.id)}"${t.id===chosen?' selected':''}>${esc(t.title)}</option>`).join('')}</select>`;
}
const button=(id:string,label:string,glyph:string,attrs='')=>`<button${id?` id="${id}"`:''} type="button" class="hosted-agent-icon"${attrs} aria-label="${esc(label)}" title="${esc(label)}">${glyph}</button>`;
const face=(s:Shown,title:string)=>`<button type="button" class="hosted-agent-glyph hosted-face" data-participant="${esc(s.id)}" title="${esc(title)}" aria-label="${esc(s.name)}: name, colour and picture">${participantAvatar(s,'hosted-face-avatar')}</button>`;
const grantName=(g:AgentGrant)=>`${participantName(`grant:${g.gid}`)||g.label}: ${scopeTitle(g.root)}`;
const modelLine=(gid:string)=>{const m=modelFor(gid);if(!m)return '';
 const allow=m.behind||m.allowed?` <button type="button" class="hosted-inline" data-model-allow="${esc(gid)}" data-allowed="${m.allowed}">${m.allowed?'Stop allowing':'Allow'}</button>`:'';
 return `<small class="hosted-agent-model"${m.behind?' data-behind':''}>${esc(m.behind?`On ${m.text}`:m.allowed?`${m.text}, any model allowed`:m.text)}${allow}</small>`;};
const bindModels=()=>document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-model-allow]').forEach(b=>b.onclick=()=>void allowModel(b.dataset.modelAllow!,b.dataset.allowed!=='true').catch(ui.problem));
export function refreshModels():void{document.querySelectorAll<HTMLElement>('#hosted-dialog [data-model-of]').forEach(e=>{e.innerHTML=modelLine(e.dataset.modelOf!);});bindModels();}
const agentRow=(g:AgentGrant,s:Shown)=>{const sees=g.root===null?'Can see the whole workspace':`Can see ${scopeTitle(g.root)} and children`,named=participantName(s.id),reviewer=reviews(local.workspace,g.gid),by=ui.host()?.connectedBy(g.gid),contact=ui.host()?.contactOf(g.gid),failed=ui.host()?.failureOf(g.gid),health=failed!==undefined?`<small class="hosted-agent-health hosted-warn" data-failing="true">${esc(`Can’t reach ${participantName(`grant:${g.gid}`)||g.label}: ${failed}`)}</small>`:contact?`<small class="hosted-agent-health" data-listening="${contact.listening}">${esc(healthText(g.gid,named||g.label,contact))}</small>`:'',also=health+(wakes(g.gid)?`<span class="hosted-wake-try"><button type="button" class="hosted-inline" data-wake-again="${esc(g.gid)}">Wake Claude now</button> <small role="status"></small></span>`:'')+`<span data-model-of="${esc(g.gid)}">${modelLine(g.gid)}</span>`+(by?`<small class="hosted-agent-by">Connected by ${esc(byName(by.by,by.by_name))}</small>`:'')+(reviewer?'<small>Reviews other agents’ changes</small>':'');
 const review=button('',reviewer?`Stop ${grantName(g)} reviewing`:`Let ${grantName(g)} review other agents’ changes`,G.review,` data-reviewer="${esc(g.gid)}" aria-pressed="${reviewer}"`);
 return `<li>${face(s,g.label)}<span>${named?`<strong>${esc(named)}</strong><small>${esc(sees)}</small>`:`<strong>${esc(sees)}</strong>`}${also}</span><span class="hosted-row-actions">${review}${button('',`Disconnect ${grantName(g)}`,G.unplug,` data-revoke-agent="${esc(g.gid)}" data-danger`)}</span></li>`;};

const authorityRows=(persona:string)=>{
 const grants=(local.workspace.agentAuthority?.grants??[]).filter(g=>g.persona===persona),name=PERSONAS[persona];
 return `<li class="hosted-agent-authority-head"><strong>All ${esc(name)} connections</strong></li><li class="hosted-agent-authority" data-authority="${esc(persona)}"><span><strong>Allowed without asking</strong>${grants.length?'':`<small>Only what you ask for, tasks it added, and edits to tasks you give it. ${esc(name)} asks first for the rest.</small>`}</span><span class="hosted-row-actions">${button('',`Allow ${name} something without asking`,G.plus,` data-grant-add="${esc(persona)}"`)}</span></li>`
  +grants.map(g=>{const line=grantLine(g,scopeTitle(g.root));return `<li class="hosted-agent-grant-row" data-grant="${esc(g.id)}"><span><strong>${esc(line.where)}</strong><small>${esc(line.what)}</small></span><span class="hosted-row-actions">${button('','Remove',G.trash,` data-grant-remove="${esc(g.id)}" data-danger`)}</span></li>`;}).join('');
};
const connect=(p:Persona)=>`<button id="hosted-agent-${p}" type="button" class="hosted-agent-connect" aria-label="${esc(`Connect ${connectionPersonas[p]}`)}" title="${esc(`Connect ${connectionPersonas[p]}`)}">${G[p]}${esc(connectionPersonas[p]!)}</button>`;
const howTo=(who:string,question=`How do I connect ${who}?`)=>`<button type="button" class="hosted-inline" id="hosted-how-${who.split(' ').at(-1)!.toLowerCase()}" data-ask-help="${esc(question)}">How do I connect ${esc(who)}?</button>`;
const timeRow=(g:AgentGrant)=>{const at=timeAndISeen(g.gid),failed=ui.host()?.failureOf(g.gid),health=failed!==undefined?`<small class="hosted-warn" data-failing="true">${esc(`Can’t reach Time&I: ${failed}`)}</small>`:`<small>${at===null?'Has not checked in today':`Last checked in ${esc(new Date(at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))}`}</small>`;
 return `<li class="hosted-time-and-i" data-time-and-i="${esc(g.gid)}">${G.timeandi}<span><strong>Time&amp;I</strong><small>${g.root===null?'Sees every task’s title':`Sees the titles in ${esc(scopeTitle(g.root))}`}, and records time</small>${health}</span><span class="hosted-row-actions">${button('',`Disconnect Time&I: ${scopeTitle(g.root)}`,G.unplug,` data-revoke-agent="${esc(g.gid)}" data-danger`)}</span></li>`;};
export function agentSection(grants:AgentGrant[]):string{
 const noAi=aiHidden(),add=noAi?`<li class="hosted-agent-add">${G.timeandi}<span><strong>Time&amp;I</strong></span><span class="hosted-row-actions">${connect(TIME_PERSONA)}</span></li>`:`<li class="hosted-agent-add">${G.terminal}<span><strong>Agents</strong></span><span class="hosted-row-actions">${CONNECTS.map(connect).join('')}<button id="hosted-agent-skill" type="button" class="hosted-agent-connect" aria-label="Connect Claude on claude.ai and phone" title="Connect Claude on claude.ai and phone">${G.claude}Claude on claude.ai and phone</button></span></li><li class="hosted-agent-how"><span>${['Claude','Codex','another agent'].map(w=>howTo(w)).join(' ')}</span></li>`,shown=new Set<string>();
 const people=participantsShown(),me=people[0]!,all=[...grants].sort((a,b)=>a.created.localeCompare(b.created)),sorted=all.filter(g=>!keepsTime(g)),rows=sorted.map(g=>agentRow(g,people.find(s=>s.id===`grant:${g.gid}`)!)).join('')+sorted.flatMap(g=>g.personas).filter(p=>!shown.has(p)&&shown.add(p)).map(authorityRows).join('')+all.filter(keepsTime).map(timeRow).join('');
 const after=etaAfter(),steps=[...new Set([5,10,15,30,60,...after===null?[]:[after]])].sort((a,b)=>a-b),eta=`<li class="hosted-agent-eta"><label>Ask for an ETA after <select id="hosted-eta-after"><option value="off"${after===null?' selected':''}>Never</option>${steps.map(n=>`<option value="${n}"${n===after?' selected':''}>${n} minutes</option>`).join('')}</select></label></li>`;
 return `<ul class="hosted-list hosted-agents"><li class="hosted-you">${face(me,SELF)}<span><strong>${SELF}</strong></span></li>${rows}${add}${noAi?'':eta}</ul>`;
}
export function bindAgentSection(act:(id:string,run:(b:HTMLButtonElement)=>Promise<void>)=>void):void{
 for(const p of CONNECTS)act(`hosted-agent-${p}`,()=>connectNow(p,p===TIME_PERSONA?null:selected));
 act('hosted-agent-skill',()=>ui.wakes()?connectWake(ui,`<div class="hosted-agent-grant">${G.claude}<strong>Claude</strong>${G.arrow}${scopeSelect('What Claude can see',selected)}</div>`,()=>connectSkill()):connectSkill());
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-wake-again]').forEach(b=>b.onclick=()=>{const said=b.nextElementSibling as HTMLElement;said.textContent='Starting Claude…';b.disabled=true;void tryAgain(b.dataset.wakeAgain!).then(()=>{said.textContent='Started.';},e=>{said.textContent='';refused((e as Error).message,{sticky:true,at:b});}).finally(()=>{b.disabled=false;});});
 document.getElementById('hosted-eta-after')?.addEventListener('change',e=>setEtaAfter(((v:string)=>v==='off'?null:Number(v))((e.target as HTMLSelectElement).value)));
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-revoke-agent]').forEach(b=>b.onclick=()=>void disconnect(b.dataset.revokeAgent!,b).catch(ui.problem));
 bindModels();
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-reviewer]').forEach(b=>b.onclick=()=>void reviewer(b.dataset.reviewer!,b).catch(ui.problem));
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-grant-add]').forEach(b=>b.onclick=()=>void allow(b.dataset.grantAdd!).catch(ui.problem));
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-grant-remove]').forEach(b=>b.onclick=()=>void forbid(b.dataset.grantRemove!).catch(ui.problem));
 document.querySelectorAll<HTMLButtonElement>('#hosted-dialog [data-participant]').forEach(b=>b.onclick=()=>void describe(b.dataset.participant!).catch(ui.problem));
}
const participantName=(id:string)=>participant(local.workspace,id as Shown['id'])?.name??'';
const COLOUR_NAMES:Readonly<Record<Swatch,string>>={blue:'Blue',teal:'Teal',green:'Green',purple:'Purple',pink:'Pink',orange:'Orange',red:'Red',graphite:'Graphite'};
async function describe(id:string):Promise<void>{
 const people=participantsShown(),before=people.find(s=>s.id===id)!,owner=id==='owner',plain=owner?'Initials':'Symbol';
 const others=people.filter(s=>s.id!==id).map(s=>[s.name,s.colour] as const);
 const start=isHex(before.colour)?before.colour:before.unpicked?'#6b55e0':SWATCH_HEX[before.colour];
 let own:Hex|null=isHex(before.colour)?before.colour:null,photo=before.photo,photoSays='',reading=false,usingDefault=false,hexBad=false;
 ui.sheet(owner?SELF:before.name,`<p class="hosted-agent-step"><span id="hosted-face-preview">${participantAvatar(before,'hosted-face-avatar')}</span></p>
  <label class="hosted-grant-field">Name <input id="hosted-face-name" maxlength="40" autocomplete="${owner?'name':'off'}" value="${esc(participantName(id))}" placeholder="${esc(owner?'For your initials':before.label??'')}"></label>
  <fieldset class="hosted-colours"><legend>Colour</legend>${(owner?COLOURS:AGENT_COLOURS).map(c=>`<label data-colour="${c}" title="${COLOUR_NAMES[c]}"><input type="radio" name="hosted-colour" value="${c}" aria-label="${COLOUR_NAMES[c]}"${!before.unpicked&&c===before.colour?' checked':''}></label>`).join('')}<label class="hosted-colour-any" title="Any colour"${own?` data-colour="${own}"`:''}><input type="color" id="hosted-face-colour" value="${start}" aria-label="Any colour"></label><span class="hosted-hex"><span aria-hidden="true">Hex</span><input id="hosted-face-hex" type="text" inputmode="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Hex" aria-describedby="hosted-face-hexsays" placeholder="#rrggbb" value="${start}"></span></fieldset>
  <p class="hosted-grant-says" id="hosted-face-hexsays" role="status"></p>
  <p class="hosted-grant-says" id="hosted-face-default"${before.brand?'':' hidden'}><span>Default for ${esc(before.brand?.name??'')}</span> <button id="hosted-face-usedefault" type="button" class="hosted-quiet" hidden>Use default</button></p>
  <p class="hosted-grant-says" id="hosted-face-warn" role="status"></p>
  <fieldset class="hosted-face-picture"><legend>Picture</legend><label class="hosted-agent-connect hosted-face-pick">Choose photo<input type="file" id="hosted-face-file" accept="${IMAGE_ACCEPT}"></label><button id="hosted-face-remove" type="button" class="hosted-quiet"${photo?'':' hidden'}>Remove photo</button><input id="hosted-face-emoji" maxlength="16" value="${esc(before.emoji??'')}" placeholder="Emoji" aria-label="Picture: one emoji, or empty for ${plain.toLowerCase()}"></fieldset>
  <p class="hosted-grant-says" id="hosted-face-says" role="status"></p>
  <div class="hosted-actions"><button id="hosted-face-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-face-save" type="button" class="primary">Save</button></div>`);
 const swatch=()=>$<HTMLInputElement>('input[name="hosted-colour"]:checked')?.value as Swatch|undefined,unpicked=()=>!!before.unpicked&&!own&&!swatch();
 const read=()=>{const name=$<HTMLInputElement>('#hosted-face-name')!.value.trim(),emoji=$<HTMLInputElement>('#hosted-face-emoji')!.value.trim();return {name:name||undefined,emoji:emoji||undefined,photo,colour:own??swatch()??before.colour};};
 const useDefaultShown=()=>{const button=$<HTMLButtonElement>('#hosted-face-usedefault');if(button&&before.brand)button.hidden=participant(local.workspace,before.id)?.colour===undefined||usingDefault;};
 const says=()=>{
  const c=read(),bad=c.name!==undefined&&!validName(c.name)?'Use at most 40 characters for the name.':c.emoji!==undefined&&!validEmoji(c.emoji)?'Use one emoji for the picture, or leave it empty.':'';
  $('#hosted-face-says')!.textContent=bad||photoSays;$<HTMLButtonElement>('#hosted-face-save')!.disabled=!!bad||reading||hexBad;
  $('#hosted-face-warn')!.textContent=unpicked()?'':colourWarnings(c.colour,others).join(' ');
  $('#hosted-face-remove')!.hidden=!photo;
  useDefaultShown();
  previewColour(c.colour);
  $('#hosted-face-preview')!.innerHTML=participantAvatar({...before,colour:c.colour,unpicked:unpicked(),emoji:c.emoji,photo,src:previewPhoto(photo),initials:owner&&c.name?initials(c.name):undefined},'hosted-face-avatar');
 };
 says();
 $('.hosted-content')?.addEventListener('input',says);
 const any=$<HTMLInputElement>('#hosted-face-colour')!,anyLabel=any.parentElement!,hexField=$<HTMLInputElement>('#hosted-face-hex')!,radios=[...document.querySelectorAll<HTMLInputElement>('#hosted-dialog input[name="hosted-colour"]')];
 let anyValue=any.value;
 const choose=(value:Hex,from:'picker'|'hex'|'swatch'):void=>{
  const swatch=(owner?COLOURS:AGENT_COLOURS).find(c=>SWATCH_HEX[c]===value);usingDefault=!!before.brand&&value===before.brand.colour;hexBad=false;
  radios.forEach(r=>r.checked=r.value===swatch);own=swatch?null:value;if(own)anyLabel.dataset.colour=own;else delete anyLabel.dataset.colour;
  any.value=anyValue=value;if(from!=='hex')hexField.value=value;showHexError(false);says();
 };
 any.addEventListener('input',()=>{const value=any.value.toLowerCase() as Hex;if(value!==anyValue)choose(value,'picker');});
 function showHexError(bad:boolean):void{$('#hosted-face-hexsays')!.textContent=bad?'Use 3 or 6 hex digits':'';if(bad)hexField.setAttribute('aria-invalid','true');else hexField.removeAttribute('aria-invalid');}
 const commitHex=(report:boolean):void=>{
  const value=parseHex(hexField.value);
  if(!value){hexBad=true;showHexError(report);says();return;}
  hexField.value=value;if(value!==anyValue)choose(value,'hex');else{hexBad=false;showHexError(false);says();}
 };
 hexField.addEventListener('input',()=>{
  showHexError(false);
  const value=parseHex(hexField.value);hexBad=!value;
  if(value&&/^#?[0-9a-f]{6}$/i.test(hexField.value.trim()))choose(value,'hex');else says();
 });
 hexField.addEventListener('change',()=>commitHex(true));
 hexField.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commitHex(true);}});
 $('#hosted-face-save')!.addEventListener('click',()=>{if(!hexBad)commitHex(false);});
 radios.forEach(r=>r.addEventListener('change',()=>choose(SWATCH_HEX[r.value as Swatch],'swatch')));
 const useDefault=$<HTMLButtonElement>('#hosted-face-usedefault')!;
 useDefault.addEventListener('click',()=>{if(!before.brand)return;choose(before.brand.colour,'picker');hexField.focus();});
 const file=$<HTMLInputElement>('#hosted-face-file')!;
 file.addEventListener('change',()=>{
  const chosen=file.files?.[0];file.value='';if(!chosen)return;
  reading=true;photoSays='Preparing photo…';says();
  const here=()=>$('#hosted-face-file')===file;
  void participantPhoto(chosen).then(p=>{if(here()){photo=p;photoSays='';}},e=>{if(here())photoSays=`${chosen.name||'This file'} ${reasonOf(e)}.${reasonOf(e)===reasons.type?' Choose a JPEG, PNG, WebP or GIF photo.':''}`;}).finally(()=>{if(here()){reading=false;says();}});
 });
 $('#hosted-face-remove')!.addEventListener('click',()=>{photo=undefined;photoSays='';says();$('#hosted-face-file')?.focus();});
 const choice=await ui.choose(['hosted-face-save','hosted-face-cancel']).catch(()=>null);
 if(choice!=='hosted-face-save'){if(choice)await ui.openPanel();return;}
 const chosen=read(),kept=!usingDefault&&(before.unpicked?!unpicked():participant(local.workspace,before.id)?.colour!==undefined||chosen.colour!==before.colour);
 await changeParticipant(before.id,{...chosen,colour:kept?chosen.colour:undefined});
 await ui.openPanel('Saved.');
}
const KIND_LABELS:Readonly<Record<AuthorityKind,string>>={close:'Close',return:'Give back',assign:'Reassign',edit:'Edit',move:'Move',schedule:'Reschedule',delegate:'Assign to others',delete:'Delete',connect:'Connect other agents'};
const CONSEQUENCES:Readonly<Record<typeof DESTRUCTIVE_KINDS[number],string>>={connect:'May connect other agents to tasks it can see, with no more than its own permissions.',delegate:'Hands tasks to you or to another agent, who then sees them as theirs.',delete:'Removes tasks from every device. Undo in Review puts them back.'};
async function allow(persona:string):Promise<void>{
 const name=PERSONAS[persona];
 ui.sheet(`Allow ${name} without asking`,`<fieldset class="hosted-grant-kinds"><legend>${esc(name)} may</legend>${KIND_ORDER.map(k=>`<label><input type="checkbox" name="hosted-grant-kind" value="${k}">${KIND_LABELS[k]}</label>`).join('')}</fieldset>
  <fieldset class="hosted-grant-kinds hosted-grant-destructive"><legend>Only if you mean it</legend>${DESTRUCTIVE_KINDS.map(k=>`<label><input type="checkbox" name="hosted-grant-kind" value="${k}"><span>${KIND_LABELS[k]}<small>${CONSEQUENCES[k]}</small></span></label>`).join('')}</fieldset>
  <fieldset class="hosted-grant-of"><legend>Whose tasks</legend>${([['own','Its own'],['held','It holds'],['any','Any']] as const).map(([v,l])=>`<label><input type="radio" name="hosted-grant-of" value="${v}"${v==='own'?' checked':''}>${l}</label>`).join('')}</fieldset>
  <label class="hosted-grant-field">Where ${scopeSelect(`Where ${name} may do it`,selected,'hosted-grant-root')}</label>
  <label class="hosted-grant-field">Until <input type="date" id="hosted-grant-until" aria-label="Until (empty: until removed)"></label>
  <p class="hosted-grant-says" id="hosted-grant-says" role="status"></p>
  <div class="hosted-actions"><button id="hosted-grant-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-grant-save" type="button" class="primary" disabled>Allow</button></div>`);
 const read=():Omit<AuthorityGrant,'id'|'at'>=>{
  const date=$<HTMLInputElement>('#hosted-grant-until')!.valueAsDate;
  return {persona,kinds:GRANT_KINDS.filter(k=>$<HTMLInputElement>(`input[name="hosted-grant-kind"][value="${k}"]`)!.checked),root:$<HTMLSelectElement>('#hosted-grant-root')!.value||null,
   of:$<HTMLInputElement>('input[name="hosted-grant-of"]:checked')!.value as AuthorityGrant['of'],until:date?new Date(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1).getTime():null};
 };
 const says=()=>{const g=read();$<HTMLButtonElement>('#hosted-grant-save')!.disabled=!g.kinds.length;$('#hosted-grant-says')!.textContent=g.kinds.length?grantWords(g,scopeTitle(g.root)):'Choose what it may do.';};
 says();
 $('.hosted-content')?.addEventListener('change',says);
 const choice=await ui.choose(['hosted-grant-save','hosted-grant-cancel']).catch(()=>null);
 if(choice!=='hosted-grant-save'){if(choice)await ui.openPanel();return;}
 const grant={id:crypto.randomUUID(),...read(),at:Date.now()};
 await changeGrants(grants=>[...grants,grant]);
 await ui.openPanel(`${name}: ${grantWords(grant,scopeTitle(grant.root))}.`);
}
async function reviewer(gid:string,at:HTMLElement):Promise<void>{
 const g=ui.host()?.grants.find(x=>x.gid===gid);if(!g)return;
 const name=participantName(`grant:${gid}`)||g.label;
 if(reviews(local.workspace,gid)){
  if(!await ui.sure(at,`Stop ${name} reviewing?`,'Stop'))return;
  await changeReviewers(list=>list.filter(r=>r.gid!==gid));
  await ui.openPanel(`${name} no longer reviews.`);return;
 }
 ui.sheet(`Let ${name} review`,`<p>${esc(name)} may approve, undo or flag what other agents did, as you would in Review. It never reviews its own changes.</p><p>Flagged lines come first in Review, with its reason. Everything it decides is listed under “Reviewed by ${esc(name)}” in Review, where you can reverse it.</p><div class="hosted-actions"><button id="hosted-reviewer-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-reviewer-allow" type="button" class="primary">Allow</button></div>`);
 const choice=await ui.choose(['hosted-reviewer-allow','hosted-reviewer-cancel']).catch(()=>null);
 if(choice!=='hosted-reviewer-allow'){if(choice)await ui.openPanel();return;}
 await changeReviewers(list=>[...list,{id:crypto.randomUUID(),gid,at:Date.now()}]);
 await ui.openPanel(`${name} reviews other agents’ changes.`);
}
async function forbid(id:string):Promise<void>{
 await changeGrants(grants=>grants.filter(g=>g.id!==id));
 await ui.openPanel('Removed.');
}

function copyButton(text:string,copied?:Promise<void>):void{
 const b=$<HTMLButtonElement>('#hosted-copy-command')!,done=()=>{b.innerHTML=ui.I.check;b.dataset.copied='';};
 copied?.then(done,()=>{});
 b.onclick=()=>void navigator.clipboard.writeText(text).then(done).catch(ui.problem);
}
type Outcome={kind:'claimed'}|{kind:'stopped';text:string;why:string}|{kind:'failed';error:unknown};
type Pending={persona:Persona;ticket:AgentTicket;scope:string|null;until:number;keys:{id:string;macKey:Uint8Array};view:PairingView|null;on:((o:Outcome)=>boolean)|null;asked?:ConnectRequest&{why?:string}};
const KEPT='taskandeye-agent-pending-v1',waiting=new Map<string,Pending>();
let pollTimer:ReturnType<typeof setTimeout>|undefined,polling=false;
const keep=()=>{
 const list=[...waiting.values()].filter(p=>!p.asked).map(p=>({persona:p.persona,ticket:encodeAgentTicket(p.ticket),scope:p.scope,until:p.until}));
 if(list.length)localStorage.setItem(KEPT,JSON.stringify(list));else localStorage.removeItem(KEPT);
};
const asks=()=>document.querySelector<HTMLElement>('#hosted-agent-asks');
function forget(p:Pending):void{
 waiting.delete(p.keys.id);p.ticket.secret.fill(0);keep();
 asks()?.querySelector(`[data-ticket="${p.keys.id}"]`)?.remove();if(!asks()?.children.length)asks()?.remove();
}
function schedule():void{
 clearTimeout(pollTimer);pollTimer=undefined;
 if(polling||document.visibilityState!=='visible'||![...waiting.values()].some(p=>!p.view)||!ui.link())return;
 pollTimer=setTimeout(()=>void poll(),2000);
}
function end(p:Pending,text:string,why=text):void{
 forget(p);
 if(!p.on?.({kind:'stopped',text,why}))ui.message(`${connectionPersonas[p.persona]} was not connected: ${why}`,{quiet:true});
}
async function poll():Promise<void>{
 clearTimeout(pollTimer);pollTimer=undefined;
 if(polling)return;
 polling=true;
 try{
  const current=ui.link();
  for(const p of[...waiting.values()]){
   if(p.view||!current||current.session.u.acct!==p.ticket.acct||!waiting.has(p.keys.id))continue;
   if(Date.now()>p.until){if(p.asked)forget(p);else end(p,'Expired',`the ticket expired.`);continue;}
   try{
    const view=await ticketPairing(ui.transport,p.ticket.acct,p.keys);
    if(view&&waiting.has(p.keys.id)){p.view=view;if(p.asked)await sealAsked(p).catch(e=>{forget(p);ui.problem(e);});else if(!p.on?.({kind:'claimed'}))ask(p);}
   }catch(e){
    if(e instanceof HostedFlowError)end(p,'Not connected',e.message);
    else if(!(e instanceof HostedApiError&&(e.retriable||e.status===429))){forget(p);if(!p.on?.({kind:'failed',error:e}))ui.problem(e);}
   }
  }
 }finally{polling=false;schedule();}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void poll();else{clearTimeout(pollTimer);pollTimer=undefined;}});
export function resumeAgentTickets():void{
 const acct=ui.link()?.session.u.acct;
 if(!acct)return;
 let list:{persona:Persona;ticket:string;scope:string|null;until:number}[]=[];
 try{list=JSON.parse(localStorage.getItem(KEPT)??'[]');}catch{localStorage.removeItem(KEPT);}
 void Promise.all(list.map(async x=>{
  try{
   const ticket=decodeAgentTicket(x.ticket),keys=await agentTicketKeys(ticket.secret);
   if(waiting.has(keys.id)||ticket.acct!==acct||!CONNECTS.includes(x.persona))return;
   waiting.set(keys.id,{persona:x.persona,ticket,scope:x.scope,until:x.until,keys,view:null,on:null});
  }catch{}
 })).then(()=>{keep();void poll();});
}
const asked=new Set<string>();
export async function watchAgentTickets():Promise<void>{
 const current=ui.link(),requests=ui.host()?.connectRequests()??[];
 if(!current)return;
 for(const p of[...waiting.values()])if(p.asked&&!requests.some(r=>r.id===p.asked!.id))forget(p);
 for(const r of requests){
  if(asked.has(r.id)||!['claude','codex'].includes(r.persona))continue;
  asked.add(r.id);
  try{
   const ticket=decodeAgentTicket(r.ticket),keys=await agentTicketKeys(ticket.secret);
   if(ticket.acct!==current.session.u.acct||waiting.has(keys.id))continue;
   waiting.set(keys.id,{persona:r.persona as Persona,ticket,scope:r.task,until:r.until,keys,view:null,on:null,asked:r});
  }catch{}
 }
 void poll();
}
const byName=(gid:string,then:string)=>{const g=ui.host()?.grants.find(x=>x.gid===gid);return g?`${participantName(`grant:${gid}`)||g.label} · ${scopeTitle(g.root)}`:then;};
async function sealAsked(p:Pending):Promise<void>{
 const current=ui.link(),host=ui.host(),a=p.asked!,view=p.view!;
 const why=!current||!host?'Task&I is not ready here.':host.connectRefusal(a.by,a.id);
 if(why){a.why=why;ask(p);return;}
 const gid=crypto.randomUUID(),by=byName(a.by,'An agent');
 try{await host!.connectSealing(a.by,a.id,gid);}catch{forget(p);return;}
 try{await grantAgent({session:current!.session,transport:ui.transport,keyring:current!.keyring,ws:current!.ws},view,{root:a.task,personas:[p.persona],label:a.label??undefined,gid});}
 finally{forget(p);}
 current!.session=await openSession(ui.transport,current!.session.u,current!.session.device);
 host!.setGrants(await agentGrants(current!.session,current!.keyring));
 await host!.connectLimits(gid,{by:a.by,by_name:by,agent:a.agent,kinds:a.kinds,task:a.task}).catch(()=>{});
 void ui.round();
 ui.message(`${by} connected ${a.label??connectionPersonas[p.persona]} to ${scopeTitle(a.task)}. Review lists it, with Disconnect.`,{quiet:true});
}
function agentMade():{gid:string;line:string}[]{
 const host=ui.host();if(!host)return [];
 return host.grants.flatMap(g=>{const by=host.connectedBy(g.gid);return by?[{gid:g.gid,at:by.at,line:`Connected by ${byName(by.by,by.by_name)}: ${participantName(`grant:${g.gid}`)||g.label} on ‘${scopeTitle(by.task)}’, may ${by.kinds.length?kindWords(by):'do nothing without asking'}`}]:[];}).sort((a,b)=>b.at-a.at).map(({gid,line})=>({gid,line}));
}
export function dropAgentTickets():void{
 for(const p of waiting.values())p.ticket.secret.fill(0);
 waiting.clear();clearTimeout(pollTimer);pollTimer=undefined;localStorage.removeItem(KEPT);asks()?.remove();
}
function ask(p:Pending):void{
 const name=connectionPersonas[p.persona],asker=p.asked?` ${byName(p.asked.by,'An agent')} asked for this; it was not connected by itself: ${p.asked.why}`:'',box=asks()??document.body.appendChild(Object.assign(document.createElement('div'),{id:'hosted-agent-asks'})),row=document.createElement('div');
 row.className='hosted-agent-ask';row.dataset.ticket=p.keys.id;row.setAttribute('role','status');
 row.innerHTML=`${G[p.persona]}<span>${esc(name)}${p.persona===TIME_PERSONA?'':' (agent)'} wants to connect: ${esc(scopeTitle(p.scope))}.${esc(asker)}</span><button type="button" class="primary" data-ask="connect">Connect</button><button type="button" class="hosted-quiet" data-ask="later">Not now</button>`;
 row.querySelector<HTMLButtonElement>('[data-ask="connect"]')!.onclick=()=>{row.remove();if(!asks()?.children.length)asks()?.remove();void offer(p).catch(ui.problem);};
 row.querySelector<HTMLButtonElement>('[data-ask="later"]')!.onclick=()=>{const view=p.view;forget(p);if(view)void ui.transport.pairCancel(view.pid).catch(()=>{});};
 box.append(row);
}
async function offer(p:Pending):Promise<void>{
 const current=ui.link()!,name=connectionPersonas[p.persona],view=p.view!;
 let root:string|null=null;
 try{
  ui.sheet(`Connect ${name}`,`${grantRow(p.persona,p.scope)}<div class="hosted-actions"><button id="hosted-connect" type="button" class="primary">Connect</button></div>`);
  if(!await ui.choose(['hosted-connect']).catch(()=>null)){await ui.transport.pairCancel(view.pid).catch(()=>{});return;}
  root=chosenScope();
  ui.busy(`Connect ${name}`,'Connecting…');
  await grantAgent({session:current.session,transport:ui.transport,keyring:current.keyring,ws:current.ws},view,{root,personas:[p.persona]});
 }finally{forget(p);}
 current.session=await openSession(ui.transport,current.session.u,current.session.device);
 ui.host()?.setGrants(await agentGrants(current.session,current.keyring));
 void ui.round();
 ui.sheet('Connected',`<p class="hosted-agent-step" id="hosted-agent-connected">${ui.I.check}${G[p.persona]}<span>${esc(scopeTitle(root))}</span></p><div class="hosted-actions"><button id="hosted-finished" type="button" class="primary">Done</button></div>`,false);
 await ui.choose(['hosted-finished']);
 await ui.openPanel();
}
const grantRow=(persona:Persona,root:string|null)=>`<div class="hosted-agent-grant">${G[persona]}<strong>${esc(connectionPersonas[persona])}</strong>${G.arrow}${scopeSelect(`What ${connectionPersonas[persona]} can see`,root)}</div>`;
const chosenScope=()=>$<HTMLSelectElement>('#hosted-agent-scope')?.value||null;
async function connectNow(persona:Persona,scope:string|null=selected):Promise<void>{
 const current=ui.link()!,ticket=newAgentTicket(current.session.u.acct),name=connectionPersonas[persona];
 const command=`curl -fsSo ~/.taskandeye/agent.mjs --create-dirs ${location.origin}/taskandeye-agent.mjs && node ~/.taskandeye/agent.mjs connect ${persona} ${location.origin} ${encodeAgentTicket(ticket)}`;
 const copied=navigator.clipboard.writeText(command);
 let p:Pending|undefined;
 try{
  ui.sheet(`Connect ${name}`,`${grantRow(persona,scope)}<p class="hosted-agent-step" id="hosted-agent-wait" role="status"><span>${persona===TIME_PERSONA?'Paste this into Terminal on the Mac Time&amp;I runs on':`Paste this into ${esc(name)}`}</span>${button('hosted-copy-command','Copy',ui.I.copy)}<span class="hosted-agent-spin" aria-label="Waiting">${ui.I.sync}</span></p><pre id="hosted-agent-command" class="hosted-agent-command">${esc(command)}</pre>${persona===TIME_PERSONA?'':`<p>${howTo(name!,`How do I connect ${persona==='claude'?'Claude Code':name}?`)}</p>`}`);
  copyButton(command,copied);
  const closed=ui.choose([]).then(()=>'closed' as const,()=>'closed' as const),wait=$('#hosted-agent-wait')!;
  p={persona,ticket,scope,until:Date.now()+600_000,keys:await agentTicketKeys(ticket.secret),view:null,on:null};
  const pending=p,outcome=new Promise<Outcome>(resolve=>{pending.on=o=>{if(!wait.isConnected){pending.on=null;return false;}resolve(o);return true;};});
  waiting.set(p.keys.id,p);keep();void poll();
  const result=await Promise.race([outcome,closed]);
  p.on=null;
  if(result==='closed'||!wait.isConnected)return;
  if(result.kind==='failed')throw result.error;
  if(result.kind==='stopped'){
   const again=chosenScope();
   $('#hosted-agent-command')?.remove();
   wait.innerHTML=`<span class="hosted-agent-glyph" title="${esc(result.why)}">${ui.I.alert}</span><span>${esc(result.text)}</span>${button('hosted-agent-again','Copy a new command',ui.I.sync)}`;wait.dataset.state='stopped';
   $<HTMLButtonElement>('#hosted-agent-again')!.onclick=()=>void connectNow(persona,again).catch(ui.problem);
   return;
  }
  p.scope=chosenScope();keep();
 }catch(e){
  if(p&&waiting.has(p.keys.id))forget(p);
  throw e;
 }
 await offer(p);
}
async function connectSkill(scope:string|null=selected):Promise<void>{
 const current=ui.link()!;
 ui.sheet('Connect Claude on claude.ai and phone',`<div class="hosted-agent-grant">${G.claude}<strong>Claude</strong>${G.arrow}${scopeSelect('What Claude can see',scope)}</div><p>First check in claude.ai, under Settings › Capabilities, that there is a list called Additional allowed domains. If it isn’t there, Claude can’t reach Task&amp;I from claude.ai, so connect Claude Code instead. ${howTo('Claude')}</p><p>This makes a skill file holding the keys that let Claude see this. Keep it private; Disconnect ends it.</p><div class="hosted-actions"><button id="hosted-skill-cancel" type="button" class="hosted-quiet">Cancel</button><button id="hosted-skill-make" type="button" class="primary">Make the skill</button></div>`);
 if(await ui.choose(['hosted-skill-make','hosted-skill-cancel']).catch(()=>null)!=='hosted-skill-make'){await ui.openPanel();return;}
 const root=$<HTMLSelectElement>('#hosted-agent-scope')?.value||null;
 ui.busy('Connect Claude on claude.ai and phone','Making the skill…');
 const agent=await fetch('/taskandeye-agent.mjs');
 if(!agent.ok)throw new Error('The agent program could not be fetched.');
 const made=await makeSkillConnection({session:current.session,transport:ui.transport,keyring:current.keyring,ws:current.ws,origin:location.origin},root);
 const file=URL.createObjectURL(new Blob([skillZip(location.origin,made.connection,new Uint8Array(await agent.arrayBuffer())) as BlobPart],{type:'application/zip'}));
 try{
  current.session=await openSession(ui.transport,current.session.u,current.session.device);
  ui.host()?.setGrants(await agentGrants(current.session,current.keyring));
  void ui.round();
  ui.sheet('Claude skill ready',`<p class="hosted-agent-step" id="hosted-agent-connected">${ui.I.check}${G.claude}<span>${esc(scopeTitle(root))}</span></p><a id="hosted-skill-download" class="primary" href="${file}" download="taskandi-skill.zip">Download taskandi-skill.zip</a><ol><li>In claude.ai, Settings › Capabilities: turn on Code execution and file creation (or Create and edit files) and Allow network egress, and under Additional allowed domains add ${esc(location.host)}.</li><li>Plugins › Add › Upload plugin, and choose taskandi-skill.zip. If you see Customize instead: Customize › Skills › + › Create skill › Upload a skill.</li><li>Ask Claude: what's on my Task&amp;I?</li></ol><div class="hosted-actions"><button id="hosted-finished" type="button" class="primary">Done</button></div>`,false);
  await ui.choose(['hosted-finished']);
 }finally{URL.revokeObjectURL(file);}
 await ui.openPanel();
}
function undoFirst(at:HTMLElement,question:string):Promise<'undo'|'keep'|null>{
 const li=at.closest('li')!;
 li.className='hosted-confirming';li.innerHTML=`<strong class="hosted-ask">${esc(question)}</strong><span class="hosted-row-actions"><button type="button" class="hosted-quiet" id="hosted-confirm-no">Cancel</button><button type="button" class="hosted-verb" data-tone="accent" id="hosted-undo-disconnect">Undo all, then disconnect</button><button type="button" class="hosted-verb" data-tone="danger" id="hosted-confirm">Disconnect</button></span>`;
 li.querySelector<HTMLButtonElement>('#hosted-undo-disconnect')!.focus();
 return new Promise(resolve=>{
  li.querySelector<HTMLButtonElement>('#hosted-undo-disconnect')!.onclick=()=>resolve('undo');
  li.querySelector<HTMLButtonElement>('#hosted-confirm')!.onclick=()=>resolve('keep');
  li.querySelector<HTMLButtonElement>('#hosted-confirm-no')!.onclick=()=>{resolve(null);void ui.openPanel().catch(ui.problem);};
 });
}
async function disconnect(gid:string,at:HTMLElement):Promise<void>{
 const current=ui.link()!,g=ui.host()?.grants.find(x=>x.gid===gid),name=g?grantName(g):'this agent',j=ui.host()?.journal(gid);
 const unreviewed=j?Object.values(j.actions).filter(a=>a.applied_at!==null&&a.undone_at===null&&!Object.hasOwn(j.reviews,'actions:'+a.id)) as AgentActionRecord[]:[];
 const choice=unreviewed.length?await undoFirst(at,`Disconnect ${name}? ${unreviewed.length} of its changes ${unreviewed.length===1?'is':'are'} not reviewed.`):await ui.sure(at,`Disconnect ${name}?`,'Disconnect')?'keep':null;
 if(!choice)return;
 let undone='';
 if(choice==='undo'){ui.busy('Disconnect','Undoing…');const result=await undoAgentActions(unreviewed);undone=`, ${result.undone} undone${result.changed.length?`, ${result.changed.length} changed since`:''}`;}
 ui.busy('Disconnect',`Disconnecting ${name}…`);
 current.keyring=await revokeGrant(current.session,ui.transport,current.keyring,current.ws,gid);
 await changeParticipant(`grant:${gid}`,null);
 const woken=wakes(gid);if(woken)await setWakeKey(gid,null);
 if(reviews(local.workspace,gid))await changeReviewers(list=>list.filter(r=>r.gid!==gid));
 current.session=await openSession(ui.transport,current.session.u,current.session.device);
 ui.host()?.setGrants(await agentGrants(current.session,current.keyring));
 await ui.openPanel(`${name} disconnected${undone}${woken?'. Task&I has forgotten its key. At claude.ai/code/routines, delete the scheduled task too':''}`);
}
