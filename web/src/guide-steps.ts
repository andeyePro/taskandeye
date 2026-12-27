export type GuideLine={text:string;n?:true;only?:'phone'|'wide';ai?:boolean}|{backup:string}|{link:string;label:string}|{way:'assistant'|'claude'|'vibe';n:true;label:string;text:string};
type GuideStep={title:string;lines:readonly GuideLine[];ai?:true};
const planYear=(now:number):number=>{const d=new Date(now);return d.getFullYear()+(d.getMonth()||d.getDate()>=15?1:0);};
const PLANS='Work out what to do in {year}';
// A step's title whatever year it was made in.
export const stepName=(title:string):string=>title.replace(/^(Work out what to do in )\d{4}$/,'$1{year}');
// The two that teach the tired buttons.
export const TIRED_STEPS:readonly string[]=['Do some housework',PLANS];

const GUIDE_TITLE='Learn to use Task&I',GUIDE_PARENT:readonly GuideLine[]=[{text:'A few short steps, each a real task. Press › {next} at the top to begin.'},{text:'When every step is done, this guide moves to the archive.'}];
export const VIBE_PAGE='https://task.andeye.com/docs/agents/vibe-and-i/';
const LAST:readonly GuideLine[]=[{text:'Not sure what something does? Press ? {help}.'},{text:'That was the last step. Press the circle beside the title and you’re done.'}];
const GUIDE_STEPS:readonly GuideStep[]=[
 {title:'Tick this off',lines:[
  {text:'This is a task.'},
  {n:true,text:'Press the circle {circle} left of the task title to mark it complete.'},
  {n:true,text:'Press › {next} at the top left or bottom right. They take you to the highest priority thing to do next.'}]},
 {title:'Add a task below this one',lines:[
  {only:'phone',n:true,text:'Press the list button {tree} at the top left. Hold “Add a task below this one” there until buttons appear at the bottom. Press the first, {below} New task below.'},
  {only:'wide',n:true,text:'In the list on the left, click the title “Add a task below this one”, then press Return. A new line opens.'},
  {n:true,text:'Type something you need to do and press Return. That saves it. To add another, press Return once more.'},
  {n:true,text:'Press › {next} at the top to come back here.'},
  {n:true,text:'Press the circle beside the title to tick this off, then press › {next}.'}]},
 {title:'Do some housework',lines:[
  {text:'Some tasks need more energy than you have right now.'},
  {n:true,text:'If your body is too tired for housework, press the kettlebell {kettlebell} beside › at the top. You go on to something else, and this task comes back later, when you’ve had time to rest.'},
  {n:true,text:'If you’ve done some, press the circle beside the title instead, then press › {next}.'}]},
 {title:PLANS,lines:[
  {text:'Other tasks need a clear head.'},
  {n:true,text:'If your brain is too tired for this, press the light bulb {bulb} beside the kettlebell. You go on to something else, and this task comes back later, when you’ve had time to rest.'},
  {n:true,text:'If you’ve worked it out, press the circle beside the title instead, then press › {next}.'}]},
 {title:'Set a task’s importance',lines:[
  {text:'Importance is how much a task matters to you. With urgency, it decides what › {next} brings you next.'},
  {n:true,text:'Press the flag {flag} near the title.'},
  {n:true,text:'Under Importance, press the number after this task’s name, type 5 and press Return.'},
  {n:true,text:'The numbers multiply along the trail, so ×2 then ×5 makes 10. Raise a project and you raise everything in it.'},
  {n:true,text:'Every new task starts at 1. Give 2 to one that matters twice as much, and leave the rest alone.'},
  {n:true,text:'Close the panel, press the circle {circle} left of the title to mark this complete, then press › {next}.'}]},
 {title:'Write a message',lines:[
  {ai:true,text:'Each task has its own messages. Use them to leave yourself memos, to ask for help or to speak with an agent (or, in the future teams edition, to message a colleague about the task).'},
  {ai:false,text:'Each task has its own messages. Use them to leave yourself memos or to ask for help (or, in the future teams edition, to message a colleague about the task).'},
  {n:true,text:'In the box marked Message, at the bottom, write how this is going.'},
  {n:true,text:'Press the up arrow beside it {send}. Your message is now kept with this task.'},
  {n:true,text:'In the menu under that box, click {to} and select Help.'},
  {n:true,text:'Now ask “Can I keep a diary?”'},
  {n:true,text:'Press the circle {circle} left of “Write a message” to mark this complete, then press › {next}.'}]},
 {title:'Keep your tasks safe',lines:[
  {text:'Your tasks are kept in this browser. A backup is a second copy, in case the browser loses them.'},
  {n:true,text:'Press this button, then the purple one in the window that opens. What is already chosen there suits most people.'},
  {backup:'Set up backups'},
  {n:true,text:'Press the circle beside the title, then press › {next}.'}]},
 {title:'See what AI can do here',ai:true,lines:[
  {text:'There are three ways to have AI work with you on your tasks:'},
  {way:'assistant',n:true,label:'Buy credit for the built-in AI assistant',text:'This is the easiest to set up, but the most expensive.'},
  {way:'claude',n:true,label:'Connect your own Claude account',text:'You need Claude Pro or higher.'},
  {way:'vibe',n:true,label:'Connect your own Claude through free Vibe&I',text:'This is how we use Task&I, as an optimised way of running multiple containerised agents.'},
  ...LAST]},
];
const bare=(text:string):string=>text.replace('{to}','Myself').replace(/ ?\{\w+\}/g,'');
function plain(lines:readonly GuideLine[]):string{
 const out:string[]=[];let n=0;
 for(const l of lines){
  if('backup'in l){out.push(`Settings, Backups: ${l.backup}.`);continue;}
  if('link'in l){out.push(`${l.label}: ${l.link}`);continue;}
  if('way'in l){out.push(`${++n}. ${l.label}. ${l.text}${l.way==='vibe'?` ${VIBE_PAGE}`:''}`);continue;}
  const where=l.only==='phone'?'On a phone: ':l.only==='wide'?'On a computer: ':'';
  // One number for a line that is said two ways.
  if(l.n&&!(l.only==='wide'&&out.at(-1)?.includes('On a phone: ')))n++;
  out.push(`${l.n?`${n}. `:''}${where}${bare(l.text)}`);
 }
 return out.join('\n');
}
const stepsFor=(noAi:boolean):readonly GuideStep[]=>GUIDE_STEPS.filter(s=>!noAi||!s.ai);
// Without the step about AI the one before it is the last, and says so.
const linesOf=(s:GuideStep,noAi:boolean):readonly GuideLine[]=>(noAi&&s===stepsFor(true).at(-1)?[...s.lines.slice(0,-1),...LAST]:s.lines).filter(l=>!('ai'in l)||l.ai!==noAi);
type GuideText={title:string;context:string};
export const guideTexts=(noAi:boolean,now=Date.now()):{parent:GuideText;steps:GuideText[]}=>({parent:{title:GUIDE_TITLE,context:plain(GUIDE_PARENT)},steps:stepsFor(noAi).map(s=>({title:s.title.replace('{year}',String(planYear(now))),context:plain(linesOf(s,noAi))}))});
export const AI_STEP=GUIDE_STEPS.find(s=>s.ai)!.title;
// The lines whose plain words these are, exactly, or none.
let drawn:Map<string,readonly GuideLine[]>|undefined;
export const guideLines=(context:string):readonly GuideLine[]|undefined=>(drawn??=new Map([[plain(GUIDE_PARENT),GUIDE_PARENT],...[false,true].flatMap(noAi=>stepsFor(noAi).map(s=>[plain(linesOf(s,noAi)),linesOf(s,noAi)] as [string,readonly GuideLine[]]))])).get(context);
