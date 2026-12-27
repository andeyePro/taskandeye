// A part of the guide set out whole (../help-bot.ts Part.text): paragraphs, lists whose items follow one another, and commands, each with a
// button that copies it (copy-box.ts). For the guide's reader and, where a part has commands, for Help's own answer.
import{escapeHtml as esc}from'../plain-links';
import{COPY_ICON}from'../native-inline';
import{deviceNames}from'../platform';
import{controlPicture}from'./guide';

// Next is shown as it looks, in its purple circle, wherever Help or the guide names it. › between two names is only a way through Settings.
export const bold=(text:string):string=>esc(text).replace(/\*\*Next\*\*/g,`${controlPicture('next')}<strong>Next</strong>`).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/(^|[\s“(])›(?= [a-z])/g,(_,before:string)=>`${before}${controlPicture('next')}<span class="visually-hidden">Next</span>`);
const command=(text:string,on=''):string=>`<div class="copy-box"${on}><button type="button" class="copy-box-button" data-copy-box aria-label="Copy" title="Copy">${COPY_ICON}</button><pre>${esc(text)}</pre></div>`;
// A step that sends you to one of these in Settings has a button that goes there (help-bot.ts), in Help's own answer.
const GO:readonly (readonly [RegExp,string])[]=[[/\bSettings\b.*\bConnected agents\b/,'agents/connected'],[/\bSettings\b.*\bEach agent\b/,'people/agents']];
const goTo=(words:string):string=>{const at=GO.find(([says])=>says.test(words))?.[1];return at?`<p><button type="button" data-guide-go="${at}">Open Settings there</button></p>`:'';};
// What starts with one of these is for that computer alone, with the commands under it. The buttons over a part that has any choose whose
// are shown: this computer's at first, and all of them where it can't be told, as on a phone, or where the one chosen is pressed again.
const COMPUTERS=[['mac','Mac','**On a Mac:**'],['windows','Windows','**On Windows:**'],['linux','Linux','**On Linux:**']]as const;
type Computer=typeof COMPUTERS[number][0];
let chosen:Computer|''|undefined;
function computer():Computer|''{
 if(chosen===undefined){const names=deviceNames()??[];chosen=names.includes('mac')?'mac':names.includes('windows')?'windows':names.includes('computer')&&/Linux|CrOS/.test(navigator.userAgent)?'linux':'';}
 return chosen;
}
const isFor=(words:string)=>COMPUTERS.find(([,,says])=>words.startsWith(says))?.[0];
const only=(c:Computer|undefined):string=>c?` data-for-computer="${c}"${computer()&&computer()!==c?' hidden':''}`:'';
const choose=():string=>`<p class="guide-computer" role="group" aria-label="Your computer">Your computer: ${COMPUTERS.map(([id,name])=>`<button type="button" data-guide-computer="${id}" aria-pressed="${computer()===id}">${name}</button>`).join('')}</p>`;
globalThis.document?.addEventListener?.('click',e=>{
 const b=e.target instanceof Element?e.target.closest<HTMLElement>('[data-guide-computer]'):null;if(!b)return;
 const id=b.dataset.guideComputer as Computer;chosen=chosen===id?'':id;
 document.querySelectorAll<HTMLElement>('[data-guide-computer]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.guideComputer===chosen)));
 document.querySelectorAll<HTMLElement>('[data-for-computer]').forEach(x=>{x.hidden=!!chosen&&x.dataset.forComputer!==chosen;});
});
export function guideText(text:readonly string[],go=false):string{
 let out=text.some(l=>isFor(l.slice(1)))?choose():'',list='',item='',on='';
 const end=()=>{if(item)out+=`${go&&globalThis.TASKANDEYE_HOSTED?goTo(item):''}</li>`;item='';};
 for(const line of text){
  const kind=line[0],words=line.slice(1);
  if(kind==='$'){out+=command(words,on);continue;}
  on=only(isFor(words));
  if(kind==='+'){out+=`<p${on}>${bold(words)}</p>`;continue;}
  end();const next=kind==='-'?'ul':kind==='#'?'ol':'';
  if(next!==list){out+=`${list?`</${list}>`:''}${next?`<${next}>`:''}`;list=next;}
  if(next){out+=`<li>${bold(words)}`;item=words;}else out+=`<p${on}>${bold(words)}</p>`;
 }
 end();return out+(list?`</${list}>`:'');
}
