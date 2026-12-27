// The trail on one line (app/outline.ts fitBreadcrumb): some of every name rather than all of a long one. The longest are cut first, all to
// the same width, so a short name stays whole; where even the least of each has no room, levels in the middle are left out, never the
// first (the top-level task) nor the last. Widths in pixels: each name's own, and what stands beside it (its importance, its ›).
export const LEAST_NAME=40;
// The widest any one name can be for them all to fit the room.
export function capFor(names:readonly number[],room:number):number{
 const rest=[...names].sort((a,b)=>a-b);let left=room;
 for(let i=0;i<rest.length;i++){const share=left/(rest.length-i);if(rest[i]!>share)return Math.max(0,share);left-=rest[i]!;}
 return Infinity;
}
// hidden: how many levels after the first are left out. folded: the width of the "…(n)" that stands for them.
export function fitNames(names:readonly number[],beside:readonly number[],room:number,folded:number):{cap:number;hidden:number}{
 const sum=(list:readonly number[])=>list.reduce((a,b)=>a+b,0);
 for(let hidden=0;;hidden++){
  const kept=(list:readonly number[])=>[...list.slice(0,1),...list.slice(1+hidden)],cap=capFor(kept(names),room-sum(kept(beside))-(hidden?folded:0));
  if(cap>=LEAST_NAME||hidden>=names.length-2)return{cap,hidden:Math.max(0,hidden)};
 }
}
