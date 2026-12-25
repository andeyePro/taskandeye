import{TASK_DRAG_TYPE,dragLinkText,linkInsertion}from'../drag-link';
import{local}from'./state';
import{taskUrl}from'./task-share';
import'./task-drag-link.css';

export function carryTaskLink(data:DataTransfer,taskId:string):void {
  const url=taskUrl(taskId);
  data.setData(TASK_DRAG_TYPE,taskId);data.setData('text/uri-list',url);
  data.setData('text/plain',dragLinkText(local.workspace.tasks.find(t=>t.id===taskId)?.title??'',url));
  data.effectAllowed='all';
}

const MIRRORED=['box-sizing','padding-top','padding-right','padding-bottom','padding-left','font-family','font-size','font-style','font-weight','line-height','letter-spacing','word-spacing','text-indent','text-transform','tab-size','text-align','direction'];
function offsetAt(field:HTMLTextAreaElement,x:number,y:number):number {
  const box=field.getBoundingClientRect(),css=getComputedStyle(field),sheet=new CSSStyleSheet(),mirror=document.createElement('div');
  sheet.replaceSync(`.caret-mirror{position:fixed;left:${box.left+field.clientLeft}px;top:${box.top+field.clientTop-field.scrollTop}px;width:${field.clientWidth}px;margin:0;border:0;opacity:0;z-index:2147483647;white-space:pre-wrap;overflow-wrap:break-word;${MIRRORED.map(name=>`${name}:${css.getPropertyValue(name)}`).join(';')}}`);
  mirror.className='caret-mirror';mirror.textContent=field.value;
  document.adoptedStyleSheets.push(sheet);document.body.append(mirror);
  const hit=document.caretPositionFromPoint?.(x,y),range=hit?undefined:document.caretRangeFromPoint?.(x,y),node=hit?.offsetNode??range?.startContainer,offset=hit?.offset??range?.startOffset??0;
  mirror.remove();document.adoptedStyleSheets.splice(document.adoptedStyleSheets.indexOf(sheet),1);
  return node===mirror.firstChild?offset:node===mirror&&offset>0?field.value.length:node===mirror?0:field.value.length;
}

export function bindTaskDragLink():void {
  const target=(e:DragEvent)=>e.target instanceof HTMLTextAreaElement&&!e.target.disabled&&!e.target.readOnly&&e.dataTransfer?.types.includes(TASK_DRAG_TYPE)?e.target:null;
  const accept=(e:DragEvent)=>{const field=target(e);if(!field)return;e.preventDefault();e.dataTransfer!.dropEffect='link';field.toggleAttribute('data-link-drop',true);};
  document.addEventListener('dragenter',accept,true);document.addEventListener('dragover',accept,true);
  document.addEventListener('dragleave',e=>(e.target as Element).removeAttribute?.('data-link-drop'),true);
  document.addEventListener('dragend',()=>document.querySelectorAll('[data-link-drop]').forEach(f=>f.removeAttribute('data-link-drop')),true);
  document.addEventListener('drop',e=>{
    const field=target(e);if(!field)return;
    e.preventDefault();field.removeAttribute('data-link-drop');
    const url=e.dataTransfer!.getData('text/uri-list'),at=offsetAt(field,e.clientX,e.clientY),text=linkInsertion(field.value,at,url);
    field.focus({preventScroll:true});field.setSelectionRange(at,at);
    if(!document.execCommand('insertText',false,text)){field.setRangeText(text,at,at,'end');field.dispatchEvent(new Event('input',{bubbles:true}));}
  },true);
}
