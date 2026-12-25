import'./sheet-folds.css';

const KEY='taskandeye-sheet-folds-v1';
type Kept=Record<string,Record<string,boolean>>;
const kept=():Kept=>{try{return JSON.parse(localStorage.getItem(KEY)??'{}')as Kept;}catch{return{};}};
export const foldOpen=(sheet:string,id:string,byDefault:boolean):boolean=>kept()[sheet]?.[id]??byDefault;
function keep(sheet:string,id:string,open:boolean):void{
 const all=kept();all[sheet]={...all[sheet],[id]:open};
 try{localStorage.setItem(KEY,JSON.stringify(all));}catch{/* Storage refused: the section stays as it is until the sheet closes. */}
}
// A section's heading: the triangle and its words, a button that opens and closes the element whose id is body.
export const foldButton=(id:string,body:string,words:string,open:boolean):string=>`<button type="button" class="sheet-fold" data-fold="${id}" aria-expanded="${open}" aria-controls="${body}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5 16 10 6 16.5z"/></svg>${words}</button>`;
function setFold(sheet:string,button:HTMLElement,open:boolean):void{
 button.setAttribute('aria-expanded',String(open));const body=document.getElementById(button.getAttribute('aria-controls')!);if(body)body.hidden=!open;
 delete button.dataset.was;keep(sheet,button.dataset.fold!,open);
}
// Opens the section that holds target, as going to something in it does, and keeps it open.
export function openFoldOf(sheet:string,target:Element|null):void{
 const body=target?.closest<HTMLElement>('.sheet-fold-body'),button=body&&document.querySelector<HTMLElement>(`[aria-controls="${body.id}"]`);
 if(button&&body.hidden)setFold(sheet,button,true);
}
// A click on a heading opens or closes it. As in the outline, Right opens a closed section and then goes into it; Left closes
// an open one, and from a row (rows: those focused as a whole) goes back to its heading.
export function bindFolds(root:HTMLElement,sheet:string,rows?:string):void{
 root.addEventListener('click',event=>{const b=(event.target as Element).closest<HTMLElement>('[data-fold]');if(b)setFold(sheet,b,b.getAttribute('aria-expanded')!=='true');});
 root.addEventListener('keydown',event=>{
  if(event.key!=='ArrowRight'&&event.key!=='ArrowLeft'||event.altKey||event.metaKey||event.ctrlKey||event.shiftKey)return;
  const target=event.target as HTMLElement,b=target.closest<HTMLElement>('[data-fold]');
  if(b){
   const open=b.getAttribute('aria-expanded')==='true';
   if(event.key==='ArrowRight'&&!open||event.key==='ArrowLeft'&&open)setFold(sheet,b,!open);
   else if(event.key==='ArrowRight')document.getElementById(b.getAttribute('aria-controls')!)?.querySelector<HTMLElement>(rows??'button,a[href],input,select')?.focus();
   else return;
  }else if(event.key==='ArrowLeft'&&rows&&target.matches(rows)){
   const body=target.closest<HTMLElement>('.sheet-fold-body');if(!body)return;document.querySelector<HTMLElement>(`[aria-controls="${body.id}"]`)?.focus();
  }else return;
  event.preventDefault();
 });
}
const words=(text:string)=>text.toLowerCase().split(/[^\p{L}\p{N}&?]+/u).filter(Boolean);
// Each word typed where it starts a word in the text under root, marked.
export function markWords(root:Element,query:string):void{
 const asked=words(query);if(!asked.length)return;
 const pattern=new RegExp(`(?<![\\p{L}\\p{N}])(?:${asked.map(a=>a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})`,'giu');
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),texts:Text[]=[];
 while(walker.nextNode())texts.push(walker.currentNode as Text);
 for(const node of texts){
  const text=node.data,found=[...text.matchAll(pattern)];if(!found.length||node.parentElement?.closest('mark,select'))continue;
  const parts=document.createDocumentFragment();let at=0;
  for(const m of found){const mark=document.createElement('mark');mark.className='sheet-found';mark.textContent=m[0];parts.append(text.slice(at,m.index),mark);at=m.index+m[0].length;}
  parts.append(text.slice(at));node.replaceWith(parts);
 }
}
// Shows only the rows under root whose words, or their section's, start with every word typed: their text, their buttons'
// names and any data-find words. Sections with a row found open while the search lasts; an empty query puts every section
// back as it was, or as it was opened or closed meanwhile. Returns the rows found.
export function findRows(root:HTMLElement,query:string,rows:string):HTMLElement[]{
 for(const m of root.querySelectorAll('mark.sheet-found'))m.replaceWith(m.textContent!);root.normalize();
 const asked=words(query),said=(e:Element)=>[e.textContent??'',...[e,...e.querySelectorAll('[aria-label],[title]')].flatMap(x=>[x.getAttribute('aria-label')??'',x.getAttribute('title')??'']),(e as HTMLElement).dataset.find??''].join(' ');
 const found:HTMLElement[]=[];
 for(const row of root.querySelectorAll<HTMLElement>(rows)){
  const group=row.closest<HTMLElement>('.sheet-fold-group'),all=words(said(row)+' '+(group?said(group.querySelector('.sheet-fold')!)+' '+(group.dataset.find??''):''));
  const hit=asked.every(a=>all.some(w=>w.startsWith(a)));row.toggleAttribute('data-unfound',!!asked.length&&!hit);if(asked.length&&hit)found.push(row);
 }
 for(const group of root.querySelectorAll<HTMLElement>('.sheet-fold-group')){
  const button=group.querySelector<HTMLElement>('.sheet-fold')!,body=document.getElementById(button.getAttribute('aria-controls')!)!,any=found.some(r=>group.contains(r));
  if(asked.length&&button.dataset.was===undefined)button.dataset.was=button.getAttribute('aria-expanded')!;
  const open=asked.length?any:(button.dataset.was??button.getAttribute('aria-expanded'))==='true';
  if(!asked.length)delete button.dataset.was;
  group.toggleAttribute('data-unfound',!!asked.length&&!any);button.setAttribute('aria-expanded',String(open));body.hidden=!open;
 }
 for(const row of found)markWords(row,query);
 return found;
}
