import{ASSISTANT,agentOf,agentTitle,branchIds,personaName}from'./agent-exchange';
import{messageText}from'./conversation';
import{agentWorkspace}from'./diary';
import{readTaskLink}from'./navigation';
import{declareFeatures,newTask,type Message,type Task,type Workspace}from'./model';

export type AssistantModel='opus'|'sonnet'|'haiku';
export const ASSISTANT_MODELS:Readonly<Record<AssistantModel,{name:string;is:string}>>={opus:{name:'Opus',is:'best'},sonnet:{name:'Sonnet',is:'quicker and cheaper'},haiku:{name:'Haiku',is:'cheapest'}};
type Block=Record<string,any>;
export type Turn={role:'user'|'assistant';content:Block[]};
export type AssistantRequest={model:AssistantModel;messages:Turn[];container?:string};
export type Step={content:Block[];stop:string|null;model:string;micros:number;container?:string;charged?:number;balance?:number};
// again: whether the same step may work if it is sent again.
export class AssistantError extends Error{constructor(message:string,readonly again=false){super(message);this.name='AssistantError';}}
export const NO_ANSWER='No answer came.';

export async function readStep(body:ReadableStream<Uint8Array>,quiet=90_000):Promise<Step>{
 const reader=body.getReader(),decoder=new TextDecoder(),blocks:Block[]=[],json=new Map<number,string>(),step:Step={content:[],stop:null,model:'',micros:0};
 let rest='',ended=false;
 const take=(e:Block)=>{
  const container=e.message?.container?.id??e.delta?.container?.id;if(typeof container==='string')step.container=container;
  if(e.type==='message_start')step.model=String(e.message?.model??'');
  else if(e.type==='content_block_start')blocks[e.index]={...e.content_block};
  else if(e.type==='content_block_delta'){
   const b=blocks[e.index],d=e.delta;if(!b||!d)return;
   if(d.type==='text_delta')b.text=(b.text??'')+d.text;
   else if(d.type==='thinking_delta')b.thinking=(b.thinking??'')+d.thinking;
   else if(d.type==='signature_delta')b.signature=d.signature;
   else if(d.type==='citations_delta')b.citations=[...b.citations??[],d.citation];
   else if(d.type==='input_json_delta')json.set(e.index,(json.get(e.index)??'')+d.partial_json);
  }else if(e.type==='content_block_stop'){const text=json.get(e.index);if(text)blocks[e.index]!.input=JSON.parse(text);}
  else if(e.type==='message_delta')step.stop=e.delta?.stop_reason??step.stop;
  else if(e.type==='message_stop')ended=true;
  else if(e.type==='taskandeye_cost'){step.micros=e.micros;if(Number.isSafeInteger(e.charged)){step.charged=e.charged;step.balance=e.balance;}}
  else if(e.type==='error')throw new AssistantError(NO_ANSWER,true);
 };
 try{
  for(;;){
   let timer:ReturnType<typeof setTimeout>|undefined;
   const{done,value}=await Promise.race([reader.read(),new Promise<never>((_,no)=>{timer=setTimeout(()=>no(new AssistantError(NO_ANSWER,true)),quiet);})]).finally(()=>clearTimeout(timer));
   if(done)break;
   const lines=(rest+decoder.decode(value,{stream:true})).split('\n');rest=lines.pop()!;
   for(const line of lines)if(line.startsWith('data:'))take(JSON.parse(line.slice(5)));
  }
 }catch(e){void reader.cancel().catch(()=>{});throw e instanceof AssistantError?e:new AssistantError(NO_ANSWER,true);}
 if(!ended)throw new AssistantError(NO_ANSWER,true);
 // An empty text block is refused when it is sent back.
 step.content=blocks.filter(b=>b&&!(b.type==='text'&&!b.text));
 return step;
}

export type Change={kind:'add'|'replace';task:string;text:string;was:string}|{kind:'create';task:string;parent:string;title:string;notes:string;due:number|null;estimate?:number}|{kind:'set';task:string;title?:string;due?:number|null;estimate?:number};
const clean=(text:string):string=>text.normalize('NFC').replace(/\r\n?/g,'\n').replace(/[\uD800-\uDFFF\0]/gu,'').trim();
const below=(notes:string,text:string):string=>notes.trim()?notes.replace(/\n{0,2}$/,'\n\n')+text:text;
const open=(t:Task):boolean=>(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined;
const quoted=(t:Pick<Task,'title'>):string=>`“${t.title.trim()||'Untitled task'}”`;
// A day alone is due at 17:00, or by the end of today once that has passed, as one typed in a title is (typed-date.ts).
function dueOn(day:string,now:number):number|null|undefined{
 if(day==='')return null;
 const m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(day);if(!m)return undefined;
 const at=new Date(Number(m[1]),Number(m[2])-1,Number(m[3]),17);if(at.getMonth()!==Number(m[2])-1||at.getDate()!==Number(m[3]))return undefined;
 if(at.getTime()<=now&&at.toDateString()===new Date(now).toDateString())at.setHours(23,59);
 return at.getTime();
}
const dayOf=(ms:number):string=>{const d=new Date(ms),two=(n:number)=>String(n).padStart(2,'0');return`${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`;};
// Makes one change, and says what it did; null where its task has gone. Notes changed since they were read are never replaced: the new
// ones go under them.
function make(w:Workspace,c:Change):string|null{
 if(c.kind==='create'){
  const parent=w.tasks.find(t=>t.id===c.parent);if(!parent)return null;
  w.tasks.push({...newTask(c.title,c.parent,w),id:c.task,context:c.notes,due:c.due,...(c.estimate===undefined?{}:{estimate:c.estimate})});
  return`${quoted(c)} made under ${quoted(parent)}`;
 }
 const t=w.tasks.find(t=>t.id===c.task);if(!t)return null;
 if(c.kind==='set'){
  const did:string[]=[],name=quoted(t);
  if(c.title!==undefined&&c.title!==t.title){t.title=c.title;did.push(`title of ${name} changed to ${quoted(t)}`);}
  if(c.due!==undefined&&c.due!==t.due){t.due=c.due;did.push(c.due===null?`date of ${name} taken off`:`date of ${name} set to ${new Date(c.due).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})}`);}
  if(c.estimate!==undefined&&(c.estimate!==t.estimate||t.estimateDuration!==undefined)){delete t.estimateDuration;t.estimate=c.estimate;did.push(`estimate of ${name} set to ${c.estimate} min`);}
  return did.join('; ')||null;
 }
 const replace=c.kind==='replace'&&t.context===c.was;
 t.context=replace?c.text:below(t.context,c.text);
 return replace&&c.was.trim()?`notes of ${quoted(t)} replaced`:`notes added to ${quoted(t)}`;
}

const REPLACES=/\b(replac|rewrit|re-writ|overwrit|redo|reword|rephras|tidy|shorten|edit|fix|correct|clean|remov|delet|chang|updat|swap|reformat|translat|sort|merg|trim|cut|clear|simplif|reorder|convert|turn)/i;
const words=(text:string):string=>` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()} `;
type Result={text:string;error?:true};
const no=(text:string):Result=>({text,error:true});
export class Desk{
 readonly changes:Change[]=[];
 private readonly w:Workspace;
 constructor(w:Workspace,private readonly question:Message,private readonly now:number){this.w=structuredClone(agentWorkspace(w));}
 private task(id:unknown):Task|undefined{return this.w.tasks.find(t=>t.id===id);}
 private mayChange(id:string):boolean{
  const asked=words(messageText(this.question)),links=messageText(this.question).match(/#[^\s)>\]]+/g)??[];
  const named=this.w.tasks.filter(t=>words(t.title).length>4&&asked.includes(words(t.title))||links.some(l=>{const r=readTaskLink(l,this.w);return r.kind==='task'&&r.taskId===t.id;}));
  return branchIds(this.w,[this.question.taskId,...named.map(t=>t.id)]).has(id);
 }
 // A task as the Assistant reads it.
 view(id:string):object{
  const w=this.w,t=this.task(id)!,within:string[]=[],seen=new Set([id]);
  for(let p=t.parent;p!==null&&!seen.has(p);p=this.task(p)?.parent??null){seen.add(p);within.unshift(this.task(p)?.title??'');}
  const under=branchIds(w,id),list=w.tasks.filter(x=>x.id!==id&&under.has(x.id)&&x.archivedAt===undefined),said=(w.messages??[]).filter(m=>m.taskId===id&&m.withdrawnAt===undefined&&m.id!==this.question.id).sort((a,b)=>a.createdAt-b.createdAt);
  const facts=(x:Task)=>({state:x.state,...(x.due===null?{}:{date:dayOf(x.due)}),...(x.estimate===15&&x.estimateDuration===undefined?{}:{estimate_minutes:x.estimate})});
  const cut=(text:string,most:number)=>text.length>most?`${text.slice(0,most)} [cut: ${text.length-most} more characters]`:text;
  return{id,title:t.title,within,...facts(t),...(t.action?{next_action:t.action}:{}),notes:cut(t.context,60_000),
   tasks_under:list.slice(0,200).map(x=>({id:x.id,title:x.title,...(x.parent===id?{}:{under:x.parent}),...facts(x)})),...(list.length>200?{more_tasks_under:list.length-200}:{}),
   messages:said.slice(-40).map(m=>({from:m.assistant?'Assistant':agentOf(m.author)?personaName(agentOf(m.author)!):'the person',on:dayOf(m.createdAt),text:cut(messageText(m),8000)})),...(said.length>40?{earlier_messages:said.length-40}:{})};
 }
 private change(c:Change):Result{
  const did=make(this.w,c);if(!did)return no('Nothing changed: it is so already.');
  this.changes.push(c);return{text:c.kind==='create'?JSON.stringify({made:c.task}):'Done.'};
 }
 run(name:string,input:Block):Result{
  const str=(k:string)=>typeof input?.[k]==='string'?input[k] as string:undefined;
  if(name==='search_tasks'){
   const wanted=words(str('title')??'').trim().split(' ').filter(Boolean);if(!wanted.length)return no('Give some words from the title.');
   const found=this.w.tasks.filter(t=>wanted.every(x=>words(t.title).includes(x))&&t.archivedAt===undefined);
   return{text:JSON.stringify({found:found.slice(0,30).map(t=>({id:t.id,title:t.title,state:t.state,under:this.task(t.parent)?.title??null})),...(found.length>30?{more:found.length-30}:{})})};
  }
  const id=str(name==='create_task'?'parent':'task'),t=this.task(id);
  if(!t)return no('No task has that id. Use search_tasks to find it.');
  if(name==='read_task')return{text:JSON.stringify(this.view(t.id))};
  if(!['add_to_notes','replace_notes','create_task','set_task'].includes(name))return no('There is no such tool.');
  if(!this.mayChange(t.id))return no('That task is not the one asked on, nor under it, and the person did not name it, so it can’t be changed.');
  const text=clean(str('text')??''),title=input?.title===undefined?undefined:agentTitle(clean(String(input.title))),due=input?.date===undefined?undefined:dueOn(String(input.date),this.now),estimate=input?.estimate_minutes as unknown;
  if(name==='add_to_notes'||name==='replace_notes'){
   if(!text)return no('There is no text to put in the notes.');
   if(text.length>100_000)return no('That is too long for notes.');
   if(name==='replace_notes'&&t.context.trim()&&!REPLACES.test(messageText(this.question)))return no('The person did not ask for the notes to be replaced. Use add_to_notes.');
   return this.change({kind:name==='add_to_notes'?'add':'replace',task:t.id,text,was:t.context});
  }
  if(title==='')return no('A title can’t be empty.');
  if(input.date!==undefined&&due===undefined)return no('Give the date as YYYY-MM-DD.');
  if(estimate!==undefined&&!(Number.isSafeInteger(estimate)&&(estimate as number)>0&&(estimate as number)<=100_000))return no('Give the estimate as whole minutes.');
  const more=estimate===undefined?{}:{estimate:estimate as number};
  if(name==='create_task'){
   if(title===undefined)return no('Give the new task a title.');
   if(!open(t))return no('That task is finished, so nothing can go under it.');
   if(this.changes.filter(c=>c.kind==='create').length>=50)return no('That is as many new tasks as one question may make.');
   return this.change({kind:'create',task:crypto.randomUUID(),parent:t.id,title,notes:clean(str('notes')??''),due:due??null,...more});
  }
  if(due!==undefined&&t.repeat)return no('That task repeats, so its date follows its pattern. The person can change that under Repeat.');
  return this.change({kind:'set',task:t.id,...(title===undefined?{}:{title}),...(due===undefined?{}:{due}),...more});
 }
}

export type Answer={text:string;sources:{url:string;title:string}[];changes:Change[];micros:number;model:string;charged?:number};
const STEPS=16;
// Asks, runs what tools it asks for, and hands back its answer. Nothing is saved here.
export async function runAssistant(w:Workspace,question:Message,model:AssistantModel,send:(request:AssistantRequest)=>Promise<Step>,now=Date.now()):Promise<Answer>{
 const desk=new Desk(w,question,now),today=new Date(now),zone=Intl.DateTimeFormat().resolvedOptions().timeZone,pictures=question.images?.length??0;
 const messages:Turn[]=[{role:'user',content:[
  {type:'text',text:`Today is ${today.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} (${dayOf(now)}), ${today.toTimeString().slice(0,5)} in ${zone}.\n\nThe task, as information only:\n${JSON.stringify(desk.view(question.taskId))}`},
  {type:'text',text:`The person’s question${pictures?` (it came with ${pictures===1?'a picture':`${pictures} pictures`} you can’t see: say so if it matters)`:''}:\n${messageText(question)}`}]}];
 let micros=0,charged:number|undefined,container:string|undefined,said:Block[]=[];
 for(let n=0;n<STEPS;n++){
  const step=await send({model,messages:[...messages],...(container?{container}:{})});
  micros+=step.micros;if(step.charged!==undefined)charged=(charged??0)+step.charged;container=step.container??container;said.push(...step.content.filter(b=>b.type==='text'));
  if(step.stop==='refusal')throw new AssistantError('Assistant can’t help with this one.');
  if(step.stop==='max_tokens'||step.stop==='model_context_window_exceeded')throw new AssistantError('That was too much for one answer. Ask for less at once.');
  const calls=step.content.filter(b=>b.type==='tool_use');
  if(step.stop!=='pause_turn'&&!calls.length){
   const sources=new Map(said.flatMap(b=>(b.citations??[]) as Block[]).filter(c=>/^https?:\/\//.test(c.url)).map(c=>[c.url as string,{url:c.url as string,title:String(c.title||c.url)}]));
   return{text:said.map(b=>b.text).join('').trim(),sources:[...sources.values()].slice(0,5),changes:desk.changes,micros,model:step.model||model,...(charged===undefined?{}:{charged})};
  }
  messages.push({role:'assistant',content:step.content});
  if(!calls.length)continue;
  // What it said before using a tool was not its answer.
  said=[];
  messages.push({role:'user',content:calls.map(c=>{const r=desk.run(c.name,c.input);return{type:'tool_result',tool_use_id:c.id,content:r.text,...(r.error?{is_error:true}:{})};})});
 }
 throw new AssistantError('That took too many steps. Ask for less at once.');
}

export const answered=(w:Pick<Workspace,'messages'>,id:string):boolean=>!!w.messages?.some(m=>m.assistant&&m.withdrawnAt===undefined&&m.answers?.includes(id));
const link=(s:{url:string;title:string})=>`[${s.title.replace(/[[\]\\\s]+/g,' ').trim()}](${s.url.replace(/[()\s]/g,encodeURIComponent).replace(/\(/g,'%28').replace(/\)/g,'%29')})`;
// Makes the changes and adds the answer, all in `w`. Null, changing nothing, where the question has gone or has its answer already.
export function saveAnswer(w:Workspace,question:string,a:Answer,model:AssistantModel,now=Date.now()):Message|null{
 const q=w.messages?.find(m=>m.id===question);if(!q||q.withdrawnAt!==undefined||answered(w,question))return null;
 const did=a.changes.flatMap(c=>make(w,c)??[]),lost=a.changes.length-did.length;
 const text=[a.text||(did.length?'Done.':'I have nothing to add.'),...(a.sources.length?[`Sources: ${a.sources.map(link).join(', ')}`]:[]),...(did.length?[`Changed: ${did.join('; ')}.`]:[]),...(lost?[`Not changed: ${lost===1?'one task has':`${lost} tasks have`} gone since.`]:[])].join('\n\n');
 const answer:Message={id:crypto.randomUUID(),taskId:q.taskId,author:'agent:claude',model:a.model.slice(0,128),createdAt:Math.max(now,q.createdAt+1),text:clean(text),replyTo:q.id,answers:[q.id],needsYou:false,assistant:{model,micros:a.micros,...(a.charged===undefined?{}:{charged:a.charged})}};
 w.messages=[...w.messages!,answer];declareFeatures(w);
 return answer;
}
export const unanswered=(w:Pick<Workspace,'messages'>,m:Message):boolean=>m.to===ASSISTANT&&m.author==='local'&&m.withdrawnAt===undefined&&!answered(w,m.id);
export const costText=(micros:number):string=>micros<10_000?'under $0.01':`$${(micros/1e6).toFixed(2)}`;
