import'./message-look.css';
import{messageLookHtml}from'../message-look';
import{listen}from'./dom';
import{resizeBox}from'./scroll-keeper';
const MOST=20_000;
const SAME=['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing','wordSpacing','textIndent','textAlign','tabSize','direction','paddingTop','paddingBottom']as const;
// The boxes with a layer: the message box and, while they are typed in, a task's notes (app/notes-view.ts). What each layer last drew, and
// the frame a new height waits for.
type Look={painted:string|null;due:number};
const looks=new Map<HTMLTextAreaElement,Look>();
let watched:ResizeObserver|undefined;
// An iPhone's text box keeps a few more pixels at each side than its style says, which no measure tells: found once for each font,
// from how much wider than its words a box must be to hold them on one line.
const extra=new Map<string,number>();
function sidePad(style:CSSStyleDeclaration):number{
 const key=style.fontFamily+style.fontSize,known=extra.get(key);if(known!==undefined)return known;
 const box=document.createElement('textarea'),words=document.createElement('span');
 box.value=words.textContent='MMMMMMMM';
 for(const e of [box,words]){for(const p of SAME)e.style[p]=style[p];Object.assign(e.style,{position:'fixed',top:'0',left:'0',visibility:'hidden',padding:'0',border:'0',minWidth:'0',minHeight:'0'});e.setAttribute('aria-hidden','true');}
 Object.assign(words.style,{whiteSpace:'pre'});Object.assign(box.style,{height:'0',overflow:'hidden',resize:'none'});box.tabIndex=-1;
 document.body.append(words,box);
 const wide=Math.ceil(words.getBoundingClientRect().width),line=words.getBoundingClientRect().height;
 let more=0;while(more<12){box.style.width=`${wide+more}px`;if(box.scrollHeight<line*1.5)break;more++;}
 words.remove();box.remove();
 const pad=more>=12?0:Math.round(more/2);extra.set(key,pad);return pad;
}
// Safari before 26 has no field-sizing: the box is given the height of the words in the layer, laid out as wide as they are with no
// scroll bar, and the style's limit holds it (notes have none, and notes-height.ts gives them theirs). The keeper holds the thread around the change, but for one a redraw makes, which it
// places by itself. A height chosen with the handle stands over this one (conversation-beta.css).
// Focus and its leaving change the box's width on a phone (Done steps aside), so the words are measured with them, before anything
// is drawn. Any other change of size is only seen by the observer, once the page is laid out: a height set there would resize what is
// being reported, so it waits for the next frame.
type When='now'|'redraw'|'seen';
const GROWS=!!globalThis.CSS?.supports?.('field-sizing','content');
function grow(box:HTMLTextAreaElement,look:Look,tall:number|null,when:When):void{
 const now=tall===null?'':`${Math.ceil(tall)}px`;if(GROWS||box.id!=='message-draft'||box.style.getPropertyValue('--look-height')===now)return;
 const set=()=>{if(now)box.style.setProperty('--look-height',now);else box.style.removeProperty('--look-height');};
 const style=getComputedStyle(box),fits=Math.min(parseFloat(style.maxHeight)||Infinity,Math.max(parseFloat(style.minHeight)||0,Math.ceil(tall??0)));
 if(when==='redraw'||document.documentElement.hasAttribute('data-box-height')||Math.abs(fits-box.offsetHeight)<1)set();
 else if(when==='seen'){cancelAnimationFrame(look.due);look.due=requestAnimationFrame(()=>paintLook(box));}
 else resizeBox(set,'words',false);
}
const layerOf=(box:HTMLTextAreaElement):HTMLElement|null=>box.parentElement?.querySelector<HTMLElement>(':scope>.message-look')??null;
function follow(box:HTMLTextAreaElement):void{const words=layerOf(box)?.firstElementChild as HTMLElement|null|undefined;if(words)words.style.transform=`translateY(${-box.scrollTop}px)`;}
function paintLook(field:HTMLTextAreaElement,when:When='now'):void{
 const look=looks.get(field),layer=field.isConnected?layerOf(field):null,label=field.parentElement;if(!look||!layer||!label)return;
 const text=field.value;
 if(!text||text.length>MOST){look.painted=text;label.removeAttribute('data-look');grow(field,look,text?innerHeight:null,when);return;}
 if(text!==look.painted||!layer.firstElementChild){layer.innerHTML=`<span class="words">${messageLookHtml(text)}</span>`;look.painted=text;}
 label.setAttribute('data-look','');
 const words=layer.firstElementChild as HTMLElement,style=getComputedStyle(field),side=sidePad(style);
 for(const p of SAME)words.style[p]=style[p];
 words.style.paddingLeft=`${parseFloat(style.paddingLeft)+side}px`;words.style.paddingRight=`${parseFloat(style.paddingRight)+side}px`;
 if(!GROWS){const edge=2*field.clientTop;layer.style.width=`${field.getBoundingClientRect().width-2*field.clientLeft}px`;grow(field,look,words.offsetHeight+edge,when);}
 // Against the box the layer is placed in, the form: to the fraction of a pixel, less the scroll bar some computers keep room for.
 const mine=field.getBoundingClientRect(),host=field.offsetParent,over=host?.getBoundingClientRect(),edge=field.clientLeft,bar=Math.max(0,field.offsetWidth-field.clientWidth-2*edge);
 Object.assign(layer.style,{left:`${mine.left-(over?.left??0)-(host?.clientLeft??0)+edge}px`,top:`${mine.top-(over?.top??0)-(host?.clientTop??0)+field.clientTop}px`,width:`${mine.width-2*edge-bar}px`,height:`${mine.height-2*field.clientTop}px`});
 // Some browsers leave the bottom padding out of a text box's scroll height; a line more or less is a different break.
 const tall=words.offsetHeight,line=parseFloat(style.lineHeight)||20;
 if(tall>field.clientHeight+1||field.scrollHeight>field.clientHeight+1?Math.abs(tall-field.scrollHeight)>line*.75:false){label.removeAttribute('data-look');return;}
 follow(field);
}
globalThis.document?.addEventListener?.('selectionchange',()=>{for(const [box,look]of looks)if(box.value!==look.painted)paintLook(box);});
// After every redraw: the layer is new, and the box may be the one kept or a new one.
export function bindMessageLook(box:HTMLTextAreaElement|null):void{
 for(const old of looks.keys())if(!old.isConnected||old.closest('.notes-field:not([data-editing])')){watched?.unobserve(old);looks.delete(old);}
 if(!box)return;
 if(!looks.has(box)){looks.set(box,{painted:null,due:0});if(typeof ResizeObserver==='function')(watched??=new ResizeObserver(all=>{for(const one of all)paintLook(one.target as HTMLTextAreaElement,'seen');})).observe(box);}
 for(const change of GROWS?['input']:['input','focus','blur'])listen(box,change,()=>paintLook(box));listen(box,'scroll',()=>follow(box));paintLook(box,'redraw');
}
