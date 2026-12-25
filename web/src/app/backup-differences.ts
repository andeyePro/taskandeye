import type{Differing}from'../workspace-import';
import{shownValue}from'../conflicts';
import{durationText}from'../repeats';
import{escapeHtml as esc}from'../plain-links';
import{error}from'./dom';
import{local,render,workspaceView}from'./state';
import{fieldWords}from'./sync-account';
import{undoable}from'./undo';

type Text='title'|'context'|'action';
const isText=(field:string):field is Text=>['title','context','action'].includes(field);
const PAGE=50,OTHER='Other details';
const words=(field:string,v:unknown):string=>field==='time'?durationText(v as number):field==='state'?({open:'Open',done:'Done',blocked:'Blocked',dropped:'Abandoned'} as Record<string,string>)[v as string]:shownValue(field,v,id=>local.workspace.tasks.find(t=>t.id===id)?.title);
export function showDifferences(different:readonly Differing[]):void{
 const dialog=document.createElement('dialog'),view=workspaceView,workspaceId=local.workspace.id;let shown=PAGE;
 dialog.id='backup-differences';dialog.className='task-help';dialog.setAttribute('aria-labelledby','backup-differences-title');
 const now=(id:string,field:Text)=>local.workspace.tasks.find(t=>t.id===id)?.[field];
 const field=(d:Differing,i:number,f:Differing['fields'][number])=>{
  const name=f.field==='messages'?'Messages':f.field==='time'?'Time':fieldWords[f.field]??OTHER;
  if(f.field==='messages')return `<p>${name}: ${f.backup===1?'1 reads':`${f.backup} read`} differently in the backup.</p>`;
  if(!isText(f.field)){const yours=words(f.field,f.here),theirs=words(f.field,f.backup);return `<p>${esc(name)}${yours===theirs||name===OTHER?`${name===OTHER?' differ':' differs'} in the backup.`:`: yours ${esc(yours)}; in the backup ${esc(theirs)}`}</p>`;}
  const taken=now(d.id,f.field)===f.backup;
  return `<div class="difference"><h4>${name}</h4><div class="difference-values"><div><strong>Yours</strong><ins>${esc(String(f.here)||'(empty)')}</ins></div><div><strong>In the backup</strong><del>${esc(String(f.backup)||'(empty)')}</del></div></div><button type="button" data-task-index="${i}" data-field="${f.field}">${taken?'Use yours again':'Use the backup’s'}</button></div>`;
 };
 const draw=()=>{
  dialog.innerHTML=`<header><h2 id="backup-differences-title" tabindex="-1">Different in this backup</h2><button type="button" data-close aria-label="Close" title="Close">×</button></header><div class="task-help-content"><p>Yours were kept.</p>${different.slice(0,shown).map((d,i)=>`<section><h3>${esc(d.title)}</h3>${[...new Set(d.fields.map(f=>field(d,i,f)))].join('')}</section>`).join('')}${shown<different.length?`<button type="button" data-more>Show more (${shown} of ${different.length})</button>`:''}</div>`;
 };
 dialog.addEventListener('click',e=>{
  const b=(e.target as Element).closest('button');if(!b)return;
  if(b.dataset.close!==undefined){dialog.close();return;}
  if(b.dataset.more!==undefined){shown+=PAGE;draw();return;}
  const d=different[Number(b.dataset.taskIndex)],key=b.dataset.field as Text,f=d.fields.find(x=>x.field===key)!,was=now(d.id,key),to=(was===f.backup?f.here:f.backup) as string;b.disabled=true;
  void undoable(`${to===f.backup?'took':'put back'} the ${{title:'title',context:'notes',action:'next action'}[key]} of “${d.title}”`,d.id,current=>{
   const t=current.workspace.id===workspaceId?current.workspace.tasks.find(t=>t.id===d.id):undefined;
   if(!t||t[key]!==was||was!==f.here&&was!==f.backup)throw Error(`“${d.title}” has changed since. Restore the backup again to compare it. Nothing was changed.`);
   t[key]=to;return{...current,dirty:true};
  },{publish:true,commit:{view}}).then(()=>{render();draw();dialog.querySelector<HTMLElement>(`[data-task-index="${b.dataset.taskIndex}"][data-field="${key}"]`)?.focus();},x=>{dialog.close();error(x);});
 });
 dialog.addEventListener('close',()=>dialog.remove());
 draw();document.body.append(dialog);dialog.showModal();dialog.querySelector<HTMLElement>('h2')!.focus();
}
