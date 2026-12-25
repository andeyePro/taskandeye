import{linkKernel}from'./native-links';
import{validate,workspaceFeatures,type Workspace,type Task}from'./model';
import{digest}from'./personal-schema';
export const WEEKDAYS=['mon','tue','wed','thu','fri','sat','sun']as const;
const MANUAL_PLANNING_KEYS=['scheduledStart','dayAllocation']as const;
export type ManualPlanning=Pick<Task,typeof MANUAL_PLANNING_KEYS[number]>;
export type ManualPlanningPreview={version:1;workspaceId:string;taskId:string;expected:string;proposal:ManualPlanning;hash:string};
export function manualPlanning(t:ManualPlanning):ManualPlanning{return Object.fromEntries(MANUAL_PLANNING_KEYS.filter(k=>Object.hasOwn(t,k)).map(k=>[k,t[k]]));}
export function validateManualPlanning(input:unknown):ManualPlanning{
 const fail=():never=>{throw new Error('Manual planning: use an exact supported UTC timestamp and up to seven distinct weekday names. Saved work is unchanged.');};
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!MANUAL_PLANNING_KEYS.includes(k as typeof MANUAL_PLANNING_KEYS[number])))return fail();const value=input as ManualPlanning,startPresent=Object.hasOwn(value,'scheduledStart'),daysPresent=Object.hasOwn(value,'dayAllocation'),start=startPresent?value.scheduledStart:0,days=daysPresent?value.dayAllocation:[];
 if(typeof start!=='number'||!Number.isSafeInteger(start)||start<0||!Array.isArray(days)||days.length>7||days.some(d=>typeof d!=='string'))return fail();
 const core=linkKernel(),p=core.allocate(7);if(!p)return fail();try{new Uint32Array(core.memory.buffer,p,7).set(days.map(d=>WEEKDAYS.indexOf(d as typeof WEEKDAYS[number])));if(core.validate_manual_planning(start%0x100000000,Math.floor(start/0x100000000),Number(startPresent)|Number(daysPresent)*2,p,days.length)!==1)return fail();return structuredClone(value);}finally{core.release(p,7);}
}
const fingerprint=(p:Omit<ManualPlanningPreview,'hash'>|ManualPlanningPreview)=>digest([p.version,p.workspaceId,p.taskId,p.expected,p.proposal]);
export function previewManualPlanning(input:Workspace,taskId:string,proposal:ManualPlanning):ManualPlanningPreview{const w=validate(input);if(!w.tasks.some(t=>t.id===taskId))throw new Error('Manual planning task is missing.');const p={version:1 as const,workspaceId:w.id,taskId,expected:digest(w),proposal:validateManualPlanning(proposal)};return{...p,hash:fingerprint(p)};}
export function applyManualPlanning(input:Workspace,p:ManualPlanningPreview):Workspace|null{const w=validate(input);if(p.version!==1||p.workspaceId!==w.id||p.hash!==fingerprint(p)||p.expected!==digest(w))throw new Error('Manual planning review is stale or changed. Preview again.');const proposal=validateManualPlanning(p.proposal),t=w.tasks.find(t=>t.id===p.taskId);if(!t)throw new Error('Manual planning task is missing.');if(digest(manualPlanning(t))===digest(proposal))return null;for(const k of MANUAL_PLANNING_KEYS)delete t[k];Object.assign(t,proposal);const features=workspaceFeatures(w);if(features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}return validate(w);}
