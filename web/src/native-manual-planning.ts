import{linkKernel,linkSnapshotJSON}from'./native-links';
import{strictNativeJSON,type NativeNode,type NativeSource,type NativeRecord}from'./native-schema';
import{parseUTCDate}from'./basic-dates';
import{validateManualPlanning,type ManualPlanning}from'./manual-planning';
const keys=['scheduled_start','day_allocation']as const;
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
type NativeManualField={field:typeof keys[number];value:unknown;record?:NativeRecord;omitted:boolean};
function allocation(value:unknown):boolean{
 const fail=():never=>{throw new Error('Native day allocation has malformed entries. Preserve and regenerate; no data was changed.');};
 if(!Array.isArray(value)||value.length>7||value.some(v=>typeof v!=='string'||v.normalize('NFC')!==v||[...v].some(c=>{const n=c.codePointAt(0)!;return n>=0xd800&&n<=0xdfff;})))return fail();
 const chunks=value.map(v=>new TextEncoder().encode(v)),size=chunks.reduce((n,c)=>n+c.length,0);if(size>1792)return fail();const words=Math.ceil(size/4)+value.length*2+1,core=linkKernel(),p=core.allocate(words);if(!p)return fail();
 try{let offset=0;const rows:number[]=[];for(const c of chunks){new Uint8Array(core.memory.buffer,p+offset,c.length).set(c);rows.push(offset,c.length);offset+=c.length;}const rp=p+Math.ceil(size/4)*4;new Uint32Array(core.memory.buffer,rp,rows.length).set(rows);const result=core.classify_native_allocation(p,size,rp,value.length)>>>0;if(result>1)return fail();return result===1;}finally{core.release(p,words);}
}
export function nativeManualPlanning(n:NativeNode,source:NativeSource):{current:ManualPlanning;fields:NativeManualField[]}{
 const fail=():never=>{throw new Error('Native manual planning '+n.id+': source, snapshot or supported date range disagrees. Preserve the export and use a compatible adapter; no data was changed.');};
 const s=n.fieldSnapshot;if(!object(s)||!object(s.fields)||!object(s.field_ops)||!object(s.projection)||!Array.isArray(s.flags))return fail();const raw=s.fields,pointers=s.field_ops,projection=s.projection,flags=s.flags;
 const records=(source.nodes.find(x=>x.id===n.id)?.jsonl.trimEnd().split('\n')??[]).filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord).sort((a,b)=>a.seq-b.seq);
 if(!keys.some(k=>k in raw||k in pointers||k in projection||k in n.fields||records.some(r=>r.ops?.some(o=>o.op==='set_field'&&o.field===k)))){if(flags.includes('unrecognised_value:day_allocation'))return fail();return{current:{},fields:[]};}
 if(n.head!==records.length||new Set(records.map(r=>r.opID)).size!==records.length||records.some((r,i)=>r.nodeID!==n.id||r.seq!==i+1||typeof r.opID!=='string'||!r.opID||typeof r.author!=='string'||!r.author||typeof r.ts!=='string'||!r.ts||!Array.isArray(r.ops)))return fail();
 const current:ManualPlanning={},fields=keys.map(field=>{const writes=records.flatMap(record=>record.ops!.filter(o=>o.op==='set_field'&&o.field===field).map(o=>({record,value:o.value})));let omitted=false;
 for(const write of writes)if(write.value!==null){if(field==='day_allocation')allocation(write.value);else{if(typeof write.value!=='string'||parseUTCDate(write.value)===undefined)return fail();}}
 const last=writes.at(-1),value=last?.value,absent=value===undefined||value===null;
 if(!absent&&field==='day_allocation')omitted=allocation(value);
 if(linkSnapshotJSON(raw[field])!==linkSnapshotJSON(absent?undefined:value)||pointers[field]!== (absent?undefined:last!.record.opID)||linkSnapshotJSON(projection[field])!==linkSnapshotJSON(absent||omitted?undefined:value)||linkSnapshotJSON(n.fields[field])!==linkSnapshotJSON(projection[field])||field==='day_allocation'&&flags.includes('unrecognised_value:day_allocation')!==omitted)return fail();
 if(!absent&&!omitted){if(field==='scheduled_start')current.scheduledStart=parseUTCDate(value as string);else current.dayAllocation=structuredClone(value as string[]);}
 return{field,value,...(last?{record:last.record}:{}),omitted};});return{current:validateManualPlanning(current),fields};
}
