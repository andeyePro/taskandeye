const ROWS=2;
let open:string|null=null;
const fitted=new WeakMap<Element,string>();
// How many of the chips stay: all of them where they take two rows at most, else as many as leave room there for the count.
export function chipsShown(rowsOf:(shown:number,counted:boolean)=>number,all:number):number{
 if(rowsOf(all,false)<=ROWS)return all;
 let n=all-1;while(n>1&&rowsOf(n,true)>ROWS)n--;return n;
}
const countOf=(e:Element):number=>Number(/^\+(\d+)$/.exec(e.textContent!.trim())?.[1]??1);
const nameOf=(e:Element):string=>e.getAttribute('aria-label')??e.textContent!.trim();
export function fitChips(when:'drawn'|'next frame'|'pressed'='drawn'):void{
 const row=document.querySelector<HTMLElement>('.focus>.task-properties>.property-chips'),more=row?.querySelector<HTMLElement>(':scope>[data-chips-more]');
 if(!row||!more||!row.getClientRects().length)return;
 const style=getComputedStyle(row),task=more.dataset.chipsMore!,key=`${row.clientWidth}|${style.getPropertyValue('--bar')}|${getComputedStyle(more).fontSize}|${open===task}|${row.textContent}`;
 // Scrolled, the icons leave the line: what shows stays, so nothing moves under the finger.
 if(when!=='pressed'&&(fitted.get(row)===key||fitted.has(row)&&row.closest('.focus[data-scrolled]')))return;
 // The window or the text changed size: at the next frame, as this may be told by the observer of what it would change.
 if(when==='drawn'&&fitted.has(row)){requestAnimationFrame(()=>fitChips('next frame'));return;}
 // The words behind an ⓘ take no room in the row, open or not.
 const chips=[...row.querySelectorAll<HTMLElement>(':scope>:not(.needs-first,[data-chips-more],[popover]),:scope>.needs-first>li')],all=[...chips,more];
 // What has to be done first is the last to go, whatever else there is; of the rest, the end of the line goes first.
 const need=(e:Element):boolean=>e.matches('li,[data-property=needs]'),stays=[...chips.filter(need),...chips.filter(e=>!need(e))];
 const show=(n:number,counted:boolean):void=>{stays.forEach((e,i)=>{e.hidden=i>=n;});more.hidden=!counted;};
 const tops=():number[]=>[...new Set(all.filter(e=>!e.hidden).map(e=>Math.round(e.getBoundingClientRect().top+e.getBoundingClientRect().height/2)))].sort((a,b)=>a-b).filter((t,i,l)=>!i||t-l[i-1]!>14);
 more.textContent='+9';
 const shown=chipsShown((n,counted)=>{show(n,counted);return tops().length;},chips.length),rest=stays.slice(shown),whole=open===task;
 show(whole?chips.length:shown,rest.length>0);
 const words=!rest.length?'':whole?'Fewer':`+${rest.reduce((n,e)=>n+countOf(e),0)}`,name=!rest.length?'':whole?'Show fewer':`${words.slice(1)} more: ${rest.map(nameOf).join(', ')}`;
 more.textContent=words;more.setAttribute('aria-expanded',String(whole));more.setAttribute('aria-label',name);more.title=name;
 // A chip of the second row that stands under the title's icons leaves them their whole press area.
 const rows=tops(),edge=row.getBoundingClientRect().right-(parseFloat(style.getPropertyValue('--bar'))||0);
 for(const e of all){if(e.hidden||rows.length<2){delete e.dataset.row;delete e.dataset.under;continue;}const r=e.getBoundingClientRect(),at=rows.findIndex(t=>Math.abs(t-r.top-r.height/2)<=14);e.dataset.row=at===0?'first':at===rows.length-1?'last':'mid';e.toggleAttribute('data-under',at===1&&edge<r.right);}
 fitted.set(row,`${row.clientWidth}|${style.getPropertyValue('--bar')}|${getComputedStyle(more).fontSize}|${whole}|${row.textContent}`);
}
globalThis.document?.addEventListener?.('click',event=>{
 const more=(event.target as Element).closest?.<HTMLElement>('[data-chips-more]');if(!more)return;
 const first=open===more.dataset.chipsMore?null:more.parentElement!.querySelector<HTMLElement>(':scope>[hidden]:not([data-chips-more])');
 open=first?more.dataset.chipsMore!:null;fitChips('pressed');if(event.detail===0)first?.focus({preventScroll:true});
});
