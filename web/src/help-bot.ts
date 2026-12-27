// Help: finds the parts of the guide that hold the words of a question (scripts/help-index.mjs makes the index as the app is
// built). A fixed rule and no AI: the same question always gets the same answer. Plain data in and out, with nothing of a
// browser's, so the native app can follow it.
import{mentionsAi}from'./hide-ai';
// opening: the words under a page's title, where the page has more. says: the sentences that can answer. text: all of it to read, a
// block to a line, each with what it is first: a space for a paragraph, - or # for an item of a list or of steps, then for
// what belongs to the item before it, $ for a command to copy and + for more words.
export type Part={page:string;head:string;url:string;under?:string;opening?:true;says:string[];text:string[]};
export type HelpIndex={guide:string;parts:Part[];names:[string,string][];small:string[];urgent:string[]};
// A setting or command of the app's own, offered as a button. words: other words it is known by.
export type Action={kind:'setting'|'command';id:string;name:string;explain:string;words:readonly string[]};
// says: the words that answer.
export type Found={head:string;page:string;url:string;opening?:true;says:string[]};
export type Offer={kind:'setting'|'command';id:string;name:string};
export type Answer={found:Found[];others?:Found[];unsure?:true;offer?:Offer&{explain:string}};

const fold=(text:string):string=>text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/task ?(?:&|and) ?i\b/g,'taski').replace(/['’]/g,'').replace(/small print/g,'smallprint').replace(/in charge\b/g,'incharge').replace(/\bback(?:ing|ed|s)?[ -]?up(s?)\b/g,'backup$1').replace(/[^a-z0-9]+/g,' ').trim();
// Plurals and endings off, the same way for the guide and for the question.
export function stem(word:string):string{
 let w=word;
 if(w.length>3){
  if(/ies$/.test(w))w=w.slice(0,-3)+'y';else if(/(?:ss|sh|ch|x)es$/.test(w))w=w.slice(0,-2);else if(/[^su]s$/.test(w))w=w.slice(0,-1);
  w=w.replace(/([cp]t)ion$/,'$1');
  const cut=/^(.*[aeiouy].*?)(?:ing|ed)$/.exec(w);if(cut&&cut[1]!.length>2)w=cut[1]!.length>3?cut[1]!.replace(/([^aeiou])\1$/,'$1'):cut[1]!;else w=w.replace(/ll$/,'l');
  if(w.length>3)w=w.replace(/e$/,'');
 }
 return w;
}
// The guide with AI hidden (hide-ai.ts): what is about it is left out, and so is each sentence elsewhere that mentions it.
export const withoutAi=(index:HelpIndex):HelpIndex=>({...index,parts:index.parts.filter(p=>!mentionsAi(p.page,p.head,p.under??'',p.url.replace(/\W/g,' '))).map(p=>({...p,says:p.says.filter(s=>!mentionsAi(s)),text:p.text.filter(l=>!mentionsAi(l))})).filter(p=>p.says.length)});
const stems=(text:string):string[]=>fold(text).split(' ').filter(Boolean).map(stem);
const contentOf=(small:ReadonlySet<string>)=>(text:string):string[]=>fold(text).split(' ').filter(w=>w&&!small.has(w)).map(stem);

type Term={ways:string[][];sure:number;shared:Map<string[],number>};
// The question's terms, and for a place a name points at, the first words of its sentence that answers, where the name says which.
type Heard={terms:Term[];hints:Map<string,{opens:string;tells:number}>};
type Entry={part:Part;head:Set<string>;near:Set<string>;body:Map<string,number>;labels:string[][];size:number};
// labels: the names a part explains one by one, as a setting's in bold or a command's beside its keys.
const labelsOf=(says:readonly string[],content:(text:string)=>string[]):string[][]=>says.flatMap(s=>{const m=/^\*\*([^*]+)\*\*:? /.exec(s)??/^([^*:]+): \*\*[^*]+\*\*\.$/.exec(s);return m?[content(m[1]!).filter(w=>w!=='shortcut')]:[];});
const KEYS='keyboard-shortcuts/';
type Ready={entries:Entry[];rare:Map<string,number>;most:number;names:{from:string[];bag:string[];to:string[];opens?:string|undefined}[];small:ReadonlySet<string>;smalls:string[];content:(text:string)=>string[];spellings:string[]};
const readied=new WeakMap<HelpIndex,Ready>();
function ready(index:HelpIndex):Ready{
 const had=readied.get(index);if(had)return had;
 const count=new Map<string,number>(),small=new Set(index.small),content=contentOf(small);
 const entries=index.parts.map((part):Entry=>{
  const body=new Map<string,number>(),words=content(part.says.join(' '));for(const w of words)body.set(w,(body.get(w)??0)+1);
  const e={part,labels:labelsOf(part.says,content),head:new Set([...content(part.head),'@'+part.url]),near:new Set(content(`${part.under??''} ${part.page}`)),body,size:words.length};
  for(const w of new Set([...e.head,...e.near,...body.keys()]))count.set(w,(count.get(w)??0)+1);
  return e;
 });
 const rare=new Map([...count].map(([w,n])=>[w,Math.log(1+entries.length/n)] as const)),names=index.names.map(([from,to])=>({from:stems(from),bag:content(from),to:to.startsWith('@')?[to.split('|')[0]!]:content(to),opens:to.split('|')[1]}));
 const made={small,smalls:index.small.filter(w=>w.length>4),content,entries,rare,most:Math.log(1+entries.length),names,spellings:[...new Set([...count.keys(),...names.flatMap(n=>[...n.from.length===1?n.from:[],...n.to])])].filter(w=>w.length>3&&w[0]!=='@').sort()};
 readied.set(index,made);return made;
}
// How many letters differ: added, dropped, changed, or two swapped.
function apart(a:string,b:string,most:number):number{
 if(Math.abs(a.length-b.length)>most)return most+1;
 let before:number[]=[],last=Array.from({length:b.length+1},(_,j)=>j);
 for(let i=1;i<=a.length;i++){
  const row=[i];
  for(let j=1;j<=b.length;j++)row[j]=Math.min(last[j]!+1,row[j-1]!+1,last[j-1]!+(a[i-1]===b[j-1]?0:1),i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]?before[j-2]!+1:Infinity);
  before=last;last=row;
 }
 return last[b.length]!;
}
function spelt(word:string,r:Ready):string|null{
 if(word.length<4||/\d/.test(word))return null;
 const most=word.length>6?2:1;let best:string|null=null,least=most+1;
 for(const w of r.spellings)if(w[0]===word[0]){const n=apart(word,w,most);if(n<least||n===least&&best!==null&&(r.rare.get(w)??9)<(r.rare.get(best)??9)){best=w;least=n;}}
 return best;
}
function termsOf(question:string,r:Ready):Heard{
 const raw=fold(question).split(' ').filter(Boolean),known=(w:string)=>r.rare.has(w)||r.names.some(n=>n.from.includes(w)||n.to.includes(w));
 const words=raw.map(word=>{const s=stem(word);if(r.small.has(word)||known(s))return{word,s,sure:1};if(word.length>3&&r.smalls.some(w=>w[0]===word[0]&&apart(word,w,1)<2))return{word:r.smalls[0]!,s,sure:1};const guess=spelt(s,r);return guess?{word,s:guess,sure:.8}:{word,s,sure:1};});
 // Each word that says something is a term of its own, and each other name found lends its meaning to the words that make it: said
 // together, small words and all, or with others between. The more words it takes, the more it tells.
 const terms:Term[]=[],at=new Map<string,Term>(),hints:Heard['hints']=new Map();
 for(const x of words)if(!r.small.has(x.word)&&!at.has(x.s)){const t:Term={ways:[[x.s]],sure:x.sure,shared:new Map()};at.set(x.s,t);terms.push(t);}
 const lend=(t:Term,to:string[],share:number)=>{const had=t.ways.find(w=>w.join()===to.join());if(had)t.shared.set(had,Math.max(share,t.shared.get(had)??(t.ways[0]===had?1:0)));else{t.ways.push(to);t.shared.set(to,share);}};
 for(const n of r.names){
  const together=words.some((_,i)=>n.from.every((w,k)=>words[i+k]?.s===w));
  if(!together&&!(n.bag.length>1&&n.bag.every(w=>at.has(w))))continue;
  const tells=1+.25*((together?n.from.length:n.bag.length)-1);
  if(n.opens&&tells>=(hints.get(n.to[0]!)?.tells??0))hints.set(n.to[0]!,{opens:n.opens,tells});
  if(n.bag.length)for(const w of new Set(n.bag))lend(at.get(w)??at.set(w,{ways:[],sure:1,shared:new Map()}).get(w)!,n.to,tells/n.bag.length);
  else terms.push({ways:[n.to],sure:1,shared:new Map([[n.to,tells]])});
 }
 return{terms,hints};
}
// The least a word weighs where it is part of a name for one place in the guide, however common it is by itself.
const NAMED=3;
const worth=(way:string[],r:Ready):number=>way.reduce((n,w)=>n+(r.rare.get(w)??r.most),0)/Math.sqrt(way.length);
const weight=(t:Term,r:Ready):number=>{if(t.ways[0]!.every(x=>r.rare.has(x)&&x[0]!=='@'))return Math.max(worth(t.ways[0]!,r),t.ways.some(w=>w[0]![0]==='@')?NAMED:0);const known=t.ways.filter(w=>w.every(x=>r.rare.has(x)));return known.length?Math.max(...known.map(w=>worth(w,r))):r.most;};
type Rated={score:number;cover:number;headed:number;named:boolean};
// How well an entry answers: each term by the best of its ways, more where the heading says it, and less where the entry is long.
// cover: how much of what was asked it speaks of at all; named: a heading or label says some of it.
function rate(e:Omit<Entry,'part'>,terms:Term[],r:Ready,named=1.6):Rated{
 const label=e.labels.map(l=>({l,n:terms.filter(t=>t.ways.some(w=>w.every(x=>l.includes(x)))).length})).sort((a,b)=>b.n-a.n||a.l.length-b.l.length)[0]?.l??[];
 let score=0,met=0,all=0,headed=0,byName=false;
 for(const t of terms){
  const w=weight(t,r);all+=w;let best=0,head=false;
  t.ways.forEach((way,i)=>{
   const inHead=way.every(x=>e.head.has(x)),inNear=way.every(x=>e.head.has(x)||e.near.has(x)),times=Math.min(...way.map(x=>e.body.get(x)??0));
   if(!inHead&&!inNear&&!times)return;
   const got=(t.shared.get(way)??1)*(way[0]![0]==='@'?1.15:i?.9:1)*t.sure*worth(way,r)*((inHead?2.6:way.every(x=>label.includes(x))?named:inNear?.7:0)+(times?1.6*times/(times+.4+.9*e.size/60):0));
   if(got>best)best=got;if(inHead)head=true;if(w>=COMMON&&(inHead||way.every(x=>label.includes(x))))byName=true;
  });
  if(best){score+=best;met+=w*t.sure;if(head&&t.sure===1)headed+=w;}
 }
 // A heading that is all about what was asked beats one that is about more besides.
 const spare=[...e.head].filter(h=>h[0]!=='@'&&!terms.some(t=>t.ways.some(w=>w.includes(h)))).reduce((n,h)=>n+(r.rare.get(h)??0),0);
 return{score:score/(1+.04*spare),cover:all?met/all:0,headed:all?headed/all:0,named:byName};
}
// Below this a word is in too much of the guide to say what a part is about, as “task” is.
const COMMON=1.2;
// A long question names more that no part speaks of.
const leastCover=(terms:number):number=>terms<3?.65:terms<4?.6:terms<5?.55:.38;
const LEAST={score:3.5,unnamed:9},OFFER={cover:.7,score:6},GUESS={headed:.3,score:6.8},OTHERS=.65,MOST=8;
// As short as answers it: one sentence, and the next only where one says too little by itself.
const LONG=220,LITTLE=70;
const LEANS=/^(?:Then|It|They|There|This|These|Those|That|If not)\b/;
// The sentence that holds what was asked. What the heading has said already points at none of them, so where it says it all it is
// the first; the earlier where two do as well.
function holding(e:Entry,{terms,hints}:Heard,r:Ready):string[]{
 const{content}=r,says=e.part.says,said=(w:string[])=>w[0]![0]!=='@'&&w.every(x=>e.head.has(x)),fits=(s:string)=>s.length<=LONG;
 // Under a question of the guide's own, the answer comes first.
 const left=e.part.head.endsWith('?')?[]:terms.filter(t=>weight(t,r)>=COMMON&&!t.ways.some(said)),several=left.length||e.part.head.split(' ').length>2;
 let best=Math.max(0,says.findIndex(fits)),most=0;
 says.forEach((s,i)=>{
  if(!fits(s))return;
  const words=new Set(content(s)),lead=content(/^\*\*([^*]+)\*\*/.exec(s)?.[1]??'').join(),opens=several&&lead&&!e.part.head.endsWith('?')&&terms.some(t=>t.ways.some(w=>w.join()===lead))?5:0;
  const n=opens+left.reduce((sum,t)=>sum+Math.max(0,...t.ways.filter(w=>w.every(x=>words.has(x))).map(w=>worth(w,r))),0)-.1*i;
  if(n>most+1e-9){most=n;best=i;}
 });
 const hint=hints.get('@'+e.part.url),told=hint?says.findIndex(s=>s.replace(/\*\*/g,'').startsWith(hint.opens)):-1;if(told>=0)best=told;
 // One that leans on the sentence before it brings that one along.
 if(told<0&&best>0&&LEANS.test(says[best]!)&&says[best-1]!.length+says[best]!.length<=LONG)best--;
 const out=[says[best]!];let at=best+1;
 const row=e.part.url.startsWith(KEYS);
 while(!row&&at<says.length&&out.length<3&&(out.join(' ').length<LITTLE||LEANS.test(says[at]!)&&out.length<2)&&!says[at]!.endsWith(':')&&out.join(' ').length+says[at]!.length<=LONG)out.push(says[at++]!);
 return out;
}
function offerFor(actions:readonly Action[],terms:Term[],r:Ready):Action|undefined{
 const{content}=r;
 return actions.map(a=>{
  const labels=a.words.map(content),body=new Map([...labels.flat(),...content(a.explain)].map(w=>[w,1] as const));
  // One of its other names, or all of its own: “move” alone is not Move in from another app.
  const said=(l:readonly string[])=>l.length>0&&l.every(x=>terms.some(t=>t.ways.some(w=>w.includes(x))));
  return{a,called:content(a.name).length*2>=stems(a.name).length&&said(content(a.name))||labels.some(said),...rate({head:new Set(content(a.name)),near:new Set(),body,labels,size:0},terms,r)};
 }).filter(x=>x.called&&x.cover>=OFFER.cover&&x.score>=OFFER.score).sort((x,y)=>y.score-x.score)[0]?.a;
}
// no: addresses not to show again, as what they hold was not the question.
export function answerHelp(index:HelpIndex,actions:readonly Action[],question:string,no:ReadonlySet<string>=new Set()):Answer{
 const r=ready(index),heard=termsOf(question,r),{terms}=heard;
 if(!terms.length)return{found:[]};
 const keys=terms.some(t=>t.ways.some(w=>w.some(x=>x==='shortcut'||x==='key'||x.startsWith('@'+KEYS))));
 const all=r.entries.filter(e=>(keys||!e.part.url.startsWith(KEYS))&&!no.has(index.guide+e.part.url)).map(e=>{const table=e.part.url.startsWith(KEYS),x=rate(e,terms,r,table?4:1.6);return{e,...x,score:x.score*(e.part.url.startsWith('settings/')?.8:1)};}).sort((a,b)=>b.score-a.score);
 const good=all.filter(x=>x.cover>=leastCover(terms.length)&&x.score>=(x.named?LEAST.score:LEAST.unnamed)),offer=offerFor(actions,terms,r);
 const guess=good.length||offer?undefined:all.find(x=>x.headed>=GUESS.headed&&x.score>=GUESS.score);
 const best=guess?[guess]:good.filter(x=>x.score>=OTHERS*good[0]!.score&&x.cover>=good[0]!.cover-.05).slice(0,MOST),close=best.filter(x=>x.score>=.8*best[0]!.score).slice(0,3);
 const shown=({e}:{e:Entry}):Found=>({head:e.part.head,page:e.part.page,url:index.guide+e.part.url,...e.part.opening?{opening:true as const}:{},says:holding(e,heard,r)});
 const found=close.map(shown),others=best.slice(close.length).map(shown);
 return{found,...others.length?{others}:{},...guess?{unsure:true as const}:{},...offer?{offer:{kind:offer.kind,id:offer.id,name:offer.name,explain:offer.explain}}:{}};
}
// Words the guide uses that are near to a question's: the short headings of the places that hold any of them, best first, each of which
// finds its own place. no: addresses already shown.
export function nearWords(index:HelpIndex,question:string,no:ReadonlySet<string>):string[]{
 const r=ready(index),{terms}=termsOf(question,r),short=(e:Entry)=>{const n=e.part.head.split(' ').length;return n<4&&!e.part.head.endsWith('?')&&r.content(e.part.head).length>0;};
 const near=r.entries.filter(e=>short(e)&&!no.has(index.guide+e.part.url)&&!e.part.url.startsWith(KEYS)).map(e=>({e,...rate(e,terms,r)})).filter(x=>x.named||x.cover>=.5&&x.score>=LEAST.score).sort((a,b)=>b.score-a.score).map(x=>x.e.part.head).filter(h=>answerHelp(index,[],h).found.some(f=>f.head===h));
 return[...new Set([...near.slice(0,6),...near.length<3?USUAL:[]])].slice(0,6);
}
const USUAL=['Deadline','Repeat','Sync','Back up','Places','Agents'];
// Whether a question has the words that go to support at once (help/urgent-words.txt).
export function urgentHelp(index:HelpIndex,question:string):boolean{
 const r=ready(index),said=stems(question),any=new Set(said);
 return index.urgent.some(u=>{const all=stems(u),telling=r.content(u);return said.some((_,i)=>all.every((w,k)=>said[i+k]===w))||telling.length>1&&telling.every(w=>any.has(w));});
}
// What Help says of itself, and where it has no answer. Its first words are said once, before its first answer.
export const HELP_NAME='Help';
export const helpFirst=(ai:boolean,person:boolean,noAi=false):string=>{
 if(noAi)return `Hello, I’m Help. I look for your words in the guide.${person?' If I get it wrong, I can pass you on to a person.':''} Your feedback will help us improve me and the guide.`;
 const more=ai?` If I get it wrong, I can pass you on to higher-carbon AI support${person?', or highest-carbon human support':''}.`:person?' If I get it wrong, I can pass you on to a person.':' If I get it wrong, tell us what you were looking for.';
 return `Hello, I’m Help. I’m a low-carbon, AI-free assistant that looks for your words in the guide.${more} Your feedback will help us improve me and the guide.`;
};
export const HELP_PLUS='With Plus, I can also pass you on to AI support, or to a person.';
export const HELP_NONE='I can’t find that in the guide. It may be there under a word I don’t know, so try one or two plain ones, such as “deadline” or “repeat”.';
export const HELP_GUESS='I’m not sure about this one, but it may help.';
export const HELP_GLAD='Thank you, I’m glad I could be of help.';
export const HELP_AGAIN='Not that, then. Put it another way and I’ll look again.';
export const HELP_THANKS='You’re welcome.';
// Asked who or what it is, it says its first words again; a greeting or thanks asks nothing of the guide.
export function aboutHelp(question:string):'help'|'thanks'|null{
 const q=fold(question);
 if(/^(?:(?:ok|great|cool|brilliant|perfect|lovely) )*(?:many )?(?:thanks|thank you|ta|cheers)(?: (?:help|very much|so much|a lot|that helped|for that))*$/.test(q))return'thanks';
 return /^(?:hi|hello|hey|good (?:morning|afternoon|evening))(?: (?:help|there))?$|^(?:who|what) (?:are|r) you\b|^are you (?:an? )?(?:real |actual )?(?:ai|bot|robot|human|person|agent|chatbot|stupid|clever|real|there)\b|^(?:is this|am i talking to) (?:an? )?(?:real )?(?:ai|bot|human|person)\b|^whats your name$/.test(q)?'help':null;
}
