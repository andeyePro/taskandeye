import{taskLink}from'./task-link';
import{BASIC_DATE_KEYS}from'./basic-dates';
import{outlineStatusPolicy,type OutlineStatus,searchPolicy,messageSearchActor,DEFAULT_SEARCH,type SearchOptions}from'./search-policy';
import type { Workspace } from './model';
import { mergedInto, merges } from './merged-into';
import { messageText } from './conversation';
import {searchNeedle,occurrenceWindow,occurrenceExcerpt,replyActor,type SearchReply} from './search-occurrences';
export{taskLink};
type TaskRoute = { kind: 'none' } | { kind: 'invalid' } | { kind: 'task'; workspaceId: string; taskId: string; messageId?: string };
// The short link a person sees and shares: #t/<title words>-<first 8 of the task id>, then /<first 8 of the message id>.
// It names no workspace: it opens in the workspace on screen. The title is for the reader only; the id finds the task,
// so a renamed task's old links still open. An id that is not a UUID, or whose first 8 are not its own alone, keeps the
// long link. Another app that knows the whole id may write it in place of the 8 (Time&I); the links written here stay short. The address bar leaves the title out (named false) unless window titles name tasks: it reaches the
// browser's history. Share leaves it out always: a shared link carries the route only.
const SHORT_ID=/^[0-9a-f]{8}-/,ID='([0-9a-f]{8}(?:(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?)',SHORT_LINK=new RegExp(`^#t/(?:[^/]*-)?${ID}(?:/${ID})?$`);
export function shortTaskLink(w: Workspace, taskId: string, messageId?: string, named=true): string {
  const task=w.tasks.find(t=>t.id===taskId),head=taskId.slice(0,8),only=(ids:readonly string[],id:string)=>SHORT_ID.test(id)&&ids.filter(x=>x.startsWith(id.slice(0,8))).length===1;
  if(!task||!only(w.tasks.map(t=>t.id),taskId)||messageId!==undefined&&!only((w.messages??[]).filter(m=>m.taskId===taskId).map(m=>m.id),messageId))return taskLink(w.id,taskId,messageId);
  const words=!named?'':task.title.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').replace(/^(.{0,40})(?:-.*|$)|^(.{40}).*$/,'$1$2');
  return `#t/${words?words+'-':''}${head}${messageId===undefined?'':'/'+messageId.slice(0,8)}`;
}
function arrived(w:Workspace,m:NonNullable<Workspace['messages']>[number]):boolean{
  const byId=new Map((w.messages??[]).map(x=>[x.id,x])),seen=new Set<string>();
  for(let at:typeof m|undefined=m;at&&!seen.has(at.id);at=at.replyTo===null?undefined:byId.get(at.replyTo)){if(at.taskId!==m.taskId)return false;if(at.movedFrom)return true;seen.add(at.id);}
  return false;
}
// w resolves a short link; without it a short link is still a task link, to a task not yet known. A link to a message
// moved to another task since opens that task, and one to a task merged into another opens the other.
export function readTaskLink(hash: string, w?: Workspace): TaskRoute {
  const short=SHORT_LINK.exec(hash);
  if(short){
    const found=w?.tasks.filter(t=>t.id.startsWith(short[1]))??[],gone=w&&!found.length?merges(w).find(m=>m.record.id.startsWith(short[1])):undefined,taskId=found.length===1?found[0].id:gone?.into??short[1];
    const all=short[2]===undefined?[]:(w?.messages??[]).filter(m=>m.id.startsWith(short[2])),here=all.filter(m=>m.taskId===taskId),messages=here.length?here:all.filter(m=>arrived(w!,m));
    return {kind:'task',workspaceId:w?.id??'',taskId:here.length||messages.length!==1?taskId:messages[0].taskId,...(short[2]===undefined?{}:{messageId:messages.length===1?messages[0].id:short[2]})};
  }
  if (hash.startsWith('#t/')) return { kind:'invalid' };
  if (!hash.startsWith('#task=')) return { kind:'none' };
  try {
    const value: unknown = JSON.parse(decodeURIComponent(hash.slice(6)));
    if (!Array.isArray(value) || ![2,3].includes(value.length) || !value.every(x=>typeof x==='string' && x.length>0)) return {kind:'invalid'};
    const found=value.length===3&&w&&w.id===value[0]?w.messages?.find(m=>m.id===value[2]):undefined,moved=found&&arrived(w!,found)?found:undefined;
    return {kind:'task',workspaceId:value[0],taskId:moved?.taskId??(w&&w.id===value[0]?mergedInto(w,value[1]):value[1]),...(value.length===3 ? {messageId:value[2]} : {})};
  } catch {return {kind:'invalid'};}
}
export function unavailableRoute(route: TaskRoute, w: Workspace): string | null {
  if (route.kind==='invalid') return 'This task link is not valid. Your workspace has not changed.';
  if (route.kind==='none') return null;
  if (route.workspaceId!==w.id) return 'This task belongs to another workspace. Restore or sync that workspace on this device to open it.';
  if (!w.tasks.some(t=>t.id===route.taskId)) return 'This task is unavailable in the current workspace. Your saved data has not changed.';
  if (route.messageId && !w.messages?.some(m=>m.id===route.messageId && m.taskId===route.taskId)) return 'This message is unavailable in the linked task. Your saved data has not changed.';
  return null;
}
// reply: an agent connection's reply, which a task link cannot name (it is not in the workspace).
type MessageSearchHit = { id: string; excerpt: string; reply?: true };
// replies: the agent connection's replies, searched after the workspace's messages as the conversation shows them.
export function searchTasks(w: Workspace, query: string,options:SearchOptions=DEFAULT_SEARCH,status:OutlineStatus='all',replies:readonly SearchReply[]=[]): { matches: Set<string>; visible: Set<string>; messageHits: Map<string,MessageSearchHit> } {
  const allowed=searchPolicy(options),statusAllowed=outlineStatusPolicy(status);
  const byId=new Map(w.tasks.map(t=>[t.id,t])),eligible=new Set(w.tasks.filter(t=>statusAllowed(t.state)).map(t=>t.id));
  const needle=searchNeedle(query);
  const contains=(text:string)=>occurrenceWindow([{kind:'title',id:'',text}],query).count>0;
  const messageHits=new Map<string,MessageSearchHit>();
  if (!needle && status==='all') {const all=new Set(w.tasks.map(t=>t.id));return {matches:all,visible:all,messageHits};}
  const hit=(taskId:string,id:string,text:string,reply=false)=>{const match=occurrenceWindow([{kind:'message',id,text}],query).active;if(match){const excerpt=occurrenceExcerpt(match);messageHits.set(taskId,{id,excerpt:excerpt.before+excerpt.match+excerpt.after,...(reply?{reply:true as const}:{})});}};
  if(needle)for(const message of w.messages ?? []) {
    if(!eligible.has(message.taskId)||message.withdrawnAt!==undefined || messageHits.has(message.taskId)||!allowed('message',messageSearchActor(message))) continue;
    hit(message.taskId,message.id,messageText(message));
  }
  if(needle&&replies.length){
    const saved=new Set((w.messages??[]).map(m=>m.id));
    for(const reply of replies)if(eligible.has(reply.taskId)&&!messageHits.has(reply.taskId)&&!saved.has(reply.id)&&allowed('message',replyActor(reply)))hit(reply.taskId,reply.id,reply.text,true);
  }
  const children=new Map<string|null,typeof w.tasks>();
  for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
  const stack=(children.get(null)??[]).map(t=>({t,parentTitleMatch:false}));
  const matches=new Set<string>();
  while(stack.length){
    const {t,parentTitleMatch}=stack.pop()!;
    const titleMatch=!!needle&&allowed('title')&&(parentTitleMatch||eligible.has(t.id)&&contains(t.title));
    if(eligible.has(t.id)&&(!needle||allowed('metadata')&&[...(t.tags??[]),t.promisedTo??'',t.originSource??'',t.estimateDuration??'',...BASIC_DATE_KEYS.filter(k=>t[k]!==undefined).map(k=>new Date(t[k]!).toISOString())].some(value=>contains(value))||titleMatch||allowed('action')&&contains(t.action)||allowed('context')&&contains(t.context)||messageHits.has(t.id)))matches.add(t.id);
    for(const child of children.get(t.id)??[])stack.push({t:child,parentTitleMatch:titleMatch});
  }
  const visible=new Set<string>();
  for(const id of matches){let t=byId.get(id);while(t&&!visible.has(t.id)){visible.add(t.id);t=t.parent?byId.get(t.parent):undefined;}}
  return {matches,visible,messageHits};
}
// A search narrowed to one task and everything below it: only those tasks match, shown with their ancestors as context.
export function searchWithin<T extends {matches:Set<string>;visible:Set<string>}>(w: Workspace, found: T, rootId: string): T {
  const children=new Map<string|null,string[]>(),byId=new Map(w.tasks.map(t=>[t.id,t]));
  for(const t of w.tasks){const group=children.get(t.parent)??[];group.push(t.id);children.set(t.parent,group);}
  const inside=new Set<string>(),stack=[rootId];
  while(stack.length){const id=stack.pop()!;if(inside.has(id))continue;inside.add(id);stack.push(...children.get(id)??[]);}
  const matches=new Set([...found.matches].filter(id=>inside.has(id))),visible=new Set<string>();
  for(const id of matches){let t=byId.get(id);while(t&&!visible.has(t.id)){visible.add(t.id);t=t.parent?byId.get(t.parent):undefined;}}
  return {...found,matches,visible};
}
// How many matches a narrowed search (an In: scope, a filter, the Open view) leaves out: what the wider search found and this one did
// not. With something found here, only unfinished tasks count, since the Open view leaving out finished ones is what it is for.
export function hiddenMatches(w:Pick<Workspace,'tasks'>,here:ReadonlySet<string>,wider:ReadonlySet<string>):number{
 const left=[...wider].filter(id=>!here.has(id));if(!here.size)return left.length;
 const unfinished=new Set(w.tasks.filter(t=>t.state==='open'||t.state==='blocked').map(t=>t.id));
 return left.filter(id=>unfinished.has(id)).length;
}
// Presentation ancestry only. Never recurse through an arbitrarily deep outline.
export function taskPath(w:Workspace,taskId:string):Workspace['tasks'] {
  const byId=new Map(w.tasks.map(t=>[t.id,t])),seen=new Set<string>(),path:Workspace['tasks']=[];
  let task=byId.get(taskId);if(!task)return path;
  while(task){if(seen.has(task.id))throw new Error('The task outline contains a cycle.');seen.add(task.id);path.push(task);
    if(task.parent===null)break;const parent=byId.get(task.parent);if(!parent)throw new Error('A parent task is unavailable.');task=parent;
  }
  return path.reverse();
}
