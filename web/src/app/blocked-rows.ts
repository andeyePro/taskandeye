import{blockedTasks,type BlockedBy,type Blocker}from'../blocked';
import{agentOf,taskAssignee}from'../agent-exchange';
import type{Task,Workspace}from'../model';
import{activePlace,placeNeedText,placeNeeds}from'../places';
import{escapeHtml as esc}from'../plain-links';
import{delegatedTasks,deviceNeeds,hereNames,needText,shortWhen,type NextWait}from'../priority-navigation';
import{agentName}from'./agent-connections';
import{nextConversation}from'./browser-agent-connection';
import{NEED_GLYPHS}from'./need-glyphs';
import{openWaits}from'./outline-people';
import{local}from'./state';
import{sharedNow}from'../share-work';
// The blocked tasks and why (../blocked.ts), as every list, the tree and the Blocked view show them: one reading for each drawing of the
// page, kept for the rows a search draws again within the minute.
let last:{w:Workspace;minute:number;value:Map<string,BlockedBy>;waits:ReadonlyMap<string,NextWait>}|null=null;
export function blockedNow(fresh=true):Map<string,BlockedBy>{
 const w=local.workspace,now=sharedNow(),minute=Math.floor(now/60000);if(!fresh&&last?.w===w&&last.minute===minute)return last.value;
 const conversation=nextConversation(),waits=openWaits(),{holds,free}=delegatedTasks(w,conversation,now);
 const value=blockedTasks(w,waits,{holds,free,...conversation.working?{working:conversation.working}:{},here:hereNames(),place:activePlace(w)},now);last={w,minute,value,waits};return value;
}
// Next's waits, with no limit of time, that those were read from.
export const waitsNow=():ReadonlyMap<string,NextWait>=>{blockedNow(false);return last!.waits;};
const titled=(t:Task):string=>t.title.trim().split('\n')[0]||'Untitled task';
const who=(t:Task):string=>{const persona=agentOf(taskAssignee(t));return persona?agentName(persona,t.id,false):'';};
export const blockerGlyph=(b:Blocker):string=>NEED_GLYPHS[b.kind==='marked'?'blocked':b.kind==='held'?'aside':b.kind==='deny'||b.kind==='review'?'message':b.kind];
// One reason as a sentence of its own.
export function blockerWords(w:Workspace,t:Task,b:Blocker,now=Date.now()):string{
 switch(b.kind){
  case 'needs':return b.tasks.length===1?`Blocked by task: ${titled(b.tasks[0]!)}`:`Blocked by ${b.tasks.length} tasks`;
  case 'marked':return 'Marked Blocked';
  case 'message':return !b.hold?'Waiting for a reply':b.hold.given?`Given to ${b.hold.agent}, who has not answered yet`:b.hold.note?`Your note: ${b.hold.text}`:`Waiting for ${b.hold.agent??'someone'}’s answer`;
  case 'deny':return 'Your Deny is the last word';
  case 'review':return 'An agent has finished: close it or keep it';
  case 'place':return `Needs ${placeNeedText(w,placeNeeds(w)(t))}`;
  case 'device':return `Needs ${needText(deviceNeeds(w)(t),w)}`;
  case 'held':return `Starts ${shortWhen(b.until,now)}${b.from===t?'':`, with “${titled(b.from)}”`}`;
  case 'agent':return t.assignedActorId!=null?'With someone else':`${who(t)||'An agent'} is working on it`;
 }
}
const CHANGE:Record<Blocker['kind'],string>={needs:'See what blocks it',marked:'Unblock',message:'See the message',deny:'See the message',review:'Close or keep',place:'Change place',device:'Change device',held:'Change start',agent:'Change who has it'};
export const blockerChange=(b:Blocker):string=>b.kind==='message'&&b.hold?.given?'Open the task':CHANGE[b.kind];
// Before a blocked row's title: the picture of the first thing that blocks it, a button that opens where it is changed, with the others.
export function blockerButton(w:Workspace,t:Task,why:BlockedBy):string{
 const words=blockerWords(w,t,why[0]),name=`${words.startsWith('Blocked by ')?words:`Blocked: ${words[0]!.toLowerCase()}${words.slice(1)}`}. ${blockerChange(why[0])}${why.length>1?`. ${why.length-1} more reason${why.length>2?'s':''}`:''}`;
 return `<button type="button" class="row-blocker" data-row-blocker="${esc(t.id)}" aria-haspopup="dialog" aria-label="${esc(name)}" title="${esc(why.length>1?['Blocked',...why.map(b=>blockerWords(w,t,b))].join('\n'):name)}">${blockerGlyph(why[0])}</button>`;
}
