import type{AssistantRequest}from'../assistant';

let service:()=>((request:AssistantRequest)=>Promise<Response>)|null=()=>null;
export function setAssistant(offered:typeof service):void{service=offered;}
export const assistantService=()=>service();
export const assistantOffered=():boolean=>service()!==null;
