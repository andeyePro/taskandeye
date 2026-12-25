let held:Map<string,{key:readonly unknown[];value:unknown}[]>|null=null,began=0;
export function sharing<T>(run:()=>T):T{
  if(held)return run();
  held=new Map();began=Date.now();try{return run();}finally{held=null;}
}
export function continued<T>(run:()=>T):()=>T{
  const kept=held,at=began;
  return()=>{if(held||!kept)return run();held=kept;began=at;try{return run();}finally{held=null;}};
}
// The time all of one run goes by, so that its parts ask the same question.
export const sharedNow=():number=>held?began:Date.now();
export function once<T>(key:readonly [string,...unknown[]],make:()=>T):T{
  const list=held?.get(key[0]),found=list?.find(h=>h.key.length===key.length&&h.key.every((k,i)=>k===key[i]));if(found)return found.value as T;
  const value=make();if(held){const kept=held.get(key[0]);if(kept)kept.push({key,value});else held.set(key[0],[{key,value}]);}return value;
}
// A set of ids as part of a key: two sets of the same ids are one.
export const idsKey=(ids:Iterable<string>):string=>[...ids].join('\n');
// The tasks by id, for the parts of a run that each climb from a task to those above it.
export const byTask=<T extends{id:string}>(tasks:readonly T[]):ReadonlyMap<string,T>=>once(['by id',tasks],()=>new Map(tasks.map(t=>[t.id,t])));
// Making a date format costs far more than using it, and a list asks for the same few for every row.
export const dateFormat=(locale:string|undefined,options:Intl.DateTimeFormatOptions):Intl.DateTimeFormat=>once(['format',locale,JSON.stringify(options)],()=>new Intl.DateTimeFormat(locale,options));
