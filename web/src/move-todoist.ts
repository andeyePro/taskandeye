import{count,instant,moveRow,refuse,type Move,type MoveRow}from'./move-in';

type Source={name:string;source:string;modified:number};
// RFC 4180: quoted fields may hold commas, line breaks and doubled quotes.
export function csvRows(source:string,file:string):string[][]{
 const rows:string[][]=[],text=source.replace(/^\ufeff/,'');let row:string[]=[],field='',quoted=false,wasQuoted=false;
 const end=()=>{row.push(field);field='';wasQuoted=false;},line=()=>{end();rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c!=='"')field+=c;else if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}
  else if(c==='"'&&field===''&&!wasQuoted)quoted=wasQuoted=true;
  else if(c===',')end();
  else if(c==='\n')line();
  else if(c!=='\r'||text[i+1]!=='\n')field+=c;
 }
 if(quoted)refuse(`“${file}” is cut short: a quotation mark is never closed.`);
 if(field||row.length)line();
 return rows;
}
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const month=(word:string):number=>MONTHS.indexOf(word.slice(0,3).toLowerCase())+1;
export function todoistDate(words:string,zone:string,made:number):number|undefined{
 const m=/^(.*?)(?:[\sT]+(?:@\s*|at\s+)?(\d{1,2})(?::(\d\d))?(?::\d\d(?:\.\d+)?)?\s*(am|pm)?)?$/i.exec(words.trim())!;
 let[,day,hour,minute,half]=m;
 // "Dec 31" ends in a number that is the day and not an hour.
 if(hour!==undefined&&minute===undefined&&!half){day=words.trim();hour=undefined as unknown as string;}
 let clock:string|undefined;
 if(hour!==undefined){let h=+hour;if(half){if(h<1||h>12)return undefined;h=h%12+(half.toLowerCase()==='pm'?12:0);}clock=`${String(h).padStart(2,'0')}:${minute??'00'}`;}
 const iso=/^(\d{4})-(\d\d)-(\d\d)$/.exec(day),first=/^(\d{1,2})\s+([a-z]{3,9})\.?,?(?:\s+(\d{4}))?$/i.exec(day),second=/^([a-z]{3,9})\.?\s+(\d{1,2}),?(?:\s+(\d{4}))?$/i.exec(day);
 if(iso)return instant(+iso[1],+iso[2],+iso[3],clock,zone||undefined);
 const named=first??second;if(!named)return undefined;
 const word=first?first[2]:second![1],d=+(first?first[1]:second![2]),mo=month(word);
 if(!mo||!/^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i.test(word))return undefined;
 if(named[3])return instant(+named[3],mo,d,clock,zone||undefined);
 const year=new Date(made).getFullYear();
 return[year-1,year,year+1].map(y=>instant(y,mo,d,clock,zone||undefined)).filter(x=>x!==undefined).sort((a,b)=>Math.abs(a-made)-Math.abs(b-made))[0];
}
// A comment's attachment is written inside it as [[file {json}]]: shown by its name and address.
const attachments=(text:string):string=>text.replace(/\[\[file (\{[\s\S]*?\})\]\]/g,(all,json:string)=>{
 try{const f=JSON.parse(json) as Record<string,unknown>,url=[f.file_url,f.url].find(x=>typeof x==='string'),name=[f.file_name,f.title].find(x=>typeof x==='string');return url||name?[name,url].filter(Boolean).join(': '):all;}catch{return all;}
});
const person=(s:string):string=>s.replace(/\s*\(\d+\)$/,'').trim();
const USED=['TYPE','CONTENT','DESCRIPTION','PRIORITY','INDENT','AUTHOR','RESPONSIBLE','DATE','DATE_LANG','TIMEZONE','DURATION','DURATION_UNIT','DEADLINE','DEADLINE_LANG'];
const IMPORTANCE={1:'3',2:'2',3:'1.5'} as const;

export function readTodoist(files:readonly Source[]):Move{
 let unread=0,repeating=0,comments=0;
 const project=(file:Source):MoveRow=>{
  const [head,...body]=csvRows(file.source,file.name),columns=head.map(h=>h.trim().toUpperCase());
  // "Work [2203306141].csv" in a backup.
  const top=moveRow(file.name.replace(/\.csv$/i,'').replace(/\s*\[[^\]]*\]$/,''));
  if(!columns.includes('INDENT')||!columns.includes('PRIORITY'))refuse(`“${file.name}” has no INDENT or PRIORITY column, so it isn’t a Todoist export.`);
  const authors=new Set(body.filter(r=>r[0]?.trim().toLowerCase()==='task').map(r=>r[columns.indexOf('AUTHOR')]).filter(Boolean));
  let under=top,last=top,open:MoveRow[]=[];
  body.forEach((cells,i)=>{
   if(cells.every(c=>!c.trim()))return;
   const get=(name:string):string=>{const at=columns.indexOf(name);return at<0?'':cells[at]??'';},type=get('TYPE').trim().toLowerCase(),content=get('CONTENT');
   // A column this reader does not know is kept in words.
   const more=columns.flatMap((c,k)=>c&&!USED.includes(c)&&cells[k]?.trim()?[`${c}: ${cells[k].trim()}`]:[]);
   if(type==='meta'){top.kept.push(...content.trim()?[content.trim()]:[],...more);if(get('DESCRIPTION'))top.notes=get('DESCRIPTION');return;}
   if(type==='section'){under=last=moveRow(content,{notes:get('DESCRIPTION'),kept:more});top.children.push(under);open=[];return;}
   if(type==='note'){
    comments++;
    const at=Date.parse(get('DATE')),who=person(get('AUTHOR'));
    last.kept.push(`Comment${who?` by ${who}`:''}${Number.isNaN(at)?get('DATE')&&`, ${get('DATE')}`:`, ${new Date(at).toISOString().slice(0,10)}`}: ${attachments(content).trim()}`,...more);return;
   }
   if(type!=='task')refuse(`“${file.name}”, row ${i+2}: Task&I doesn’t know the type “${type.slice(0,40)}”.`);
   const kept:string[]=[],tags:string[]=[],zone=get('TIMEZONE').trim();
   const title=content.replace(/(^|\s)@([^\s@]+)/g,(_,space:string,label:string)=>{tags.push(label);return space;});
   const date=(name:'DATE'|'DEADLINE',label:string):number|undefined=>{
    const words=get(name).trim();if(!words)return undefined;
    const ms=todoistDate(words,zone,file.modified);
    const repeats=/^(every|after|daily|weekly|monthly|yearly)\b/i.test(words);
    if(ms===undefined){if(repeats)repeating++;else unread++;}
    if(ms===undefined||!/^\d{4}-/.test(words))kept.push(`${repeats?'Repeats':label}: ${words}`);
    return ms;
   };
   const due=date('DATE','Date'),deadline=date('DEADLINE','Deadline');
   const minutes=/^\d+$/.test(get('DURATION').trim())?+get('DURATION'):0,unit=get('DURATION_UNIT').trim().toLowerCase();
   const estimate=minutes>0&&minutes<=527040&&/^(minutes?)?$/.test(unit)?minutes:undefined;
   if(get('DURATION').trim()&&!/^none$/i.test(get('DURATION').trim())&&estimate===undefined)kept.push(`Duration: ${get('DURATION').trim()} ${unit}`.trim());
   if(get('RESPONSIBLE').trim())kept.push(`Assigned to: ${person(get('RESPONSIBLE'))}`);
   if(authors.size>1&&get('AUTHOR'))kept.push(`Added by: ${person(get('AUTHOR'))}`);
   const row=moveRow(title.trim()?title:content,{notes:get('DESCRIPTION'),due:deadline??due,aim:deadline!==undefined?due:undefined,estimate,tags,kept:[...kept,...more],importance:IMPORTANCE[get('PRIORITY').trim() as unknown as 1]});
   const level=Math.min(Math.max(1,Math.trunc(Number(get('INDENT')))||1),open.length+1);
   open=open.slice(0,level-1);(open.at(-1)??under).children.push(row);open.push(row);last=row;
  });
  return top;
 };
 const rows=files.map(project).filter(p=>p.children.length||p.notes||p.kept.length);
 const left=['Todoist’s export has no finished tasks.',...repeating?[`${count(repeating,'task')} repeat${repeating===1?'s':''} in Todoist. How often is in ${repeating===1?'its':'their'} notes: set Repeat here.`]:[],...unread?[`${count(unread,'date')} couldn’t be read and ${unread===1?'is':'are'} in the notes.`]:[],...comments?[`${count(comments,'comment')} ${comments===1?'goes':'go'} in the notes.`]:[]];
 return{app:'Todoist',rows,left};
}
