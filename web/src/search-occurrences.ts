import{BASIC_DATE_KEYS}from'./basic-dates';
import{searchPolicy,messageSearchActor,DEFAULT_SEARCH,type SearchOptions}from'./search-policy';
import type {Workspace} from './model';
import {messageText} from './conversation';
export type SearchSource={kind:'title'|'action'|'context'|'message'|'tag'|'promisedTo'|'originSource'|'hardDeadline'|'softTarget'|'nextReviewAt'|'estimateDuration';id:string;text:string};
export type SearchOccurrence={source:SearchSource;start:number;end:number;highlight:boolean};
// Default Unicode caseless matching is deterministic across browser locales.
// Preserve dotless i: uppercasing it would incorrectly equate it with ASCII I.
export const searchFold=(text:string):string=>/^[\x00-\x7f]*$/.test(text)?text.toLowerCase():Array.from(text.normalize('NFD'),c=>c==='ı'?c:c==='ẞ'?'ss':c.toUpperCase().toLowerCase()).join('').normalize('NFC');
export const searchNeedle=(query:string):string=>searchFold(query.trim());
export type SearchReply={id:string;taskId:string;text:string;own:boolean};
export const replyActor=(r:SearchReply):number=>r.own?1:2;
export function occurrenceSources(w:Workspace,taskId:string,options:SearchOptions=DEFAULT_SEARCH,replies:readonly SearchReply[]=[]):SearchSource[] {
  const allowed=searchPolicy(options);
  const t=w.tasks.find(t=>t.id===taskId);if(!t)return [];
  const dateSources:SearchSource[]=BASIC_DATE_KEYS.filter(k=>t[k]!==undefined).map(kind=>({kind,id:taskId,text:new Date(t[kind]!).toISOString()}));
  const textSources:SearchSource[]=[...(t.estimateDuration===undefined?[]:[{kind:'estimateDuration' as const,id:taskId,text:t.estimateDuration}]),...dateSources,...(t.tags??[]).map((text,index)=>({kind:'tag' as const,id:taskId+':'+index,text})),...(['promisedTo','originSource']as const).filter(k=>t[k]!==undefined).map(kind=>({kind,id:taskId,text:t[kind]!})),...(['title','action','context']as const).map(kind=>({kind,id:taskId,text:t[kind]}))];
  const messages=(w.messages??[]).filter(m=>m.taskId===taskId),saved=new Set(messages.map(m=>m.id));
  return [...textSources.filter(s=>allowed(s.kind==='tag'||s.kind==='promisedTo'||s.kind==='originSource'||s.kind==='estimateDuration'||BASIC_DATE_KEYS.includes(s.kind as typeof BASIC_DATE_KEYS[number])?'metadata':s.kind as 'title'|'context'|'action')),
    ...messages.filter(m=>m.withdrawnAt===undefined&&allowed('message',messageSearchActor(m))).map(m=>({kind:'message' as const,id:m.id,text:messageText(m)})),
    ...replies.filter(r=>r.taskId===taskId&&!saved.has(r.id)&&allowed('message',replyActor(r))).map(r=>({kind:'message' as const,id:r.id,text:r.text}))];
}
export function sameSources(a:SearchSource[],b:SearchSource[]):boolean {
  return a.length===b.length&&a.every((s,i)=>s.kind===b[i].kind&&s.id===b[i].id&&s.text===b[i].text);
}
type FoldedSource={text:string;starts:number[];ends:number[]};
function foldedSource(text:string,canonical:boolean):FoldedSource {
  let folded='';const starts:number[]=[],ends:number[]=[];
  // Canonical ordering can move marks. Carry each scalar's original bounds
  // through that ordering instead of treating normalized offsets as source offsets.
  for(const group of text.matchAll(/[^\p{M}]\p{M}*|\p{M}+/gu)) {
    const units:{char:string;start:number;end:number}[]=[];let offset=group.index;
    for(const scalar of group[0]) {
      for(const char of searchFold(scalar).normalize('NFD'))units.push({char,start:offset,end:offset+scalar.length});
      offset+=scalar.length;
    }
    const raw=units.map(u=>u.char).join('');
    const ordered=canonical?raw.normalize('NFD'):raw;
    const queues=new Map<string,typeof units>();
    for(const unit of units){const queue=queues.get(unit.char);if(queue)queue.push(unit);else queues.set(unit.char,[unit]);}
    const positions=new Map<string,number>();
    for(const char of ordered) {
      const position=positions.get(char)??0,unit=queues.get(char)![position];positions.set(char,position+1);
      folded+=char;for(let i=0;i<char.length;i++){starts.push(unit.start);ends.push(unit.end);}
    }
  }
  return {text:folded,starts,ends};
}
function* matches(sources:SearchSource[],query:string):Generator<SearchOccurrence> {
  const trimmed=query.trim(),needle=searchNeedle(query).normalize('NFD');
  if(!needle||Array.from(needle).every(c=>/\p{Default_Ignorable_Code_Point}/u.test(c)&&!/\p{M}/u.test(c)))return;
  // Foundation matches leading combining marks in their literal source order.
  const canonical=!/^\p{M}/u.test(trimmed);
  const target=canonical?needle:Array.from(trimmed,c=>searchFold(c).normalize('NFD')).join('');
  for(const source of sources) {
    if(/^[\x00-\x7f]*$/.test(source.text)){
      const folded=source.text.toLowerCase();let from=0,at:number;
      while((at=folded.indexOf(target,from))>=0){from=at+target.length;yield {source,start:at,end:from,highlight:typeof Intl.Segmenter==='function'};}
      continue;
    }
    const folded=foldedSource(source.text,canonical);let from=0,at:number,consumed=0;
    while((at=folded.text.indexOf(target,from))>=0) {
      const limit=at+target.length;from=at+1;
      let start=Infinity,end=0;
      for(let i=at;i<limit;i++){start=Math.min(start,folded.starts[i]);end=Math.max(end,folded.ends[i]);}
      if(start<consumed||/^[\p{M}\p{Emoji_Modifier}]/u.test(source.text.slice(end))||searchFold(source.text.slice(start,end)).normalize('NFD')!==needle)continue;
      consumed=end;from=limit;
      yield {source,start,end,highlight:typeof Intl.Segmenter==='function'};
    }
  }
}
export function occurrenceMatches(sources:SearchSource[],query:string):SearchOccurrence[] {
  return Array.from(matches(sources,query));
}
// Keep the source's match ordinal across edits, as the native navigator does.
export function reconcileOccurrenceIndex(previous:SearchOccurrence[],updated:SearchOccurrence[],index:number):number {
  const active=previous[index];if(!active)return 0;
  const sameSource=(match:SearchOccurrence)=>match.source.kind===active.source.kind&&match.source.id===active.source.id;
  let ordinal=0;
  for(let i=0;i<index;i++)if(sameSource(previous[i]))ordinal++;
  for(let i=0;i<updated.length;i++)if(sameSource(updated[i])&&ordinal--===0)return i;
  return 0;
}
export function occurrenceWindow(sources:SearchSource[],query:string,index=0):{count:number;index:number;active:SearchOccurrence|null} {
  if(!Number.isSafeInteger(index)||index<0)index=0;
  let count=0,first:SearchOccurrence|null=null,active:SearchOccurrence|null=null;
  for(const match of matches(sources,query)){if(!first)first=match;if(count===index)active=match;count++;}
  if(!active){active=first;index=0;}
  return {count,index,active};
}
type Excerpt={before:string;match:string;after:string};
function excerpt(active:SearchOccurrence,boundaries:number[]):Excerpt {
  const {text,kind}=active.source;
  if(!active.highlight||typeof Intl.Segmenter!=='function')return {before:'',match:'',after:text};
  const before=kind==='message'?40:48,after=kind==='message'?64:72;
  const bound=(offset:number,after:boolean)=>{let low=0,high=boundaries.length;while(low<high){const middle=(low+high)>>>1;if(boundaries[middle]<offset||after&&boundaries[middle]===offset)low=middle+1;else high=middle;}return low;};
  const lower=Math.max(0,bound(active.start,true)-1),upper=bound(active.end,false);
  const a=boundaries[Math.max(0,lower-before)],b=boundaries[Math.min(boundaries.length-1,upper+after-(boundaries[upper]>active.end?1:0))];
  const context=(value:string)=>value.replace(/\r\n|\r|\n/g,' ');
  return {before:(a?'…':'')+context(text.slice(a,active.start)),match:text.slice(active.start,active.end),after:context(text.slice(active.end,b))+(b<text.length?'…':'')};
}

function excerptBoundaries(text:string):number[]{return typeof Intl.Segmenter==='function'?[...Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text),part=>part.index),text.length]:[];}
export function occurrenceExcerpt(active:SearchOccurrence):Excerpt{return excerpt(active,excerptBoundaries(active.source.text));}
export function occurrenceExcerpts(matches:SearchOccurrence[]):Excerpt[]{
  const sources=new Map<SearchSource,number[]>();
  return matches.map(match=>{let boundaries=sources.get(match.source);if(!boundaries){boundaries=excerptBoundaries(match.source.text);sources.set(match.source,boundaries);}return excerpt(match,boundaries);});
}
