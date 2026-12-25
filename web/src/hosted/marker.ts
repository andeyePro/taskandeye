import{goneCard,usedBefore}from'../keep-data';
export const markerCookie=(secure:boolean):string=>`taskandeye=1; Path=/; Max-Age=34560000${secure?'; Secure':''}; SameSite=Lax`;
export function markSetUp(doc:{cookie:string}=document,protocol:string=location.protocol):void{if(!goneCard()||!usedBefore(doc.cookie))doc.cookie=markerCookie(protocol==='https:');}
