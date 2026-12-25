import{type Length,measure}from'./message-length';
// Measuring reads the whole text (twice for a long one), and a conversation draws again at every keystroke, search match and
// sync, so a measure is kept by message id and revision until either changes. A text of another length, start or end under
// the same id and revision, as a quoted body is, is measured again.
type Entry={revision:string|undefined;chars:number;head:string;tail:string;length:Length};
const kept=new Map<string,Entry>(),KEPT=500;
export function measureCached(id:string,text:string,revision?:string,measureText:(text:string)=>Length=measure):Length{
 const hit=kept.get(id);
 if(hit&&(revision===undefined||hit.revision===undefined||hit.revision===revision)&&hit.chars===text.length&&hit.head===text.slice(0,64)&&hit.tail===text.slice(-64))return hit.length;
 const length=measureText(text);
 kept.delete(id);kept.set(id,{revision,chars:text.length,head:text.slice(0,64),tail:text.slice(-64),length});
 if(kept.size>KEPT)kept.delete(kept.keys().next().value!);
 return length;
}
