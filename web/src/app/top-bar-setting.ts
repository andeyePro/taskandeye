const IMPORTANCE='taskandeye-show-importance-v1',STEPS='taskandeye-step-arrows-v1';
const read=(key:string,fallback:boolean):boolean=>{try{const value=localStorage.getItem(key);return value===null?fallback:value==='on';}catch{return fallback;}};
const write=(key:string,on:boolean):void=>{try{localStorage.setItem(key,on?'on':'off');}catch{ /* The choice lasts for this page. */ }};
export const importanceShown=():boolean=>read(IMPORTANCE,true);
export const setImportanceShown=(on:boolean):void=>write(IMPORTANCE,on);
export const stepArrowsOn=():boolean=>read(STEPS,false);
export const setStepArrows=(on:boolean):void=>write(STEPS,on);
