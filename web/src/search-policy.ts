import{linkKernel}from'./native-links';import type{Message}from'./model';
export const SEARCH_SCOPES=['all','titles','notes','conversations','action','metadata']as const;
const SEARCH_AUTHORS=['any','human','agent']as const;
export type SearchScope=typeof SEARCH_SCOPES[number];export type SearchAuthor=typeof SEARCH_AUTHORS[number];
export type SearchOptions={scope:SearchScope;author:SearchAuthor};
export const DEFAULT_SEARCH:Readonly<SearchOptions>=Object.freeze({scope:'all',author:'any'});
type SearchKind='title'|'context'|'message'|'action'|'metadata';
export function messageSearchActor(m:Message):number{return m.author==='local'?1:m.author==='fixture-agent'?2:m.author==='imported'&&m.sourceAttribution?.actor==='local'?3:m.author==='imported'&&m.sourceAttribution?.actor==='astra'?4:0;}
export function searchPolicy(options:SearchOptions=DEFAULT_SEARCH):(kind:SearchKind,actor?:number)=>boolean{
 const s=SEARCH_SCOPES.indexOf(options?.scope),a=SEARCH_AUTHORS.indexOf(options?.author),core=linkKernel();
 if(s<0||a<0||Object.keys(options).some(k=>k!=='scope'&&k!=='author'))throw new Error('Unsupported search filter. Saved work is unchanged.');
 return(kind,actor=0)=>{const k=['title','context','message','action','metadata'].indexOf(kind),result=core.search_source_allowed(s,k,a,actor)>>>0;if(result>1)throw new Error('Unsupported search source. Saved work is unchanged.');return result===1;};
}

const OUTLINE_STATUSES=['all','not-completed','completed']as const;
export type OutlineStatus=typeof OUTLINE_STATUSES[number];
export function outlineStatusPolicy(filter:OutlineStatus='all'):(state:string)=>boolean{
 const f=OUTLINE_STATUSES.indexOf(filter),core=linkKernel();
 if(f<0)throw new Error('Unsupported outline status filter. Saved work is unchanged.');
 return state=>{const s=['open','done','blocked','dropped'].indexOf(state);if(s<0)throw new Error('Unsupported task state. Saved work is unchanged.');const result=core.outline_status_allowed(f,s)>>>0;if(result>1)throw new Error('Unsupported outline status. Saved work is unchanged.');return result===1;};
}
