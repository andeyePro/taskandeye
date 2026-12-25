// Whether this device logs focused time is its own choice, on until switched off (Settings).
const KEY='taskandeye-focus-time-v1';
let enabled:boolean|undefined;
export function focusTimeOn():boolean{if(enabled===undefined)try{enabled=localStorage.getItem(KEY)!=='off';}catch{enabled=true;}return enabled;}
export function setFocusTime(on:boolean):void{enabled=on;try{localStorage.setItem(KEY,on?'on':'off');}catch{ /* The choice lasts for this page. */ }}
