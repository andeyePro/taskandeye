import{plusSays}from'../hosted/billing';
import{escapeHtml as esc}from'../plain-links';
let says:()=>ReturnType<typeof plusSays>=()=>plusSays(null,false);
export const setPlus=(read:typeof says):void=>{says=read;};
export const plusLine=():string=>{if(!globalThis.TASKANDEYE_HOSTED)return'';const{words,link}=says();return`<span class="plus-line">${esc(words)}${link?' <a href="/pricing/">See what it costs</a>':''}</span>`;};
