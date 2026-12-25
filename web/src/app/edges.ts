export type End='before'|'after';
// begin: a drag starts. shut: the panels as they would be with one closed, or back as they were (null). close: it is closed, at the width it
// had before the drag. ends: the panels that can close from here. across: the two are one above the other,
// so it goes up and down, and only closes.
export type Edge={across?:boolean;movable:()=>boolean;now:()=>number;min:number;max:()=>number;set:(width:number)=>void;keep:()=>void;reset:()=>void;ends:readonly End[];begin:()=>void;shut:(end:End|null)=>void;close:(end:End)=>void};
const TAP=400,STEP=10,PAST=24;
let drag:{id:number;x:number;width:number;max:number;moved:boolean;past:End|null;target:HTMLElement}|null=null,tap:{at:number;id:string}|null=null;
export function dropEdge(target?:HTMLElement):void{
 const d=drag;if(!d||target&&d.target!==target)return;
 drag=null;delete d.target.dataset.held;if(d.target.hasPointerCapture(d.id))d.target.releasePointerCapture(d.id);
}
export function bindEdge(target:HTMLElement,edge:Edge):void{
 target.onpointerdown=e=>{
  if(!edge.movable()||e.button!==0)return;
  drag={id:e.pointerId,x:edge.across?e.clientY:e.clientX,width:edge.now(),max:edge.max(),moved:false,past:null,target};target.dataset.held='';edge.begin();target.setPointerCapture(e.pointerId);e.preventDefault();
 };
 target.onpointermove=e=>{
  const d=drag;if(d?.id!==e.pointerId)return;
  const by=(edge.across?e.clientY:e.clientX)-d.x;if(!d.moved&&Math.abs(by)<3)return;
  d.moved=true;const to=d.width+by,end=to<edge.min-PAST?'before':to>d.max+PAST?'after':null,past=end&&edge.ends.includes(end)?end:null;
  if(past!==d.past){d.past=past;edge.shut(past);}
  if(!past)edge.set(to);
 };
 target.onpointerup=e=>{
  const d=drag;if(d?.id!==e.pointerId)return;
  dropEdge();
  if(d.past){tap=null;edge.close(d.past);return;}
  if(d.moved){tap=null;edge.keep();return;}
  if(tap?.id===target.id&&e.timeStamp-tap.at<TAP){tap=null;edge.reset();}else tap={at:e.timeStamp,id:target.id};
 };
 // Taken away in the middle, it stays where it was dragged to.
 target.onpointercancel=target.onlostpointercapture=()=>{const d=drag;drag=null;delete target.dataset.held;if(d?.past)edge.shut(null);else if(d?.moved)edge.keep();};
 target.onkeydown=e=>{
  if(!edge.movable()||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='Escape'){e.preventDefault();edge.reset();return;}
  const [less,more]=edge.across?['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight'],end:End|null=e.key==='Enter'?e.shiftKey?'after':'before':e.key===less&&edge.now()<=edge.min?'before':e.key===more&&edge.now()>=edge.max()?'after':null;
  if(end&&edge.ends.includes(end)){e.preventDefault();if(e.repeat)return;edge.begin();edge.close(end);return;}
  if(edge.across)return;
  const to=e.key===less?edge.now()-STEP:e.key===more?edge.now()+STEP:e.key==='Home'?edge.min:e.key==='End'?edge.max():undefined;
  if(to===undefined)return;
  e.preventDefault();edge.set(to);edge.keep();
 };
}
