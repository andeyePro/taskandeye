import type {Task} from './model';

export type OutlineRow={id:string;t:Task;depth:number;hasChildren:boolean;expanded:boolean;unfinished:boolean};
export type FoldState={open:string[];shut:string[]};
export class OutlineView {
  private expanded=new Set<string>();
  private collapsed=new Set<string>();
  toggle(id:string,open:boolean):void {
    if(open){this.expanded.add(id);this.collapsed.delete(id);}
    else{this.expanded.delete(id);this.collapsed.add(id);}
  }
  // What a person folded: the tasks left open and the tasks shut, as ids, for a device to keep (app/outline.ts keepFold).
  snapshot():FoldState {return{open:[...this.expanded].filter(id=>!this.collapsed.has(id)),shut:[...this.collapsed]};}
  restore(saved:unknown,tasks:readonly Task[]):void {
    const known=new Set(tasks.map(t=>t.id)),ids=(v:unknown)=>Array.isArray(v)?v.filter((id):id is string=>typeof id==='string'&&known.has(id)):[];
    const {open,shut}=(saved&&typeof saved==='object'?saved:{})as Partial<Record<keyof FoldState,unknown>>;
    this.expanded=new Set(ids(open));this.collapsed=new Set(ids(shut));
  }
  isOpen(id:string):boolean {return this.expanded.has(id)&&!this.collapsed.has(id);}
  all(tasks:readonly Task[],open:boolean):void {
    this.expanded=open?new Set(tasks.map(t=>t.id)):new Set();
    this.collapsed=open?new Set():new Set(tasks.map(t=>t.id));
  }
  reveal(tasks:readonly Task[],id:string):void {
    const byId=new Map(tasks.map(t=>[t.id,t]));
    for(let parent=byId.get(id)?.parent;parent;parent=byId.get(parent)?.parent)this.toggle(parent,true);
  }
  project(tasks:readonly Task[],included:ReadonlySet<string>,forceReveal:boolean):OutlineRow[] {
    const children=new Map<string|null,Task[]>();
    for(const t of tasks){const group=children.get(t.parent)??[];group.push(t);children.set(t.parent,group);}
    const ordered:Task[]=[],stack=[...(children.get(null)??[])].reverse();
    while(stack.length){const t=stack.pop()!;ordered.push(t);for(const child of [...(children.get(t.id)??[])].reverse())stack.push(child);}
    const unfinished=new Set<string>(),includedChildren=new Set<string>();
    for(let i=ordered.length-1;i>=0;i--){const t=ordered[i];if(t.parent!==null){if(t.state!=='done'||unfinished.has(t.id))unfinished.add(t.parent);if(included.has(t.id))includedChildren.add(t.parent);}}
    const rows:OutlineRow[]=[],visible=[...(children.get(null)??[])].reverse().map(t=>({t,depth:0}));
    while(visible.length){
      const {t,depth}=visible.pop()!;if(!included.has(t.id))continue;
      const expanded=!this.collapsed.has(t.id)&&(forceReveal||this.expanded.has(t.id));
      rows.push({id:t.id,t,depth,hasChildren:includedChildren.has(t.id),expanded,unfinished:unfinished.has(t.id)});
      if(expanded)for(const child of [...(children.get(t.id)??[])].reverse())visible.push({t:child,depth:depth+1});
    }
    return rows;
  }
}
