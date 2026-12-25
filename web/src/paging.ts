// Rendering windows only. Never truncate the underlying workspace or operations.
export const PAGE_SIZE=100;
export type Page<T>={items:T[];page:number;pages:number;start:number;end:number;total:number};
export function pageSlice<T>(items:readonly T[],requested:number,size=PAGE_SIZE):Page<T> {
  if(!Number.isSafeInteger(size)||size<1)throw new Error('Invalid page size.');
  const pages=Math.max(1,Math.ceil(items.length/size)),page=Math.min(pages-1,Number.isSafeInteger(requested)?Math.max(0,requested):0),start=page*size;
  return {items:items.slice(start,start+size),page,pages,start,end:Math.min(items.length,start+size),total:items.length};
}
export class TaskPage {
  page=0;private scope='';private anchor:string|null=null;private position=-1;
  show<T extends {id:string}>(items:readonly T[],scope:string,anchor:string|null):Page<T> {
    const position=anchor===null?-1:items.findIndex(item=>item.id===anchor);
    if(scope!==this.scope||anchor!==this.anchor||position!==this.position)this.page=position<0?0:Math.floor(position/PAGE_SIZE);
    this.scope=scope;this.anchor=anchor;this.position=position;
    const result=pageSlice(items,this.page);this.page=result.page;return result;
  }
  reveal<T extends{id:string}>(items:readonly T[],id:string):void {const index=items.findIndex(item=>item.id===id);if(index>=0)this.page=Math.floor(index/PAGE_SIZE);}
}
