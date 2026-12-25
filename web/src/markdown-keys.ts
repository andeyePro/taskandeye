// What a key does to the Markdown in a note or a message box (app/markdown-field.ts): each gives the one stretch of text to replace, so
// nothing else in the field is touched, and the browser's own undo takes it back.
export type Edit={from:number;to:number;text:string;start:number;end:number};
// Bold and italic: the marks go round the words chosen, or come off; with none chosen the caret goes between them.
export function toggleMark(value:string,start:number,end:number,mark:'**'|'*'):Edit{
 while(start<end&&/\s/.test(value[start]!))start++;while(end>start&&/\s/.test(value[end-1]!))end--;
 const n=mark.length,stars=(at:number,step:1|-1)=>{let k=0;while(value[at+k*step]==='*')k++;return k;},has=(count:number)=>n===2?count>=2:count%2===1;
 const words=value.slice(start,end);
 if(start<end&&has(stars(start-1,-1))&&has(stars(end,1)))return{from:start-n,to:end+n,text:words,start:start-n,end:end-n};
 if(words.length>2*n&&has(stars(start,1))&&has(stars(end-1,-1)))return{from:start,to:end,text:words.slice(n,-n),start,end:end-2*n};
 return{from:start,to:end,text:mark+words+mark,start:start+n,end:end+n};
}
// A link: the words chosen become its words, or an address chosen becomes where it goes; the caret goes where the rest is typed.
export function makeLink(value:string,start:number,end:number):Edit{
 const words=value.slice(start,end),address=/^(?:https?:\/\/|taskandeye:\/\/|mailto:|#t\/)\S+$/.test(words),text=address?`[](${words})`:`[${words}]()`,at=start+(address||!words?1:text.length-1);
 return{from:start,to:end,text,start:at,end:at};
}
const MARKER=/^(\s*)(?:[-*+]|\d{1,9}[.)])\s+/;
// Bullets or numbers on every line the choice touches, or off again when they all have that mark.
export function toggleList(value:string,start:number,end:number,numbered:boolean):Edit{
 const from=value.lastIndexOf('\n',start-1)+1,after=value.indexOf('\n',Math.max(start,end-(end>start&&value[end-1]==='\n'?1:0))),to=after<0?value.length:after,rows=value.slice(from,to).split('\n');
 const mine=numbered?/^\s*\d{1,9}[.)]\s/:/^\s*[-*+]\s/,typed=rows.filter(r=>r.trim()),off=typed.length>0&&typed.every(r=>mine.test(r));let n=0;
 const text=rows.map(row=>!row.trim()&&rows.length>1?row:off?row.replace(MARKER,'$1'):row.replace(MARKER,'$1').replace(/^\s*/,indent=>`${indent}${numbered?`${++n}.`:'-'} `)).join('\n');
 return start===end?{from,to,text,start:from+text.length-(to-end),end:from+text.length-(to-end)}:{from,to,text,start:from,end:from+text.length};
}
const ITEM=/^(\s*)([-*+]|\d{1,9}[.)])?(\s*)(\[[ xX]?\])?(\s+|$)/;
// Return was just pressed at `at`: a list goes on with its next mark, and an item left empty ends it. Null where the line is no item, or
// is inside a box of text.
export function continueList(value:string,at:number):Edit|null{
 if(value[at-1]!=='\n')return null;
 const from=value.lastIndexOf('\n',at-2)+1,line=value.slice(from,at-1),m=ITEM.exec(line);
 if(!m||!m[2]&&!m[4]||m[2]&&!m[3]&&(m[4]||!m[5]))return null;
 if((value.slice(0,from).match(/^\s*(?:```|~~~)/gm)?.length??0)%2)return null;
 if(!line.slice(m[0].length).trim())return{from,to:at,text:'',start:from,end:from};
 const mark=m[2]&&/\d/.test(m[2])?Number.parseInt(m[2],10)+1+m[2].slice(-1):m[2]??'',box=m[4]?(m[4]==='[]'?'[]':'[ ]'):'';
 const text=m[1]!+[mark,box].filter(Boolean).join(m[2]?m[3]||' ':' ')+' ';
 return{from:at,to:at,text,start:at+text.length,end:at+text.length};
}
