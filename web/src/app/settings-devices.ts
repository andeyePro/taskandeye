import{validate,type Workspace}from'../model';
import{KINDS_SHOWN,deviceLabel,deviceTag}from'../platform';
import{escapeHtml as esc}from'../plain-links';
import{addUnlinkedDevice,hiddenKinds,linkQuestion,linkUnlinkedDevice,removeUnlinkedDevice,renameProblem,renameUnlinkedDevice,setDeviceName,setKindHidden,unlinkedDevices,unlinkedQuestion}from'../device-names';
import{choosableDevices,deviceName,ownDevices,takenNames,unlinkedTie}from'../priority-navigation';
import{hostedDevices,openAccount}from'./hosted-chip';
import{error}from'./dom';
import{commit,local,render,workspaceView}from'./state';
import'./settings-devices.css';

// What each kind matches (platform.ts deviceNames).
const GLOSS:Readonly<Record<string,string>>={computer:'Any Mac, Windows PC or other computer',phone:'Any iPhone or Android phone',tablet:'Any iPad or Android tablet',mac:'Any Mac',windows:'Any Windows PC',iphone:'Any iPhone',android:'Any Android phone or tablet',ipad:'Any iPad'};
const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const EDIT=icon('<path d="M4 16l.8-3.6L13 4.2l2.8 2.8-8.2 8.2Z"/><path d="M11.2 6l2.8 2.8"/>'),TRASH=icon('<path d="M4 6h12M8 6V4h4v2M5.5 6l1 10h7l1-10"/>'),ALERT=icon('<path d="M10 3 2.5 16.5h15Z"/><path d="M10 8v4M10 14.2v.3"/>');

// One row asks at a time: a name with Cancel and Save, or a question that starts on its No.
type Asking={kind:'rename';id:string;value:string;problem:string}|{kind:'add';value:string;problem:string}|{kind:'remove';id:string;ids:string[];unlinked:boolean}|{kind:'link';id:string};
function change(f:(w:Workspace)=>boolean):Promise<void>{
 const hosted=hostedDevices();if(hosted)return hosted.change(f);
 const id=local.workspace.id,view=workspaceView;
 // Drawn at once, as Settings' own switches are: a background redraw waits out the scroll that opened Settings at the row.
 return commit(c=>{if(c.workspace.id!==id)return null;const next=structuredClone(c.workspace);return f(next)?{...c,workspace:validate(next),dirty:true}:null;},true,{view}).then(()=>render());
}
const usedBy=(w:Workspace,kind:string)=>w.tasks.filter(t=>t.state!=='done'&&t.state!=='dropped'&&t.tags?.some(tag=>deviceTag(tag)===kind)).length;
const nameField=(value:string,problem:string,label:string)=>`<div class="device-row asking"><input id="settings-device-name" aria-label="${label}" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(value)}" aria-describedby="settings-device-name-error"${problem?' aria-invalid="true"':''}><span class="settings-actions"><button type="button" class="settings-quiet" data-ask-no>Cancel</button><button type="button" class="settings-verb" data-tone="accent" data-save-name>Save</button></span><p id="settings-device-name-error" class="settings-error" role="alert">${problem?`${ALERT}<span>${esc(problem)}</span>`:''}</p></div>`;
const question=(text:string,no:string,yes:string,tone:'danger'|'accent')=>`<div class="device-row asking"><strong>${esc(text)}</strong><span class="settings-actions"><button type="button" class="settings-quiet" data-ask-no>${no}</button><button type="button" class="settings-verb" data-tone="${tone}" data-ask-yes>${yes}</button></span></div>`;
function folded(w:Workspace,id:string):string[]{
 const{here,devices}=ownDevices()!,named=new Set(w.deviceNames?.map(d=>d.id)),d=devices.find(x=>x.id===id)!;
 return named.has(id)?[id]:devices.filter(x=>x.id!==here&&!named.has(x.id)&&x.label===d.label).map(x=>x.id);
}
function devicesSection(w:Workspace,asking:Asking|null):string{
 const own=ownDevices(),hosted=hostedDevices();
 if(!hosted)return '';
 const head='<h4 id="settings-own-devices">Your devices</h4>';
 if(!own)return `<section class="settings-section" aria-labelledby="settings-own-devices">${head}<p class="settings-note">Sign in with the cloud icon to name your devices and tie tasks to one of them.</p></section>`;
 const row=(id:string,body:string)=>asking?.kind==='rename'&&asking.id===id?nameField(asking.value,asking.problem,'Device name')
  :asking?.kind==='remove'&&asking.id===id?question(asking.unlinked?unlinkedQuestion(w,id):hosted.question(asking.ids),'Cancel','Remove','danger')
  :asking?.kind==='link'&&asking.id===id?question(linkQuestion(deviceName(w,own.here)!,deviceName(w,id)!),'No','Yes','accent'):body;
 const actions=(id:string,name:string,remove:string)=>`<span class="settings-actions"><button type="button" class="settings-icon" data-rename="${esc(id)}" aria-label="Rename ${esc(name)}" title="Rename">${EDIT}</button>${remove}</span>`;
 const older=hosted.older?.()??new Set<string>();
 const rows=choosableDevices(w).map(({id,name})=>{
  const ids=id===own.here?[]:folded(w,id),label=ids.length>1?`Remove all ${ids.length} ${name}`:`Remove ${name}`;
  // A device that refused an agent's write as an older build: Task&I reloaded there applies it.
  const reload=ids.some(x=>older.has(x))?'<small class="device-reload" title="An older Task&amp;I is open on this device and refused an agent\'s change. Reload Task&amp;I there.">Needs a reload</small>':'';
  return row(id,`<div class="device-row"><span><strong>${esc(name)}</strong>${id===own.here?'<small>This device</small>':ids.length>1?`<small>${ids.length} sign-ins</small>`:''}${reload}</span>${actions(id,name,ids.length?`<button type="button" class="settings-icon settings-danger" data-remove="${esc(ids.join(' '))}" data-device="${esc(id)}" aria-label="${esc(label)}" title="${ids.length>1?'Remove all':'Remove'}">${TRASH}</button>`:'')}</div>`);
 });
 const waiting=unlinkedDevices(w).map(({id,name})=>row(id,`<div class="device-row unlinked"><span><strong>${esc(name)}</strong><small>Not linked yet</small><button type="button" class="settings-link" data-link="${esc(id)}">This device is ${esc(name)}</button></span>${actions(id,name,`<button type="button" class="settings-icon settings-danger" data-remove="${esc(id)}" data-device="${esc(id)}" data-unlinked aria-label="Remove ${esc(name)}" title="Remove">${TRASH}</button>`)}</div>`));
 const add=asking?.kind==='add'?nameField(asking.value,asking.problem,'New device name'):'<button type="button" class="settings-add" data-add>Add a device…</button>';
 return `<section class="settings-section" aria-labelledby="settings-own-devices">${head}<div class="settings-list">${rows.join('')}${waiting.join('')}</div>${add}<button type="button" class="settings-add" data-pair>Pair a new device</button></section>`;
}
function kindsSection(w:Workspace):string{
 const hidden=hiddenKinds(w);
 return `<section class="settings-section" aria-labelledby="settings-kinds"><h4 id="settings-kinds">Kinds</h4><p class="settings-note">Which kinds the Device list offers. A task that needs a hidden kind keeps it.</p><div class="settings-list">${KINDS_SHOWN.map(kind=>{const used=usedBy(w,kind);return `<label class="device-row settings-switch"><span><strong>${esc(deviceLabel(kind))}</strong><small>${esc(GLOSS[kind])}${used?` · used by ${used} ${used===1?'task':'tasks'}`:''}</small></span><input type="checkbox" role="switch" data-kind="${kind}"${hidden.has(kind)?'':' checked'} aria-label="Show ${esc(deviceLabel(kind))}"></label>`;}).join('')}</div></section>`;
}

// Each mounted copy, to draw again when the account's devices are read (hosted.ts).
const mounted=new Set<()=>void>();
export const redraw=():void=>mounted.forEach(draw=>draw());
// Draws the Devices settings into container and keeps them there until the returned function is called.
export function mount(container:HTMLElement):()=>void{
 let asking:Asking|null=null;
 const draw=()=>{
  const field=container.querySelector<HTMLInputElement>('#settings-device-name');if(field&&asking&&'value' in asking)asking.value=field.value;
  container.innerHTML=devicesSection(local.workspace,asking)+kindsSection(local.workspace);
 };
 const focus=(selector:string)=>{const e=container.querySelector<HTMLElement>(selector);e?.focus();if(e instanceof HTMLInputElement)e.select();};
 const ask=(next:Asking|null,then:string)=>{asking=next;draw();focus(then);};
 const done=(f:(w:Workspace)=>boolean,then:string)=>void change(f).then(()=>ask(null,then)).catch(error);
 // Back to the row, with focus on what started the question.
 const back=()=>{const a=asking;ask(null,a?.kind==='rename'?`[data-rename="${CSS.escape(a.id)}"]`:a?.kind==='remove'?`[data-device="${CSS.escape(a.id)}"]`:a?.kind==='link'?`[data-link="${CSS.escape(a.id)}"]`:'[data-add]');};
 function saveName():void{
  const w=local.workspace,input=container.querySelector<HTMLInputElement>('#settings-device-name')!,name=input.value.trim(),a=asking as Extract<Asking,{value:string}>;
  if(a.kind==='rename'&&name===deviceName(w,a.id)){back();return;}
  const problem=renameProblem(name,takenNames(w,a.kind==='rename'?a.id:undefined));
  if(problem){ask({...a,value:input.value,problem},'#settings-device-name');return;}
  if(a.kind==='add'){const id=crypto.randomUUID();done(x=>{addUnlinkedDevice(x,id,name,Date.now());return true;},`[data-rename="${id}"]`);return;}
  const id=a.id;done(x=>unlinkedTie(x,id)?renameUnlinkedDevice(x,id,name,Date.now()):setDeviceName(x,id,name,Date.now()),`[data-rename="${CSS.escape(id)}"]`);
 }
 const clicked=(e:MouseEvent)=>{
  const on=(selector:string)=>(e.target as Element).closest<HTMLElement>(selector);
  const rename=on('[data-rename]');if(rename){const id=rename.dataset.rename!;ask({kind:'rename',id,value:deviceName(local.workspace,id)!,problem:''},'#settings-device-name');return;}
  if(on('[data-add]')){ask({kind:'add',value:'',problem:''},'#settings-device-name');return;}
  if(on('[data-save-name]')){saveName();return;}
  // Removing and linking cannot be undone, so each asks in its row, focus on its No.
  const remove=on('[data-remove]');if(remove){ask({kind:'remove',id:remove.dataset.device!,ids:remove.dataset.remove!.split(' '),unlinked:remove.hasAttribute('data-unlinked')},'[data-ask-no]');return;}
  const link=on('[data-link]');if(link){ask({kind:'link',id:link.dataset.link!},'[data-ask-no]');return;}
  if(on('[data-ask-no]')){back();return;}
  if(on('[data-ask-yes]')){
   const a=asking!;
   if(a.kind==='link'){const here=ownDevices()!.here;done(x=>linkUnlinkedDevice(x,a.id,here,Date.now()),`[data-rename="${CSS.escape(here)}"]`);}
   else if(a.kind==='remove'&&a.unlinked)done(x=>removeUnlinkedDevice(x,a.id,Date.now()),'[data-add]');
   else if(a.kind==='remove')void hostedDevices()!.remove(a.ids).then(()=>ask(null,'[data-add]')).catch(error);
   return;
  }
  if(on('[data-pair]'))openAccount();
 };
 const changed=(e:Event)=>{const box=e.target as HTMLInputElement,kind=box.dataset.kind;if(kind)done(x=>setKindHidden(x,kind,!box.checked,Date.now()),`[data-kind="${kind}"]`);};
 const keyed=(e:KeyboardEvent)=>{
  if(e.key==='Enter'&&(e.target as Element).id==='settings-device-name'){e.preventDefault();saveName();}
  else if(e.key==='Escape'&&asking){e.preventDefault();e.stopPropagation();back();}
 };
 container.addEventListener('click',clicked);container.addEventListener('change',changed);container.addEventListener('keydown',keyed);
 draw();mounted.add(draw);
 return ()=>{mounted.delete(draw);container.removeEventListener('click',clicked);container.removeEventListener('change',changed);container.removeEventListener('keydown',keyed);container.replaceChildren();};
}

// The Settings page's Devices row (settings.ts), the one place it is shown; the device chip's Edit, its right-click and
// #settings/devices open Settings there. The page draws its rows again as it is searched or switched, so a copy whose row
// has gone is let go at the next redraw.
export function mountSettings(host:HTMLElement):void{
 const unmount=mount(host),gone=()=>{if(!host.isConnected){mounted.delete(gone);unmount();}};mounted.add(gone);
}
