import{dismissAwaiting}from'../awaiting';
import{delegatedTasks,type Finished}from'../priority-navigation';
import{escapeHtml as esc}from'../plain-links';
import{sharedNow}from'../share-work';
import{nextConversation}from'./browser-agent-connection';
import{error,message}from'./dom';
import{local,render,viewCommit}from'./state';
let last:{key:readonly unknown[];value:ReadonlyMap<string,Finished>}|null=null;
export function finishedTasks():ReadonlyMap<string,Finished>{
 const w=local.workspace,minute=Math.floor(Date.now()/60000),conversation=nextConversation(),key=[w,minute,conversation.review,[...conversation.awaiting??[]].join(),[...conversation.working??[]].join(),conversation.replies.length];
 if(!last||key.some((k,i)=>k!==last!.key[i]))last={key,value:delegatedTasks(w,conversation,sharedNow()).finished};
 return last.value;
}
export const finishedPost=(task:string):Finished|undefined=>finishedTasks().get(task);
export const finishedChoice=(task:string,post:string):string=>finishedPost(task)?.id!==post?'':`<div class="post-finished" role="group" aria-label="Finished"><p>Nothing here is left for you.</p><button type="button" class="secondary" data-finished="close" data-finished-task="${esc(task)}">Close task</button><button type="button" class="quiet" data-finished="keep" data-finished-task="${esc(task)}">Keep</button></div>`;
export const closeFinished=(task:string):void=>{document.dispatchEvent(new CustomEvent('complete-task',{detail:task}));};
export async function keepFinished(task:string):Promise<void>{
 const post=finishedPost(task);if(!post)return;
 await viewCommit(current=>dismissAwaiting(current.workspace,post.id,Date.now())?{...current,dirty:true}:null,true);
 message('Kept open.');render();
}
globalThis.document?.addEventListener?.('click',e=>{
 const b=(e.target as Element).closest?.<HTMLButtonElement>('[data-finished]');if(!b)return;
 if(b.dataset.finished==='close')closeFinished(b.dataset.finishedTask!);else{b.disabled=true;void keepFinished(b.dataset.finishedTask!).catch(x=>{b.disabled=false;error(x);});}
});
