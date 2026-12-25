import{parseNativeBridge,type NativeNode}from'./native-schema';
import{currentRevision,currentText,digest}from'./personal-schema';
import{workspaceFeatures,type Workspace,type Message,type Task}from'./model';
import{withoutEditTimes}from'./edit-times';
// These are local encoding projections, never native commits or receipts.
type CapacityMessage={id:string;sequence:number;generation:number|null;committedHead:number|null;content:string};
type CapacityNode={basis:string;head:number|null;generation:number|null;incoming?:boolean|null;messages:CapacityMessage[]};
export type NativeCapacity={version:1|2|3;sourceSHA256:string;nodes:Record<string,CapacityNode>};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
const counter=(v:unknown):boolean=>v===null||Number.isSafeInteger(v)&&(v as number)>=0;
const hash=(v:unknown):boolean=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const content=(m:Message):string=>digest([currentRevision(m),m.withdrawnAt??null]);
const modern=(w:Workspace,id:string):Message[]=>(w.messages??[]).filter(m=>m.taskId===id&&m.sourceAttribution?.protocol!=='legacy-exchange-v1');
// The task as the native app knows it: a save stamps its edit times after the counters are worked out, so they are no part of it.
const taskBasis=(w:Workspace,id:string):Task|null=>{const t=w.tasks.find(t=>t.id===id);return t?withoutEditTimes(t):null;};
const basis=(w:Workspace,id:string):string=>digest([taskBasis(w,id),(w.messages??[]).filter(m=>m.taskId===id).map(m=>[m.id,m.author,m.model,currentRevision(m),currentText(m),m.replyTo,m.withdrawnAt??null]),(w.personalAcks??[]).filter(a=>w.messages?.some(m=>m.id===a.messageId&&m.taskId===id))]);
export function initialNativeCapacity(w:Workspace,nodes:readonly NativeNode[]):NativeCapacity{
 return{version:3,sourceSHA256:w.nativeImport!.sourceSHA256,nodes:Object.fromEntries(nodes.map(n=>{
  const byID=new Map(modern(w,n.id).map(m=>[m.id,m]));
  return[n.id,{basis:basis(w,n.id),head:n.head,generation:n.activityHistory.at(-1)?.activity.generation??0,incoming:!!n.activityHistory.at(-1)?.activity.incoming,messages:n.activity.messages.filter(m=>m.legacyRevision===undefined).map(m=>({id:m.id,sequence:m.sequence,generation:m.generation,committedHead:m.committedHead,content:content(byID.get(m.id)!)}))}];
 }))};
}
export function validateNativeCapacity(w:Workspace):void{
 const c=w.nativeCapacity;
 if(w.requiredFeatures?.includes('native-capacity-lifecycle-v1')&&c?.version!==3)throw Error('Native lifecycle capacity state is missing. Existing data is unchanged.');
 if(w.requiredFeatures?.includes('native-capacity-transitions-v1')&&(c?.version??0)<2)throw Error('Native capacity transition state is missing. Existing data is unchanged.');
 if(c===undefined){if(w.requiredFeatures?.includes('native-activity-capacity-v1'))throw Error('Native capacity projection is missing. Existing data is unchanged.');return;}
 const fail=():never=>{throw Error('Invalid native capacity projection. Existing data is unchanged.');};
 if(!w.nativeImport||!object(c)||Object.keys(c).some(k=>!['version','sourceSHA256','nodes'].includes(k))||![1,2,3].includes(c.version)||c.sourceSHA256!==w.nativeImport.sourceSHA256||!object(c.nodes))return fail();
 for(const n of Object.values(c.nodes)){
  if(!object(n)||Object.keys(n).some(k=>!['basis','head','generation','messages',...(c.version>=2?['incoming']:[])].includes(k))||c.version>=2&&n.incoming!==null&&typeof n.incoming!=='boolean'||!hash(n.basis)||!counter(n.head)||n.head===0||!counter(n.generation)||n.head!==null&&n.generation!==null&&n.generation>n.head||!Array.isArray(n.messages))return fail();
  const ids=new Set<string>();let sequence=0;
  for(const m of n.messages){if(!object(m)||Object.keys(m).some(k=>!['id','sequence','generation','committedHead','content'].includes(k))||typeof m.id!=='string'||!m.id||ids.has(m.id)||!Number.isSafeInteger(m.sequence)||m.sequence<=sequence||!counter(m.generation)||!counter(m.committedHead)||m.committedHead===0||!hash(m.content))return fail();if(n.head!==null&&m.committedHead!==null&&m.committedHead>n.head||n.generation!==null&&m.generation!==null&&m.generation>n.generation)return fail();ids.add(m.id);sequence=m.sequence;}
 }
 const groups=new Map<string,Message[]>();
 for(const m of w.messages??[])if(m.sourceAttribution?.protocol!=='legacy-exchange-v1'){const rows=groups.get(m.taskId)??[];rows.push(m);groups.set(m.taskId,rows);}
 for(const[id,rows]of groups){
  const n=Object.hasOwn(c.nodes,id)?c.nodes[id]:undefined,pinned=new Map(n?.messages.map(m=>[m.id,m])??[]);
  if(n?.basis===basis(w,id)&&(n.messages.length!==rows.length||rows.some((m,i)=>n.messages[i].id!==m.id||n.messages[i].content!==content(m))))return fail();
  const metadata=rows.map((m,i)=>{const p=pinned.get(m.id);return{id:m.id,sequence:p?.sequence??i+1,generation:p?.content===content(m)?p.generation:null,committedHead:p?.committedHead??null,content:content(m)};});
  const size=nativeCapacitySize(rows,metadata,n?.head??null,n?.generation??null,false);
  if(size.messages>26000||size.activity>32000)throw Error('Native capacity projection exceeds activity capacity. Existing data is unchanged.');
 }
}
const scalars=(value:unknown):number=>[...JSON.stringify(value)].length;
const digits=(v:number|null,maximum:boolean):number=>v===null?(maximum?19:1):String(v).length;
function messageSize(m:Message,meta:CapacityMessage,maximum:boolean):number{
 const row={id:m.id,sequence:meta.sequence,author:m.author==='local'||m.sourceAttribution?.actor==='local'?'local':'astra',model:m.model,text:m.withdrawnAt===undefined?currentText(m):'Deleted message',generation:0,replyTo:m.replyTo,committedHead:0,...(m.withdrawnAt===undefined?{}:{deleted:true})};
 return scalars(row)-2+digits(meta.generation,maximum)+digits(meta.committedHead,maximum);
}
function nativeCapacitySize(messages:readonly Message[],metadata:readonly CapacityMessage[],head:number|null,generation:number|null,append:boolean,maximum=false):{messages:number;activity:number}{
 const byID=new Map(metadata.map(m=>[m.id,m]));
 const count=2+Math.max(0,messages.length-1)+messages.reduce((n,m)=>n+messageSize(m,byID.get(m.id)!,maximum),0);
 // Only lengths are constructed: zero-filled hashes are not stored as receipts.
 const framing={version:2,generation:0,messages:[],incoming:{id:'0'.repeat(64),fingerprint:'0'.repeat(64),generation:0,kind:'message',triggerHead:0},readGeneration:0,consumedGeneration:0,lastMutation:{node_id:'0'.repeat(36),mutation_id:'0'.repeat(36),actor:'local',semantic_hash:'0'.repeat(64),committed_head:0,generation:0,message_id:append?'0'.repeat(36):null}};
 // Read/consumed markers may have prior values even when the next counters are known.
 const markerDigits=maximum?19:1;
 const envelope=scalars(framing)-2-7+3*digits(generation,maximum)+2*digits(head,maximum)+2*markerDigits;
 return{messages:count,activity:count+envelope};
}
const increment=(v:number|null):number|null=>{if(v===null)return null;if(v===Number.MAX_SAFE_INTEGER)throw Error('The native capacity counter exceeds this web build’s supported range. Your draft is kept.');return v+1;};
export function applyNativeCapacity(before:Workspace,after:Workspace,taskId:string):void{
 if(!before.nativeImport)return;
 const{bridge}=parseNativeBridge(before.nativeImport.bridgeJSON,before.dependencyPolicy),source=bridge.snapshot.nodes.find(n=>n.id===taskId),saved=before.nativeCapacity&&Object.hasOwn(before.nativeCapacity.nodes,taskId)?before.nativeCapacity.nodes[taskId]:undefined,known=!!saved&&saved.basis===basis(before,taskId);
 const nextHead=increment(known?saved.head:null),nextGeneration=increment(known?saved.generation:null),old=new Map(modern(before,taskId).map(m=>[m.id,m])),projected=new Map(saved?.messages.map(m=>[m.id,m])??[]),original=new Map(source?.activity.messages.filter(m=>m.legacyRevision===undefined).map(m=>[m.id,m])??[]);
 let sequence=Math.max(0,...[...original.values()].map(m=>m.sequence),...[...projected.values()].map(m=>m.sequence));
 const rows=modern(after,taskId),metadata=rows.map(m=>{
  const previous=old.get(m.id),p=projected.get(m.id),s=original.get(m.id),changed=!previous||content(previous)!==content(m);
  const originalCurrent=!!s&&m.author==='imported'&&(m.revisions?.at(-1)?.author??m.author)==='imported'&&currentText(m)===s.text&&(m.withdrawnAt!==undefined)===(s.deleted===true);
  return{id:m.id,sequence:p?.sequence??s?.sequence??++sequence,generation:changed?nextGeneration:p?.content===content(m)?p.generation:originalCurrent?s!.generation:null,committedHead:p?.committedHead??s?.committedHead??(!previous?nextHead:null),content:content(m)};
 });
 const append=rows.some(m=>!old.has(m.id)),minimum=nativeCapacitySize(rows,metadata,nextHead,nextGeneration,append),maximum=nativeCapacitySize(rows,metadata,nextHead,nextGeneration,append,true);
 if(minimum.messages>26000||minimum.activity>32000)throw Error('This conversation has reached the native app’s activity capacity. Your draft is kept.');
 if(maximum.messages>26000||maximum.activity>32000)throw Error('Conversation capacity cannot be verified for this older or changed copy. Your draft is kept.');
 const c:NativeCapacity=before.nativeCapacity?structuredClone(before.nativeCapacity):{version:1,sourceSHA256:before.nativeImport.sourceSHA256,nodes:{}};
 c.nodes={...c.nodes,[taskId]:{basis:basis(after,taskId),head:nextHead,generation:nextGeneration,...(c.version>=2?{incoming:true}:{}),messages:metadata}};after.nativeCapacity=c;after.version=2;after.requiredFeatures=[...new Set([...(after.requiredFeatures??[]),...workspaceFeatures(after)])].sort();
}

// Save-item changes are one native mutation; device acknowledgments are not
// agent mark_read/mark_consumed receipts and must not advance native counters.
export function trackNativeTaskSave(before:Workspace,after:Workspace,taskId:string):void{
 const c=after.nativeCapacity,saved=before.nativeCapacity?.nodes[taskId],old=before.tasks.find(t=>t.id===taskId),next=after.tasks.find(t=>t.id===taskId);
 if(!c||c.version<2||!saved||!old||!next||saved.basis!==basis(before,taskId))return;
 const knownAssignment=(id:string|null|undefined)=>id==null||id===before.personal?.humanId||id===before.personal?.importedAgentId;
 if(!knownAssignment(old.assignedActorId)||!knownAssignment(next.assignedActorId))return;
 const assignmentChanged=(old.assignedActorId??null)!==(next.assignedActorId??null),textChanged=old.title.normalize('NFC')!==next.title.normalize('NFC')||old.context.normalize('NFC')!==next.context.normalize('NFC');
 // Other task mutations have separate native transaction rules.
 if(JSON.stringify({...old,title:next.title,context:next.context,assignedActorId:next.assignedActorId})!==JSON.stringify(next))return;
 const changed=assignmentChanged||textChanged,astra=next.assignedActorId!=null&&next.assignedActorId===before.personal?.importedAgentId;
 const advances=assignmentChanged||textChanged&&(astra||saved.incoming===true),ambiguous=textChanged&&!assignmentChanged&&!astra&&saved.incoming===null;
 const node=structuredClone(saved);node.basis=basis(after,taskId);
 if(changed)node.head=increment(saved.head);
 if(ambiguous)node.generation=null;else if(advances)node.generation=increment(saved.generation);
 if(assignmentChanged)node.incoming=astra;else if(advances)node.incoming=true;
 c.nodes={...c.nodes,[taskId]:node};
}
export function trackNativeDeviceAcknowledgment(before:Workspace,after:Workspace,taskId:string):void{
 const saved=before.nativeCapacity?.nodes[taskId];
 if(!saved||saved.basis!==basis(before,taskId)||!after.nativeCapacity)return;
 after.nativeCapacity.nodes={...after.nativeCapacity.nodes,[taskId]:{...structuredClone(saved),basis:basis(after,taskId)}};
}

export function trackNativeTaskTransaction(before:Workspace,after:Workspace,id:string,kind:'priority'|'completion'|'move'):void{
 const c=after.nativeCapacity,saved=before.nativeCapacity?.nodes[id],old=before.tasks.find(t=>t.id===id),next=after.tasks.find(t=>t.id===id);
 if(!c||c.version!==3||!saved||!old||!next||saved.basis!==basis(before,id))return;
 const fields=kind==='priority'?['priority']as const:kind==='move'?['parent']as const:['state','completedAt']as const;
 const expected={...old};for(const field of fields)Object.assign(expected,{[field]:next[field]});
 if(JSON.stringify(expected)!==JSON.stringify(next))return;
 if(kind==='completion'&&!((next.state==='done'&&old.state!=='done')||(old.state==='done'&&next.state==='open')))return;
 const changed=fields.some(field=>old[field]!==next[field]),node=structuredClone(saved);node.basis=basis(after,id);
 if(changed&&kind!=='move')node.head=increment(saved.head);
 c.nodes={...c.nodes,[id]:node};
}
