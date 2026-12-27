// "Learn to use Task&I" drawn (../guide-steps.ts): the controls it names as they look now, and a button where a step
// opens something. Only the guide's own words, exactly as they were made, are drawn this way: nothing in
// anybody's notes can ask for it. Each picture stands beside its name in words, so it is hidden from a screen reader.
import{VIBE_PAGE,guideLines,type GuideLine}from'../guide-steps';
import{assistantCredit,canWake}from'./assistant-offer';
import{escapeHtml as esc}from'../plain-links';
import{NEXT_GLYPH,POST_GLYPH,bodyGlyph,flagGlyph,mindGlyph,newBelowGlyph,treeGlyph}from'./bar-glyphs';
import{HELP_ICON}from'./help-button';

const PICTURES={circle:'<span class="guide-control guide-plain"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7.5"/></svg></span>',next:`<span class="guide-control guide-next">${NEXT_GLYPH}</span>`,tree:`<span class="guide-control guide-plain">${treeGlyph()}</span>`,below:`<span class="guide-control guide-plain">${newBelowGlyph()}</span>`,help:`<span class="guide-control guide-plain">${HELP_ICON}</span>`,send:`<span class="guide-control guide-next">${POST_GLYPH}</span>`};
export type Now={body:number|null;mind:number|null;priority:string};
let now=():Now=>({body:null,mind:null,priority:''});
export const provideNow=(f:()=>Now):void=>{now=f;};
const LIVE={kettlebell:()=>bodyGlyph(now().body),bulb:()=>mindGlyph(now().mind),flag:()=>flagGlyph(now().priority)};
const livePicture=(name:keyof typeof LIVE):string=>`<span aria-hidden="true" data-guide-picture="${name}" class="guide-control guide-plain">${LIVE[name]().replace(/\b(level|flag)-\d+/g,`guide-${name}`)}</span>`;
// Who a message goes to, as this person sees it under their own message box.
const toPicture=():string=>{const form=globalThis.document?.getElementById?.('message-form'),face=form?.querySelector('.reply-avatar')?.outerHTML??'',to=globalThis.document?.getElementById?.('message-to') as HTMLSelectElement|null,name=to&&to.value!=='help'?to.selectedOptions[0]?.text??'Myself':'Myself';
 return `<span class="guide-to" data-guide-picture="to">${face}<span>${esc(name)}</span><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg></span>`;};
export const controlPicture=(name:keyof typeof PICTURES):string=>PICTURES[name].replace('<span ',`<span aria-hidden="true" data-guide-picture="${name}" `);
const words=(text:string):string=>esc(text).replace(/\? \{help\}/g,`<span class="visually-hidden">Help</span>${controlPicture('help')}`).replace(/›(?: ?\{next\})?/g,`<span class="visually-hidden">Next</span>${controlPicture('next')}`).replace(/\{(\w+)\}/g,(all,name:string)=>name==='to'?toPicture():Object.hasOwn(LIVE,name)?livePicture(name as keyof typeof LIVE):Object.hasOwn(PICTURES,name)?controlPicture(name as keyof typeof PICTURES):all);
function lineHtml(l:GuideLine):string{
 if('backup'in l)return `<p><button type="button" class="guide-open" data-guide-backup>${esc(l.backup)}</button></p>`;
 if('link'in l)return `<p><a href="${esc(l.link)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a></p>`;
 if('way'in l){
  const label=esc(l.label),press=l.way==='vibe'?`<a href="${esc(VIBE_PAGE)}" target="_blank" rel="noopener noreferrer">${label}</a>`:l.way==='claude'?`<button type="button" class="guide-way" data-guide-agents>${label}</button>`:assistantCredit()?`<button type="button" class="guide-way" data-add-credit>${label}</button>`:'<strong>Built-in AI assistant (coming soon)</strong>';
  return `${press}<br>${esc(l.text)}${l.way==='claude'&&canWake()?' It answers up to 30 messages an hour.':''}`;
 }
 return words(l.text);
}
export function guideHtml(context:string):string|null{
 const lines=guideLines(context);if(!lines)return null;
 let out='',list=false;
 for(const l of lines){
  const n='n'in l&&l.n===true,only='only'in l&&l.only?` class="guide-${l.only}"`:'';
  // The button between two numbered lines belongs to the one before it.
  if(list&&'backup'in l){out=out.replace(/<\/li>$/,`${lineHtml(l)}</li>`);continue;}
  if(n!==list){out+=n?'<ol>':'</ol>';list=n;}
  out+=n?`<li${only}>${lineHtml(l)}</li>`:'text'in l?`<p${only}>${lineHtml(l)}</p>`:lineHtml(l);
 }
 return `<div class="guide-step">${out}${list?'</ol>':''}</div>`;
}
