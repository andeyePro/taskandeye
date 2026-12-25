type SqlValue=null|number|string|Uint8Array;
export type SqlRow=Record<string,SqlValue>;
const MAGIC='SQLite format 3\0',broken=():never=>{throw new Error('damaged');};
export const isSqlite=(b:Uint8Array):boolean=>b.length>=100&&[...MAGIC].every((c,i)=>b[i]===c.charCodeAt(0));

// The newest committed copy of each page in the -wal file beside the database: what was saved but not yet folded in.
function walPages(wal:Uint8Array,size:number):{pages:Map<number,Uint8Array>;count:number|null}{
 const none={pages:new Map<number,Uint8Array>(),count:null};
 if(wal.length<32)return none;
 const v=new DataView(wal.buffer,wal.byteOffset,wal.byteLength),magic=v.getUint32(0);
 if((magic!==0x377f0682&&magic!==0x377f0683)||v.getUint32(8)!==size)return none;
 const little=magic===0x377f0682;let s0=0,s1=0;
 const sum=(from:number,to:number)=>{for(let i=from;i<to;i+=8){s0=(s0+v.getUint32(i,little)+s1)>>>0;s1=(s1+v.getUint32(i+4,little)+s0)>>>0;}};
 sum(0,24);if(s0!==v.getUint32(24)||s1!==v.getUint32(28))return none;
 const pages=new Map<number,Uint8Array>(),waiting=new Map<number,Uint8Array>();let count:number|null=null;
 for(let at=32;at+24+size<=wal.length;at+=24+size){
  if(v.getUint32(at+8)!==v.getUint32(16)||v.getUint32(at+12)!==v.getUint32(20))break;
  sum(at,at+8);sum(at+24,at+24+size);
  if(s0!==v.getUint32(at+16)||s1!==v.getUint32(at+20))break;
  waiting.set(v.getUint32(at),wal.subarray(at+24,at+24+size));
  if(v.getUint32(at+4)){for(const [n,p] of waiting)pages.set(n,p);waiting.clear();count=v.getUint32(at+4);}
 }
 return{pages,count};
}
// A column's names, in order, from its CREATE TABLE.
export function columnsOf(sql:string):string[]{
 const open=sql.indexOf('(');if(open<0)return broken();
 const parts:string[]=[];let depth=0,part='';
 for(const [token] of sql.slice(open).matchAll(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|[\s\S]/g)){
  if(token.startsWith('--')||token.startsWith('/*'))continue;
  if(token==='('&&depth++===0)continue;
  if(token===')'&&--depth===0)break;
  if(token===','&&depth===1){parts.push(part);part='';}else part+=token;
 }
 parts.push(part);
 return parts.map(p=>p.trim()).filter(p=>p&&!/^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)\b/i.test(p)).map(p=>{
  const m=/^(?:'((?:[^']|'')*)'|"((?:[^"]|"")*)"|`([^`]*)`|\[([^\]]*)\]|([^\s]+))/.exec(p)!;
  return m[1]?.replace(/''/g,"'")??m[2]?.replace(/""/g,'"')??m[3]??m[4]??m[5];
 });
}
export type SqliteFile={has:(table:string)=>boolean;columns:(table:string)=>string[];rows:(table:string)=>SqlRow[]};
export function openSqlite(bytes:Uint8Array,wal?:Uint8Array):SqliteFile{
 if(!isSqlite(bytes))return broken();
 const head=new DataView(bytes.buffer,bytes.byteOffset,100),size=head.getUint16(16)===1?65536:head.getUint16(16),usable=size-bytes[20];
 if(size<512||(size&(size-1))||usable<480)return broken();
 const logged=wal?walPages(wal,size):{pages:new Map<number,Uint8Array>(),count:null},last=logged.count??Math.floor(bytes.length/size);
 const page=(n:number):DataView=>{
  if(n<1||n>last)return broken();
  const p=logged.pages.get(n)??bytes.subarray((n-1)*size,n*size);if(p.length<size)return broken();
  return new DataView(p.buffer,p.byteOffset,size);
 };
 if(page(1).getUint32(56)!==1)return broken();// UTF-8, the only encoding these apps use
 const utf8=new TextDecoder();
 const varint=(v:DataView,at:number):[value:number,next:number]=>{
  let n=0;for(let i=0;i<9;i++){const b=v.getUint8(at+i);if(i===8)return[n*256+b,at+9];n=n*128+(b&127);if(b<128)return[n,at+i+1];}
  return broken();
 };
 // A record's bytes: what fits on the page, then its overflow pages.
 const payload=(v:DataView,at:number,length:number):Uint8Array=>{
  if(length>bytes.length+(wal?.length??0))return broken();
  const most=usable-35,least=Math.floor((usable-12)*32/255)-23,spill=least+(length-least)%(usable-4),local=length<=most?length:spill<=most?spill:least;
  const out=new Uint8Array(length);out.set(new Uint8Array(v.buffer,v.byteOffset+at,local));
  if(at+local>size)return broken();
  let done=local,next=local<length?v.getUint32(at+local):0;
  while(done<length){
   const p=page(next),take=Math.min(usable-4,length-done);
   out.set(new Uint8Array(p.buffer,p.byteOffset+4,take),done);done+=take;next=p.getUint32(0);
  }
  return out;
 };
 const record=(raw:Uint8Array):SqlValue[]=>{
  const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),out:SqlValue[]=[];
  let[end,at]=varint(v,0),body=end;
  while(at<end){
   let type;[type,at]=varint(v,at);
   const length=type<5?type:type===5?6:type<8?8:type<12?0:Math.floor((type-12)/2);
   if(body+length>raw.length)return broken();
   if(type===0)out.push(null);
   else if(type<=4){let n=v.getInt8(body);for(let i=1;i<length;i++)n=n*256+v.getUint8(body+i);out.push(n);}
   else if(type===5)out.push(v.getInt16(body)*2**32+v.getUint32(body+2));
   else if(type===6)out.push(Number(v.getBigInt64(body)));
   else if(type===7)out.push(v.getFloat64(body));
   else if(type<12)out.push(type===8?0:type===9?1:broken());
   else out.push(type%2?utf8.decode(raw.subarray(body,body+length)):raw.slice(body,body+length));
   body+=length;
  }
  return out;
 };
 const table=(root:number):SqlValue[][]=>{
  const out:SqlValue[][]=[],seen=new Set<number>(),stack=[root];
  while(stack.length){
   const n=stack.pop()!;if(seen.has(n))return broken();seen.add(n);
   const v=page(n),start=n===1?100:0,kind=v.getUint8(start),cells=v.getUint16(start+3);
   if(kind===5){
    const children=[];for(let i=0;i<cells;i++)children.push(v.getUint32(v.getUint16(start+12+i*2)));
    children.push(v.getUint32(start+8));stack.push(...children.reverse());
   }else if(kind===13)for(let i=0;i<cells;i++){
    let at=v.getUint16(start+8+i*2),length;[length,at]=varint(v,at);[,at]=varint(v,at);out.push(record(payload(v,at,length)));
   }else return broken();
  }
  return out;
 };
 const schema=new Map(table(1).filter(r=>r[0]==='table').map(r=>[String(r[1]),{root:Number(r[3]),sql:String(r[4])}]));
 const of=(name:string)=>schema.get(name)??broken(),columns=(name:string)=>columnsOf(of(name).sql);
 return{has:name=>schema.has(name),columns,rows:name=>{const names=columns(name);return table(of(name).root).map(r=>Object.fromEntries(names.map((c,i)=>[c,r[i]??null])));}};
}
