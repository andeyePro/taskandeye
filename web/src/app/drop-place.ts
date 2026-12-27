import type{OutlineDestination}from'../outline-moves';
export type Shown={id:string;depth:number};
export function dropPlace(rows:readonly Shown[],gap:number,want:number):{to:OutlineDestination;depth:number}|null{
 const above=rows[gap-1],below=rows[gap];if(!above)return below?{to:{kind:'before',sibling:below.id},depth:below.depth}:null;
 const depth=Math.max(below?.depth??0,Math.min(above.depth+1,want));
 if(below?.depth===depth)return{to:{kind:'before',sibling:below.id},depth};
 if(depth>above.depth)return{to:{kind:'parent',parent:above.id},depth};
 return{to:{kind:'after',sibling:rows.slice(0,gap).reverse().find(r=>r.depth===depth)!.id},depth};
}
