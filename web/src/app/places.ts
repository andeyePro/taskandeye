import type{Workspace}from'../model';
import{activePlace,currentPlace,findPlace,hereRequest,livePlaces,loadGeo,placeAtPosition,placeName,setCurrentPlace,setGeoAuto}from'../places';
import{escapeHtml as esc}from'../plain-links';
import{message}from'./dom';
import{local,render,renderedHash}from'./state';
import'./places.css';

export const PIN='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17.5s5.5-5 5.5-9a5.5 5.5 0 0 0-11 0c0 4 5.5 9 5.5 9z"/><circle cx="10" cy="8.5" r="2"/></svg>';
export function whereButton(w:Workspace):string{
 if(!livePlaces(w).length)return '';
 const id=activePlace(w),name=id&&placeName(w,id),label=name?`Where I am: ${name}`:'Where I am: elsewhere';
 return `<button id="where-i-am" class="toolbar-icon where-i-am${name?' on':''}" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(label)}" title="${esc(label)}">${PIN}${name?`<span class="where-name">${esc(name)}</span>`:''}</button>`;
}

let asked:string|null=null,started=false;
function take(hash:string):void{
 const name=hereRequest(hash);if(name===null)return;
 asked=name;
 // The address goes back to what it was, so the same link works again, and a task link in view stays.
 history.replaceState(history.state,'',renderedHash||location.pathname+location.search);
}
// Run before each draw: an arrival link that came in is applied once the workspace is there to name the place.
export function applyArrival():void{
 if(!local)return;
 if(!started){started=true;syncGeolocation();}
 if(asked===null)return;
 const name=asked,p=findPlace(local.workspace,name);asked=null;
 if(p){setCurrentPlace(p.id);lastAuto=p.id;message(`Now at ${p.name}.`);}
 else message(`No place called ${name}.`);
}
take(location.hash);
addEventListener('hashchange',()=>{if(hereRequest(location.hash)===null)return;take(location.hash);applyArrival();render();});

// Use my location: while the app is open and allowed, the place whose circle holds this device. Only a change of place
// changes the choice, so one made by hand stands until this device moves into or out of a circle.
let watching:number|null=null,lastAuto:string|null=null;
export function syncGeolocation():void{
 const geo=loadGeo(),want=geo.auto&&Object.keys(geo.spots).length>0&&!!navigator.geolocation;
 if(!want){if(watching!==null){navigator.geolocation.clearWatch(watching);watching=null;}return;}
 if(watching!==null)return;
 lastAuto=currentPlace();
 watching=navigator.geolocation.watchPosition(pos=>{
  if(pos.coords.accuracy>1000)return;
  const here=placeAtPosition(local.workspace,loadGeo().spots,{lat:pos.coords.latitude,lon:pos.coords.longitude});
  if(here===lastAuto)return;
  lastAuto=here;setCurrentPlace(here);render();
 },err=>{if(err.code!==err.PERMISSION_DENIED)return;navigator.geolocation.clearWatch(watching!);watching=null;setGeoAuto(false);message('Location is not allowed here, so Use my location is off.');},{maximumAge:60000,timeout:60000});
}

let menu:HTMLElement|null=null;
function closeMenu(focus:boolean):void{menu?.remove();menu=null;const b=document.getElementById('where-i-am');b?.setAttribute('aria-expanded','false');if(focus)b?.focus({preventScroll:true});}
function openMenu(button:HTMLElement):void{
 closeMenu(false);
 const w=local.workspace,now=activePlace(w),item=(id:string,label:string)=>`<button type="button" role="menuitemradio" aria-checked="${id===(now??'')}" data-where="${esc(id)}">${esc(label)}</button>`;
 const geo=loadGeo(),located=livePlaces(w).some(p=>geo.spots[p.id]);
 menu=document.createElement('div');menu.id='where-menu';menu.className='next-mode-menu where-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Where I am');
 menu.innerHTML=item('','Elsewhere')+livePlaces(w).map(p=>item(p.id,p.name)).join('')
  +(located?`<hr><button type="button" role="menuitemcheckbox" aria-checked="${geo.auto}" data-where-auto>Use my location</button>`:'')
  +('<hr><button type="button" role="menuitem" data-where-settings>Places…</button>');
 document.body.append(menu);
 // Folded into ⋯ on a crowded phone toolbar (fitToolbar), it opens under ⋯.
 const r=(button.getClientRects().length?button:document.getElementById('native-toolbar-more')??button).getBoundingClientRect();menu.style.top=`${Math.round(r.bottom+6)}px`;menu.style.left=`${Math.round(Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8)))}px`;
 button.setAttribute('aria-expanded','true');
 (menu.querySelector<HTMLElement>('[aria-checked=true]')??menu.querySelector<HTMLElement>('button'))!.focus({preventScroll:true});
 menu.addEventListener('click',e=>{
  const b=(e.target as Element).closest<HTMLElement>('button');if(!b)return;
  closeMenu(false);
  if(b.hasAttribute('data-where-settings')){void import('./settings').then(m=>m.openSettings('places/places')).catch(()=>{});return;}
  if(b.hasAttribute('data-where-auto')){setGeoAuto(!geo.auto);syncGeolocation();return;}
  setCurrentPlace(b.dataset.where||null);lastAuto=currentPlace();render();document.getElementById('where-i-am')?.focus({preventScroll:true});
 });
 menu.addEventListener('keydown',e=>{
  const items=[...menu!.querySelectorAll<HTMLElement>('button')],at=items.indexOf(document.activeElement as HTMLElement);
  if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();e.stopPropagation();closeMenu(true);return;}
  const to={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:items.length-1}[e.key];if(to===undefined)return;
  e.preventDefault();items[(to+items.length)%items.length].focus();
 });
}
if(typeof document!=='undefined'){
 document.addEventListener('click',e=>{const b=(e.target as Element).closest?.('#where-i-am') as HTMLElement|null;if(b&&!menu)openMenu(b);else if(b)closeMenu(false);});
 document.addEventListener('pointerdown',e=>{if(menu&&!(e.target as Element).closest?.('#where-menu,#where-i-am'))closeMenu(false);});
}
