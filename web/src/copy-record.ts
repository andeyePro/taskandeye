// A deep copy of stored data, for a change to be made on. structuredClone writes every word of every message out and reads it back; here
// text, which nothing can change in place, is shared, and what holds it is new. Anything but plain objects and lists, or a key that means
// something to the language, is left to structuredClone, which refuses what cannot be stored.
export function copyRecord<T>(value:T):T{
 if(value===null||typeof value!=='object')return typeof value==='function'||typeof value==='symbol'?structuredClone(value):value;
 if(Array.isArray(value)){const out=new Array(value.length);for(let i=0;i<value.length;i++){if(!(i in value))return structuredClone(value);out[i]=copyRecord(value[i]);}return out as T;}
 const proto=Object.getPrototypeOf(value);if(proto!==Object.prototype&&proto!==null||Object.hasOwn(value,'__proto__'))return structuredClone(value);
 const out:Record<string,unknown>={};for(const key of Object.keys(value))out[key]=copyRecord((value as Record<string,unknown>)[key]);
 return out as T;
}
export function keepUnchanged<T extends object>(before:T,after:T,equal:(a:unknown,b:unknown)=>boolean):T{
 const out={...after} as Record<string,unknown>,was=before as Record<string,unknown>;
 for(const [key,now] of Object.entries(after)){
  const old=was[key];if(old===now)continue;
  if(!Array.isArray(old)||!Array.isArray(now)){if(equal(old,now))out[key]=old;continue;}
  let byId:Map<unknown,unknown>|undefined;const id=(x:unknown)=>(x as {id?:unknown}|null)?.id,find=(x:unknown,i:number)=>id(old[i])===id(x)?old[i]:(byId??=new Map(old.map(o=>[id(o),o]))).get(id(x));
  const list=now.map((x,i)=>{const o=find(x,i);return equal(o,x)?o:x;});
  out[key]=list.length===old.length&&list.every((x,i)=>x===old[i])?old:list;
 }
 return out as T;
}
