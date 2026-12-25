export type ThreadItem={id:string;taskId:string;replyTo:string|null;createdAt:number};
export type ThreadMark={taskId:string;rootId:string;at:number};
export function threadRoots(items:readonly ThreadItem[]):Map<string,string>{
 const byId=new Map(items.map(i=>[i.id,i])),roots=new Map<string,string>();
 for(const item of items){
  let at=item;const seen=new Set([at.id]);
  while(at.replyTo!==null&&byId.get(at.replyTo)?.taskId===at.taskId&&!seen.has(at.replyTo)){at=byId.get(at.replyTo)!;seen.add(at.id);}
  roots.set(item.id,at.id);
 }
 return roots;
}
// The marks of the threads that are done now, one per root, each at its latest mark.
export function doneThreads(items:readonly ThreadItem[],marks:readonly ThreadMark[]):ThreadMark[]{
 const roots=threadRoots(items),latest=new Map<string,number>(),marked=new Map<string,ThreadMark>();
 for(const item of items){const root=roots.get(item.id)!;if(root!==item.id)latest.set(root,Math.max(latest.get(root)??-Infinity,item.createdAt));}
 for(const m of marks)if(roots.get(m.rootId)===m.rootId&&!(m.at<(marked.get(m.rootId)?.at??-Infinity)))marked.set(m.rootId,m);
 return [...marked.values()].filter(m=>!((latest.get(m.rootId)??-Infinity)>m.at));
}
// Choosing messages for Archive or Restore (beta). A unit is what one press chooses: a message, or every message of a done
// conversation shown as its one line. It counts as chosen once all of it is.
const chosen=(picked:ReadonlySet<string>,unit:readonly string[])=>unit.length>0&&unit.every(id=>picked.has(id));
// Cmd-click (Ctrl-click off Apple platforms), or a tap while choosing on a touch screen: the unit comes in, or goes out.
export function toggleUnit(picked:ReadonlySet<string>,unit:readonly string[]):Set<string>{
 const next=new Set(picked),on=!chosen(picked,unit);
 for(const id of unit)if(on)next.add(id);else next.delete(id);
 return next;
}
// Shift-click: every unit from the anchor to the one pressed, in the order shown, either way round. All come in, unless the
// one pressed was already chosen, when all go out.
export function toggleRange(picked:ReadonlySet<string>,units:readonly (readonly string[])[],from:number,to:number):Set<string>{
 const next=new Set(picked),on=!chosen(picked,units[to]??[]);
 for(const unit of units.slice(Math.min(from,to),Math.max(from,to)+1))for(const id of unit)if(on)next.add(id);else next.delete(id);
 return next;
}
