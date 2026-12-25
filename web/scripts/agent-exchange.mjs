import {createHash,randomUUID} from 'node:crypto';
import {neededBy,planningMinutes} from '../dist/blockers.mjs';
import {allowanceFor,defaultStrategy,proceedsOnSilence,validateStrategy} from '../dist/strategy.mjs';
import {nextOccurrence,normalizeRepeat} from '../dist/repeats.mjs';
import {priorityRanks,rankingTexts} from '../dist/decimal-priority.mjs';
export const CONTRACT='vibe-agent-exchange-v2.5';
export const PERSONAS={claude:'Claude',codex:'Codex'};
export const TIDY_PARENT_REASON='Give parent: the deepest branch this task fits under. If none fits, ask the owner in a message on the nearest task; Task&I does not add agent tasks at the top level.';
export const TIDY_TITLE_REASON='A title is a few plain words saying the action, at most 60 characters, e.g. "Choose layout". Put the detail in notes or a message.';
export const TIDY_TITLE_MAX=60;
export const tidyTitle=t=>[...t].length<=TIDY_TITLE_MAX&&!/[\n\r\u2028\u2029]/.test(t);
export const LEASE_MS=90*60*1000;
export const WINDOW_MS=5*60*60*1000;
export const USAGE_AGE_MS=30*86400*1000;
export const SAFE_ID='^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$';
const NO_PRIORITY=1000000,POST=8000,safe=new RegExp(SAFE_ID);
const PRIORITIES={now:1,next:2,later:3},MAX_TIME=253402300799999;
const instant=x=>Number.isSafeInteger(x)&&x>=0&&x<=MAX_TIME;
const fail=(code,detail)=>{throw Object.assign(new Error(code),{code,...(detail?{detail}:{})});};
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const points=x=>[...x].length;
const text=(x,max)=>typeof x==='string'&&x.isWellFormed()&&!!x.trim()&&points(x)<=max;
const notes=x=>x===''||text(x,LIMITS.notes);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=200&&x.isWellFormed();
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const minutes=x=>Number.isSafeInteger(x)&&x>=1&&x<=1000000;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const repeatRule=(x,at)=>{let rule;try{rule=normalizeRepeat(x,at);}catch(e){fail('invalid_request',{repeat:e.field??'repeat'});}if(!nextOccurrence(rule,at-1))fail('invalid_request',{repeat:'ends'});return rule;};
const shape=(r,required,optional='')=>{const keys=Object.keys(r),need=required.split(','),may=optional?optional.split(','):[];return record(r)&&need.every(k=>keys.includes(k))&&keys.every(k=>need.includes(k)||may.includes(k));};
const common=r=>(r.session===undefined||id(r.session))&&(r.request_id===undefined||uuid(r.request_id))&&(r.agent===undefined||typeof r.agent==='string'&&Object.hasOwn(PERSONAS,r.agent));
const persona=r=>r.agent??'codex';
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':record(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const digest=x=>createHash('sha256').update(canonical(x)).digest('hex');
const line=x=>x.replace(/\r\n|[\n\r\u2028\u2029]/g,' ');
const askPost=r=>`Question: ${line(r.question)}\nDefault: ${line(r.default)}${r.options?.length?'\nOptions: '+r.options.map(line).join(' / '):''}`;
const donePost=(agent,summary)=>`Done by ${PERSONAS[agent]}, waiting for the owner to confirm: ${summary}`;
const SUMMARY=POST-Math.max(...Object.keys(PERSONAS).map(p=>points(donePost(p,''))));
export const LIMITS={unit:'code_points',id:200,id_unit:'utf16_code_units',request_bytes:65536,question:8000,default:2000,options:20,option:500,ask_post:POST,comment:8000,summary:SUMMARY,reason:2000,title:500,next_action:2000,notes:8000,open_asks:50,unresolved_created:50};
const askView=(row,account)=>({ask_id:row.id,task:row.task,subtask_id:row.subtask_id,placed:row.placed,question:row.question,default:row.default_answer,options:JSON.parse(row.options),order:row.ask_order,estimate_minutes:row.estimate_minutes,remaining_minutes:row.remaining_minutes,reversible:row.reversible===1,blocking:row.blocking===1,in_reply_to:row.in_reply_to,agent:row.agent,created_at:row.created_at,seen_at:row.seen_at,answer:row.answer,answered_by:row.answered_by,answered_at:row.answered_at,owner_answer:row.answered_by!==null&&row.answered_by===account,seq:row.answer_seq});
export function createAgentExchange({db,now,snapshot,append,personal,workspaceTasks,transaction,leaseMs=LEASE_MS,tidy=false}){
 db.exec(`CREATE TABLE IF NOT EXISTS agent_asks(id TEXT PRIMARY KEY,account TEXT,workspace TEXT,task TEXT,subtask_id TEXT,placed TEXT,question TEXT,default_answer TEXT,options TEXT,ask_order INTEGER,estimate_minutes INTEGER,remaining_minutes INTEGER,reversible INTEGER,blocking INTEGER,in_reply_to TEXT,agent TEXT,created_at INTEGER,seen_at INTEGER,answer TEXT,answered_by TEXT,answered_at INTEGER,reply_id TEXT);
 CREATE TABLE IF NOT EXISTS agent_leases(account TEXT,workspace TEXT,task TEXT,session TEXT,agent TEXT,until INTEGER,PRIMARY KEY(account,workspace,task));
 CREATE TABLE IF NOT EXISTS agent_usage(account TEXT,workspace TEXT,task TEXT,session TEXT,agent TEXT,model TEXT,input INTEGER,output INTEGER,cache_read INTEGER,cache_write INTEGER,cost_estimate REAL,windows INTEGER,source TEXT,source_ref TEXT,usage_account TEXT,at INTEGER);
 CREATE TABLE IF NOT EXISTS agent_time(id TEXT PRIMARY KEY,account TEXT,workspace TEXT,task TEXT,start INTEGER,end INTEGER,session TEXT,agent TEXT,at INTEGER);
 CREATE TABLE IF NOT EXISTS agent_completions(id TEXT PRIMARY KEY,account TEXT,workspace TEXT,task TEXT,summary TEXT,session TEXT,agent TEXT,at INTEGER,comment_id TEXT,resolved_at INTEGER,decision TEXT);
 CREATE TABLE IF NOT EXISTS agent_requests(connection TEXT,request_id TEXT,action TEXT,fingerprint TEXT,response TEXT,at INTEGER,PRIMARY KEY(connection,request_id));
 CREATE TABLE IF NOT EXISTS agent_policy(account TEXT,workspace TEXT,policy TEXT,at INTEGER,PRIMARY KEY(account,workspace));
 CREATE TABLE IF NOT EXISTS agent_tasks(id TEXT PRIMARY KEY,account TEXT,workspace TEXT,parent TEXT,title TEXT,next_action TEXT,notes TEXT,estimate_minutes INTEGER,priority INTEGER,assign TEXT,hard_deadline INTEGER,due INTEGER,agent TEXT,session TEXT,created_at INTEGER,resolved_at INTEGER,decision TEXT);
 CREATE TABLE IF NOT EXISTS agent_task_updates(id TEXT PRIMARY KEY,account TEXT,workspace TEXT,task TEXT,fields TEXT,agent TEXT,at INTEGER,applied_at INTEGER);`);
 const column=(table,name,type)=>{if(!db.prepare(`PRAGMA table_info(${table})`).all().some(c=>c.name===name))db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);};
 transaction(()=>{
  column('agent_asks','deferred_at','INTEGER');column('agent_time','source','TEXT');column('agent_asks','answer_seq','INTEGER');column('agent_usage','connection','TEXT');column('agent_tasks','repeat','TEXT');column('agent_usage','fingerprint','TEXT');column('agent_tasks','materialised_at','INTEGER');column('agent_task_updates','dropped_at','INTEGER');
  db.exec('DROP INDEX IF EXISTS agent_usage_source;CREATE UNIQUE INDEX IF NOT EXISTS agent_usage_ref ON agent_usage(account,workspace,source,source_ref) WHERE fingerprint IS NOT NULL');
  const last=new Map();for(const row of db.prepare('SELECT account,workspace,MAX(answer_seq) AS n FROM agent_asks GROUP BY account,workspace').all())last.set(row.account+'\n'+row.workspace,row.n??0);
  for(const row of db.prepare('SELECT rowid,account,workspace FROM agent_asks WHERE answered_at IS NOT NULL AND answer_seq IS NULL ORDER BY answered_at,rowid').all()){const key=row.account+'\n'+row.workspace,n=(last.get(key)??0)+1;last.set(key,n);db.prepare('UPDATE agent_asks SET answer_seq=? WHERE rowid=?').run(n,row.rowid);}
 });
 const ask=(c,askId)=>db.prepare('SELECT * FROM agent_asks WHERE id=? AND account=? AND workspace=?').get(askId,c.account,c.workspace);
 const inScope=(s,task)=>{if(!s.tasks.some(t=>t.id===task))fail('wrong_scope');};
 const lease=(c,task)=>db.prepare('SELECT * FROM agent_leases WHERE account=? AND workspace=? AND task=?').get(c.account,c.workspace,task);
 const live=row=>!!row&&row.until>now();
 const touch=(c,r)=>{if(r.session!==undefined)db.prepare('UPDATE agent_leases SET until=? WHERE account=? AND workspace=? AND task=? AND session=?').run(now()+leaseMs,c.account,c.workspace,r.task,r.session);};
 const spent=(c,task)=>{
  let tokens=0,cache=0,reported=0,windows=0,end=-Infinity;
  for(const u of db.prepare('SELECT input,output,cache_read,cache_write,windows,at FROM agent_usage WHERE account=? AND workspace=? AND task=? ORDER BY at,rowid').all(c.account,c.workspace,task)){tokens+=u.input+u.output+u.cache_write;cache+=u.cache_read;reported+=u.windows;if(u.at>=end){windows++;end=u.at+WINDOW_MS;}}
  return {windows:Math.max(reported,windows),tokens,cache_read:cache};
 };
 const open=t=>(t.state==='open'||t.state==='blocked')&&t.archivedAt===undefined;
 const holding=(c,s,task)=>db.prepare('SELECT placed,subtask_id FROM agent_asks WHERE account=? AND workspace=? AND task=? AND blocking=1 AND answered_at IS NULL').all(c.account,c.workspace,task).filter(a=>{if(a.placed==='thread')return true;const sub=s.tasks.find(t=>t.id===a.subtask_id);return !sub||open(sub);});
 const unplaced=(c,o,task)=>db.prepare("SELECT subtask_id,question FROM agent_asks WHERE account=? AND workspace=? AND task=? AND placed='subtask' AND answered_at IS NULL").all(c.account,c.workspace,task).filter(a=>!o.byId.has(a.subtask_id));
 const provisional=(c,task)=>db.prepare('SELECT * FROM agent_completions WHERE account=? AND workspace=? AND task=? AND resolved_at IS NULL').get(c.account,c.workspace,task);
 const created=(c,task)=>db.prepare("SELECT * FROM agent_tasks WHERE id=? AND account=? AND workspace=? AND (decision IS NULL OR decision='keep')").get(task,c.account,c.workspace);
 const cap=(c,kind)=>{
  const tasks=new Map(workspaceTasks(c).map(t=>[t.id,t])),live=id=>{const t=tasks.get(id);return !!t&&open(t);};
  const n=kind==='open_asks'
   ?db.prepare('SELECT task,placed,subtask_id FROM agent_asks WHERE account=? AND workspace=? AND answered_at IS NULL').all(c.account,c.workspace).filter(a=>live(a.task)&&(a.placed==='thread'||!tasks.has(a.subtask_id)||live(a.subtask_id))).length
   :db.prepare('SELECT id,materialised_at FROM agent_tasks WHERE account=? AND workspace=? AND resolved_at IS NULL').all(c.account,c.workspace).filter(row=>row.materialised_at===null||tasks.has(row.id)).length;
  if(n>=LIMITS[kind])fail('invalid_request',{limit:kind});
 };
 const observe=c=>{
  const all=new Set(workspaceTasks(c).map(t=>t.id));
  for(const row of db.prepare("SELECT id FROM agent_tasks WHERE account=? AND workspace=? AND materialised_at IS NULL AND (decision IS NULL OR decision='keep')").all(c.account,c.workspace))if(all.has(row.id))db.prepare('UPDATE agent_tasks SET materialised_at=? WHERE id=?').run(now(),row.id);
  return all;
 };
 const reaches=(c,s,task)=>{
  const all=observe(c),scoped=new Set(s.tasks.map(t=>t.id));
  for(let p=task,n=0;n<=10000;n++){if(p===null)return c.root===null;if(scoped.has(p))return true;if(all.has(p))return false;const row=created(c,p);if(!row||row.materialised_at!==null)return false;p=row.parent;}
  return false;
 };
 const unadded=(c,o,task)=>db.prepare("SELECT id,title FROM agent_tasks WHERE account=? AND workspace=? AND parent=? AND materialised_at IS NULL AND (decision IS NULL OR decision='keep')").all(c.account,c.workspace,task).filter(row=>!o.byId.has(row.id));
 const createdView=row=>({task_id:row.id,parent:row.parent,title:row.title,next_action:row.next_action,notes:row.notes,estimate_minutes:row.estimate_minutes,priority:row.priority,assign:row.assign,...(row.hard_deadline!==null?{hardDeadline:row.hard_deadline}:{}),...(row.due!==null?{due:row.due}:{}),...(row.repeat!=null?{repeat:JSON.parse(row.repeat)}:{}),agent:row.agent,created_at:row.created_at,...(row.materialised_at!==null?{added:true}:{})});
 const post=(c,s,task,agent,body)=>append(c,{action:'reply',id:randomUUID(),taskId:task,replyTo:null,expected:s.fingerprint,text:body,model:agent},'agent',PERSONAS[agent]).receipt.id;
 const holder=(c,r)=>{const row=lease(c,r.task);if(live(row)&&row.session!==r.session)fail('lease_held');};
 const keyed=(c,r,run)=>{
  if(r.request_id===undefined)return run();
  const fingerprint=digest(r),prior=db.prepare('SELECT fingerprint,response FROM agent_requests WHERE connection=? AND request_id=?').get(c.id,r.request_id);
  if(prior){if(prior.fingerprint!==fingerprint)fail('receipt_collision');return JSON.parse(prior.response);}
  const response=run();
  db.prepare('INSERT INTO agent_requests(connection,request_id,action,fingerprint,response,at) VALUES(?,?,?,?,?,?)').run(c.id,r.request_id,r.action,fingerprint,JSON.stringify(response),now());
  return response;
 };
 const strategy=c=>{const row=db.prepare('SELECT policy FROM agent_policy WHERE account=? AND workspace=?').get(c.account,c.workspace);return row?{...defaultStrategy(),...JSON.parse(row.policy)}:null;};
 function outline(s,mode='multiplicative'){
  const byId=new Map(s.tasks.map(t=>[t.id,t])),kids=new Map(),order=new Map(),effective=new Map(),preorder=[];
  for(const t of s.tasks)if(t.parent!==null){const k=kids.get(t.parent);if(k)k.push(t);else kids.set(t.parent,[t]);}
  const below=(t,stack)=>{const k=kids.get(t.id);if(k)for(let i=k.length-1;i>=0;i--)stack.push(k[i]);};
  const stack=s.tasks.filter(t=>t.parent===null).reverse();
  while(stack.length){const t=stack.pop();if(order.has(t.id))continue;order.set(t.id,order.size);preorder.push(t);
   const above=t.parent===null?NO_PRIORITY:effective.get(t.parent);effective.set(t.id,t.priority===NO_PRIORITY?above:above===NO_PRIORITY?t.priority:Math.max(t.priority,above));below(t,stack);}
  const decimal=s.tasks.some(t=>typeof t.priority==='string'),ranks=decimal?priorityRanks(s.tasks,mode):null,texts=decimal?rankingTexts(s.tasks,mode):null,index=new Map(s.tasks.map((t,i)=>[t.id,i]));
  const rank=t=>decimal?ranks[index.get(t.id)]:effective.get(t.id)??NO_PRIORITY,value=t=>decimal?texts[index.get(t.id)]:rank(t);
  const up=function*(t){for(let x=t;x;x=x.parent===null?undefined:byId.get(x.parent))yield x;};
  const steps=t=>{const found=[],todo=[];below(t,todo);while(todo.length){const k=todo.pop();if(open(k))found.push(k);below(k,todo);}return found;};
  const busy=new Set();
  for(let i=preorder.length-1;i>=0;i--){const t=preorder[i];if(t.parent!==null&&(busy.has(t.id)||open(t)&&t.agentAsk===undefined))busy.add(t.parent);}
  return {byId,kids,order,rank,value,up,steps,busy:t=>busy.has(t.id)};
 }
 const assigned=(t,agent,p)=>(t.tags??[]).includes('agent:'+agent)||typeof t.assignedActorId==='string'&&!!p&&t.assignedActorId!==p.humanId&&[p.fixtureId,p.importedAgentId].includes(t.assignedActorId);
 function budget(c,o,t,rules){
  let allowance=null;for(const x of o.up(t))if(x.allowance){allowance={...x.allowance};break;}
  if(!allowance&&rules)allowance={windows:allowanceFor(o.value(t),rules)};
  const used=spent(c,t.id);
  return {allowance,spent:used,over:!!allowance&&(allowance.windows!==undefined&&used.windows>=allowance.windows||allowance.tokens!==undefined&&used.tokens>=allowance.tokens)};
 }
 function refusal(c,s,o,t,agent,p,rules,session){
  if(!safe.test(t.id))return 'unsafe_id';
  if(!assigned(t,agent,p))return 'not_assigned';
  if(t.state==='done'||t.state==='dropped'||t.archivedAt!==undefined)return 'closed';
  if(provisional(c,t.id))return 'provisional';
  if(t.holdUntil>now())return 'on_hold';
  if(t.state==='blocked'||t.dependencies.some(d=>{const b=o.byId.get(d);return !!b&&open(b);}))return 'blocked';
  if(o.busy(t)||unadded(c,o,t.id).length)return 'open_children';
  if(holding(c,s,t.id).length)return 'waiting_on_ask';
  if(budget(c,o,t,rules).over)return 'over_budget';
  const row=lease(c,t.id);if(live(row)&&row.session!==session)return 'leased';
  return '';
 }
 function latestStart(s,t){
  const tasks=s.tasks.map(x=>Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined))),own=tasks.find(x=>x.id===t.id);
  const finish=neededBy({tasks}).get(t.id)?.at??own.hardDeadline;
  return finish===undefined?undefined:Math.max(0,finish-planningMinutes(own)*60000);
 }
 function claim(c,s,o,t,agent,rules,session){
  const until=now()+leaseMs;
  db.prepare('INSERT OR REPLACE INTO agent_leases(account,workspace,task,session,agent,until) VALUES(?,?,?,?,?,?)').run(c.account,c.workspace,t.id,session,agent,until);
  const {allowance,spent:used}=budget(c,o,t,rules),deadline=[...o.up(t)].find(x=>x.hardDeadline!==undefined)?.hardDeadline,effective=o.value(t),latest=latestStart(s,t);
  return {task:t.id,title:t.title,body:t.context,action:t.action,priority:t.priority===NO_PRIORITY?null:t.priority,effective_priority:effective===NO_PRIORITY?null:effective,allowance,spent:used,...(deadline!==undefined?{hardDeadline:deadline}:{}),...(latest!==undefined?{latest_start:latest}:{}),...(t.estimate>0?{estimate_minutes:t.estimate}:{}),owner:c.account,lease:{until,session},defaults_allowed:!!rules&&proceedsOnSilence(effective,rules)};
 }
 const calls={
  capabilities(c,r){if(!shape(r,'action'))fail('invalid_request');return {protocol:'taskandeye-browser-agent-v1',contract:CONTRACT,grade:'comment',calls:Object.keys(calls),limits:LIMITS,id_pattern:SAFE_ID};},
  ask(c,r){
   if(!shape(r,'action,task,question,default,order,estimate_minutes,remaining_minutes,reversible','options,blocking,in_reply_to,thread,session,agent,request_id')||!common(r)||!id(r.task)||!text(r.question,LIMITS.question)||!text(r.default,LIMITS.default)||!Number.isSafeInteger(r.order)||r.order<0||!minutes(r.estimate_minutes)||!minutes(r.remaining_minutes)||typeof r.reversible!=='boolean'||r.blocking!==undefined&&typeof r.blocking!=='boolean'||r.thread!==undefined&&r.thread!==true||r.options!==undefined&&!(Array.isArray(r.options)&&r.options.length<=LIMITS.options&&r.options.every(o=>text(o,LIMITS.option)))||r.in_reply_to!==undefined&&!id(r.in_reply_to))fail('invalid_request');
   if(points(askPost(r))>LIMITS.ask_post)fail('invalid_request');
   return keyed(c,r,()=>{
    const agent=persona(r),s=snapshot(c);inScope(s,r.task);cap(c,'open_asks');
    const prior=r.in_reply_to===undefined?null:ask(c,r.in_reply_to);
    if(r.in_reply_to!==undefined&&(!prior||prior.task!==r.task))fail('unknown_ask');
    const thread=r.thread===true||prior!==null||s.messages.some(m=>m.taskId===r.task&&m.author==='local')||s.replies.some(m=>m.taskId===r.task&&m.author===c.account);
    const row={id:randomUUID(),subtask:thread?null:randomUUID(),reply:null};
    if(thread)row.reply=append(c,{action:'reply',id:randomUUID(),taskId:r.task,replyTo:prior?.reply_id??null,expected:s.fingerprint,text:askPost(r),model:agent},'agent',PERSONAS[agent]).receipt.id;
    db.prepare('INSERT INTO agent_asks(id,account,workspace,task,subtask_id,placed,question,default_answer,options,ask_order,estimate_minutes,remaining_minutes,reversible,blocking,in_reply_to,agent,created_at,reply_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(row.id,c.account,c.workspace,r.task,row.subtask,thread?'thread':'subtask',r.question,r.default,JSON.stringify(r.options??[]),r.order,r.estimate_minutes,r.remaining_minutes,r.reversible?1:0,r.blocking===false?0:1,r.in_reply_to??null,agent,now(),row.reply);
    touch(c,r);
    return {ask_id:row.id,placed:thread?'thread':'subtask'};
   });
  },
  list_asks(c,r){
   if(!shape(r,'action,task','since,session,agent')||!common(r)||!id(r.task)||r.since!==undefined&&!count(r.since))fail('invalid_request');
   const s=snapshot(c);inScope(s,r.task);
   const since=r.since??0,rows=db.prepare('SELECT * FROM agent_asks WHERE account=? AND workspace=? AND task=? AND answer_seq>? ORDER BY answer_seq').all(c.account,c.workspace,r.task,since);
   touch(c,r);
   return {task:r.task,seq:rows.at(-1)?.answer_seq??since,asks:rows.map(row=>askView(row,c.account))};
  },
  ask_status(c,r){
   if(!shape(r,'action,task','session,agent')||!common(r)||!id(r.task))fail('invalid_request');
   const s=snapshot(c);inScope(s,r.task);
   const asks=db.prepare('SELECT id,question,seen_at,deferred_at,answered_at FROM agent_asks WHERE account=? AND workspace=? AND task=? ORDER BY created_at,rowid').all(c.account,c.workspace,r.task).map(a=>({ask_id:a.id,question:a.question,seen_at:a.seen_at,deferred:a.deferred_at!==null,answered:a.answered_at!==null}));
   touch(c,r);
   return {task:r.task,asks};
  },
  next_task(c,r){
   if(!shape(r,'action,agent,session','task')||!common(r)||!id(r.session)||r.task!==undefined&&!id(r.task))fail('invalid_request');
   const agent=persona(r),s=snapshot(c),p=personal(c),rules=strategy(c),o=outline(s,rules?.priorityRanking);observe(c);
   if(r.task!==undefined){
    inScope(s,r.task);const t=o.byId.get(r.task),reason=refusal(c,s,o,t,agent,p,rules,r.session);
    return reason?{task:null,reason}:claim(c,s,o,t,agent,rules,r.session);
   }
   const mine=t=>{const row=lease(c,t.id);return live(row)&&row.session===r.session?0:1;};
   const chain=new Map((s.focus_order??[]).map(x=>[x.task,x.minutes])),left=t=>chain.get(t.id)??-1,size=t=>chain.has(t.id)?t.estimate:0;
   const high=new Map((s.priority_order??[]).map((x,i)=>[x.task,i])),place=t=>high.get(t.id)??high.size;
   const top=s.tasks.filter(t=>!refusal(c,s,o,t,agent,p,rules,r.session)).sort((a,b)=>mine(a)-mine(b)||left(b)-left(a)||size(b)-size(a)||place(a)-place(b)||o.rank(a)-o.rank(b)||o.order.get(a.id)-o.order.get(b.id))[0];
   return top?claim(c,s,o,top,agent,rules,r.session):{task:null};
  },
  release(c,r){
   if(!shape(r,'action,task,reason,session','agent,request_id')||!common(r)||!id(r.task)||!id(r.session)||!text(r.reason,LIMITS.reason))fail('invalid_request');
   return keyed(c,r,()=>{
    const agent=persona(r),s=snapshot(c);inScope(s,r.task);holder(c,r);
    const comment=post(c,s,r.task,agent,`Released by ${PERSONAS[agent]}: ${r.reason}`);
    db.prepare('DELETE FROM agent_leases WHERE account=? AND workspace=? AND task=?').run(c.account,c.workspace,r.task);
    return {task:r.task,released:true,comment_id:comment};
   });
  },
  comment(c,r){
   if(!shape(r,'action,task,text','session,agent,request_id')||!common(r)||!id(r.task)||!text(r.text,LIMITS.comment))fail('invalid_request');
   return keyed(c,r,()=>{
    const s=snapshot(c);inScope(s,r.task);
    const comment=post(c,s,r.task,persona(r),r.text);touch(c,r);
    return {task:r.task,comment_id:comment};
   });
  },
  record_usage(c,r){
   if(!shape(r,'action,task,model,input,output,source,source_ref','cache_read,cache_write,cost_estimate,windows,account,at,session,agent,request_id')||!common(r)||!id(r.task)||!id(r.model)||!id(r.source)||!id(r.source_ref)||![r.input,r.output].every(count)||![r.cache_read,r.cache_write,r.windows].every(x=>x===undefined||count(x))||r.cost_estimate!==undefined&&!(Number.isFinite(r.cost_estimate)&&r.cost_estimate>=0)||r.account!==undefined&&!id(r.account)||r.at!==undefined&&!Number.isSafeInteger(r.at))fail('invalid_request');
   return keyed(c,r,()=>{
    if(r.at!==undefined&&!(r.at<=now()+60000&&r.at>=now()-USAGE_AGE_MS))fail('invalid_request');
    const s=snapshot(c);inScope(s,r.task);
    const usage={task:r.task,model:r.model,input:r.input,output:r.output,cache_read:r.cache_read??0,cache_write:r.cache_write??0,cost_estimate:r.cost_estimate??null,windows:r.windows??0,account:r.account??null,...(r.at!==undefined?{at:r.at}:{})},fingerprint=digest(usage);
    const prior=db.prepare('SELECT fingerprint FROM agent_usage WHERE account=? AND workspace=? AND source=? AND source_ref=? AND fingerprint IS NOT NULL').get(c.account,c.workspace,r.source,r.source_ref);
    if(prior){if(prior.fingerprint!==fingerprint)fail('receipt_collision');return {task:r.task,spent:spent(c,r.task)};}
    db.prepare('INSERT INTO agent_usage(account,workspace,task,session,agent,model,input,output,cache_read,cache_write,cost_estimate,windows,source,source_ref,usage_account,at,connection,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(c.account,c.workspace,r.task,r.session??null,persona(r),r.model,usage.input,usage.output,usage.cache_read,usage.cache_write,usage.cost_estimate,usage.windows,r.source,r.source_ref,usage.account,r.at??now(),c.id,fingerprint);
    touch(c,r);
    return {task:r.task,spent:spent(c,r.task)};
   });
  },
  record_time(c,r){
   if(!shape(r,'action,task,seconds,started_at','session,agent,request_id,source')||!common(r)||!id(r.task)||!(Number.isSafeInteger(r.seconds)&&r.seconds>=1&&r.seconds<=7*86400)||!(Number.isSafeInteger(r.started_at)&&r.started_at>=0)||r.source!==undefined&&r.source!=='time&i')fail('invalid_request');
   return keyed(c,r,()=>{
    if(r.started_at+r.seconds*1000>now()+60000)fail('invalid_request');
    const s=snapshot(c);inScope(s,r.task);
    const entry={entry_id:randomUUID(),task:r.task,start:r.started_at,end:r.started_at+r.seconds*1000,actor:'agent',...(r.source?{source:r.source}:{})};
    db.prepare('INSERT INTO agent_time(id,account,workspace,task,start,end,session,agent,at,source) VALUES(?,?,?,?,?,?,?,?,?,?)').run(entry.entry_id,c.account,c.workspace,r.task,entry.start,entry.end,r.session??null,persona(r),now(),r.source??null);
    touch(c,r);
    return entry;
   });
  },
  complete(c,r){
   if(!shape(r,'action,task,summary','session,agent,request_id')||!common(r)||!id(r.task)||!text(r.summary,LIMITS.summary))fail('invalid_request');
   return keyed(c,r,()=>{
    const agent=persona(r),s=snapshot(c);inScope(s,r.task);
    const o=outline(s),t=o.byId.get(r.task);observe(c);
    if(!assigned(t,agent,personal(c)))fail('not_assigned');
    if(!open(t))fail('invalid_request');
    holder(c,r);
    const children=[...o.steps(t).map(k=>({task:k.id,title:k.title})),...unplaced(c,o,t.id).map(a=>({task:a.subtask_id,title:a.question})),...unadded(c,o,t.id).map(row=>({task:row.id,title:row.title}))];
    if(children.length)fail('open_children',{children});
    const existing=provisional(c,t.id);
    if(existing)return {task:t.id,state:'provisional',completion_id:existing.id};
    const row={id:randomUUID(),comment:post(c,s,t.id,agent,donePost(agent,r.summary))};
    db.prepare('INSERT INTO agent_completions(id,account,workspace,task,summary,session,agent,at,comment_id) VALUES(?,?,?,?,?,?,?,?,?)').run(row.id,c.account,c.workspace,t.id,r.summary,r.session??null,agent,now(),row.comment);
    db.prepare('DELETE FROM agent_leases WHERE account=? AND workspace=? AND task=?').run(c.account,c.workspace,t.id);
    return {task:t.id,state:'provisional',completion_id:row.id};
   });
  },
  create_task(c,r){
   if(!shape(r,'action,title,estimate_minutes,assign','parent,next_action,notes,priority,hardDeadline,due,repeat,session,agent,request_id')||!common(r)||r.parent!==undefined&&!id(r.parent)||!text(r.title,LIMITS.title)||r.next_action!==undefined&&!text(r.next_action,LIMITS.next_action)||r.notes!==undefined&&!notes(r.notes)||!minutes(r.estimate_minutes)||r.priority!==undefined&&!Object.hasOwn(PRIORITIES,r.priority)||!['owner','agent'].includes(r.assign)||r.hardDeadline!==undefined&&!instant(r.hardDeadline)||r.due!==undefined&&!instant(r.due))fail('invalid_request');
   if(tidy&&!tidyTitle(r.title))fail('invalid_request',{field:'title',reason:TIDY_TITLE_REASON});
   if(tidy&&r.parent===undefined&&c.root===null)fail('invalid_request',{field:'parent',reason:TIDY_PARENT_REASON});
   return keyed(c,r,()=>{
    const repeat=r.repeat===undefined?null:repeatRule(r.repeat,now());
    const s=snapshot(c),parent=r.parent??c.root;
    if(parent===null?c.root!==null:!reaches(c,s,parent))fail('wrong_scope');
    cap(c,'unresolved_created');
    const above=parent===null?undefined:s.tasks.find(t=>t.id===parent);
    if(above&&!open(above))fail('invalid_request');
    const task=randomUUID();
    db.prepare('INSERT INTO agent_tasks(id,account,workspace,parent,title,next_action,notes,estimate_minutes,priority,assign,hard_deadline,due,agent,session,created_at,repeat) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(task,c.account,c.workspace,parent,r.title,r.next_action??'',r.notes??'',r.estimate_minutes,PRIORITIES[r.priority??'next'],r.assign,r.hardDeadline??null,r.due??null,persona(r),r.session??null,now(),repeat&&JSON.stringify(repeat));
    return {task_id:task,provisional:true};
   });
  },
  update_task(c,r){
   const changes=['title','next_action','notes','estimate_minutes','repeat'].filter(k=>r?.[k]!==undefined);
   if(!shape(r,'action,task','title,next_action,notes,estimate_minutes,repeat,session,agent,request_id')||!common(r)||!id(r.task)||!changes.length||r.title!==undefined&&!text(r.title,LIMITS.title)||r.next_action!==undefined&&!text(r.next_action,LIMITS.next_action)||r.notes!==undefined&&!notes(r.notes)||r.estimate_minutes!==undefined&&!minutes(r.estimate_minutes))fail('invalid_request');
   if(tidy&&r.title!==undefined&&!tidyTitle(r.title))fail('invalid_request',{field:'title',reason:TIDY_TITLE_REASON});
   return keyed(c,r,()=>{
    const repeat=r.repeat==null?null:repeatRule(r.repeat,now());
    const agent=persona(r),s=snapshot(c),t=s.tasks.find(x=>x.id===r.task),row=created(c,r.task);
    if(!t&&!(row&&reaches(c,s,r.task)))fail('wrong_scope');
    const mine=!!row&&row.agent===agent;
    if(!(mine&&row.resolved_at===null||(t?assigned(t,agent,personal(c)):mine&&row.assign==='agent')))fail('not_assigned');
    if(t&&!open(t))fail('invalid_request');
    const fields=Object.fromEntries(changes.map(k=>[k,k==='repeat'?repeat:r[k]])),update=randomUUID();
    db.prepare('INSERT INTO agent_task_updates(id,account,workspace,task,fields,agent,at) VALUES(?,?,?,?,?,?,?)').run(update,c.account,c.workspace,r.task,JSON.stringify(fields),agent,now());
    if(row)db.prepare('UPDATE agent_tasks SET title=?,next_action=?,notes=?,estimate_minutes=?,repeat=? WHERE id=?').run(fields.title??row.title,fields.next_action??row.next_action,fields.notes??row.notes,fields.estimate_minutes??row.estimate_minutes,'repeat'in fields?repeat&&JSON.stringify(repeat):row.repeat,row.id);
    touch(c,r);
    return {task:r.task,update_id:update};
   });
  }
 };
 const owner={
  exchange(c){
   try{observe(c);}catch(e){if(e.code!=='sync_required')throw e;}
   const rules=strategy(c);return {contract:CONTRACT,asks:db.prepare('SELECT * FROM agent_asks WHERE account=? AND workspace=? ORDER BY created_at,rowid').all(c.account,c.workspace).map(row=>({...askView(row,c.account),deferred_at:row.deferred_at})),
   time:db.prepare('SELECT id,task,start,end,agent,source FROM agent_time WHERE account=? AND workspace=? ORDER BY rowid').all(c.account,c.workspace).map(({source,...r})=>source?{...r,source}:r),
   completions:db.prepare('SELECT id,task,summary,agent,at FROM agent_completions WHERE account=? AND workspace=? AND resolved_at IS NULL ORDER BY rowid').all(c.account,c.workspace),
   created:db.prepare('SELECT * FROM agent_tasks WHERE account=? AND workspace=? AND resolved_at IS NULL ORDER BY created_at,rowid').all(c.account,c.workspace).map(createdView),
   leases:db.prepare('SELECT task,agent,until FROM agent_leases WHERE account=? AND workspace=? AND until>? ORDER BY task').all(c.account,c.workspace,now()),
   updates:db.prepare("SELECT u.id,u.task,u.fields,u.agent,u.at FROM agent_task_updates u WHERE u.account=? AND u.workspace=? AND u.applied_at IS NULL AND u.dropped_at IS NULL AND NOT EXISTS(SELECT 1 FROM agent_tasks k WHERE k.id=u.task AND k.account=u.account AND k.workspace=u.workspace AND k.decision='remove') ORDER BY u.at,u.rowid").all(c.account,c.workspace).map(u=>({id:u.id,task:u.task,...JSON.parse(u.fields),agent:u.agent,at:u.at})),
   policy:rules&&{defaultOnSilence:rules.defaultOnSilence,budget:rules.budget}};},
  'completion-resolve'(c,input){
   if(!shape(input,'action,completion_id,decision')||!id(input.completion_id)||!['confirm','reopen'].includes(input.decision))fail('invalid_request');
   const row=db.prepare('SELECT * FROM agent_completions WHERE id=? AND account=? AND workspace=?').get(input.completion_id,c.account,c.workspace);
   if(!row)fail('invalid_request');
   if(row.resolved_at===null)db.prepare('UPDATE agent_completions SET resolved_at=?,decision=? WHERE id=?').run(now(),input.decision,row.id);
   return {completion_id:row.id,decision:row.resolved_at===null?input.decision:row.decision};
  },
  'created-resolve'(c,input){
   if(!shape(input,'action,task_id,decision')||!id(input.task_id)||!['keep','remove'].includes(input.decision))fail('invalid_request');
   const row=db.prepare('SELECT * FROM agent_tasks WHERE id=? AND account=? AND workspace=?').get(input.task_id,c.account,c.workspace);
   if(!row)fail('invalid_request');
   if(row.resolved_at===null)db.prepare('UPDATE agent_tasks SET resolved_at=?,decision=? WHERE id=?').run(now(),input.decision,row.id);
   return {task_id:row.id,decision:row.resolved_at===null?input.decision:row.decision};
  },
  'updates-applied'(c,input){
   if(!shape(input,'action,update_ids')||!Array.isArray(input.update_ids)||!input.update_ids.length||input.update_ids.length>500||!input.update_ids.every(id))fail('invalid_request');
   for(const update of input.update_ids)db.prepare('UPDATE agent_task_updates SET applied_at=? WHERE id=? AND account=? AND workspace=? AND applied_at IS NULL AND dropped_at IS NULL').run(now(),update,c.account,c.workspace);
   return {applied:input.update_ids.length};
  },
  'updates-dropped'(c,input){
   if(!shape(input,'action,update_ids','reasons')||!Array.isArray(input.update_ids)||!input.update_ids.length||input.update_ids.length>500||!input.update_ids.every(id))fail('invalid_request');
   for(const update of input.update_ids)db.prepare('UPDATE agent_task_updates SET dropped_at=? WHERE id=? AND account=? AND workspace=? AND applied_at IS NULL AND dropped_at IS NULL').run(now(),update,c.account,c.workspace);
   return {dropped:input.update_ids.length};
  },
  'ask-seen'(c,input){
   if(!shape(input,'action,ask_id')||!id(input.ask_id))fail('invalid_request');
   const row=ask(c,input.ask_id);if(!row)fail('unknown_ask');
   if(row.seen_at===null)db.prepare('UPDATE agent_asks SET seen_at=? WHERE id=?').run(now(),row.id);
   return {ask_id:row.id,seen_at:ask(c,row.id).seen_at};
  },
  'ask-defer'(c,input){
   if(!shape(input,'action,ask_id')||!id(input.ask_id))fail('invalid_request');
   const row=ask(c,input.ask_id);if(!row)fail('unknown_ask');
   if(row.answered_at!==null)fail('ask_answered');
   db.prepare('UPDATE agent_asks SET deferred_at=COALESCE(deferred_at,?),seen_at=COALESCE(seen_at,?) WHERE id=?').run(now(),now(),row.id);
   const after=ask(c,row.id);return {ask_id:row.id,seen_at:after.seen_at,deferred_at:after.deferred_at};
  },
  'ask-answer'(c,input){
   if(!shape(input,'action,ask_id,answer')||!id(input.ask_id)||!text(input.answer,8000))fail('invalid_request');
   const row=ask(c,input.ask_id);if(!row)fail('unknown_ask');
   if(row.answered_at!==null)fail('ask_answered');
   const seq=db.prepare('SELECT COALESCE(MAX(answer_seq),0)+1 AS n FROM agent_asks WHERE account=? AND workspace=?').get(c.account,c.workspace).n;
   db.prepare('UPDATE agent_asks SET answer=?,answered_by=?,answered_at=?,seen_at=COALESCE(seen_at,?),answer_seq=? WHERE id=?').run(input.answer,c.account,now(),now(),seq,row.id);
   return askView(ask(c,row.id),c.account);
  },
  'strategy-policy'(c,input){
   if(!shape(input,'action,defaultOnSilence,budget','priorityRanking'))fail('invalid_request');
   let rules;try{rules=validateStrategy({...defaultStrategy(),defaultOnSilence:input.defaultOnSilence,budget:input.budget,priorityRanking:input.priorityRanking});}catch{fail('invalid_request');}
   const policy={defaultOnSilence:rules.defaultOnSilence,budget:rules.budget,...(input.priorityRanking!==undefined?{priorityRanking:rules.priorityRanking}:{})};
   db.prepare('INSERT OR REPLACE INTO agent_policy(account,workspace,policy,at) VALUES(?,?,?,?)').run(c.account,c.workspace,JSON.stringify(policy),now());
   return {policy};
  }
 };
 return {
  agentCalls:Object.keys(calls),ownerCalls:Object.keys(owner),
  agent(c,request){return calls[request.action](c,request);},
  owner(grant,input){return transaction(()=>owner[input.action]({account:grant.tenant,workspace:grant.workspaceId},input));}
 };
}
