import{applyCompletion,completionPreview}from'../completion';
import{stopTimer}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{currentStrategy}from'../strategy';
import{focusLimited}from'../priority-navigation';
import{loadRecord,markAsked,nextQuestion,observe,saveRecord,snooze}from'../still-doing';
import{error,message}from'./dom';
import{commit,core,local,render,resetSearchView,selectTask,workspaceView}from'./state';
import{undoable,undoNotice}from'./undo';

const DAY=86400000;
const dateValue=(ms:number):string=>{const d=new Date(ms);return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
// Asks about one untouched task, if there is one and today's three are not used up. Returns whether it asked.
export function askStillDoing(now=Date.now()):boolean{
  if(focusLimited())return false;
  const w=local.workspace,days=currentStrategy().askAfterDays;
  let record=observe(w,loadRecord(w.id),now);
  const t=nextQuestion(w,record,days,now);
  if(t)record=markAsked(record,t.id,now);
  saveRecord(w.id,record);
  const notice=document.getElementById('notice');
  if(!t||!notice)return false;
  resetSearchView();selectTask(t.id);
  const id=t.id,wid=w.id,view=workspaceView;
  notice.innerHTML=`<span class="still-doing">Still doing ‘${esc(t.title||'Untitled task')}’? Nothing has changed on it for ${days} days.</span><div class="next-prompt-actions"><button type="button" id="still-doing-keep">Yes, keep it</button><button type="button" id="still-doing-park">Not now, park it</button><button type="button" id="still-doing-abandon">No, abandon it</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
  const [keep,park,abandon,dismiss]=notice.querySelectorAll('button'),close=()=>notice.replaceChildren();
  const same=()=>{if(local.workspace.id!==wid||!local.workspace.tasks.some(x=>x.id===id))throw new Error('This task is no longer available. Press My next task again.');};
  keep.onclick=()=>{close();saveRecord(wid,snooze(loadRecord(wid),id,days,Date.now()));message(`Kept. Task&I will not ask about it for ${days} days.`);};
  park.onclick=()=>{
    const tomorrow=new Date(Date.now()+DAY);
    notice.innerHTML=`<span><label>Park ‘${esc(t.title||'Untitled task')}’ until <input type="date" id="still-doing-until" min="${dateValue(tomorrow.getTime())}" value="${dateValue(Date.now()+days*DAY)}"></label></span><div class="next-prompt-actions"><button type="button" id="still-doing-park-confirm">Park until then</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
    const input=notice.querySelector<HTMLInputElement>('#still-doing-until')!,[confirm,cancel]=notice.querySelectorAll('button');
    cancel.onclick=close;input.focus();
    confirm.onclick=()=>{
      const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(input.value),until=match?new Date(Number(match[1]),Number(match[2])-1,Number(match[3])).getTime():NaN;
      if(!(until>Date.now())){message('Choose a date from tomorrow on.');return;}
      confirm.disabled=true;
      void commit(current=>{const task=current.workspace.id===wid?current.workspace.tasks.find(x=>x.id===id):undefined;if(!task)throw new Error('This task is no longer available. Press My next task again.');if(current.workspace.timer?.taskId===id)stopTimer(current.workspace,core);task.holdUntil=until;return{...current,dirty:true};},false,{view})
        .then(()=>{close();render();message(`Parked until ${new Date(until).toLocaleDateString(undefined,{dateStyle:'medium'})}.`);}).catch(error).finally(()=>{if(confirm.isConnected)confirm.disabled=false;});
    };
  };
  // "No, abandon it" asks right here (walkthrough minor), not in More details beside the archive controls.
  abandon.onclick=()=>{
    try{same();}catch(e){error(e);return;}
    const waiting=local.workspace.tasks.filter(x=>x.dependencies.includes(id)).length;
    notice.innerHTML=`<span>Abandon ‘${esc(t.title||'Untitled task')}’? ${waiting===0?'':waiting===1?'1 task waiting on it can then go ahead. ':`${waiting} tasks waiting on it can then go ahead. `}Its subtasks stay as they are. You can reopen it later.</span><div class="next-prompt-actions"><button type="button" id="still-doing-abandon-confirm">Abandon task</button></div><button type="button" aria-label="Dismiss notice">×</button>`;
    const [confirm,cancel]=notice.querySelectorAll('button');cancel.onclick=close;confirm.focus({preventScroll:true});
    confirm.onclick=()=>{
      confirm.disabled=true;
      void undoable(w=>`abandoned “${w.tasks.find(x=>x.id===id)?.title??''}”`,id,current=>{if(current.workspace.id!==wid||!current.workspace.tasks.some(x=>x.id===id))throw new Error('This task is no longer available. Press My next task again.');const workspace=applyCompletion(core,current.workspace,completionPreview(current.workspace,id),'abandon');return workspace?{...current,workspace,dirty:true}:null;},{publish:true,commit:{view},repeats:true})
        .then(()=>{close();render();undoNotice('Task abandoned.');}).catch(error).finally(()=>{if(confirm.isConnected)confirm.disabled=false;});
    };
  };
  dismiss.onclick=close;
  keep.focus({preventScroll:true});
  return true;
}
