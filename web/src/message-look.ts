import{checkLines}from'./message-checks';
import{blockTokens,nativeInlineRuns}from'./native-inline';
import{escapeHtml as esc}from'./plain-links';
// The message box's words as the finished message draws them (native-inline.ts messageBodyHtml, app/message-checks.ts checklistHtml),
// for the layer over the box (app/message-look.ts). Every character typed is there, in its place and at its own width, so the box's
// caret and selection fit it: bold is drawn thicker and not wider, a bullet or a tick box is drawn over the characters that make it,
// and Markdown's own marks (**, #, ```) are faint. What only another width could show (italics, code's own letters) is left upright.
const STRONG=1,CODE=2,STRIKE=4,LINK=8,MARK=16,BULLET=32,HIDDEN=64,BOX=128,TICKED=256,SOFT=512;
const CLASSES:readonly(readonly[number,string])[]=[[STRONG,'b'],[CODE,'c'],[STRIKE,'s'],[LINK,'a'],[MARK,'m'],[BULLET,'dot'],[HIDDEN,'gone'],[BOX,'box'],[TICKED,'on'],[SOFT,'soft']];
type Line={text:string;bits:number[];kind:string};
const MARKS=/[\\*_~`<>[\]!]/;
// Where the target of a link whose words have been read ends: past "](…)" and any brackets inside it.
function linkEnd(source:string,at:number):number{
 let depth=0;
 for(let i=at+1;i<source.length&&source[i]!=='\n';i++){
  if(source[i]==='\\'){i++;continue;}
  if(source[i]==='(')depth++;else if(source[i]===')'&&!--depth)return i+1;
 }
 return at+1;
}
// What each character of a run of words is. The renderer's runs are the source without its marks, so the two are read side by side;
// from where they no longer agree the rest is left plain, which changes no character.
function inlineBits(source:string):number[]{
 const bits=new Array<number>(source.length).fill(0);
 let at=0;
 const skip=(until:string|undefined,code:boolean):boolean=>{
  while(at<source.length&&source[at]!==until&&!(until===' '&&code&&source[at]==='\n')){
   const end=source.startsWith('](',at)?linkEnd(source,at):MARKS.test(source[at])||code&&source[at]===' '?at+1:at;
   if(end===at)return false;
   bits.fill(MARK,at,end);at=end;
  }
  return at<source.length;
 };
 for(const run of nativeInlineRuns(source,true)){
  const code=!!(run.intent&4),mine=(run.intent&2?STRONG:0)|(code?CODE:0)|(run.intent&32?STRIKE:0)|(run.link!==null?LINK:0);
  for(const c of run.text){
   if(!skip(c[0],code)){
    const entity=/^&#?\w+;/.exec(source.slice(at));
    if(!entity)return bits;
    bits.fill(mine,at,at+entity[0].length);at+=entity[0].length;continue;
   }
   bits.fill(mine,at,at+c.length);at+=c.length;
  }
 }
 skip(undefined,false);
 return bits;
}
// The place in a line of source that the end of its drawn words is, the marks not drawn stepped over (app/notes-view.ts).
export function columnOf(line:string,drawn:string):number{
 const bits=inlineBits(line);let at=/^\s*(?:>\s?)*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)?(?:\[[ xX]?\]\s+)?/.exec(line)![0].length;
 for(const c of drawn){let i=at;while(i<line.length&&(bits[i]!&MARK||line[i]!==c[0]))i++;if(i<line.length)at=i+c.length;}
 return Math.min(at,line.length);
}
const plainLine=(text:string):Line=>({text,bits:new Array<number>(text.length).fill(0),kind:''});
function put(lines:Line[],first:number,content:string,also:number):void{
 const bits=inlineBits(content);let from=0;
 content.split('\n').forEach((words,i)=>{
  const line=lines[first+i],at=line?.text.indexOf(words)??-1;
  if(words&&at>=0)for(let k=0;k<words.length;k++)line!.bits[at+k]=bits[from+k]!|also;
  from+=words.length+1;
 });
}
function paint(texts:string[]):Line[]{
 const lines=texts.map(plainLine),source=texts.join('\n'),tokens=blockTokens(source);
 if(!tokens){put(lines,0,source,0);return lines;}
 const all=(line:Line,bit:number)=>line.bits.fill(bit);
 let heading=false,table=false;
 for(const token of tokens){
  const [from,to]=token.map??[0,0];
  if(token.type==='heading_open'){heading=true;all(lines[from]!,MARK);}
  else if(token.type==='heading_close')heading=false;
  else if(token.type==='table_open'){
   table=true;
   lines.slice(from,to).forEach((line,i)=>{
    line.bits=i===1?line.bits.fill(MARK):inlineBits(line.text).map((bit,k)=>line.text[k]==='|'?MARK:i?bit:bit|STRONG);
   });
  }else if(token.type==='table_close')table=false;
  else if(token.type==='fence')for(let i=from;i<to;i++){
   const line=lines[i]!,edge=i===from||i===to-1&&/^\s*(`{3,}|~{3,})\s*$/.test(line.text);
   line.kind=['code',i===from&&'first',i===to-1&&'last'].filter(Boolean).join(' ');
   if(edge)all(line,MARK);
  }else if(token.type==='blockquote_open')for(const line of lines.slice(from,to))line.bits.fill(MARK,0,/^(?:\s*>)*/.exec(line.text)![0].length);
  else if(token.type==='list_item_open'){
   const line=lines[from]!,bullet=/^[\s\d.)*+-]*?([*+-])(?=\s|$)/.exec(line.text);
   if(bullet&&/[*+-]/.test(token.markup))line.bits[bullet[0].length-1]=BULLET;
  }else if(token.type==='inline'&&!table&&token.map)put(lines,from,token.content,heading?STRONG:0);
 }
 return lines;
}
// The lines of a message, as the app cuts one with tick boxes into the lines between them.
function look(text:string):Line[]{
 const rows=text.split('\n'),items=new Map(checkLines(text).map(item=>[item.line,item])),out:Line[]=[];
 let between:string[]=[];
 const flush=()=>{if(between.length)out.push(...paint(between));between=[];};
 rows.forEach((row,i)=>{
  const item=items.get(i);
  if(!item){between.push(row);return;}
  flush();
  const line=plainLine(row),open=row.indexOf('['),close=row.indexOf(']')+1;
  line.bits.fill(HIDDEN,0,open);line.bits.fill(BOX|(item.initial?TICKED:0),open,close);
  put([line],0,item.text,item.initial?SOFT:0);
  out.push(line);
 });
 flush();return out;
}
export function messageLookHtml(text:string):string{
 return look(text).map(({text,bits,kind})=>{
  let html='';
  for(let from=0,to=0;from<text.length;from=to){
   while(to<text.length&&bits[to]===bits[from])to++;
   const names=CLASSES.filter(([bit])=>bits[from]!&bit).map(([,name])=>name).join(' '),words=esc(text.slice(from,to));
   html+=names?`<span class="${names}">${words}</span>`:words;
  }
  return `<span class="line${kind&&' '+kind}">${html||'<br>'}</span>`;
 }).join('');
}
