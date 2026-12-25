import{effectiveLinkState}from'./web-links';
// Representation adapter only. Shared Rust owns derived events, membership,
// structural edges, cycle admission, satisfaction and inherited blocking.
export type DependencyCore={memory:WebAssembly.Memory;allocate(words:number):number;release(p:number,words:number):void;evaluate_typed_dependencies(n:number,count:number,e:number,m:number,lo:number,hi:number,no:number,eo:number):number};
type DependencyNode={id:string;parent:string|null;status:'open'|'done'|'dropped';completable:boolean;countsInRollups:boolean;excluded:boolean;completedAt:string|null;ownStart:string|null};
type DependencyLink={from:string;to:string;type:'fs'|'ss'|'ff'|'sf'|'reference';lag:number;blocking:boolean;created_at:string};
type DependencyInput={now:string;nodes:DependencyNode[];links:Record<string,DependencyLink>};
type Block={link:string;on:string};
export type DependencyReport={edges:Record<string,{effective_blocking:boolean;flags:string[];satisfied:boolean|null;unblocks_at:string|null}>;nodes:Record<string,{blocked_by:Block[];blocked_now:boolean;finish_blocked:boolean;finish_blocked_by:Block[];finished_at:string|null;inherited_from:string|null;started_at:string|null}>};
const NONE=0xffffffff,OFFSET=62135596800000,kinds=['fs','ss','ff','sf','reference'];
const fail=():never=>{throw new Error('Typed dependency input is unsupported or malformed. Preserve the source; no data was changed.');};
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
function calendar(s:unknown):number{if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s)||s.startsWith('0000-'))return fail();const at=Date.parse(s);if(!Number.isSafeInteger(at)||new Date(at).toISOString()!==s)return fail();return at+OFFSET;}
const words=(n:number):number[]=>{const b=BigInt.asUintN(64,BigInt(n));return[Number(b&0xffffffffn),Number(b>>32n)];};
const optional=(s:string|null):number[]=>s===null?[0,0,0]:[1,...words(calendar(s))];
const instant=(present:number,lo:number,hi:number):string|null=>present?new Date(lo+hi*0x100000000-OFFSET).toISOString():null;
export function evaluateDependencyGraph(core:DependencyCore,input:DependencyInput):DependencyReport{
 if(!input||!Array.isArray(input.nodes)||input.nodes.length>10000||!input.links||typeof input.links!=='object'||Array.isArray(input.links))return fail();
 if(input.nodes.some(n=>!n||!uuid(n.id)))return fail();
 const now=calendar(input.now),nodes=[...input.nodes].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),ids=new Set<string>();
 for(const n of nodes){if(!n||!uuid(n.id)||ids.has(n.id)||!(n.parent===null||uuid(n.parent))||!['open','done','dropped'].includes(n.status)||typeof n.completable!=='boolean'||typeof n.countsInRollups!=='boolean'||typeof n.excluded!=='boolean')return fail();ids.add(n.id);}
 const rows=Object.entries(input.links).sort(([a],[b])=>a<b?-1:a>b?1:0);if(rows.length>20000)return fail();
 const all=new Set(ids);for(const[id,e]of rows){if(!uuid(id)||!e||!uuid(e.from)||!uuid(e.to)||!kinds.includes(e.type)||!Number.isSafeInteger(e.lag)||typeof e.blocking!=='boolean')return fail();all.add(e.from);all.add(e.to);}
 const keys=[...nodes.map(n=>n.id),...[...all].filter(id=>!ids.has(id)).sort()],index=new Map(keys.map((id,i)=>[id,i]));
 const ns:number[]=[],es:number[]=[];
 for(const n of nodes){if(n.parent!==null&&!ids.has(n.parent))return fail();ns.push(n.parent===null?NONE:index.get(n.parent)!,['open','done','dropped'].indexOf(n.status),Number(n.completable)+Number(n.countsInRollups)*2,Number(n.excluded),...optional(n.completedAt),...optional(n.ownStart));}
 for(const[,e]of rows)es.push(index.get(e.from)!,index.get(e.to)!,kinds.indexOf(e.type),...words(e.lag),Number(e.blocking),...words(calendar(e.created_at)),0);
 const report:DependencyReport={edges:{},nodes:{}};if(!nodes.length&&!rows.length)return report;
 const total=ns.length+es.length+nodes.length*11+rows.length*7,p=core.allocate(total);if(!p)return fail();
 try{const bytes=new Uint32Array(core.memory.buffer,p,total);bytes.set(ns);bytes.set(es,ns.length);const np=p+(ns.length+es.length)*4,ep=np+nodes.length*44;
  if((core.evaluate_typed_dependencies(p,nodes.length,p+ns.length*4,rows.length,...words(now) as [number,number],np,ep)>>>0)!==0)return fail();
  const nr=new Uint32Array(core.memory.buffer,np,nodes.length*11),er=new Uint32Array(core.memory.buffer,ep,rows.length*7);
  nodes.forEach((n,i)=>{const r=nr.subarray(i*11,i*11+11);report.nodes[n.id]={blocked_by:[],blocked_now:!!r[9],finish_blocked:!!r[10],finish_blocked_by:[],finished_at:instant(r[5],r[6],r[7]),inherited_from:r[8]===NONE?null:nodes[r[8]].id,started_at:instant(r[1],r[2],r[3])};});
  const flagNames=['self_loop','dangling_predecessor','dangling_successor','cycle_demoted','predecessor_dropped','lag_pending'];
  rows.forEach(([id,e],i)=>{if(e.type==='reference')return;const r=er.subarray(i*7,i*7+7);report.edges[id]={effective_blocking:!!r[0],flags:flagNames.filter((_,bit)=>r[5]&(1<<bit)).sort(),satisfied:r[1]===0?null:r[1]===2,unblocks_at:instant(r[2],r[3],r[4])};if(r[6]){const n=report.nodes[e.to];(r[6]===1?n.blocked_by:n.finish_blocked_by).push({link:id,on:e.from});}});
  return report;
 }finally{core.release(p,total);}
}

import type{Workspace}from'./model';
export function workspaceDependencyReport(core:DependencyCore,w:Workspace,now:number):DependencyReport|undefined{
 if(!w.dependencyPolicy)return undefined;
 const own=new Map<string,number>();
 for(const e of w.entries)own.set(e.taskId,Math.min(own.get(e.taskId)??e.start,e.start));
 if(w.timer)own.set(w.timer.taskId,Math.min(own.get(w.timer.taskId)??w.timer.startedAt,w.timer.startedAt));
 return evaluateDependencyGraph(core,{now:new Date(now).toISOString(),nodes:w.tasks.map(t=>({id:t.id,parent:t.parent,status:t.state==='blocked'?'open':t.state,completable:t.completable!==false,countsInRollups:t.countsInRollups!==false,excluded:false,completedAt:t.completedAt??null,ownStart:own.has(t.id)?new Date(own.get(t.id)!).toISOString():null})),links:w.linkEdits?effectiveLinkState(w).snapshot.links:w.nativeLinks?.links??{}});
}
