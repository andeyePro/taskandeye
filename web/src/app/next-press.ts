import{NextPress,type Source}from'../fresh-next';
let source=():Source|null=>null;
export function provideNextSource(f:typeof source):void{source=f;}
const presses=new NextPress(()=>source());
export const pressNext:NextPress['press']=p=>presses.press(p);
// Whether the person has pressed, typed or clicked anything since: a task they have begun on is not taken away.
export function touches():()=>boolean{
 let touched=false;const events=['pointerdown','keydown','input'] as const,heard=()=>{touched=true;for(const e of events)document.removeEventListener(e,heard,true);};
 for(const e of events)document.addEventListener(e,heard,true);
 return()=>{const was=touched;heard();return was;};
}
