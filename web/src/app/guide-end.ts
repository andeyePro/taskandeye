// The guide's life in the workspace (../sample.ts): an earlier build's, never touched, becomes today's; finished, it goes to the archive.
import{finishedGuide,withTodaysGuide}from'../sample';
import{aiHidden}from'../hide-ai';
import{backgroundRender,commit,core,local,render,resetSelection,selectTask,selected}from'./state';
import{provideNow}from'./guide';
import{unkeptOwnerTasks}from'./agent-exchange';
import{importanceShown}from'./top-bar-setting';
import{standing}from'../energy';
import{flagFigure,priorityFactors}from'../priority-navigation';
import{message}from'./dom';
import{revealContent}from'./scroll-keeper';
import{ringRound}from'./ring';
import{undoable,undoNotice}from'./undo';
import{bulkMoveTo}from'../bulk-edit';
import{newTask}from'../model';
import{applyCompletion,completionPreview}from'../completion';
import{applyArchive,archivePreview}from'../lifecycle';

provideNow(()=>{const at=Date.now(),w=local.workspace,f=selected&&importanceShown()?priorityFactors(w,selected,at,unkeptOwnerTasks()):null;
 return{body:standing(w.energy,'body',at)?.level??null,mind:standing(w.energy,'mind',at)?.level??null,priority:f?flagFigure(f):''};});
// As the app starts on tasks kept here alone, and once each sync is in: before it, another device's touch on them would not be known.
export async function settleGuide():Promise<void>{
 if(withTodaysGuide(local.workspace,aiHidden())===local.workspace)return;
 const id=local.workspace.id;
 await commit(c=>{const workspace=c.workspace.id===id?withTodaysGuide(c.workspace,aiHidden()):c.workspace;return workspace===c.workspace?null:{...c,workspace,dirty:true};},true);backgroundRender();
}
export async function archiveFinishedGuide():Promise<boolean>{
 const finished=finishedGuide(local.workspace);if(!finished)return false;const {guide}=finished;
 try{
  await undoable('archived the guide',guide.id,current=>{
   const now=finishedGuide(current.workspace);if(now?.guide.id!==guide.id)return null;
   const before={...current.workspace,tasks:current.workspace.tasks.map(t=>now.later.includes(t.id)?{...t,priority:newTask('',null,current.workspace).priority}:t)},w=now.own.length?bulkMoveTo(before,now.own,{kind:'after',sibling:guide.id}).workspace:before,done=applyCompletion(core,w,completionPreview(w,guide.id),'task',Date.now(),'native'),workspace=done&&applyArchive(core,done,archivePreview(done,guide.id,true));
   return workspace?{...current,workspace,dirty:true}:null;
  });
 }catch{return false;}
 const open=(id:string)=>local.workspace.tasks.some(t=>t.id===id&&t.state==='open'),later=(id:string)=>finished.later.includes(id),mine=finished.own.find(id=>open(id)&&!later(id))??local.workspace.tasks.find(t=>t.parent===null&&open(t.id)&&!later(t.id)&&t.archivedAt===undefined)?.id;
 if(mine)selectTask(mine);else{resetSelection();render();}
 undoNotice(`You’ve finished the guide. It’s in the archive if you want it again. ${finished.later.length?'What you were too tired for is in your list. ':''}${mine?'Press › whenever you want your next task.':'Add a task to begin.'}`);return true;
}
const REAL:Record<string,readonly [string,string]>={circle:['#done','beside the title of this task'],next:['#next','at the top of the screen'],tree:['#phone-pane','at the top left'],send:['#message-form button[aria-label="Post"]','beside the message box'],below:['[data-row-bar=below]','at the bottom of your list, once you hold a task'],flag:['#heading-priority','near the title of this task'],kettlebell:['#energy-body','beside › at the top of the screen'],bulb:['#energy-mind','beside the kettlebell at the top of the screen'],help:['#ask-help, #native-toolbar-more','at the top of the screen, or in ⋯ there as Help'],to:['#message-form .message-to-button, #message-to','under the message box']};
function pointTo(name:string):void{
 const real=REAL[name];if(!real)return;const at=[...document.querySelectorAll<HTMLElement>(real[0])].find(e=>e.getClientRects().length&&!e.closest('.guide-step'));
 message(`That’s a picture of it. The real one is ${real[1]}.`);if(!at)return;
 if(at.closest('.focus'))revealContent(at,'nearest','guide');ringRound(at,4000);
}
// The button in the step about backups (guide.ts).
globalThis.document?.addEventListener?.('click',e=>{
 const drawn=e.target instanceof Element?e.target.closest<HTMLElement>('.guide-step [data-guide-picture]'):null;if(drawn){pointTo(drawn.dataset.guidePicture!);return;}
 if(e.target instanceof Element&&e.target.closest('[data-guide-backup]'))void import('./workspace-tools').then(m=>m.openBackupSchedule());
 if(e.target instanceof Element&&e.target.closest('[data-guide-agents]'))void import('./task-properties').then(m=>m.connectAgent());
});
