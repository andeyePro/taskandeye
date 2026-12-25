import{count,here,instant,moveRow,refuse,type Move,type MoveRow}from'./move-in';

type Property={name:string;params:Record<string,string>;value:string};
type Component={name:string;properties:Property[];children:Component[]};
const plain=(s:string):string=>s.replace(/\\([\;,nN])/g,(_,c:string)=>c==='n'||c==='N'?'\n':c);
const list=(s:string):string[]=>s.split(/(?<!\\),/).map(plain).map(x=>x.trim()).filter(Boolean);
function parse(source:string,file:string):Component{
 const root:Component={name:'',properties:[],children:[]},open=[root];
 // A line that starts with a space or tab goes on from the one before it.
 for(const line of source.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n')){
  if(!line.trim())continue;
  const m=/^([A-Za-z0-9-]+)((?:;[A-Za-z0-9-]+=(?:"[^"]*"|[^";:]*)(?:,(?:"[^"]*"|[^";:]*))*)*):([\s\S]*)$/.exec(line);
  if(!m)return refuse(`“${file}” has a line that isn’t calendar text: “${line.slice(0,40)}”.`);
  const name=m[1].toUpperCase(),value=m[3];
  if(name==='BEGIN'){const c={name:value.trim().toUpperCase(),properties:[],children:[]};open.at(-1)!.children.push(c);open.push(c);}
  else if(name==='END'){if(open.length<2||open.pop()!.name!==value.trim().toUpperCase())refuse(`“${file}” is damaged or cut short.`);}
  else open.at(-1)!.properties.push({name,value,params:Object.fromEntries([...m[2].matchAll(/;([A-Za-z0-9-]+)=((?:"[^"]*"|[^";])*)/g)].map(p=>[p[1].toUpperCase(),p[2].replace(/^"|"$/g,'')]))});
 }
 if(open.length>1)refuse(`“${file}” is damaged or cut short.`);
 return root;
}
const moment=(p:Property|undefined):number|undefined=>{
 const m=p&&/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?$/.exec(p.value.trim());if(!m)return undefined;
 return instant(+m[1],+m[2],+m[3],m[4]?`${m[4]}:${m[5]}`:undefined,m[6]?'UTC':p.params.TZID||here());
};
const QUIET=new Set(['UID','DTSTAMP','SEQUENCE','LAST-MODIFIED','X-APPLE-SORT-ORDER','PERCENT-COMPLETE','X-COMMENT']);
const READ=new Set(['SUMMARY','DESCRIPTION','STATUS','COMPLETED','DUE','DTSTART','PRIORITY','CATEGORIES','RELATED-TO','CREATED','RRULE']);

export function readReminders(files:readonly {name:string;source:string}[]):Move{
 let events=0,repeating=0;
 const read=(file:{name:string;source:string}):MoveRow[]=>parse(file.source,file.name).children.filter(c=>c.name==='VCALENDAR').map(calendar=>{
  const named=calendar.properties.find(p=>p.name==='X-WR-CALNAME'),top=moveRow(named?plain(named.value):file.name.replace(/\.ics$/i,''));
  events+=calendar.children.filter(c=>c.name==='VEVENT').length;
  const byUid=new Map<string,MoveRow>(),parents:[MoveRow,string|undefined][]=[];
  for(const todo of calendar.children.filter(c=>c.name==='VTODO')){
   const get=(name:string)=>todo.properties.find(p=>p.name===name),value=(name:string)=>get(name)?.value.trim()??'';
   const due=moment(get('DUE')),made=moment(get('CREATED')),priority=+value('PRIORITY'),status=value('STATUS').toUpperCase(),kept:string[]=[];
   if(value('DUE')&&due===undefined)kept.push(`Due: ${value('DUE')}`);
   // Reminders writes DTSTART the same as DUE.
   if(value('DTSTART')&&value('DTSTART')!==value('DUE'))kept.push(`Start: ${value('DTSTART')}`);
   if(value('RRULE')){repeating++;kept.push(`Repeats: ${value('RRULE')}`);}
   for(const alarm of todo.children.filter(c=>c.name==='VALARM')){
    const part=(name:string)=>alarm.properties.find(p=>p.name===name),place=part('X-APPLE-STRUCTURED-LOCATION'),near=part('X-APPLE-PROXIMITY')?.value.toUpperCase();
    if(place)kept.push(`Reminder on ${near==='DEPART'?'leaving':'arriving at'} ${place.params['X-TITLE']??''} (${place.value})`);
    else if(part('TRIGGER')&&(due===undefined||moment(part('TRIGGER'))!==due))kept.push(`Reminder: ${part('TRIGGER')!.value}`);
   }
   for(const p of todo.properties)if(!QUIET.has(p.name)&&!READ.has(p.name)&&p.value.trim())kept.push(`${p.name}: ${plain(p.value)}`);
   if(made!==undefined)kept.push(`Created: ${new Date(made).toISOString().slice(0,10)}`);
   const state=status==='COMPLETED'||!status&&value('COMPLETED')?'done':status==='CANCELLED'?'dropped':'open';
   const row=moveRow(plain(value('SUMMARY')),{notes:plain(get('DESCRIPTION')?.value??''),state,finishedAt:state==='open'?undefined:moment(get('COMPLETED')),due,
    // Apple's 1 to 4 is High, 5 Medium, 6 to 9 Low, 0 none.
    importance:priority>=1&&priority<=4?'3':priority===5?'2':priority>=6&&priority<=9?'1.5':undefined,tags:todo.properties.filter(p=>p.name==='CATEGORIES').flatMap(p=>list(p.value)),kept});
   const uid=value('UID');if(uid)byUid.set(uid,row);
   parents.push([row,todo.properties.find(p=>p.name==='RELATED-TO'&&(p.params.RELTYPE??'PARENT').toUpperCase()==='PARENT')?.value.trim()]);
  }
  // A step goes under its task; one that would go round in a circle stays where it is.
  const over=new Map<MoveRow,MoveRow>();
  for(const [row,uid] of parents){
   const parent=uid?byUid.get(uid):undefined;let circle=false;for(let x=parent;x;x=over.get(x))if(x===row){circle=true;break;}
   if(parent&&!circle)over.set(row,parent);
   ((parent&&!circle?parent:top).children).push(row);
  }
  return top;
 }).filter(c=>c.children.length);
 const rows=files.flatMap(read);
 return{app:'Reminders',rows,left:[...repeating?[`${count(repeating,'task')} repeat${repeating===1?'s':''} in Reminders. How often is in ${repeating===1?'its':'their'} notes: set Repeat here.`]:[],...events?[`${count(events,'calendar event')} ${events===1?'is':'are'} left out: only reminders come in.`]:[]]};
}
