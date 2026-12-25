import{type Task,type Workspace,newTask,validate}from'./model';
import{taskEditTitleValid}from'./task-edits';
import{type Condition,answerKey,parseCondition,renderQuantities}from'./template-conditions';

const TEMPLATES_FOLDER='Templates';
// The form's fixed choices. Any other if:/not: answer a template uses is offered as an activity checkbox.
export const PURPOSES=['business','holiday','family event']as const;
const TRANSPORTS=['car','train','plane','bus']as const;
export type TemplateAnswers={date:string;length:number;unit:'days'|'nights';place:string;purpose:string;transport:string;activities:readonly string[];people:string};
export type TemplateForm={templateId:string;title:string;packing:boolean;purposes:string[];transports:string[];activities:string[]};

const live=(t:Task)=>t.archivedAt===undefined&&t.state!=='dropped';
export const templatesFolder=(w:Workspace):Task|undefined=>w.tasks.find(t=>t.parent===null&&live(t)&&answerKey(t.title)===answerKey(TEMPLATES_FOLDER));
export function templates(w:Workspace):Task[]{
 const folder=templatesFolder(w);return folder?w.tasks.filter(t=>t.parent===folder.id&&live(t)):[];
}
export const isTemplate=(w:Workspace,id:string):boolean=>templates(w).some(t=>t.id===id);

function childrenOf(w:Workspace):Map<string,Task[]>{
 const map=new Map<string,Task[]>();
 for(const t of w.tasks)if(t.parent!==null&&live(t)){const list=map.get(t.parent)??[];list.push(t);map.set(t.parent,list);}
 return map;
}
const conditions=(t:Task):Condition[]=>(t.tags??[]).map(parseCondition).filter((c):c is Condition=>c!==null);
function descendants(w:Workspace,id:string):Task[]{
 const kids=childrenOf(w),out:Task[]=[],walk=(p:string)=>{for(const c of kids.get(p)??[]){out.push(c);walk(c.id);}};walk(id);return out;
}

export function templateForm(w:Workspace,templateId:string):TemplateForm{
 const root=templates(w).find(t=>t.id===templateId);if(!root)throw Error('That template is no longer in Templates.');
 const used=new Set<string>();
 for(const t of descendants(w,templateId))for(const c of conditions(t))if('answer' in c)used.add(c.answer);
 const fixed=new Set<string>([...PURPOSES,...TRANSPORTS]);
 return{templateId,title:root.title,packing:/\bpack/i.test(root.title),purposes:[...PURPOSES],transports:[...TRANSPORTS],activities:[...used].filter(a=>!fixed.has(a)).sort()};
}

// Every answer given: purpose, transport, the activities ticked or typed, and the people coming (by name).
export function givenAnswers(a:TemplateAnswers):Set<string>{
 const split=(s:string)=>s.split(/,|&|\band\b/i).map(answerKey).filter(Boolean);
 return new Set([answerKey(a.purpose),answerKey(a.transport),...a.activities.flatMap(split),...split(a.people)].filter(Boolean));
}
// A trip of N days has N-1 nights; one of N nights has N+1 days.
export function tripLength(a:Pick<TemplateAnswers,'length'|'unit'>):{days:number;nights:number}{
 const n=Math.max(0,Math.floor(a.length));
 return a.unit==='days'?{days:n,nights:Math.max(0,n-1)}:{days:n+1,nights:n};
}
export function fits(t:Task,given:ReadonlySet<string>,length:{days:number;nights:number}):boolean{
 const cs=conditions(t),ifs=cs.filter((c):c is Condition&{kind:'if'}=>c.kind==='if');
 if(ifs.length&&!ifs.some(c=>given.has(c.answer)))return false;
 if(cs.some(c=>c.kind==='not'&&'answer' in c&&given.has(c.answer)))return false;
 return cs.every(c=>c.kind!=='length'||(c.op==='>'?length[c.unit]>c.n:length[c.unit]<c.n));
}

const capital=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
// "Packing DD/MM/YYYY - N days <place> <purpose> with <people>", as the packing lists are named; another template
// gives "<template> DD/MM/YYYY <place>" with the same tail.
export function copyTitle(form:Pick<TemplateForm,'title'|'packing'>,a:TemplateAnswers):string{
 const [y,m,d]=a.date.split('-'),date=y&&m&&d?`${d}/${m}/${y}`:'',n=Math.max(0,Math.floor(a.length));
 const tail=[a.place.trim(),a.purpose.trim()?capital(a.purpose.trim()):'',a.people.trim()?`with ${a.people.trim()}`:''].filter(Boolean).join(' ');
 if(form.packing)return `Packing ${date} - ${n} ${a.unit==='days'?(n===1?'day':'days'):(n===1?'night':'nights')}${tail?' '+tail:''}`;
 return [form.title.trim(),date,tail].filter(Boolean).join(' ');
}

type Planned={from:Task;title:string;children:Planned[];check:boolean};
// The copy's shape: tasks that fit, with quantities worked out; a task whose steps were all left out is left out too.
function plan(w:Workspace,templateId:string,a:TemplateAnswers):Planned[]{
 const kids=childrenOf(w),given=givenAnswers(a),length=tripLength(a);
 const walk=(parent:string):Planned[]=>(kids.get(parent)??[]).flatMap(t=>{
  if(!fits(t,given,length))return[];
  const title=renderQuantities(t.title,length);if(title===null)return[];
  const had=(kids.get(t.id)??[]).length,children=walk(t.id);
  if(had&&!children.length)return[];
  return[{from:t,title,children,check:conditions(t).some(c=>c.kind==='check')}];
 });
 const tree=walk(templateId);
 // A check task found elsewhere moves into the Preparation step, when the template has one.
 const prep=tree.find(p=>answerKey(p.title)==='preparation');
 if(prep){
  const moved:Planned[]=[],pull=(list:Planned[]):Planned[]=>list.filter(p=>{if(p===prep)return true;if(p.check){moved.push(p);return false;}p.children=pull(p.children);return true;});
  const kept=pull(tree);prep.children.push(...moved);return kept;
 }
 return tree;
}
export function previewCount(w:Workspace,templateId:string,a:TemplateAnswers):number{
 const count=(list:Planned[]):number=>list.reduce((n,p)=>n+1+count(p.children),0);return count(plan(w,templateId,a));
}

// The copy, added as one edit: its top task goes inside `parent` (by default where the Templates folder is), and every
// task in it is open, untagged and unassigned, keeping its title, notes, kind and estimate.
export function fromTemplate(input:Workspace,templateId:string,a:TemplateAnswers,parent?:string|null):{workspace:Workspace;rootId:string;count:number}{
 const w=structuredClone(input),form=templateForm(w,templateId),folder=templatesFolder(w)!;
 const where=parent===undefined?folder.parent:parent;
 if(where!==null&&!w.tasks.some(t=>t.id===where))throw Error('The place chosen for the copy is no longer there.');
 const root=newTask(copyTitle(form,a),where,w),added:Task[]=[root];
 const copy=(list:Planned[],into:string)=>{for(const p of list){
  const t=newTask(p.title,into,w);t.context=p.from.context;t.estimate=p.from.estimate;
  if(p.from.kind!==undefined)t.kind=p.from.kind;if(p.from.completable!==undefined)t.completable=p.from.completable;if(p.from.countsInRollups!==undefined)t.countsInRollups=p.from.countsInRollups;
  added.push(t);copy(p.children,t.id);
 }};
 copy(plan(w,templateId,a),root.id);
 const long=added.find(t=>!taskEditTitleValid(t.title));
 if(long)throw Error(`“${[...long.title].slice(0,40).join('')}…” can’t be a task’s title, which holds 1–500 characters on one line. Shorten it in the template or in your answers. Nothing has been added.`);
 w.tasks.push(...added);
 return{workspace:validate(w),rootId:root.id,count:added.length-1};
}
