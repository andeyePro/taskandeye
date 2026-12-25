const DAYS=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'],MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const FEASTS:Readonly<Record<string,string>>={'christmas eve':'12-24','christmas day':'12-25','boxing day':'12-26','new year’s eve':'12-31','new year’s day':'01-01'};
const MONTH='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)',YEAR='(?:,?\\s+(\\d{4}))?';
const DAY=`(?:(christmas eve|christmas day|boxing day|new year’s eve|new year’s day)|(\\d{4}-\\d\\d-\\d\\d)|(?:(?:${DAYS.map(d=>`${d.slice(0,3)}(?:${d.slice(3)})?`).join('|')}),?\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}${YEAR}|${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?${YEAR}|(${DAYS.join('|')})|(tomorrow))(?![\\p{L}\\p{N}])`;
const ON=new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:(?:only\\s+)?on|not\\s+(?:before|until|till)|wait\\s+(?:until|till))\\s+${DAY}`,'iu'),HOLD=new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:(?:do\\s+(?:this|it)\\s+|only\\s+)on|not\\s+(?:before|until|till)|wait\\s+(?:until|till))\\s+${DAY}`,'iu'),TOMORROW=/(?:^|[^\p{L}\p{N}])(tomorrow)(?![\p{L}\p{N}])/iu;
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);
function dayIn(text:string,today:string,when:RegExp):{day:string;words:string}|null{
 const m=when.exec(text.replace(/'/g,'’'));if(!m)return null;
 const[,feast,date,d1,m1,y1,m2,d2,y2,week]=m,start=Date.parse(today+'T00:00:00Z'),year=Number(today.slice(0,4));
 // A day with no year is the next one of that date.
 const next=(md:string,y?:string):string|null=>{
  for(const n of y?[Number(y)]:[year,year+1]){const day=`${n}-${md}`,ms=Date.parse(day+'T00:00:00Z');if(Number.isFinite(ms)&&iso(ms)===day&&(y||day>=today))return day;}
  return null;
 };
 const at=(month:string,day:string)=>`${String(MONTHS.indexOf(month.toLowerCase().slice(0,3))+1).padStart(2,'0')}-${day.padStart(2,'0')}`;
 const day=feast?next(FEASTS[feast.toLowerCase()]!):date?next(date.slice(5),date.slice(0,4)):d1?next(at(m1!,d1),y1):d2?next(at(m2!,d2),y2):week?iso(start+(DAYS.indexOf(week.toLowerCase())-new Date(start).getUTCDay()+7)%7*86400000):iso(start+86400000);
 return day&&day>today?{day,words:m[0].replace(/^[^\p{L}\p{N}]+/u,'').trim()}:null;
}
// The later day named, with the words that name it; null for none, today or a day gone by.
export function namedDay(t:{title?:string|undefined;action?:string|undefined;notes?:string|undefined},today:string):{day:string;words:string}|null{
 for(const text of[t.title,t.action])if(text){const found=dayIn(text,today,ON)??(TOMORROW.test(text)&&!/\b(?:by|before|for|until)\s+tomorrow/i.test(text)?{day:iso(Date.parse(today+'T00:00:00Z')+86400000),words:'tomorrow'}:null);if(found)return found;}
 return t.notes?dayIn(t.notes,today,HOLD):null;
}
