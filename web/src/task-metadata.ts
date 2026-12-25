import{linkKernel}from'./native-links';
import{validate,workspaceFeatures,type Workspace,type Task}from'./model';
import{digest}from'./personal-schema';
export type TaskMetadata=Pick<Task,'tags'|'promisedTo'|'originSource'>;
export type MetadataPreview={version:1;workspaceId:string;taskId:string;expected:string;proposal:TaskMetadata;hash:string};
const keys=['tags','promisedTo','originSource']as const;
export function metadata(t:TaskMetadata):TaskMetadata{return Object.fromEntries(keys.filter(k=>t[k]!==undefined).map(k=>[k,structuredClone(t[k])]))as TaskMetadata;}
export function validateMetadata(input:unknown):TaskMetadata{
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k as typeof keys[number])))throw new Error('Invalid task metadata fields.');
 if(!Object.keys(input).length)return{};
 const t=input as TaskMetadata,rows=[3,0,0];let present=0;
 const encode=(v:unknown,field:number)=>{if(typeof v!=='string')throw new Error('Metadata values must be strings.');const chars=[...v],valid=!v.includes('\n')&&v.normalize('NFC')===v&&!chars.some(c=>{const n=c.codePointAt(0)!;return n>=0xd800&&n<=0xdfff;});rows.push(field,chars.length,Number(valid));};
 if(Object.hasOwn(t,'tags')){if(!Array.isArray(t.tags))throw new Error('Tags must be an ordered list.');present|=1;if(t.tags.length>10000)throw new Error('Metadata allocation exceeds supported bounds.');rows[1]=t.tags.length;for(const tag of t.tags)encode(tag,0);}
 for(const[k,field,bit]of[['promisedTo',1,2],['originSource',2,4]]as const)if(Object.hasOwn(t,k)){present|=bit;encode(t[k],field);}
 const core=linkKernel(),p=core.allocate(rows.length);if(!p)throw new Error('Metadata validation memory unavailable.');try{new Uint32Array(core.memory.buffer,p,rows.length).set(rows);if(core.validate_task_metadata(p,rows.length/3,present)!==0)throw new Error('Metadata needs NFC text without line feeds: tags1–64 Unicode scalars each, promise/source0–256. Saved data is unchanged.');}finally{core.release(p,rows.length);}
 return structuredClone(t);
}
const fingerprint=(p:Omit<MetadataPreview,'hash'>|MetadataPreview)=>digest([p.version,p.workspaceId,p.taskId,p.expected,p.proposal]);
export function previewMetadata(input:Workspace,taskId:string,proposal:TaskMetadata):MetadataPreview{
 const w=validate(input);if(!w.tasks.some(t=>t.id===taskId))throw new Error('Metadata task is missing.');const p={version:1 as const,workspaceId:w.id,taskId,expected:digest(w),proposal:validateMetadata(proposal)};return{...p,hash:fingerprint(p)};
}
export function applyMetadata(input:Workspace,p:MetadataPreview):Workspace|null{
 const w=validate(input);if(p.version!==1||p.workspaceId!==w.id||p.hash!==fingerprint(p)||p.expected!==digest(w))throw new Error('Metadata review is stale or changed. Preview again.');const proposal=validateMetadata(p.proposal),t=w.tasks.find(t=>t.id===p.taskId);if(!t)throw new Error('Metadata task is missing.');if(digest(metadata(t))===digest(proposal))return null;for(const k of keys)delete t[k];Object.assign(t,proposal);const features=workspaceFeatures(w);if(features.length){w.version=2;w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),...features])].sort();}return validate(w);
}
