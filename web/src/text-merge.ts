export type Joined={text:string;both:boolean;at:(offset:number)=>number};
// Past this many comparisons the middle that differs is taken as changed throughout, which still keeps every line.
const MOST=4_000_000;
// For each line of `a`, the line of `b` it is, or -1: the longest run of lines in order.
function match(a:string[],b:string[]):Int32Array{
 const to=new Int32Array(a.length).fill(-1);let start=0,ea=a.length,eb=b.length;
 while(start<ea&&start<eb&&a[start]===b[start]){to[start]=start;start++;}
 while(ea>start&&eb>start&&a[ea-1]===b[eb-1])to[--ea]=--eb;
 const n=ea-start,m=eb-start;if(!n||!m||n*m>MOST)return to;
 const w=m+1,most=new Uint32Array((n+1)*w);
 for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)most[i*w+j]=a[start+i]===b[start+j]?most[(i+1)*w+j+1]!+1:Math.max(most[(i+1)*w+j]!,most[i*w+j+1]!);
 for(let i=0,j=0;i<n&&j<m;)if(a[start+i]===b[start+j])to[start+i++]=start+j++;else if(most[(i+1)*w+j]!>=most[i*w+j+1]!)i++;else j++;
 return to;
}
const same=(a:string[],b:string[]):boolean=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export function joinText(base:string,mine:string,theirs:string):Joined{
 const b=base.split('\n'),m=mine.split('\n'),t=theirs.split('\n'),inMine=match(b,m),inTheirs=match(b,t),out:string[]=[],line:number[]=[];
 let both=false,pb=0,pm=0,pt=0;
 for(let i=0;i<=b.length;i++){
  if(i<b.length&&(inMine[i]!<0||inTheirs[i]!<0))continue;
  const em=i<b.length?inMine[i]!:m.length,et=i<b.length?inTheirs[i]!:t.length,was=b.slice(pb,i),ours=m.slice(pm,em),other=t.slice(pt,et);
  if(same(ours,was)&&!same(other,was)){ours.forEach((_,k)=>line.push(out.length+Math.min(k,Math.max(0,other.length-1))));out.push(...other);}
  else{
   ours.forEach((_,k)=>line.push(out.length+k));out.push(...ours);
   if(!same(other,was)&&!same(other,ours)){
    both||=was.some(x=>x.trim());
    other.forEach((x,k)=>{if(!x.trim()||was.includes(x)||ours.some(o=>o.startsWith(x)))return;if(k&&!other[k-1]!.trim()&&out.at(-1)?.trim())out.push('');out.push(x);});
   }
  }
  if(i<b.length){line.push(out.length);out.push(b[i]!);}
  pb=i+1;pm=em+1;pt=et+1;
 }
 const start=(rows:string[],n:number)=>rows.slice(0,n).reduce((sum,x)=>sum+x.length+1,0);
 return{text:out.join('\n'),both,at:offset=>{const row=mine.slice(0,offset).split('\n').length-1,to=line[row]??out.length-1;return start(out,to)+Math.min(offset-start(m,row),out[to]?.length??0);}};
}
// Where no copy both began from is known: every line either holds, those alike once.
export function joinAll(mine:string,theirs:string):Joined{const a=mine.split('\n'),to=match(a,theirs.split('\n'));return joinText(a.filter((_,i)=>to[i]!>=0).join('\n'),mine,theirs);}
