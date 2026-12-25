export const PERMISSION_ASK='Permission needed: ';
export const isPermissionAsk=(a:{question:string;answered_at:number|null;default?:string;options?:readonly string[]}):boolean=>a.answered_at===null&&(a.question.startsWith(PERMISSION_ASK)||a.question.startsWith('Let ')&&a.default==='Deny'&&a.options?.join('/')==='Allow/Deny');
export const waitingText=(name:string):string=>`${name} is waiting for your answer`;
