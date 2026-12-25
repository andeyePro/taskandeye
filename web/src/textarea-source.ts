// A textarea renders CR/LF as LF. Keep matched source line endings in the draft.
export const textareaText=(raw:string):string=>raw.replace(/\r\n?/g,'\n');
export function textareaRawOffset(raw:string,offset:number):number{
 let at=0,visible=0;while(at<raw.length&&visible<offset){at+=raw[at]==='\r'&&raw[at+1]==='\n'?2:1;visible++;}return at;
}
export const textareaOffset=(raw:string,offset:number):number=>textareaText(raw.slice(0,offset)).length;
function newlineMatches(before:string,after:string):Map<number,number>{
 const trace:Map<number,number>[]=[],frontier=new Map([[1,0]]);
 for(let d=0;d<=Math.min(before.length+after.length,256);d++){
  trace.push(new Map(frontier));
  for(let k=-d;k<=d;k+=2){
   let x=k===-d||k!==d&&(frontier.get(k-1)??-1)<(frontier.get(k+1)??-1)?frontier.get(k+1)??0:(frontier.get(k-1)??0)+1,y=x-k;
   while(x<before.length&&y<after.length&&before[x]===after[y]){x++;y++;}
   frontier.set(k,x);
   if(x<before.length||y<after.length)continue;
   const matches=new Map<number,number>();x=before.length;y=after.length;
   for(let step=trace.length-1;step>=0;step--){
    const prior=trace[step],diagonal=x-y,previous=diagonal===-step||diagonal!==step&&(prior.get(diagonal-1)??-1)<(prior.get(diagonal+1)??-1)?diagonal+1:diagonal-1;
    const px=step===0?0:prior.get(previous)??0,py=step===0?0:px-previous;
    while(x>px&&y>py){x--;y--;if(before[x]==='\n')matches.set(y,x);}
    x=px;y=py;
   }
   return matches;
  }
 }
 // Large replacements use unchanged line anchors instead of an unbounded edit trace.
 const points:{to:number;from:number}[]=[],used=new Set<number>();
 const put=(to:number,from:number)=>{
  if(used.has(from))return;let lo=0,hi=points.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(points[mid].to<to)lo=mid+1;else hi=mid;}
  if(points[lo]?.to===to||lo>0&&points[lo-1].from>=from||lo<points.length&&points[lo].from<=from)return;
  points.splice(lo,0,{to,from});used.add(from);
 };
 let prefix=0,suffix=0;while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
 while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-suffix-1]===after[after.length-suffix-1])suffix++;
 for(let i=0;i<prefix;i++)if(before[i]==='\n')put(i,i);
 for(let i=0;i<suffix;i++)if(before[before.length-suffix+i]==='\n')put(after.length-suffix+i,before.length-suffix+i);
 // Every valid 8,000-scalar composing draft fits this UTF-16 bound.
 if(before.length<=16000&&after.length<=16000){
  const lines=(text:string)=>{let start=0;return text.split('\n').map(value=>{const row={key:value.normalize('NFC'),start,end:start+value.length};start=row.end+1;return row;});};
  const old=lines(before),next=lines(after),unique=(rows:typeof old)=>{const map=new Map<string,number>();rows.forEach((row,i)=>map.set(row.key,map.has(row.key)?-1:i));return map;};
  const left=unique(old),right=unique(next),candidates:{from:number;to:number;prior:number}[]=[],tails:number[]=[];
  next.forEach((row,to)=>{const from=left.get(row.key);if(from===undefined||from<0||right.get(row.key)!==to)return;let lo=0,hi=tails.length;while(lo<hi){const mid=(lo+hi)>>>1;if(candidates[tails[mid]].from<from)lo=mid+1;else hi=mid;}const index=candidates.length;candidates.push({from,to,prior:lo?tails[lo-1]:-1});tails[lo]=index;});
  const anchors:typeof candidates=[];for(let i=tails.at(-1)??-1;i>=0;i=candidates[i].prior)anchors.push(candidates[i]);anchors.reverse();
  for(const a of anchors)if(old[a.from].end<before.length&&next[a.to].end<after.length)put(next[a.to].end,old[a.from].end);
  for(const a of anchors)if(a.from&&a.to)put(next[a.to].start-1,old[a.from].start-1);
 }
 const matches=new Map<number,number>();let source=before.indexOf('\n'),target=after.indexOf('\n');
 for(const point of [...points,{to:after.length,from:before.length}]){
  while(source>=0&&source<point.from&&target>=0&&target<point.to){matches.set(target,source);source=before.indexOf('\n',source+1);target=after.indexOf('\n',target+1);}
  while(source>=0&&source<point.from)source=before.indexOf('\n',source+1);
  while(target>=0&&target<point.to)target=after.indexOf('\n',target+1);
  if(point.to<after.length){matches.set(point.to,point.from);source=before.indexOf('\n',point.from+1);target=after.indexOf('\n',point.to+1);}
 }
 return matches;
}
export function editTextareaSource(raw:string,value:string):string{
 // Preserve literal line endings when the browser exposes them in new input.
 if(value.includes('\r'))return value;
 const before=textareaText(raw),after=textareaText(value);if(before===after)return raw;if(!raw.includes('\r'))return after;
 const endings=new Map<number,string>();let visible=0;
 for(let i=0;i<raw.length;i++,visible++){
  if(raw[i]==='\r'){const paired=raw[i+1]==='\n';endings.set(visible,paired?'\r\n':'\r');if(paired)i++;}
  else if(raw[i]==='\n')endings.set(visible,'\n');
 }
 const matches=newlineMatches(before,after),chunks:string[]=[];let start=0;
 for(let at=after.indexOf('\n');at>=0;at=after.indexOf('\n',at+1)){const source=matches.get(at),text=after.slice(start,at),ending=source===undefined?'\n':endings.get(source)??'\n';if(!text&&ending==='\n'&&chunks.at(-1)==='\r')chunks[chunks.length-1]='\r\n';chunks.push(text,ending);start=at+1;}
 chunks.push(after.slice(start));return chunks.join('');
}
