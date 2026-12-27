import{COMMANDS,commandShown}from'./commands';
import{SETTINGS,type Setting}from'./settings-registry';
import type{Action}from'./help-bot';
// The settings and commands Help may offer as a button: every setting, and the commands that open something. One that would
// change or remove a task is left for the person to press where it is.
const OPENS=['new-task','search','view-tree','view-priority','view-importance','view-urgency','view-blocked','wont-fit','time-view','where','time-available','shortcuts','start-date','deadline','aim','review','estimate','repeat','place','needs-first','assign','notes','tags','promised','share','move','add-time','template'];
const VAGUE=['workspace/name','devices/devices','about/ask','this-device/show-importance','backups/automatic','account/delete','agents/budget','devices/pair','this-device/time-and-i'];
export const helpActions=(shown:(s:Setting)=>boolean):Action[]=>[
 ...SETTINGS.filter(s=>shown(s)&&!VAGUE.includes(s.path)).map(s=>({kind:'setting' as const,id:s.path,name:s.name,explain:s.explain,words:s.synonyms??[]})),
 ...COMMANDS.filter(c=>OPENS.includes(c.id)&&commandShown(c)).map(c=>({kind:'command' as const,id:c.id,name:c.name,explain:'',words:c.words??[]})),
];
