import type {Workspace} from './model';
import type {TimeCore} from './time-core';
export type ForestCore=Pick<TimeCore,'memory'|'allocate'|'release'>;
export function forestPlan(core:ForestCore,w:Workspace,taskId:string,run:(p:number,n:number,target:number,out:number)=>number):number[] {
  const indices=new Map(w.tasks.map((t,i)=>[t.id,i])),target=indices.get(taskId),n=w.tasks.length,words=n*3;
  if(target===undefined || n>1_000_000 || indices.size!==n)throw new Error('This task outline cannot be prepared.');
  const ptr=core.allocate(words);if(!ptr)throw new Error('The device could not allocate task outline memory.');
  try {
    const rows=new Uint32Array(core.memory.buffer,ptr,words);
    w.tasks.forEach((t,i)=>rows.set([t.parent===null?0xffffffff:indices.get(t.parent)??0xfffffffe,t.state==='open'?0:t.state==='done'?1:t.state==='blocked'?2:t.state==='dropped'?3:4],i*2));
    const count=run(ptr,n,target,ptr+n*8)>>>0;
    if(count===0xffffffff)throw new Error('Invalid task outline plan.');
    const mask=new Uint32Array(core.memory.buffer,ptr+n*8,n),selected:number[]=[];
    for(let i=0;i<n;i++){if(mask[i]>1)throw new Error('Invalid task outline plan.');if(mask[i])selected.push(i);}
    if(selected.length!==count)throw new Error('Invalid task outline plan.');
    return selected;
  }finally{core.release(ptr,words);}
}
