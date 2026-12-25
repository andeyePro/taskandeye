const AGENTS=15,HOUR=3600_000,DAY=24*HOUR;
export function randomly(seed){let s=seed%2147483647||1;const random=n=>{s=s*48271%2147483647;return s%n;};return random;}
const PARTS=['ka','mo','ri','te','su','na','plo','gre','dis','fen','wor','ta','lin','chu','ber','ost'];
export function largeWorkspace(base,{tasks:count=1000,messages:sent=5000,seed=7,now=Date.now()}={}){
 const random=randomly(seed),one=list=>list[random(list.length)],word=()=>one(PARTS)+one(PARTS)+(random(3)?'':one(PARTS)),words=n=>Array.from({length:n},word).join(' '),pad=n=>String(n).padStart(4,'0');
 const id=()=>`${[8,4].map(n=>Array.from({length:n},()=>random(16).toString(16)).join('')).join('-')}-4${Array.from({length:3},()=>random(16).toString(16)).join('')}-8${Array.from({length:3},()=>random(16).toString(16)).join('')}-${Array.from({length:12},()=>random(16).toString(16)).join('')}`;
 const personas=['claude','codex'],grants=Array.from({length:AGENTS},(_,i)=>`agent:${personas[i%2]}#${id()}`),paragraph=()=>`${words(12+random(30))}.`;
 const w=structuredClone(base),tasks=[];
 for(let i=0;i<count;i++){
  // Twelve top-level projects; most tasks under one of the forty before them, so some branches go deep.
  const parent=i<12?null:tasks[i<60?random(12):random(3)?Math.max(0,i-1-random(40)):random(60)],state=i<60||random(4)<3?'open':random(8)?'done':'dropped';
  tasks.push({id:id(),parent:parent&&parent.id,title:`Invented ${pad(i)} ${words(3+random(6))}`,action:random(4)?'':words(6),context:random(3)?Array.from({length:1+random(4)},paragraph).join('\n\n'):'',
   priority:one(['1','1','2','3','0.5','5','1.5','10']),estimate:one([5,15,15,30,60,120,240]),due:random(6)?null:now+(random(40)-10)*DAY,state:parent&&['done','dropped'].includes(parent.state)?parent.state:state,holdUntil:random(12)?0:now+random(10)*DAY,
   dependencies:random(10)||i<61?[]:[tasks[random(i)].id],tags:random(3)?[]:[random(2)?one(grants).split('#')[0]:'agent:claude'],...(random(25)?{}:{hardDeadline:now+(random(30)-2)*DAY})});
 }
 for(const t of tasks){if(!t.tags.length)delete t.tags;t.dependencies=t.dependencies.filter(d=>d!==t.parent);}
 const messages=[],start=now-30*DAY;
 for(let i=0;i<sent;i++){
  const t=i<200?tasks[12]:random(3)?tasks[random(330)]:tasks[random(count)],agent=random(5)<3,grant=one(grants),body=random(12)?Array.from({length:3+random(9)},paragraph).join('\n\n'):`${paragraph()}\n\n- ${words(6)}\n- **${words(3)}** ${words(5)}\n\n| ${words(1)} | ${words(1)} |\n| --- | --- |\n| ${words(2)} | ${words(2)} |`;
  messages.push({id:id(),taskId:t.id,author:agent?grant.split('#')[0]:'local',model:agent?'claude-invented-1':null,createdAt:start+Math.round(i*(30*DAY-HOUR)/sent),text:body,replyTo:null,...(!agent&&random(3)?{to:grant}:{}),...(agent&&!random(12)?{needsYou:true}:{})});
 }
 w.name='Invented large workspace';w.tasks=tasks;w.messages=messages;w.priorityPolicy='decimal-v1';w.version=2;
 w.entries=Array.from({length:1500},(_,i)=>{const at=start+i*20*60_000;return{id:id(),taskId:tasks[random(count)].id,start:at,end:at+(1+random(30))*60_000};});
 w.readMarks=tasks.slice(0,600).map(t=>({who:'owner',taskId:t.id,at:now-random(20)*DAY}));
 w.requiredFeatures=[...new Set([...(w.requiredFeatures??[]),'agent-posts-v1','basic-date-continuity-v1','decimal-priority-v1','message-recipient-agent-v1','message-recipient-v1','read-marks-v1','retained-task-metadata-v1'])].sort();
 return w;
}
// The task with the longest conversation.
export const longest=w=>w.tasks[12];
// A small workspace with everything › weighs, each by chance: work given to agents, set aside, blocked, waiting for steps or a reply, Denies,
// answers read and not, a focus, tasks an agent added.
export function variedWorkspace(base,seed,now){
 const random=randomly(seed*7919+13),maybe=n=>!random(n),count=20+random(80),w=largeWorkspace(base,{tasks:count,messages:random(200),seed:seed*101+7,now}),open=w.tasks.filter(t=>t.state==='open'),DENY='Deny: this is invented';
 for(const t of w.tasks){
  if(t.state==='open'&&maybe(12))t.state='blocked';if(maybe(4))t.holdUntil=now+(random(9)-4)*DAY/2;if(maybe(6))t.tags=['agent:claude','added-by:claude'];else if(maybe(3))delete t.tags;
  if(maybe(5))t.dependencies=[w.tasks[random(count)].id].filter(d=>d!==t.id&&d!==t.parent);if(maybe(5))t.due=now+(random(8)-3)*HOUR*5;if(maybe(9))t.nextReviewAt=now-HOUR;if(maybe(9))t.agentAsk={id:'ask-'+t.id,default:'',order:0,estimateMinutes:5,remainingMinutes:5,reversible:true,blocking:maybe(2)};
 }
 for(const m of w.messages){const mine=m.author==='local';if(maybe(3))m.createdAt=now-random(48)*HOUR-random(9999);if(mine&&maybe(6))m.text=DENY;if(mine&&maybe(9))m.needsReply=false;if(mine&&maybe(9))m.blocking=maybe(2);if(!mine&&maybe(4))m.text='Question: '+m.text;if(!mine&&maybe(6))m.answers=[];if(maybe(15))m.withdrawnAt=now-HOUR;}
 w.messages.sort((a,b)=>a.createdAt-b.createdAt);
 w.noReplyReceipts=w.messages.filter(m=>m.author==='local'&&maybe(8)).map(m=>({message:m.id,agent:'claude',at:m.createdAt+1000,reason:'Invented reason'}));
 w.threadsDone=w.messages.filter(()=>maybe(12)).map(m=>({taskId:m.taskId,rootId:m.id,at:now-HOUR,author:'local'}));
 w.requiredFeatures=[...w.requiredFeatures,'agent-exchange-v1','reply-lifecycle-v1','thread-done-v1'].sort();
 const ids=new Set(w.tasks.filter(()=>random(3)).map(t=>t.id)),seen=new Map(w.tasks.filter(()=>maybe(3)).map(t=>[t.id,now-random(40)*HOUR]));
 return{w,focus:maybe(4)?{ids,first:new Set(open.slice(0,2).map(t=>t.id).filter(id=>ids.has(id)))}:null,unkept:new Set(open.filter(()=>maybe(12)).map(t=>t.id)),available:maybe(3)?30:0,quick:maybe(3)?15:0,
  conversation:{replies:[],marks:[],seen:{base:now-20*DAY,tasks:seen},working:new Set(open.filter(()=>maybe(12)).map(t=>t.id)),awaiting:new Set(open.filter(()=>maybe(15)).map(t=>t.id)),live:new Map(open.filter(()=>maybe(9)).map(t=>[t.id,now-60000])),passed:new Map()}};
}
