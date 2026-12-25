export const AGENT_CHOICES=['wait','answer','deny','none'] as const,OWN_CHOICES=['note','hold'] as const;
export type ReplyChoice=typeof AGENT_CHOICES[number]|typeof OWN_CHOICES[number];
export const choicesFor=(agent:boolean):readonly ReplyChoice[]=>agent?AGENT_CHOICES:OWN_CHOICES;
export const CHOICE_NAMES:Readonly<Record<ReplyChoice,string>>={wait:'Wait for the reply',answer:'Reply, but don’t wait',deny:'Deny if wrong',none:'No reply needed',note:'Just a note',hold:'Wait for this'};
export const choiceLine=(c:ReplyChoice,who:string):string=>({
 wait:`› skips this task until ${who} answers.`,
 answer:`${who} answers, and this task stays in ›.`,
 deny:'A tick if you’re right, a reply only if you’re wrong. › skips this task.',
 none:`${who} can read it but owes no answer. This task stays in ›.`,
 note:'This task stays in ›.',
 hold:'› skips this task until you unblock it.',
})[c];
export type Said={noReply?:boolean;blocking?:boolean};
export const saidBy=(c:ReplyChoice):Said|null=>c==='deny'?null:c==='note'||c==='hold'?{blocking:c==='hold'}:{noReply:c==='none',blocking:c==='wait'};
export function choiceNow(x:{agent:boolean;deny:boolean;noReply:boolean;blocking:boolean}):ReplyChoice{
 if(!x.agent)return x.blocking?'hold':'note';
 return x.deny?'deny':x.noReply?'none':x.blocking?'wait':'answer';
}
