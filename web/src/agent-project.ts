import{validate,workspaceFeatures,type Workspace,type Task}from'./model';
import{digest}from'./personal-schema';
type AgentProject=Pick<Task,'agentProject'>;
type AgentProjectPreview={version:1;workspaceId:string;taskId:string;expected:string;proposal:AgentProject;hash:string};
const pattern=/^[A-Za-z0-9._-]{1,64}$/;
export function agentProject(t:AgentProject):AgentProject{return t.agentProject===undefined?{}:{agentProject:t.agentProject};}
export function validateAgentProject(input:unknown):AgentProject{
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>k!=='agentProject'))throw new Error('Unsupported agent project field.');
 const{agentProject:name}=input as AgentProject;
 if(name!==undefined&&(typeof name!=='string'||!pattern.test(name)))throw new Error('Agent project: use 1–64 letters, digits, dots, hyphens or underscores, or clear the field. Saved work is unchanged.');
 return name===undefined?{}:{agentProject:name};
}
export function effectiveAgentProject(w:Pick<Workspace,'tasks'>,taskId:string):{name:string;taskId:string}|null{
 const byId=new Map(w.tasks.map(t=>[t.id,t])),seen=new Set<string>();
 for(let t=byId.get(taskId);t&&!seen.has(t.id);t=t.parent===null?undefined:byId.get(t.parent)){seen.add(t.id);if(t.agentProject!==undefined)return{name:t.agentProject,taskId:t.id};}
 return null;
}
const taskUuid=/^[0-9A-Fa-f]{8}-([0-9A-Fa-f]{4}-){3}[0-9A-Fa-f]{12}$/;
export function vibeLink(project:string,taskId:string):string|null{return taskUuid.test(taskId)?`vibe://open?project=${encodeURIComponent(project)}&task=${encodeURIComponent(taskId)}`:null;}
const fingerprint=(p:Omit<AgentProjectPreview,'hash'>|AgentProjectPreview)=>digest([p.version,p.workspaceId,p.taskId,p.expected,p.proposal]);
export function previewAgentProject(input:Workspace,taskId:string,proposal:AgentProject):AgentProjectPreview{const w=validate(input);if(!w.tasks.some(t=>t.id===taskId))throw new Error('Agent project task is missing.');const p={version:1 as const,workspaceId:w.id,taskId,expected:digest(w),proposal:validateAgentProject(proposal)};return{...p,hash:fingerprint(p)};}
export function applyAgentProject(input:Workspace,p:AgentProjectPreview):Workspace|null{const w=validate(input);if(p.version!==1||p.workspaceId!==w.id||p.hash!==fingerprint(p)||p.expected!==digest(w))throw new Error('Agent project review is stale or changed. Preview again.');const proposal=validateAgentProject(p.proposal),t=w.tasks.find(t=>t.id===p.taskId);if(!t)throw new Error('Agent project task is missing.');if(digest(agentProject(t))===digest(proposal))return null;delete t.agentProject;Object.assign(t,proposal);const features=workspaceFeatures(w);if(features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}return validate(w);}
