import{validate,type Workspace}from'../model';
import{RADII,addPlace,arrivalLink,livePlaces,loadGeo,placeName,placeProblem,removePlace,removePlaceQuestion,renamePlace,setGeoAuto,setPlaceGeo,takenPlaces,type Place}from'../places';
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{syncGeolocation}from'./places';
import{commit,local,render,workspaceView}from'./state';
import'./settings-devices.css';
import'./places.css';

const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
const EDIT=icon('<path d="M4 16l.8-3.6L13 4.2l2.8 2.8-8.2 8.2Z"/><path d="M11.2 6l2.8 2.8"/>'),TRASH=icon('<path d="M4 6h12M8 6V4h4v2M5.5 6l1 10h7l1-10"/>'),ALERT=icon('<path d="M10 3 2.5 16.5h15Z"/><path d="M10 8v4M10 14.2v.3"/>');

type Asking={kind:'add'|'rename';id:string;value:string;problem:string}|{kind:'remove';id:string};
function change(f:(w:Workspace)=>boolean):Promise<void>{
 const id=local.workspace.id,view=workspaceView;
 return commit(c=>{if(c.workspace.id!==id)return null;const next=structuredClone(c.workspace);return f(next)?{...c,workspace:validate(next),dirty:true}:null;},true,{view}).then(()=>render());
}
const nameField=(value:string,problem:string,label:string)=>`<div class="device-row asking"><input id="settings-place-name" aria-label="${label}" maxlength="24" autocomplete="off" spellcheck="false" value="${esc(value)}" aria-describedby="settings-place-name-error"${problem?' aria-invalid="true"':''}><span class="settings-actions"><button type="button" class="settings-quiet" data-ask-no>Cancel</button><button type="button" class="settings-verb" data-tone="accent" data-save-name>Save</button></span><p id="settings-place-name-error" class="settings-error" role="alert">${problem?`${ALERT}<span>${esc(problem)}</span>`:''}</p></div>`;
const question=(text:string)=>`<div class="device-row asking"><strong>${esc(text)}</strong><span class="settings-actions"><button type="button" class="settings-quiet" data-ask-no>Cancel</button><button type="button" class="settings-verb" data-tone="danger" data-ask-yes>Remove</button></span></div>`;

function card(p:Place,status:string):string{
 const spot=loadGeo().spots[p.id],name=esc(p.name),link=arrivalLink(location.href,p.name);
 return `<div class="place-card" data-place="${esc(p.id)}"><div class="device-row"><span><strong>${name}</strong></span><span class="settings-actions"><button type="button" class="settings-icon" data-rename="${esc(p.id)}" aria-label="Rename ${name}" title="Rename">${EDIT}</button><button type="button" class="settings-icon settings-danger" data-remove="${esc(p.id)}" aria-label="Remove ${name}" title="Remove">${TRASH}</button></span></div>
  <div class="place-detail"><div class="place-link"><input readonly aria-label="Arrival link for ${name}" value="${esc(link)}"><button type="button" class="settings-quiet" data-copy="${esc(p.id)}">Copy</button></div>
  <p class="settings-note">iPhone: Shortcuts › Automation › Arrive › ${name} › Open URL.</p>
  <div class="place-geo">${spot?`<select data-radius="${esc(p.id)}" aria-label="Radius of ${name}">${RADII.map(r=>`<option value="${r}"${r===spot.r?' selected':''}>${r<1000?`${r} m`:'1 km'}</option>`).join('')}</select><button type="button" class="settings-quiet" data-clear-geo="${esc(p.id)}">Clear location</button>`:''}<button type="button" class="settings-quiet" data-set-geo="${esc(p.id)}">${spot?'Move to where I am now':'Set to where I am now'}</button><small role="status">${esc(status||(spot?'Location kept on this device':''))}</small></div></div></div>`;
}
function section(w:Workspace,asking:Asking|null,status:Record<string,string>):string{
 const rows=livePlaces(w).map(p=>asking?.kind==='rename'&&asking.id===p.id?nameField(asking.value,asking.problem,'Place name'):asking?.kind==='remove'&&asking.id===p.id?question(removePlaceQuestion(w,p.id)):card(p,status[p.id]??''));
 const add=asking?.kind==='add'?nameField(asking.value,asking.problem,'New place name'):'<button type="button" class="settings-add" data-add>Add a place…</button>';
 const geo=loadGeo(),located=livePlaces(w).some(p=>geo.spots[p.id]);
 return `<section class="settings-section" aria-labelledby="settings-places"><h4 id="settings-places">Your places</h4><p class="settings-note">Tie a task to a place, then say where you are from the pin beside Next. Next skips tasks tied only to other places.</p><div class="settings-list">${rows.join('')}</div>${add}</section>`
  +(located?`<section class="settings-section" aria-labelledby="settings-places-here"><h4 id="settings-places-here">On this device</h4><label class="device-row settings-switch"><span><strong>Use my location</strong><small>Picks your place while Task&I is open. Coordinates stay on this device.</small></span><input type="checkbox" role="switch" data-auto aria-label="Use my location"${geo.auto?' checked':''}></label></section>`:'')
  +'<p class="settings-note">A web page cannot watch your location in the background. The arrival link switches your place when your phone arrives; real push alerts need the native app.</p>';
}

export function mountSettings(container:HTMLElement):void{
 let asking:Asking|null=null;const status:Record<string,string>={};
 const draw=()=>{
  const field=container.querySelector<HTMLInputElement>('#settings-place-name');if(field&&asking&&'value' in asking)asking.value=field.value;
  container.innerHTML=section(local.workspace,asking,status);
 };
 const focus=(selector:string)=>{const e=container.querySelector<HTMLElement>(selector);e?.focus();if(e instanceof HTMLInputElement)e.select();};
 const ask=(next:Asking|null,then:string)=>{asking=next;draw();focus(then);};
 const done=(f:(w:Workspace)=>boolean,then:string)=>void change(f).then(()=>ask(null,then)).catch(error);
 const back=()=>{const a=asking;ask(null,a&&a.kind!=='add'?`[data-${a.kind}="${CSS.escape(a.id)}"]`:'[data-add]');};
 function saveName():void{
  const input=container.querySelector<HTMLInputElement>('#settings-place-name')!,name=input.value.trim(),a=asking as Extract<Asking,{value:string}>;
  if(a.kind==='rename'&&name===placeName(local.workspace,a.id)){back();return;}
  const problem=placeProblem(name,takenPlaces(local.workspace,a.kind==='rename'?a.id:undefined));
  if(problem){ask({...a,value:input.value,problem},'#settings-place-name');return;}
  if(a.kind==='add'){const id=crypto.randomUUID();done(x=>{addPlace(x,id,name,Date.now());return true;},`[data-rename="${id}"]`);return;}
  const id=a.id;done(x=>renamePlace(x,id,name,Date.now()),`[data-rename="${CSS.escape(id)}"]`);
 }
 const say=(id:string,text:string)=>{status[id]=text;draw();};
 function setHere(id:string):void{
  if(!navigator.geolocation){say(id,'This browser cannot tell where you are.');return;}
  say(id,'Finding you…');
  navigator.geolocation.getCurrentPosition(pos=>{
   setPlaceGeo(id,{lat:pos.coords.latitude,lon:pos.coords.longitude,r:loadGeo().spots[id]?.r??250});
   status[id]='Saved on this device';draw();syncGeolocation();focus(`[data-set-geo="${CSS.escape(id)}"]`);
  },err=>say(id,err.code===err.PERMISSION_DENIED?'Location is not allowed for this site.':'Could not find you. Try again.'),{enableHighAccuracy:true,timeout:20000});
 }
 container.addEventListener('click',e=>{
  const on=(selector:string)=>(e.target as Element).closest<HTMLElement>(selector);
  const rename=on('[data-rename]');if(rename){const id=rename.dataset.rename!;ask({kind:'rename',id,value:placeName(local.workspace,id)!,problem:''},'#settings-place-name');return;}
  if(on('[data-add]')){ask({kind:'add',id:'',value:'',problem:''},'#settings-place-name');return;}
  if(on('[data-save-name]')){saveName();return;}
  const remove=on('[data-remove]');if(remove){ask({kind:'remove',id:remove.dataset.remove!},'[data-ask-no]');return;}
  if(on('[data-ask-no]')){back();return;}
  if(on('[data-ask-yes]')){const a=asking as Extract<Asking,{kind:'remove'}>;done(x=>removePlace(x,a.id,Date.now()),'[data-add]');return;}
  const copy=on('[data-copy]');
  if(copy){
   const field=copy.closest('.place-link')!.querySelector<HTMLInputElement>('input')!;
   const copied=()=>{copy.textContent='Copied';setTimeout(()=>{if(copy.isConnected)copy.textContent='Copy';},1500);};
   field.select();navigator.clipboard.writeText(field.value).then(copied,()=>{if(document.execCommand('copy'))copied();});
   return;
  }
  const set=on('[data-set-geo]');if(set){setHere(set.dataset.setGeo!);return;}
  const clear=on('[data-clear-geo]');if(clear){const id=clear.dataset.clearGeo!;setPlaceGeo(id,null);delete status[id];syncGeolocation();draw();focus(`[data-set-geo="${CSS.escape(id)}"]`);}
 });
 container.addEventListener('change',e=>{
  const box=e.target as HTMLInputElement;
  if(box.dataset.auto!==undefined){setGeoAuto(box.checked);syncGeolocation();return;}
  const radius=(e.target as HTMLElement).dataset.radius;
  if(radius){const spot=loadGeo().spots[radius];if(spot)setPlaceGeo(radius,{...spot,r:Number((e.target as HTMLSelectElement).value)});}
 });
 container.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&(e.target as Element).id==='settings-place-name'){e.preventDefault();saveName();}
  else if(e.key==='Escape'&&asking){e.preventDefault();e.stopPropagation();back();}
 });
 draw();
}
