import{error,message}from'./dom';
export function copyText(text:string,button?:Element|null):void{
 if(!navigator.clipboard){error(new Error('This browser did not let Task&I copy. Select the text and copy it by hand.'));return;}
 navigator.clipboard.writeText(text).then(()=>{message('Copied.');if(button){button.setAttribute('data-copied','');setTimeout(()=>button.removeAttribute('data-copied'),1500);}},error);
}
globalThis.document?.addEventListener?.('click',event=>{
 const button=(event.target as Element).closest?.('[data-copy-box]'),box=button?.closest('.copy-box');if(box)copyText(box.querySelector('pre')!.textContent!.replace(/\n$/,''),button);
});
// Words chosen across formatting go to the clipboard as Markdown for a plain text box and as formatted text for the rest. Anything else,
// and a choice over more than one message, is the browser's to copy.
const FORMATTED='strong,em,s,code,a,li,h1,h2,h3,h4,h5,h6,blockquote,pre,tr,.check-item',BLOCKS=new Set(['P','H1','H2','H3','H4','H5','H6','UL','OL','LI','BLOCKQUOTE','DIV','TABLE']);
const HOLDERS='ul,ol,table,thead,tbody,tr';
function markdown(node:Node):string{
 if(node.nodeType===Node.TEXT_NODE)return node.textContent!;
 const e=node as HTMLElement,inside=():string=>[...e.childNodes].reduce((out,child)=>out+(out&&!out.endsWith('\n')&&child instanceof Element&&BLOCKS.has(child.tagName)?'\n':'')+markdown(child),''),tag=e.tagName;
 if(tag==='BUTTON'||tag==='SVG'||tag==='svg')return'';
 if(tag==='STRONG'||tag==='EM'||tag==='S'){const words=inside(),mark=tag==='STRONG'?'**':tag==='EM'?'*':'~~';return words.trim()?words.replace(/^(\s*)([\s\S]*?)(\s*)$/,`$1${mark}$2${mark}$3`):words;}
 if(tag==='PRE')return'```\n'+e.textContent!.replace(/\n?$/,'\n')+'```\n';
 if(tag==='CODE'){const words=e.textContent!;return words.includes('`')?'`` '+words+' ``':'`'+words+'`';}
 if(tag==='A'){const words=inside(),to=(e as HTMLAnchorElement).href,typed=e.getAttribute('href')!;return!words?'':words===typed||words===to?words:`[${words.replace(/[[\]]/g,'\\$&')}](${typed.startsWith('#')?to:typed})`;}
 if(/^H\d$/.test(tag))return'#'.repeat(Number(tag[1]))+' '+inside()+'\n';
 if(tag==='LI'){const list=e.parentElement,items=list?[...list.children]:[],mark=list?.tagName==='OL'?`${e.getAttribute('value')??Number(list.getAttribute('start')??1)+items.indexOf(e)}. `:'- ';return mark+inside().trimEnd().replace(/\n/g,'\n'+' '.repeat(mark.length))+'\n';}
 if(tag==='BLOCKQUOTE')return inside().trimEnd().replace(/^/gm,'> ')+'\n';
 if(tag==='TR'){const cells=[...e.children].map(c=>markdown(c).trim().replace(/\|/g,'\\|'));return`| ${cells.join(' | ')} |\n${e.querySelector('th')?`|${cells.map(()=>'---').join('|')}|\n`:''}`;}
 if(tag==='P'||tag==='TABLE')return inside().trimEnd()+'\n';
 return inside();
}
globalThis.document?.addEventListener?.('copy',event=>{
 const chosen=getSelection();if(event.defaultPrevented||!event.clipboardData||!chosen||chosen.isCollapsed||chosen.rangeCount!==1||event.target instanceof HTMLTextAreaElement||event.target instanceof HTMLInputElement)return;
 const range=chosen.getRangeAt(0),top=range.commonAncestorContainer,from=top instanceof Element?top:top.parentElement;
 if(!from?.closest('.message-text,.notes-view')||from.closest('pre'))return;
 const part=document.createElement('div'),holder=from.closest<HTMLElement>(HOLDERS),into=holder?holder.cloneNode() as HTMLElement:part;
 into.append(range.cloneContents());if(!into.querySelector(FORMATTED))return;
 if(holder){part.append(into);
  // A numbered list goes on from the first item chosen.
  if(holder.tagName==='OL'){const items=[...holder.children],first=items.findIndex(li=>range.intersectsNode(li));into.setAttribute('start',String(items.slice(0,first+1).reduce((n,li)=>li.hasAttribute('value')?Number(li.getAttribute('value')):n+1,Number(holder.getAttribute('start')??1)-1)));}
 }
 const text=markdown(part).replace(/\n{3,}/g,'\n\n').replace(/\n$/,'');
 for(const box of part.querySelectorAll('.check-box'))box.replaceWith(box.getAttribute('aria-checked')==='true'?'\u2611 ':'\u2610 ');
 for(const extra of part.querySelectorAll('button,svg,.check-source'))extra.remove();
 for(const e of part.querySelectorAll('*'))for(const a of [...e.attributes])if(a.name==='href')e.setAttribute('href',(e as HTMLAnchorElement).href);else if(!['start','value'].includes(a.name))e.removeAttribute(a.name);
 event.clipboardData.setData('text/plain',text);event.clipboardData.setData('text/html',part.innerHTML);event.preventDefault();
});
