const NEW_TASK='taskandeye-new-task-button-v1',IMPORTANCE='taskandeye-show-importance-v1';
const read=(key:string,fallback:boolean):boolean=>{try{const value=localStorage.getItem(key);return value===null?fallback:value==='on';}catch{return fallback;}};
const write=(key:string,on:boolean):void=>{try{localStorage.setItem(key,on?'on':'off');}catch{ /* The choice lasts for this page. */ }};
export const newTaskButtonOn=():boolean=>read(NEW_TASK,false);
export const setNewTaskButton=(on:boolean):void=>write(NEW_TASK,on);
// A new device keeps the button until it is switched off.
export const keepNewTaskButton=():void=>{if(read(NEW_TASK,true))write(NEW_TASK,true);};
export const importanceShown=():boolean=>read(IMPORTANCE,true);
export const setImportanceShown=(on:boolean):void=>write(IMPORTANCE,on);
