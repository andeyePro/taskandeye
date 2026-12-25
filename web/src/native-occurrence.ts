import{linkKernel}from'./native-links';
import{strictNativeJSON,type NativeNode,type NativeSource,type NativeRecord}from'./native-schema';
export type NativeOccurrence={templateId:string;key:string;materialisedComplete?:boolean};
const fields=['instance_of','occurrence_key','materialised_complete']as const;
type NativeOccurrenceField={field:typeof fields[number];value:unknown;record?:NativeRecord};
const object=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);
export function nativeOccurrenceContext(n:NativeNode,source:NativeSource):{identity?:NativeOccurrence;fields:NativeOccurrenceField[];omitted:boolean}{
 const fail=():never=>{throw new Error('Native occurrence context '+n.id+': source writes or snapshot disagree. Preserve and regenerate; no data was changed.');};
 const s=n.fieldSnapshot;
 if(!object(s)||!object(s.fields)||!object(s.field_ops)||!object(s.projection)||!Array.isArray(s.flags)||!Array.isArray(s.contested))return fail();
 const raw=s.fields,pointers=s.field_ops,projection=s.projection,contested=s.contested;
 const records=(source.nodes.find(x=>x.id===n.id)?.jsonl.trimEnd().split('\n')??[]).filter(Boolean).map(line=>strictNativeJSON(line)as NativeRecord).sort((a,b)=>a.seq-b.seq);
 const refs=records.flatMap(record=>(record.ops??[]).filter(op=>op.op==='set_field'&&fields.includes(op.field as typeof fields[number])).map(op=>({record,field:op.field as typeof fields[number],value:op.value})));
 const present=refs.length||fields.some(f=>f in raw||f in pointers||f in projection||f in n.fields);
 if(!present){if(s.flags.includes('incoherent_group:instance')||fields.some(f=>contested.includes(f)))return fail();return{fields:[],omitted:false};}
 if(n.head!==records.length||new Set(records.map(r=>r.opID)).size!==records.length||records.some((r,i)=>r.nodeID!==n.id||r.seq!==i+1||typeof r.opID!=='string'||!r.opID||typeof r.author!=='string'||!r.author||typeof r.ts!=='string'||!r.ts||!Array.isArray(r.ops))||refs.length>1_000_000)return fail();
 const encoder=new TextEncoder(),node=encoder.encode(n.id),chunks:Uint8Array[]=[],rows:number[]=[];let size=0;
 for(const ref of refs){const v=ref.value,index=fields.indexOf(ref.field);if(typeof v==='string'){const bytes=encoder.encode(v);chunks.push(bytes);rows.push(index,1,size,bytes.length,0);size+=bytes.length;}else rows.push(index,v===null?0:typeof v==='boolean'?2:3,0,0,Number(v===true));}
 if(size>64*1024*1024||node.length!==36)return fail();
 const poolWords=Math.ceil(size/4),words=9+poolWords+rows.length+5,core=linkKernel(),p=core.allocate(words);if(!p)return fail();
 try{
  const bytes=new Uint8Array(core.memory.buffer);bytes.set(node,p);let cursor=p+36;for(const chunk of chunks){bytes.set(chunk,cursor);cursor+=chunk.length;}
  const rowPointer=p+(9+poolWords)*4,out=rowPointer+rows.length*4;new Uint32Array(core.memory.buffer,rowPointer,rows.length).set(rows);
  if(core.plan_native_occurrence(p,node.length,p+36,size,rowPointer,refs.length,out)!==0)return fail();
  const result=Array.from(new Uint32Array(core.memory.buffer,out,5)),omitted=result[4]===1;
  if(s.flags.includes('incoherent_group:instance')!==omitted)return fail();
  const witnesses=fields.map((field,i)=>{const ref=result[i]===0xffffffff?undefined:refs[result[i]],value=ref?.value,projected=result[3]&(1<<i)?value:undefined;
   if(raw[field]!==value||pointers[field]!==ref?.record.opID||projection[field]!==projected||n.fields[field]!==projected||contested.includes(field))return fail();
   return{field,value,...(ref?{record:ref.record}:{})};
  });
  return{fields:witnesses,omitted,...(result[3]&3?{identity:{templateId:witnesses[0].value as string,key:witnesses[1].value as string,...(result[3]&4?{materialisedComplete:witnesses[2].value as boolean}:{})}}:{})};
 }finally{core.release(p,words);}
}
