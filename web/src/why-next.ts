import type{BlockedBy}from'./blocked';
import type{Task,Workspace}from'./model';
import type{NextCandidate,NextWait}from'./priority-navigation';
export type NotNow={kind:'blocked';by:BlockedBy}|{kind:'steps'|'time'|'focus'|'mode'|'energy'|'theirs'};
export type After={kind:'after';why:'passed'|'quick'|'live'|'raised'|'focus'|'mode'|'last'|'off'|'first'};
// lifted: a question, whose place is that of the most it holds up and not its own figure.
export type Above={task:Task;why:NotNow|After;lifted?:true};
export type Chosen={
 candidates:readonly NextCandidate[];offered:readonly NextCandidate[];
 waits:ReadonlyMap<string,NextWait>;blocked:ReadonlyMap<string,BlockedBy>;
 priority:(i:number)=>bigint;inFocus:(id:string)=>boolean;focused:boolean;mode:boolean;
 passed:ReadonlySet<string>;raised:boolean;
};
export function aboveNext(w:Workspace,id:string,c:Chosen):Above[]{
 const at=w.tasks.findIndex(t=>t.id===id);if(at<0)return [];
 const byId=new Map(w.tasks.map(t=>[t.id,t])),all=new Map(c.candidates.map(x=>[x.task.id,x])),figure=(i:number):bigint=>all.get(w.tasks[i]!.id)?.placed??c.priority(i),mine=figure(at),higher:{task:Task;p:bigint;i:number}[]=[],over=new Set<string>();
 // The task is a step of those over it: doing it is doing them.
 for(let p=w.tasks[at]!.parent;p!==null&&!over.has(p);p=byId.get(p)?.parent??null)over.add(p);
 w.tasks.forEach((task,i)=>{if((task.state==='open'||task.state==='blocked')&&task.archivedAt===undefined&&!over.has(task.id)){const p=figure(i);if(p>mine)higher.push({task,p,i});}});
 const left=new Set(c.offered.map(x=>x.task.id)),self=all.get(id);
 const after=(x:NextCandidate):After['why']=>c.passed.has(x.task.id)?'passed':c.raised?'raised':self?.band==='quick'?'quick':self?.band==='live'?'live':c.mode?'mode':c.focused?'focus':x.band==='last'?'last':x.scheduled?.rule.effect==='off'?'off':'first';
 const why=(t:Task):Above['why']=>{
  const x=all.get(t.id);if(x)return left.has(t.id)?{kind:'after',why:after(x)}:{kind:'energy'};
  const wait=c.waits.get(t.id),by=c.blocked.get(t.id);
  if(wait==='time')return{kind:'time'};
  if(by)return{kind:'blocked',by};
  if(wait==='steps'||wait==='theirs')return{kind:wait};
  return c.inFocus(t.id)?{kind:'mode'}:{kind:'focus'};
 };
 return higher.sort((a,b)=>a.p===b.p?a.i-b.i:a.p>b.p?-1:1).map(({task,p,i})=>({task,why:why(task),...(p>c.priority(i)?{lifted:true as const}:{})}));
}
export const notNow=(list:readonly Above[]):Above[]=>list.filter(a=>a.why.kind!=='after');
