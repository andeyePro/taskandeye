import{COMMANDS,PLACES,PLACE_NAMES,chordCaps,chordText,commandKey,commandPins,eventChord,setCommandKey,setCommandPinned,type Command,type KeyChange,type Place}from'../commands';
import{validate,type Workspace}from'../model';
import{applePlatform}from'../keyboard-shortcuts';
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{commandGlyph,recordKeys}from'./commands';
import{commit,local,render,workspaceView}from'./state';

const apple=applePlatform();
const caps=(chord:string|null)=>chord?chordCaps(chord,apple).map(k=>`<kbd>${esc(k)}</kbd>`).join(''):'<span class="command-none">None</span>';
const shown=(c:Command)=>c.when!=='hosted'||!!globalThis.TASKANDEYE_HOSTED;
function change(f:(w:Workspace)=>boolean):Promise<void>{
 const id=local.workspace.id,view=workspaceView;
 return commit(c=>{if(c.workspace.id!==id)return null;const next=structuredClone(c.workspace);return f(next)?{...c,workspace:validate(next),dirty:true}:null;},true,{view}).then(()=>render());
}
function row(w:Workspace,c:Command):string{
 const k=commandKey(w,c),name=esc(c.name),pins=commandPins(w,c);
 const key=c.fixed?`<span class="command-key" aria-label="${name}: ${esc(chordText(c.key,apple))}">${caps(k)}</span>`
  :`<button type="button" class="command-key" data-key-for="${c.id}" aria-label="Keys for ${name}: ${k?esc(chordText(k,apple)):'none'}. Press to change">${caps(k)}</button>${k!==c.key?`<button type="button" class="settings-quiet command-reset" data-key-reset="${c.id}" aria-label="Default keys for ${name}" title="Back to ${esc(chordText(c.key,apple))}">Default</button>`:''}`;
 return `<div class="command-row" data-row="${c.id}"><span class="command-name">${commandGlyph(c.id)}${name}</span><span class="command-key-cell">${key}</span><span class="command-pin-choice" role="group" aria-label="Buttons for ${name}">${PLACES.map(p=>`<label><input type="checkbox" data-pin-for="${c.id}" data-place="${p}"${pins.includes(p)?' checked':''}>${esc(PLACE_NAMES[p])}</label>`).join('')}</span></div>`;
}
function markup(w:Workspace):string{
 return `<p class="settings-note">Press a command’s keys to change them; Delete leaves it none. Tick a place to pin it there as a button. Every command is in All commands; a task’s and the message box’s are in their ⋯ too.</p><p class="settings-note command-status" id="command-status" role="status" aria-live="polite"></p>`
  +PLACES.map(p=>`<section class="settings-section command-group" aria-labelledby="command-group-${p}"><h4 id="command-group-${p}">${esc(PLACE_NAMES[p])}</h4>${COMMANDS.filter(c=>c.place===p&&shown(c)).map(c=>row(w,c)).join('')}</section>`).join('');
}
export function mountSettings(host:HTMLElement):void{
 const draw=(focus?:string,status=''):void=>{
  host.innerHTML=markup(local.workspace);host.querySelector('#command-status')!.textContent=status;
  if(focus)host.querySelector<HTMLElement>(focus)?.focus();
 };
 const said=(r:KeyChange,c:Command):string=>{
  if(r.problem)return r.problem;
  const k=commandKey(local.workspace,c),now=k?`${chordText(k,apple)} now runs ${c.name}.`:`${c.name} has no keys now.`;
  return r.took?`${now} ${r.took.name} has no keys now.`:r.changed?now:'';
 };
 const setKey=(c:Command,chord:string|null|undefined):void=>{
  let result:KeyChange={changed:false};
  void change(w=>{result=setCommandKey(w,c.id,chord,Date.now());return result.changed;}).then(()=>draw(`[data-key-for="${c.id}"]`,said(result,c)),error);
 };
 let listening:HTMLButtonElement|null=null;
 const stop=():void=>{if(!listening)return;const b=listening;listening=null;recordKeys(null);b.classList.remove('listening');if(b.isConnected)draw(`[data-key-for="${b.dataset.keyFor}"]`);};
 host.addEventListener('click',e=>{
  const t=e.target as Element,key=t.closest<HTMLButtonElement>('[data-key-for]'),reset=t.closest<HTMLElement>('[data-key-reset]');
  if(reset){setKey(COMMANDS.find(c=>c.id===reset.dataset.keyReset)!,undefined);return;}
  if(!key)return;
  if(listening===key){stop();return;}
  stop();listening=key;key.classList.add('listening');key.innerHTML='Press keys…';
  const c=COMMANDS.find(x=>x.id===key.dataset.keyFor)!;
  // Every key goes to the button while it listens, so no command and no part of Settings answers it.
  recordKeys(ev=>{
   if(ev.type!=='keydown')return;ev.preventDefault();
   if(ev.key==='Escape'||ev.key==='Tab'){stop();return;}
   if((ev.key==='Backspace'||ev.key==='Delete')&&!ev.metaKey&&!ev.ctrlKey&&!ev.altKey&&!ev.shiftKey){listening=null;recordKeys(null);setKey(c,null);return;}
   const chord=eventChord(ev,apple);if(!chord)return;
   listening=null;recordKeys(null);setKey(c,chord);
  });
 });
 host.addEventListener('focusout',e=>{if(e.target===listening)stop();});
 host.addEventListener('change',e=>{
  const box=(e.target as Element).closest<HTMLInputElement>('[data-pin-for]');if(!box)return;
  const id=box.dataset.pinFor!,place=box.dataset.place as Place;
  void change(w=>setCommandPinned(w,id,place,box.checked,Date.now())).then(()=>draw(`[data-pin-for="${id}"][data-place="${place}"]`),error);
 });
 draw();
}
