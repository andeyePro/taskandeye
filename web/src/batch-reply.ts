// Composing intents only: pending identities are not messages or receipts.
export type BatchSelection={location:number;length:number};
export type BatchTarget={nodeID:string;messageID:string;taskTitle:string;preview:string;observedHead:number|null};
type BatchDelivery={nodeID:string;primaryTargetID:string;retainedTargetIDs:string[];baseHead:number|null;mutationID:string;expectedMessageID:string;expectedAuthor:'local';state:{pending:Record<string,never>};attemptStarted:false};
export type BatchReply={version:1;batchID:string;phase:'composing';targets:BatchTarget[];body:string;selection:BatchSelection;deliveries:BatchDelivery[];targetMutationIDs:Record<string,string>;webVersions?:Record<string,string>};
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const messageID=(v:unknown):v is string=>uuid(v)||typeof v==='string'&&/^legacy:[a-f0-9]{64}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const natural=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0;
const graphemes=(s:string)=>[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)];
export function batchSelection(s:BatchSelection,body:string):BatchSelection{
 const end=body.length;if(!natural(s.location)||!natural(s.length)||!Number.isSafeInteger(s.location+s.length)||s.location>end)return{location:end,length:0};
 const points=[...graphemes(body).map(g=>g.index),end],start=[...points].reverse().find(n=>n<=s.location)??0;
 if(s.length===0)return{location:start,length:0};if(s.location>=end)return{location:end,length:0};const finish=points.find(n=>n>=Math.min(end,s.location+s.length))??end;return{location:start,length:finish-start};
}
export const batchBlock=(t:BatchTarget):string=>`[Reply to comment](<taskandeye://node/${t.nodeID}/message/${t.messageID}>)\n\n`;
function batchPreview(text:string):string{const joined=text.split(/\p{White_Space}+/u).filter(Boolean).join(' '),parts=graphemes(joined);return parts.length>120?parts.slice(0,120).map(g=>g.segment).join('')+'…':joined;}
export function newBatchReply(batchID=crypto.randomUUID()):BatchReply{return{version:1,batchID,phase:'composing',targets:[],body:'',selection:{location:0,length:0},deliveries:[],targetMutationIDs:{}};}
export function validateBatchReply(value:unknown):asserts value is BatchReply{
 const fail=():never=>{throw Error('Saved batch reply is unreadable. It has been kept unchanged.');};
 if(!object(value)||Object.keys(value).some(k=>!['version','batchID','phase','targets','body','selection','deliveries','targetMutationIDs','webVersions'].includes(k))||value.version!==1||!uuid(value.batchID)||value.phase!=='composing'||typeof value.body!=='string'||[...value.body].length>8000||!object(value.selection)||Object.keys(value.selection).some(k=>!['location','length'].includes(k))||!natural(value.selection.location)||!natural(value.selection.length)||!Array.isArray(value.targets)||value.targets.length>32||!Array.isArray(value.deliveries)||!object(value.targetMutationIDs))return fail();
 const targets=value.targets as BatchTarget[],deliveries=value.deliveries as BatchDelivery[],identities=new Set<string>(),nodes:string[]=[];
 for(const t of targets){if(!object(t)||Object.keys(t).some(k=>!['nodeID','messageID','taskTitle','preview','observedHead'].includes(k))||!uuid(t.nodeID)||!messageID(t.messageID)||typeof t.taskTitle!=='string'||typeof t.preview!=='string'||!(t.observedHead===null||natural(t.observedHead)))return fail();const key=t.nodeID+':'+t.messageID;if(identities.has(key))return fail();identities.add(key);if(!nodes.includes(t.nodeID))nodes.push(t.nodeID);}
 if(value.webVersions!==undefined&&(!object(value.webVersions)||Object.entries(value.webVersions).some(([id,v])=>!nodes.includes(id)||typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))))return fail();
 if(nodes.length>32||deliveries.length!==nodes.length||Object.keys(value.targetMutationIDs).length!==nodes.length)return fail();
 const ids=new Set<string>();for(let i=0;i<nodes.length;i++){const node=nodes[i],d=deliveries[i],retained=targets.filter(t=>t.nodeID===node),mutation=value.targetMutationIDs[node];
  if(!object(d)||Object.keys(d).some(k=>!['nodeID','primaryTargetID','retainedTargetIDs','baseHead','mutationID','expectedMessageID','expectedAuthor','state','attemptStarted'].includes(k))||d.nodeID!==node||d.primaryTargetID!==retained[0].messageID||JSON.stringify(d.retainedTargetIDs)!==JSON.stringify(retained.map(t=>t.messageID))||!(d.baseHead===null||natural(d.baseHead))||d.baseHead!==null&&(retained.some(t=>t.observedHead===null)||d.baseHead<Math.max(...retained.map(t=>t.observedHead!)))||!uuid(d.mutationID)||mutation!==d.mutationID||d.expectedMessageID!==d.mutationID.toLowerCase()||d.expectedAuthor!=='local'||d.attemptStarted!==false||!object(d.state)||Object.keys(d.state).length!==1||!object(d.state.pending)||Object.keys(d.state.pending).length!==0||ids.has(d.mutationID.toLowerCase()))return fail();ids.add(d.mutationID.toLowerCase());
 }
 if(new TextEncoder().encode(JSON.stringify(value)).length>256*1024)return fail();
}
function update(d:BatchReply,body:string,selection:BatchSelection):BatchReply{const next={...structuredClone(d),body,selection:batchSelection(selection,body)};validateBatchReply(next);return next;}
export function updateBatchReply(d:BatchReply,body:string,selection:BatchSelection):BatchReply{validateBatchReply(d);return update(d,body,selection);}
export function addBatchTarget(d:BatchReply,target:BatchTarget,mutationID=crypto.randomUUID()):BatchReply{
 validateBatchReply(d);const t={...target,preview:batchPreview(target.preview)},existing=d.targets.find(t=>t.nodeID===target.nodeID&&t.messageID===target.messageID),block=batchBlock(existing??t),at=existing?d.body.indexOf(block):-1;
 if(at>=0)return update(d,d.body,{location:at,length:block.length});
 const selection=batchSelection(d.selection,d.body),body=d.body.slice(0,selection.location)+block+d.body.slice(selection.location+selection.length),next=structuredClone(d);next.body=body;next.selection={location:selection.location+block.length,length:0};
 if(!existing){next.targets.push(t);const delivery=next.deliveries.find(d=>d.nodeID===t.nodeID);if(delivery){delivery.retainedTargetIDs.push(t.messageID);delivery.baseHead=delivery.baseHead===null||t.observedHead===null?null:Math.max(delivery.baseHead,t.observedHead)}else{next.targetMutationIDs[t.nodeID]=mutationID;next.deliveries.push({nodeID:t.nodeID,primaryTargetID:t.messageID,retainedTargetIDs:[t.messageID],baseHead:t.observedHead,mutationID,expectedMessageID:mutationID.toLowerCase(),expectedAuthor:'local',state:{pending:{}},attemptStarted:false})}}
 validateBatchReply(next);return next;
}
export function removeBatchTarget(d:BatchReply,nodeID:string,messageID:string):BatchReply{
 validateBatchReply(d);const target=d.targets.find(t=>t.nodeID===nodeID&&t.messageID===messageID);if(!target)return structuredClone(d);
 const next=structuredClone(d),block=batchBlock(target);let first:number|undefined,at:number;while((at=next.body.indexOf(block))>=0){first??=at;next.body=next.body.slice(0,at)+next.body.slice(at+block.length)}next.targets=next.targets.filter(t=>t.nodeID!==nodeID||t.messageID!==messageID);
 const nodes=[...new Set(next.targets.map(t=>t.nodeID))];next.deliveries=nodes.map(id=>{const old=next.deliveries.find(d=>d.nodeID===id)!,rows=next.targets.filter(t=>t.nodeID===id);return{...old,primaryTargetID:rows[0].messageID,retainedTargetIDs:rows.map(t=>t.messageID)}});next.targetMutationIDs=Object.fromEntries(nodes.map(id=>[id,next.targetMutationIDs[id]]));if(next.webVersions)next.webVersions=Object.fromEntries(nodes.filter(id=>next.webVersions![id]!==undefined).map(id=>[id,next.webVersions![id]]));next.selection=first===undefined?batchSelection(next.selection,next.body):{location:first,length:0};validateBatchReply(next);return next;
}
