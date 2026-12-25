const DENY=/^((?:[ \t]*>.*\n)*\s*)deny(?:\s*[:,]|(?=\s+(?:if|that)\b))\s*/i;
export const isDeny=(text:string):boolean=>DENY.test(text);
export const markDeny=(text:string,on:boolean):string=>on===isDeny(text)?text:on?text.replace(/^((?:[ \t]*>.*\n)+\s*)?\s*/,'$1Deny: '):text.replace(DENY,'$1');
export const statement=(text:string):string=>text.replace(DENY,'').trim();
export const emptyDeny=(text:string):boolean=>isDeny(text)&&!statement(text);
// Whether an agent's answer to a Deny only agrees with it, by its first words: "Right: …", "Nothing to deny", "Nothing for you to do".
// "Yes" and "No" are left out: after "Deny if this needs me", "Yes, it does" says it is wrong.
export const agrees=(text:string):boolean=>/^[\s*_>#✓✔✅]*(?:(?:(?:that|this|it)(?:['’]s| is)|you(?:['’]re| are)|all)\s+)?(?:(?:right|correct|agreed|confirmed|true)(?=\s*(?:[:.,;!*_—–-]|$))|nothing (?:to (?:deny|correct|add)|more|else|(?:needed )?(?:for|from) you)\b|not denied\b|no denial\b|(?:i )?(?:do not|don['’]t|cannot|can['’]t) deny\b)/i.test(text);
export const isCloseAsk=(text:string):boolean=>/^\s*close\?/i.test(text);
// /tldr: a catch-up on the task the message is on and everything under it (see the agent guide).
export const isTldr=(text:string):boolean=>/^\s*\/tldr(?![\w-])/i.test(text);
