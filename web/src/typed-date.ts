type TypedDate={title:string;phrase:string;at:number};
const DAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const SHORT:Readonly<Record<string,number>>={sun:0,mon:1,tue:2,tues:2,wed:3,thu:4,thur:4,thurs:4,fri:5,sat:6};
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const MONTH='jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const NUMBERS=['one','two','three','four','five','six','seven','eight','nine','ten'];
const DAY=`${DAYS.join('|')}|${Object.keys(SHORT).join('|')}`;
// 5 on its own, or 5:30 with no am or pm, is morning to one person and evening to another, so neither is a time here.
const TIME='(?:at )?(?:(?<h>1[0-2]|0?[1-9])(?:[:.](?<m>[0-5]\\d))? ?(?<ap>am|pm)|(?<H>0\\d|1\\d|2[0-3]|[89])[:.](?<M>[0-5]\\d)|(?<word>noon|midday))';
const datePart=(monthFirst:boolean)=>`(?<rel>today|tomorrow)|in (?<n>\\d{1,2}|an?|${NUMBERS.join('|')}) (?<unit>days?|weeks?)|(?:(?<wd>${DAY}),? )?(?:(?<d>\\d{1,2})(?:st|nd|rd|th)? (?<mon>${MONTH})${monthFirst?`|(?<mon2>${MONTH}) (?<d2>\\d{1,2})(?:st|nd|rd|th)?`:''})(?:,? (?<y>20\\d\\d))?|(?<day>${DAY})`;
const JOINS=/(?:^|\s)(?:(?:due|do) )?(?:by|on|due)$/i;
const ABOUT=new Set('about after and are around as be before between during each either else every except first for from had has have if into is last like me my next no not of only or our past per since some than that the their these this those till to until via was were when which while with without your vs v x'.split(' '));
// "Room 24", "iOS 18": the number is theirs, not a day's. "Seen today", "came today": what has happened already.
const NUMBERED=/^(?:android|chapter|class|draft|episode|flat|gate|grade|ios|item|level|macos|no\.?|number|page|part|phase|platform|question|room|round|season|section|stage|step|table|unit|version|vol\.?|volume|week|windows)$/i;
const GONE=/^(?:arrived|came|closed|did|failed|found|got|happened|learned|learnt|made|met|missed|opened|said|saw|seen|sent|spoke|started|went|written|wrote)$/i;
// Days that have a name of their own.
const NAMED=/(?:^|\s)(?:ash|big|black|blue|bloody|boxing|casual|cyber|easter|fat|freaky|girl|good|happy|holy|low|man|manic|maundy|orange|palm|pancake|ruby|shrove|small|spy|stormy|super|whit)$/i;
const order=(locale?:string):boolean=>{const parts=new Intl.DateTimeFormat(locale,{day:'numeric',month:'numeric'}).formatToParts(new Date(2026,11,24)).map(p=>p.type);return parts.indexOf('month')<parts.indexOf('day');};
const patterns=new Map<boolean,RegExp[]>();
function shapes(monthFirst:boolean):RegExp[]{
 let made=patterns.get(monthFirst);
 // A name can be given once in a pattern, so the time before the date is a pattern of its own.
 if(!made)patterns.set(monthFirst,made=[`(?:${datePart(monthFirst)})(?:,? ${TIME})?`,`${TIME},? (?:on )?(?:${datePart(monthFirst)})`].map(s=>new RegExp(`(?<=\\s)(?:${s})[.!]?$`,'i')));
 return made;
}
const capital=(s:string):boolean=>/^[A-Z]/.test(s);
export function typedDate(text:string,now=Date.now(),locale?:string):TypedDate|null{
 const line=text.trim();
 if(/[\r\n]/.test(line)||line.length>500||/^(?:what|why|how|who|where|when|which)\b/i.test(line)||line.endsWith('?'))return null;
 const found=shapes(order(locale)).map(p=>p.exec(line)).filter(m=>m!==null).sort((a,b)=>a.index-b.index)[0];if(!found)return null;
 const g=found.groups!,timed=!!(g.h||g.H||g.word),said=found[0].replace(/[.!]$/,'');
 let before=line.slice(0,found.index).trimEnd();
 const joined=JOINS.exec(before);if(joined)before=before.slice(0,joined.index).trimEnd();
 const words=before.split(/\s+/),last=words.at(-1)!;
 if(!before||/^\W+$/.test(last)||ABOUT.has(last.toLowerCase())&&!(g.d&&/\s(?:on|by) the$/i.test(before))||new RegExp(`^(?:${DAY}|today|tomorrow|${MONTH})s?[,/&]?$`,'i').test(last)&&!/^(?:may|mar|march|sat|sun|wed|mon)$/i.test(last))return null;
 if(g.d&&!joined&&NUMBERED.test(last)||/^today$/i.test(g.rel??'')&&!joined&&GONE.test(last))return null;
 before=before.replace(/\s(?:on|by) the$/i,'').replace(/[,;:]$|\s[-–—]$/,'').trimEnd();if(!/[\p{L}\p{N}]/u.test(before))return null;
 const today=new Date(now);let on:Date;
 const from=(days:number)=>new Date(today.getFullYear(),today.getMonth(),today.getDate()+days);
 if(g.rel){
  // "Read USA Today", "Watch Tomorrow": a capital in the middle of a title is a name.
  if(capital(g.rel))return null;
  on=from(g.rel.toLowerCase()==='today'?0:1);
 }else if(g.n){
  const n=/^\d/.test(g.n)?Number(g.n):/^an?$/i.test(g.n)?1:NUMBERS.indexOf(g.n.toLowerCase())+1,days=/^w/i.test(g.unit)?n*7:n;
  if(!n||(n===1)===/s$/i.test(g.unit)||days>60)return null;on=from(days);
 }else if(g.day){
  const name=g.day.toLowerCase(),full=DAYS.indexOf(name),day=full>=0?full:SHORT[name];
  if(NAMED.test(before))return null;
  // Sun, sat, wed and mon are words too: they need a time, or a capital after "on" or "by".
  if(full<0&&/^(?:sun|sat|wed|mon)$/.test(name)&&!timed&&!(joined&&capital(g.day)))return null;
  const ahead=(day-today.getDay()+7)%7;
  // Friday said on a Friday may be either.
  if(!ahead)return null;
  on=from(ahead);
 }else{
  const name=g.mon??g.mon2,month=MONTHS.indexOf(name.slice(0,3).toLowerCase()),d=Number(g.d??g.d2);
  if(/^(?:may|mar|march)$/.test(name))return null;
  const year=g.y?Number(g.y):today.getFullYear();on=new Date(year,month,d);
  if(!g.y&&on<from(0))on=new Date(year+1,month,d);
  if(on.getMonth()!==month||on.getDate()!==d||on<from(0))return null;
  // A day just gone, with no year, is more likely about that day than about next year's.
  if(!g.y&&on.getTime()-now>300*86400000)return null;
  if(g.wd){const w=g.wd.toLowerCase(),full=DAYS.indexOf(w);if((full>=0?full:SHORT[w])!==on.getDay())return null;}
 }
 if(timed){const hour=g.word?12:g.H?Number(g.H):Number(g.h)%12+(g.ap.toLowerCase()==='pm'?12:0);on.setHours(hour,Number(g.M??g.m??0));}
 else{on.setHours(17);if(on.getTime()<=now)on.setHours(23,59);}
 if(on.getTime()<=now)return null;
 return{title:before,phrase:(joined?joined[0].trim()+' ':'')+said,at:on.getTime()};
}
