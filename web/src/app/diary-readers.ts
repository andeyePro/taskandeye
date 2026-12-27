import{aiHidden}from'../hide-ai';
import{connectionsCovering}from'../agent-exchange';
import{asksDiary,diaryReadable,diaryUnder,entriesText,newlyRead,setDiaryReadable}from'../diary';
import type{Workspace}from'../model';
import{connectedGrants,grantName}from'./agent-connections';
import{error,message}from'./dom';
import{local,render,viewCommit}from'./state';
const save=(readable:boolean):Promise<unknown>=>{const id=local.workspace.id;return viewCommit(c=>{if(c.workspace.id!==id)throw new Error('The workspace changed. Nothing was changed.');return setDiaryReadable(c.workspace,readable,Date.now())?{...c,dirty:true}:null;},true);};
const count=():number=>diaryUnder(local.workspace,local.workspace.tasks.map(t=>t.id)).length;
// Asked in the box the first entry was written in, once it is saved: private until answered, and if it is closed. Nothing typed goes.
export const diaryQuestion=():string=>{
 if(!asksDiary(local.workspace))return '';
 const n=count();
 return `<div class="diary-ask" role="group" aria-label="Who can read your diary?"><p><strong>Who can read your diary?</strong> It’s private until you choose.</p><button type="button" data-diary-answer="private"><strong>Private</strong><span>Only you</span></button><button type="button" data-diary-answer="readable"><strong>Readable</strong><span>Anyone who can see the task an entry is on, ${n===1?'this entry included':`with the ${n.toLocaleString()} already written`}</span></button><button type="button" class="diary-ask-close" data-diary-answer="closed" aria-label="Close and keep it private" title="Close and keep it private"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/></svg></button><small>You can change this in Settings, under Workspace.</small></div>`;
};
if(typeof document!=='undefined')document.addEventListener('click',e=>{
 const button=(e.target as Element).closest?.<HTMLButtonElement>('[data-diary-answer]');if(!button||button.disabled)return;
 const form=button.closest('form');for(const b of form?.querySelectorAll<HTMLButtonElement>('[data-diary-answer]')??[])b.disabled=true;
 const box=form?.querySelector('textarea')?.id;
 void save(button.dataset.diaryAnswer==='readable').then(()=>{render();if(box)document.getElementById(box)?.focus({preventScroll:true});message(diaryReadable(local.workspace)?'Your diary is readable.':'Your diary is private.');}).catch(e=>{for(const b of form?.querySelectorAll<HTMLButtonElement>('[data-diary-answer]')??[])b.disabled=false;error(e);});
});
// The switch says what it will do, and to how many, before it does it.
export async function chooseDiary(box:HTMLInputElement):Promise<void>{
 const on=box.checked,n=count(),all=connectedGrants().filter(g=>g.root===null).map(g=>g.gid);
 const words=on?`Make your diary readable?${n?`\n\nThis opens the ${entriesText(n)} you have already written, too.`:''}\n\nAnyone who can see a task can then read the entries on it, and no others. ${all.length?`${names(all)} can see every task, so ${all.length>1?'they':'it'} will read your whole diary, with the entries about no task.`:aiHidden()?'':'An agent that can see every task will read your whole diary, with the entries about no task.'}\n\nTo keep some private, write them on a task nobody else can see.`
  :'Make your diary private?\n\nNobody else can read it from now on. What has already been read can’t be taken back.';
 if(!confirm(words)){box.checked=!on;return;}
 try{await save(on);render();}catch(e){box.checked=diaryReadable(local.workspace);error(e);}
}
const names=(gids:readonly string[]):string=>{const all=gids.map(gid=>{const g=connectedGrants().find(g=>g.gid===gid)!;return grantName(gid,g.personas[0]!,false);});return all.length>1?`${all.slice(0,-1).join(', ')} and ${all.at(-1)}`:all[0]??'';};
// Beside Diary as a message's To: the agents that will read what is written on this task. Nothing where nobody will.
export function readersHere(task:string):string{
 if(!diaryReadable(local.workspace))return '';
 const readers=connectionsCovering(local.workspace,connectedGrants(),task);
 return readers.length?`${names(readers.map(c=>c.gid))} can read this`:'';
}
// After a move: which agents can now read entries they could not. Nothing where none can.
export function readersSay(before:Workspace,after:Workspace):string{
 return newlyRead(before,after,connectedGrants()).map(r=>`${names([r.connection.gid])} can now read ${entriesText(r.entries)} moved there.`).join(' ');
}
