import{error,on}from'./dom';
import{commit,render,requireWorkspaceView,saveQueue,selected,workspaceView}from'./state';
import{WEEKDAYS,applyManualPlanning,manualPlanning,previewManualPlanning,type ManualPlanning,type ManualPlanningPreview}from'../manual-planning';
import{parseLocalInput}from'./local-date-input';
type Draft={workspaceId:string;taskId:string;view:string;start:string;days:string;present:boolean;preview?:ManualPlanningPreview};
export const manualPlanningDrafts=new Map<string,Draft>();
// Beta popover body: the start, then a toggle per weekday; each change saves at once.
export function bindManualPlanning():void{
 if(!selected)return;const id=selected,view=workspaceView;
 const save=async(edit:(plan:ManualPlanning)=>void)=>{await saveQueue;requireWorkspaceView(view);await commit(current=>{const t=current.workspace.tasks.find(t=>t.id===id);if(!t)return null;const plan=structuredClone(manualPlanning(t));edit(plan);const workspace=applyManualPlanning(current.workspace,previewManualPlanning(current.workspace,id,plan));return workspace?{...current,workspace,dirty:true}:null;},true,{view});render();};
on('manual-planning-start','change',async e=>{const start=parseLocalInput((e.target as HTMLInputElement).value);await save(plan=>{if(start===undefined)delete plan.scheduledStart;else plan.scheduledStart=start;});});
document.querySelectorAll<HTMLButtonElement>('[data-plan-day]').forEach(button=>button.onclick=()=>void save(plan=>{const day=button.dataset.planDay!,days=new Set(plan.dayAllocation);if(days.has(day))days.delete(day);else days.add(day);plan.dayAllocation=WEEKDAYS.filter(d=>days.has(d));if(!plan.dayAllocation.length)delete plan.dayAllocation;}).then(()=>document.querySelector<HTMLElement>(`[data-plan-day="${button.dataset.planDay}"]`)?.focus({preventScroll:true})).catch(error));
on('manual-planning-remove','click',()=>save(plan=>{delete plan.scheduledStart;delete plan.dayAllocation;}));
return;
 
}
