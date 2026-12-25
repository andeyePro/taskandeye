// What is under an answer of Help's, on a task and in its sheet (help-bot.ts): the headings it found, closed; under one opened,
// the words that answer, a slider for how well they did, ? and TLDR; then the ways on. What is chosen is kept with the question.
import{HELP_AGAIN,HELP_GLAD,type Found}from'../help-bot';
import type{HelpSaid,Tap}from'../help-said';
import{escapeHtml as esc}from'../plain-links';
import{tell}from'./dom';
import{bold,guideText}from'./guide-text';

// The slider's stops, red to green. Dragged to the right end of it, only the phrase there needs reading.
const STOPS:readonly (readonly [Tap,string])[]=[['n','Completely irrelevant'],['q','Not quite my question'],['a','Partly answered it'],['y','Answered it']];
const WHY:readonly (readonly [Tap,string,string])[]=[['u','?','I didn’t understand that'],['r','TLDR','Too long, I didn’t read that']];
const phrase=(tap:Tap):string=>STOPS.find(([t])=>t===tap)?.[1]??WHY.find(([t])=>t===tap)![2];
// What is on show for each answer: headings open now, the others, and the guide's words offered. This page only.
type View={open:Set<string>;others:boolean;words:readonly string[]|null;noted:Tap|null};
const views=new Map<string,View>();
const viewOf=(id:string):View=>views.get(id)??views.set(id,{open:new Set(),others:false,words:null,noted:null}).get(id)!;
// The headings open now, for a sheet that opens again as it was left (help-bot.ts).
export const openParts=(id:string):string[]=>[...viewOf(id).open];
export const reopenParts=(id:string,urls:readonly string[]):void=>{viewOf(id).open=new Set(urls);};
const parts=(x:HelpSaid):Found[]=>[...x.found,...viewOf(x.id).others?x.others??[]:[]];
export const solved=(x:HelpSaid):boolean=>Object.values(x.taps).includes('y');
// Nothing it found was the question, so another wording is what helps.
export const missed=(x:HelpSaid):boolean=>!x.about&&!(x.offer&&!x.found.length)&&x.found.every(f=>x.taps[f.url]==='n'||x.taps[f.url]==='q');
const button=(name:string,words:string,more='')=>`<button type="button" data-help-${name}${more}>${words}</button>`;

function rating(i:number,tap:Tap|undefined):string{
 const why=tap==='u'||tap==='r'?tap:null,stop=Math.max(0,STOPS.findIndex(([t])=>t===(why?'y':tap??'y')));
 return `<div class="help-rate" role="group" aria-label="How well it answered">
  <div class="help-rate-top">${why?`<p class="help-phrase">${phrase(why)}</p>`:`<input type="range" class="help-slider" min="0" max="${STOPS.length-1}" step="1" value="${stop}" aria-label="How well it answered" aria-valuetext="${STOPS[stop]![1]}" data-help-slide="${i}">`}${WHY.map(([t,mark,words])=>button('why',mark,`="${t}" data-at="${i}" aria-pressed="${why===t}" aria-label="${mark}: ${words}" title="${words}"`)).join('')}</div>
  <div class="help-rate-foot"><span class="help-phrase" aria-hidden="true">${why?'':STOPS[stop]![1]}</span>${button('submit','Submit',`="${i}"`)}</div></div>`;
}
// The parts with commands to copy, by address, once the guide is loaded: those are read here whole, not a sentence of them.
export const whole=new Map<string,readonly string[]>();
// The guide's word on an agent it has no steps for, under which the way to us is a request for them: the question goes with it.
const ANOTHER='#another-agent';
function part(x:HelpSaid,f:Found,i:number,live:boolean,ask:string):string{
 const tap=x.taps[f.url],text=whole.get(f.url),about=tap?phrase(tap):f.page===f.head?'':f.page;
 return `<details class="help-part" data-help-part="${i}"${viewOf(x.id).open.has(f.url)?' open':''}><summary><span class="help-head">${esc(f.head)}</span>${about?` <small>${esc(about)}</small>`:''}</summary><div class="help-part-body">${text?`<div class="help-whole">${guideText(text,true)}</div><p>`:`<p>${f.says.map(bold).join(' ')} `}<a class="help-more" href="${esc(f.url)}" aria-label="Read more: ${esc(f.head)}">${text?'Read it in the guide':'…read more'}</a></p>${live&&f.url.endsWith(ANOTHER)?`<p>${ask}</p>`:''}${live?rating(i,tap):''}</div></details>`;
}
// live: the answer can still be judged, as only the newest can. support: how support is reached here; under: what is said of that; ask: the same way, to ask for instructions.
export function panelHtml(x:HelpSaid,live:boolean,support:string,under='',ask=''):string{
 const view=viewOf(x.id),on=live&&!solved(x),n=x.others?.length??0;
 return `${parts(x).length?`<div class="help-parts">${parts(x).map((f,i)=>part(x,f,i,on,ask)).join('')}</div>`:''}${solved(x)?`<p>${HELP_GLAD}</p>`:''}${on?`${missed(x)&&x.found.length?`<p>${HELP_AGAIN}</p>`:''}${view.noted?`<p class="help-fine" data-help-noted>Noted: “${phrase(view.noted)}”.</p>`:''}${view.words?`<div class="help-words" role="group" aria-label="Words the guide uses">${view.words.map(w=>button('word',esc(w),`="${esc(w)}"`)).join('')}</div>`:''}<div class="help-ways">${n&&!view.others?button('others',`See ${n} other${n===1?'':'s'}`):''}${view.words?'':button('words','Give me other keywords')}${missed(x)?button('again','Put it another way'):''}${support}</div>${under}`:''}`;
}
// ways: the message to us, drafted, for an answer that was not one. item: the answer as kept now. save: keeps what was chosen. redraw: draws it again and puts focus on the first of these found.
// words: the guide's words near to a question's. search: asks with one of them.
export type Panel={item:(id:string)=>HelpSaid|undefined;save:(id:string,taps:HelpSaid['taps'],opened:string[])=>Promise<unknown>|void;redraw:(id:string,focus:string)=>void;words:(x:HelpSaid)=>Promise<readonly string[]>;search:(word:string,id:string)=>void;again:(id:string)=>void;ways:(id:string)=>void;support:(id:string)=>void;feedback:(id:string)=>void;offer:(offer:string)=>void;load:(id:string)=>void;failed:(e:unknown)=>void};
export function bindPanels(root:ParentNode,p:Panel):void{
 const each=<T extends HTMLElement>(what:string,f:(e:T,x:()=>HelpSaid|undefined,id:string)=>void)=>root.querySelectorAll<T>(what).forEach(e=>{const id=e.closest<HTMLElement>('[data-help]')!.dataset.help!;f(e,()=>p.item(id),id);});
 const keep=async(x:HelpSaid,url:string,tap:Tap|null):Promise<HelpSaid['taps']>=>{const{[url]:_,...rest}=x.taps,taps=tap?{...rest,[url]:tap}:rest;await p.save(x.id,taps,x.opened);return taps;};
 each<HTMLDetailsElement>('[data-help-part]',(e,now,id)=>{
  // Noted as it is pressed: a redraw can come before the browser says it has opened.
  e.querySelector('summary')!.onclick=()=>{const x=now(),f=x&&parts(x)[Number(e.dataset.helpPart)];if(f)viewOf(id).open[e.open?'delete':'add'](f.url);};
  e.ontoggle=()=>{
  const x=now(),f=x&&parts(x)[Number(e.dataset.helpPart)];if(!x||!f)return;
  const open=viewOf(id).open;if(e.open){open.add(f.url);p.load(id);}else open.delete(f.url);
  if(e.open&&!x.opened.includes(f.url))void Promise.resolve(p.save(id,x.taps,[...x.opened,f.url])).catch(p.failed);
 };});
 // The phrase follows the thumb; what it stops at is kept. Answered it counts once submitted, so stopping there takes a choice back.
 each<HTMLInputElement>('[data-help-slide]',(e,now)=>{
  const at=()=>STOPS[Number(e.value)]!;
  e.oninput=()=>{e.setAttribute('aria-valuetext',at()[1]);e.closest('.help-rate')!.querySelector('.help-rate-foot .help-phrase')!.textContent=at()[1];};
  e.onchange=()=>{const x=now(),f=x&&parts(x)[Number(e.dataset.helpSlide)];if(x&&f)void keep(x,f.url,at()[0]==='y'?null:at()[0]).catch(p.failed);};
 });
 each('[data-help-why]',(e,now,id)=>{e.onclick=()=>{
  const x=now(),f=x&&parts(x)[Number(e.dataset.at)],tap=e.dataset.helpWhy as Tap;if(!x||!f)return;const on=x.taps[f.url]!==tap;
  void keep(x,f.url,on?tap:null).then(()=>{p.redraw(id,`[data-help-why="${tap}"][data-at="${e.dataset.at}"]`);tell(on?phrase(tap):STOPS.at(-1)![1]);}).catch(p.failed);
 };});
 each('[data-help-submit]',(e,now,id)=>{e.onclick=()=>{
  const x=now(),i=Number(e.dataset.helpSubmit),f=x&&parts(x)[i];if(!x||!f)return;
  const slide=e.closest('.help-rate')!.querySelector<HTMLInputElement>('.help-slider'),tap=slide?STOPS[Number(slide.value)]![0]:x.taps[f.url]!;
  void keep(x,f.url,tap).then(taps=>{
   // The first that did not answer goes on to a message to us. Closed unsent, the others leave it where it is, and say they are noted.
   const view=viewOf(id),first=!view.noted;if(tap==='y')view.noted=null;else{view.open.delete(f.url);view.noted=tap;}
   const after={...x,taps},next=parts(after).findIndex(g=>!taps[g.url]);
   p.redraw(id,tap==='y'?`[data-help-part="${i}"]>summary`:missed(after)?'[data-help-again]':next>=0?`[data-help-part="${next}"]>summary`:'.help-ways :is(button,a)');
   tell(tap==='y'?HELP_GLAD:missed(after)?HELP_AGAIN:phrase(tap));
   if(tap!=='y'&&first)p.ways(id);
  }).catch(p.failed);
 };});
 each('[data-help-others]',(e,now,id)=>{e.onclick=()=>{const x=now();if(!x)return;viewOf(id).others=true;p.redraw(id,`[data-help-part="${x.found.length}"]>summary`);};});
 each('[data-help-words]',(e,now,id)=>{e.onclick=()=>{const x=now();if(x)void p.words(x).then(w=>{viewOf(id).words=w;p.redraw(id,'[data-help-word]');}).catch(p.failed);};});
 each('[data-help-word]',(e,_now,id)=>{e.onclick=()=>p.search(e.dataset.helpWord!,id);});
 each('[data-help-again]',(e,_now,id)=>{e.onclick=()=>p.again(id);});
 each('[data-help-support]',(e,_now,id)=>{e.onclick=()=>p.support(id);});
 each('[data-help-feedback]',(e,_now,id)=>{e.onclick=()=>p.feedback(id);});
 each('[data-help-offer]',e=>{e.onclick=()=>p.offer(e.dataset.helpOffer!);});
}
// What a person said of the parts they were shown, for support, or that they never opened one. One opened and not judged says nothing.
export const saidOf=(x:HelpSaid):{f:Found;why:Tap|'o'}[]=>parts(x).filter(f=>x.taps[f.url]||!x.opened.includes(f.url)).map(f=>({f,why:x.taps[f.url]??'o'}));
