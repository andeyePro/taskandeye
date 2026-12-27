import type{AssistantModel}from'./assistant';

export type Pack={price:string;pence:number;credit:number};
export type Credit={balance:number;bought:number;least:Record<AssistantModel,number>;packs:Pack[]};
const PENNY=10_000;
// Whole pence, as a balance or a charge is told: "£4.20", "8p", "under 1p".
export function pounds(amount:number):string{
 const pence=Math.trunc(amount/PENNY),size=Math.abs(pence);
 return pence===0?amount>0?'under 1p':'0p':`${pence<0?'−':''}${size<100?`${size}p`:`£${(size/100).toFixed(2)}`}`;
}
// What an answer cost, to the nearest penny.
export const costPounds=(amount:number):string=>pounds(amount<PENNY?amount:Math.round(amount/PENNY)*PENNY);
export const packName=(p:Pack):string=>`£${p.pence%100?(p.pence/100).toFixed(2):p.pence/100}`;
export const packGives=(p:Pack):string=>`${pounds(p.credit*PENNY)} of credit`;
// What is said beside Send. Short: there is not enough for the model chosen; the cheapest that there is enough for, if any, is named.
export function creditWords(c:Credit,model:AssistantModel,names:Readonly<Record<AssistantModel,{name:string}>>):{words:string;short:boolean}{
 if(c.balance>=c.least[model])return{words:`${pounds(c.balance)} left`,short:false};
 const other=(['opus','sonnet','haiku'] as const).find(m=>c.balance>=c.least[m]);
 return{short:true,words:c.balance<=0?'You have no Assistant credit.':other?`${pounds(c.balance)} left: not enough for ${names[model].name}. Choose ${names[other].name}, or add credit.`:`${pounds(c.balance)} left: not enough for a question.`};
}
export const NOTICE_TITLE='Before your first question',NOTICE=[
 'Assistant is an AI, so it can be wrong. Check anything that matters.',
 'When you ask, we send your question and the task it is on to Anthropic, whose AI writes the answer: its notes, its messages, the tasks under it, and any other task it looks up. A private diary is never sent.',
 'We keep nothing of what is asked or answered. Anthropic doesn’t train its AI on it, and deletes it within 30 days unless it must keep it for safety or by law.',
 'It is for people of 18 and over.',
];
