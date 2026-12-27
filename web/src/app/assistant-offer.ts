import type{AssistantRequest}from'../assistant';
import type{Credit}from'../assistant-credit';

let service:()=>((request:AssistantRequest)=>Promise<Response>)|null=()=>null;
export function setAssistant(offered:typeof service):void{service=offered;}
export const assistantService=()=>service();
let credit:()=>Credit|null=()=>null,add:()=>void=()=>{};
export function setAssistantCredit(read:typeof credit,adds:typeof add):void{credit=read;add=adds;}
export const assistantCredit=():Credit|null=>credit();
export const addCredit=():void=>add();
export const assistantOffered=():boolean=>service()!==null;
// And whether it starts the person's own Claude (wake.ts).
let waking:()=>boolean=()=>false;
export function setCanWake(offered:typeof waking):void{waking=offered;}
export const canWake=():boolean=>waking();
