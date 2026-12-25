import{previewTaskDraftRecovery,resolveTaskDraftRecovery,type TaskDraftRecovery}from'../task-draft-recovery';
import{draftAssignee}from'../task-edits';
import{readTaskEditRecord,taskEditRecordScopes,type TaskEditWrite}from'../storage';
import{flushTaskEditScope,reloadTaskEditScope,taskEditScope,taskEditSourceSnapshot}from'./task-editor';
import{commit,local,render,requireWorkspaceView,workspaceView}from'./state';
import{downloadJson,error,message,on}from'./dom';
import{escapeHtml as esc}from'../plain-links';
function modal(title:string):HTMLDialogElement{
  if(document.querySelector('dialog[open]'))throw new Error('Finish the open comparison before recovering drafts.');
  const dialog=document.createElement('dialog');dialog.id='device-draft-dialog';dialog.setAttribute('aria-label',title);dialog.innerHTML=`<h2>${esc(title)}</h2><p role="status">Opening saved device drafts…</p><button id="device-draft-cancel" autofocus>Cancel</button>`;document.body.append(dialog);dialog.showModal();message('');
  const close=()=>{dialog.remove();};dialog.oncancel=()=>close();dialog.querySelector('#device-draft-cancel')!.addEventListener('click',close);return dialog;
}
function close(dialog:HTMLDialogElement):void{dialog.remove();}
function current(dialog:HTMLDialogElement,view:string):void{if(!dialog.isConnected)throw new Error('Draft recovery cancelled. Nothing was changed.');requireWorkspaceView(view);}
function scopeLabel(value:string):string{
  try{const parsed=JSON.parse(value);if(!Array.isArray(parsed)||parsed.length!==2||(parsed[0]!==null&&typeof parsed[0]!=='string')||typeof parsed[1]!=='string')return 'Unreadable record identity';const [binding,workspace]=parsed;const place=workspace===local.workspace.id?'this workspace':'workspace '+workspace;return (binding===null?'Local drafts':binding===local.syncScope?'This account’s drafts':'Saved connection drafts')+' — '+place;}catch{return 'Unreadable record identity';}
}
function short(text:string):string{let value=text.slice(0,1200);if(/[\uD800-\uDBFF]$/.test(value))value=value.slice(0,-1);return esc(value)+(value.length<text.length?'\n[More text is retained in the downloadable record.]':'');}
type DraftChoices={tasks:Map<string,'source'|'destination'>;capture?:'source'|'destination'};
function choose(dialog:HTMLDialogElement,p:TaskDraftRecovery):Promise<DraftChoices>{
  dialog.classList.add('device-draft-review');
  return new Promise((resolve,reject)=>{
    const choices=new Map<string,'source'|'destination'>(),ids=[...new Set([...p.source.drafts.map(d=>d.taskId),...p.destination.drafts.map(d=>d.taskId)])],source=new Map(p.source.drafts.map(d=>[d.taskId,d])),destination=new Map(p.destination.drafts.map(d=>[d.taskId,d]));let shown=100,initial=true,captureChoice:'source'|'destination'|undefined;
    const incomplete=()=>choices.size!==p.conflicts.length||(p.captureConflict&&!captureChoice);
    const paint=()=>{
      dialog.innerHTML=`<h2>Review saved task drafts</h2><p>Copy drafts into this workspace on this device. The original record stays saved. Choose a version for every conflict before continuing.</p><p>Source: ${esc(scopeLabel(p.sourceScope))}<br>Destination: ${esc(p.destinationScope===taskEditScope()?scopeLabel(p.destinationScope):'Selected account’s drafts — this workspace')}</p><div class="device-draft-list">${p.source.capture||p.destination.capture?`<section><h3>New task draft</h3><div class="difference-values">${([[p.source.capture,'Selected record'],[p.destination.capture,'Destination record']]as const).map(([d,label])=>`<div><strong>${label}</strong>${d?`<p>${short(d.title)}</p><p>${short(d.context)}</p><p>Child of: ${d.parent===null?'Root':esc(local.workspace.tasks.find(t=>t.id===d.parent)?.title??'Unavailable parent')}</p>`:'<p>No capture draft</p>'}</div>`).join('')}</div>${p.captureConflict?`<fieldset><legend>Keep which new task draft?</legend>${(['source','destination']as const).map(side=>`<label><input type="radio" name="capture-choice" data-capture-choice value="${side}" ${captureChoice===side?'checked':''}>${side==='source'?'Selected record':'Destination record'}</label>`).join('')}</fieldset>`:''}</section>`:''}${ids.slice(0,shown).map((id,index)=>{const a=source.get(id),b=destination.get(id),conflict=p.conflicts.includes(id);return `<section><h3>${esc(local.workspace.tasks.find(t=>t.id===id)?.title??id)}</h3><div class="difference-values">${[[a,'Selected record'],[b,'Destination record']].map(([value,label])=>{const d=value as typeof a;return `<div><strong>${label}</strong>${d?`<p>${short(d.title)}</p><p>${short(d.context)}</p><p>Assignee: ${esc(draftAssignee(d)===undefined?'Keep saved assignee':draftAssignee(d)??'Unassigned')}</p>`:'<p>No draft</p>'}</div>`;}).join('')}</div>${conflict?`<fieldset><legend>Keep which draft?</legend>${(['source','destination']as const).map(side=>`<label><input type="radio" name="draft-choice-${index}" data-draft-id="${esc(id)}" value="${side}" ${choices.get(id)===side?'checked':''}>${side==='source'?'Selected record':'Destination record'}</label>`).join('')}</fieldset>`:''}</section>`;}).join('')}</div>${shown<ids.length?'<button id="device-draft-more">Show more drafts</button>':''}<details class="device-draft-downloads"><summary>Download originals</summary><button id="device-draft-source-export">Download selected record</button><button id="device-draft-destination-export">Download destination record</button></details><p id="device-draft-problem" role="alert"></p><div class="tool-actions"><button id="device-draft-cancel" autofocus>Cancel</button><button id="device-draft-confirm" class="primary" ${incomplete()?'disabled':''}>Keep reviewed drafts</button></div>`;
      dialog.querySelectorAll<HTMLInputElement>('[data-draft-id]').forEach(input=>input.onchange=()=>{choices.set(input.dataset.draftId!,input.value as 'source'|'destination');(dialog.querySelector('#device-draft-confirm')as HTMLButtonElement).disabled=incomplete();});
      dialog.querySelectorAll<HTMLInputElement>('[data-capture-choice]').forEach(input=>input.onchange=()=>{captureChoice=input.value as 'source'|'destination';(dialog.querySelector('#device-draft-confirm')as HTMLButtonElement).disabled=incomplete();});
      const more=dialog.querySelector('#device-draft-more');if(more)more.addEventListener('click',()=>{shown+=100;paint();});
      dialog.querySelector('#device-draft-source-export')!.addEventListener('click',()=>downloadJson({format:'taskandeye-device-draft-record',version:1,scope:p.sourceScope,raw:p.source},'taskandeye-selected-device-drafts.json'));
      dialog.querySelector('#device-draft-destination-export')!.addEventListener('click',()=>downloadJson({format:'taskandeye-device-draft-record',version:1,scope:p.destinationScope,raw:p.destination},'taskandeye-destination-device-drafts.json'));
      dialog.querySelector('#device-draft-cancel')!.addEventListener('click',()=>reject(new Error('Draft recovery cancelled. Nothing was changed.')));
      dialog.querySelector('#device-draft-confirm')!.addEventListener('click',()=>resolve({tasks:choices,...(captureChoice?{capture:captureChoice}:{})}));
      dialog.setAttribute('aria-label','Review saved task drafts');
      const target=dialog.querySelector<HTMLElement>(initial?'#device-draft-cancel':'#device-draft-more')??dialog.querySelector<HTMLElement>('input[data-draft-id]:not(:checked)')??dialog.querySelector<HTMLElement>('#device-draft-cancel');target?.focus({preventScroll:true});initial=false;
    };dialog.oncancel=e=>{e.preventDefault();reject(new Error('Draft recovery cancelled. Nothing was changed.'));};paint();
  });
}
function writeFor(p:TaskDraftRecovery,choices:DraftChoices):{change:TaskEditWrite;changed:boolean}{
  const result=resolveTaskDraftRecovery(p,choices.tasks,choices.capture);return{changed:result.changed,change:{scope:p.destinationScope,value:result.record,expected:p.destination.generation,source:{scope:p.sourceScope,expected:p.source.generation,...(p.sourceMissing?{missing:true as const}:{})}}};
}
export async function prepareTaskDraftBinding(accountScope:string):Promise<{change:TaskEditWrite;view:string;finish(saved:boolean):void}>{
  // The beta asks only when drafts conflict; otherwise they move with the workspace silently, so the first sync never
  // opens a dialog over another one (signing up syncs while Account is still open).
  {
    const source=await taskEditSourceSnapshot(),target=JSON.stringify([accountScope,source.workspaceId]);await flushTaskEditScope(target);
    const preview=previewTaskDraftRecovery(source.scope,source.raw,target,await readTaskEditRecord(target),source.workspaceId,'first-binding');requireWorkspaceView(source.view);
    if(!preview.conflicts.length&&!preview.captureConflict){const {change}=writeFor(preview,{tasks:new Map()});return{change,view:source.view,finish(saved){if(saved){reloadTaskEditScope(target);render();}}};}
  }
  const dialog=modal('Connecting workspace');try{
    const source=await taskEditSourceSnapshot();current(dialog,source.view);
    const target=JSON.stringify([accountScope,source.workspaceId]);await flushTaskEditScope(target);const destination=await readTaskEditRecord(target);current(dialog,source.view);
    const preview=previewTaskDraftRecovery(source.scope,source.raw,target,destination,source.workspaceId,'first-binding'),choices=preview.conflicts.length||preview.captureConflict?await choose(dialog,preview):{tasks:new Map<string,'source'|'destination'>()};current(dialog,source.view);
    dialog.innerHTML='<h2>Connecting workspace</h2><p role="status">Keeping device drafts with this workspace…</p>';dialog.oncancel=e=>e.preventDefault();dialog.tabIndex=-1;dialog.focus();
    const {change}=writeFor(preview,choices);return{change,view:source.view,finish(saved){close(dialog);if(saved){reloadTaskEditScope(target);render();}}};
  }catch(e){close(dialog);throw e;}
}
export function bindDeviceDraftRecovery():void{on('device-draft-open','click',async()=>{
  const dialog=modal('Saved device drafts');try{
    const snapshot={view:workspaceView},scopes:string[]=[];let after:string|null=null,listing=false;
    const list=async()=>{if(listing)return;listing=true;const previous=(dialog.querySelector('#device-draft-record')as HTMLSelectElement|null)?.value;try{const page=await taskEditRecordScopes(after);current(dialog,snapshot.view);scopes.push(...page.scopes);after=page.next;
      dialog.innerHTML=`<h2>Saved device drafts</h2><label>Record<select id="device-draft-record">${scopes.map((scope,index)=>`<option value="${esc(scope)}">${index+1}. ${esc(scopeLabel(scope))}</option>`).join('')}</select></label><p>${scopes.length?'Record contents open only when you choose Review or Download.':'No saved device draft records.'}</p><p id="device-draft-problem" role="alert"></p><div class="tool-actions">${after!==null?'<button id="device-draft-record-more">More records</button>':''}<button id="device-draft-download" ${scopes.length?'':'disabled'}>Download selected record</button><button id="device-draft-review" ${scopes.length?'':'disabled'}>Review recovery</button><button id="device-draft-cancel" autofocus>Close</button></div>`;
      const selector=dialog.querySelector('#device-draft-record')as HTMLSelectElement;if(previous&&scopes.includes(previous))selector.value=previous;selector.focus({preventScroll:true});
      const fail=(e:unknown)=>{const problem=dialog.querySelector('#device-draft-problem');if(problem)problem.textContent=e instanceof Error?e.message:String(e);};
      dialog.oncancel=()=>close(dialog);dialog.querySelector('#device-draft-cancel')!.addEventListener('click',()=>close(dialog));
      const more=dialog.querySelector('#device-draft-record-more');if(more)more.addEventListener('click',()=>{void list().catch(fail);});
      const selected=()=> (dialog.querySelector('#device-draft-record')as HTMLSelectElement).value;
      dialog.querySelector('#device-draft-download')!.addEventListener('click',()=>{const scope=selected();void readTaskEditRecord(scope).then(raw=>{current(dialog,snapshot.view);if(raw==null)throw new Error('That saved record is no longer available. Refresh the list.');downloadJson({format:'taskandeye-device-draft-record',version:1,scope,raw},'taskandeye-device-drafts.json');}).catch(fail);});
      dialog.querySelector('#device-draft-review')!.addEventListener('click',()=>{const from=selected();void(async()=>{
        const source=await readTaskEditRecord(from);current(dialog,snapshot.view);const destination=await taskEditSourceSnapshot();current(dialog,snapshot.view);
        const preview=previewTaskDraftRecovery(from,source,taskEditScope(),destination.raw,local.workspace.id,'recover'),choices=await choose(dialog,preview);current(dialog,snapshot.view);
        const result=writeFor(preview,choices);if(result.changed){dialog.innerHTML='<h2>Recovering task drafts</h2><p role="status">Saving reviewed drafts…</p>';dialog.oncancel=e=>e.preventDefault();dialog.tabIndex=-1;dialog.focus();await commit(current=>{if(JSON.stringify([current.syncScope??null,current.workspace.id])!==preview.destinationScope)throw new Error('The account or workspace changed. Review the draft records again.');return current;},true,{view:snapshot.view,taskEdit:result.change});reloadTaskEditScope(result.change.scope);}
        close(dialog);render();message(result.changed?'Reviewed drafts recovered on this device. The original record is kept.':'Those drafts are already kept. Nothing changed.');
      })().catch(e=>{close(dialog);error(e);});});
    }finally{listing=false;}};await list();
  }catch(e){close(dialog);throw e;}
});}
