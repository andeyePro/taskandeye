type Said={id:string;replyTo:string|null;createdAt:number;answers?:readonly string[];withdrawnAt?:number};
export function repliesByMessage<T extends Said>(said:readonly T[]):Map<string,T[]>{
 const replies=new Map<string,T[]>();
 for(const m of said){
  if(m.withdrawnAt!==undefined||m.replyTo===null&&!m.answers?.length)continue;
  for(const id of new Set([...m.replyTo===null?[]:[m.replyTo],...m.answers??[]])){
   if(id===m.id)continue;
   const list=replies.get(id);if(list)list.push(m);else replies.set(id,[m]);
  }
 }
 for(const list of replies.values())list.sort((a,b)=>a.createdAt-b.createdAt||(a.id<b.id?-1:1));
 return replies;
}
