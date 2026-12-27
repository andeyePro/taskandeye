import{aiHidden}from'./hide-ai';
import{declareFeatures,timestamp,type Workspace}from'./model';

// Where a command is used, and where its button can be pinned: the app's top bar, the open task's top bar, the message box.
export const PLACES=['app','task','message'] as const;
export type Place=typeof PLACES[number];
export const PLACE_NAMES:Record<Place,string>={app:'Top bar',task:'Task',message:'Message box'};
// click: the control it presses, the first that is there; press: the keys an older handler answers, sent to the focused element;
// needs, the control that must be there; act: app/commands.ts does it.
export type Run={click:string}|{press:string;needs?:string}|{act:'palette'|'back'|'forward'|'backups'|'strategy'|'customize'|'account'|'email'|'focus'|'end-focus'|'priority'|'task-time'|'task-needs'|'expand-steps'|'collapse-steps'|'connect-subtree'|'wont-fit'|'diary'|'to-diary'|'to-me'|'deny'|'new-task'|'check-denies'|'panel-side'|'panel-notes'|'panel-messages'};
export type Command={id:string;name:string;place:Place;key:string;run:Run;legacy?:true;fixed?:true;when?:'hosted';words?:readonly string[];controls?:string;list?:true};

export const COMMANDS:readonly Command[]=[
 {id:'palette',name:'All commands',place:'app',key:'Mod+KeyK',run:{act:'palette'},words:['palette','search','find','run','keys','shortcuts']},
 {id:'new-task',name:'New task',place:'app',key:'Alt+Shift+KeyN',run:{act:'new-task'},controls:'[data-command=new-task]',words:['add','create','capture']},
 {id:'next',name:'Next',place:'app',key:'Mod+Period',run:{click:'#next'},legacy:true,words:['my next task','what now']},
 {id:'next-in-list',name:'Next in list',place:'app',key:'Mod+Quote',run:{click:'#outline-next'},legacy:true,words:['down','outline']},
 {id:'back',name:'Back',place:'app',key:'Mod+BracketLeft',run:{act:'back'},controls:'#task-back',legacy:true,words:['previous','history']},
 {id:'forward',name:'Forward',place:'app',key:'Mod+BracketRight',run:{act:'forward'},controls:'#task-forward',legacy:true,words:['history']},
 {id:'tired-body',name:'Too tired: body',place:'app',key:'Alt+Comma',run:{click:'#energy-body'},legacy:true,words:['energy','physical']},
 {id:'tired-mind',name:'Too tired: mind',place:'app',key:'Alt+Slash',run:{click:'#energy-mind'},legacy:true,words:['energy','brain','mental']},
 {id:'search',name:'Search',place:'app',key:'Alt+Shift+KeyF',run:{press:'Mod+KeyF',needs:'#search'},words:['find','filter']},
 {id:'sidebar',name:'Show or hide side panel',place:'app',key:'Mod+Backslash',run:{act:'panel-side'},controls:'#phone-pane,[data-panel-rail=side]',words:['sidebar','list','all tasks','outline','pane']},
 {id:'notes-panel',name:'Show or hide notes',place:'app',key:'Mod+Shift+Digit1',run:{act:'panel-notes'},controls:'[data-panel-row=notes],[data-panel-rail=notes]',words:['panel','pane','task','only','full width','column']},
 {id:'messages-panel',name:'Show or hide messages',place:'app',key:'Mod+Shift+Digit2',run:{act:'panel-messages'},controls:'[data-panel-row=messages],[data-panel-rail=messages]',words:['panel','pane','conversation','chat','only','full width','column']},
 {id:'collapse-all',list:true,name:'Collapse all',place:'app',key:'Alt+Shift+ArrowLeft',run:{press:'Alt+Shift+ArrowLeft',needs:'#collapse-all'},legacy:true,words:['fold','close','outline']},
 {id:'outline-view',list:true,name:'Choose which tasks show',place:'app',key:'Mod+Shift+KeyE',run:{click:'.outline-menu-trigger'},words:['open','all','completed','review','filter','outline','view','side panel']},
 {id:'view-tree',list:true,name:'Tree view',place:'app',key:'Alt+Shift+Minus',run:{click:'[name=outline-order][value=tree]'},words:['side panel','outline','nested','order']},
 {id:'view-priority',list:true,name:'Priority view',place:'app',key:'Alt+Shift+Equal',run:{click:'[name=outline-order][value=priority]'},words:['side panel','ranked','order','sort']},
 {id:'view-importance',list:true,name:'Importance view',place:'app',key:'Mod+Shift+Semicolon',run:{click:'[name=outline-order][value=importance]'},words:['side panel','ranked','order','sort']},
 {id:'view-urgency',list:true,name:'Urgency view',place:'app',key:'Mod+Shift+Quote',run:{click:'[name=outline-order][value=urgency]'},words:['side panel','deadline','order','sort']},
 {id:'view-blocked',list:true,name:'Blocked view',place:'app',key:'Mod+Semicolon',run:{click:'[name=outline-order][value=blocked]'},words:['side panel','waiting','stuck','why','order']},
 {id:'wont-fit',name:'What won’t fit',place:'app',key:'Mod+Shift+Period',run:{act:'wont-fit'},words:['deadline','overload','too much','sums','maths','late']},
 {id:'time-view',name:'Time view',place:'app',key:'Mod+Shift+KeyY',run:{click:'#open-time-view'},words:['hours','log','spent','week']},
 {id:'diary',name:'Write in your diary',place:'app',key:'Mod+Slash',run:{act:'diary'},controls:'#open-diary',words:['diary','journal','entry','entries','note','today']},
 {id:'where',name:'Where I am',place:'app',key:'Alt+Shift+KeyW',run:{click:'#where-i-am'},words:['place','location','here']},
 {id:'time-available',name:'Time available',place:'app',key:'Alt+Shift+KeyV',run:{click:'#time-available'},words:['minutes','free','short','quick wins first']},
 {id:'end-focus',name:'End focus',place:'app',key:'Alt+Shift+Digit5',run:{act:'end-focus'},words:['defocus','stop','unfocus','all tasks']},
 {id:'waiting',name:'Waiting for replies',place:'app',key:'Alt+Shift+KeyR',run:{click:'#awaiting-open'},words:['awaiting','agents','answers']},
 {id:'undo',name:'Undo',place:'app',key:'Mod+KeyZ',run:{press:'Mod+KeyZ'},legacy:true,controls:'[data-history="undo"]'},
 {id:'redo',name:'Redo',place:'app',key:'Mod+Shift+KeyZ',run:{press:'Mod+Shift+KeyZ'},legacy:true,controls:'[data-history="redo"]'},
 {id:'settings',name:'Settings',place:'app',key:'Mod+Comma',run:{click:'#native-settings'},legacy:true,words:['preferences','options']},
 {id:'ask-help',name:'Ask Help',place:'app',key:'Alt+Equal',run:{click:'#ask-help'},words:['help','question','how do i','guide','stuck','bot','support']},
 {id:'shortcuts',name:'Keyboard shortcuts',place:'app',key:'Mod+Shift+Slash',run:{press:'Mod+Shift+Slash'},legacy:true,words:['help','keys','about']},
 {id:'check-denies',name:'Check every Deny again',place:'app',key:'Alt+Shift+BracketRight',run:{act:'check-denies'},when:'hosted',words:['deny','denials','tick','recheck','all']},
 {id:'customize',name:'Change keys and buttons',place:'app',key:'Alt+Shift+Digit8',run:{act:'customize'},words:['customise','pin','shortcuts','rebind','toolbar']},
 {id:'backups',name:'Backups',place:'app',key:'Alt+Shift+Digit9',run:{act:'backups'},words:['download','restore','import','export']},
 {id:'strategy',name:'Strategy',place:'app',key:'Alt+Shift+Digit0',run:{act:'strategy'},words:['next','quick wins','working hours']},
 {id:'people-filter',list:true,name:'Filter by people',place:'app',key:'Alt+Shift+Digit7',run:{click:'#outline-people-toggle'},words:['agents','assigned','who','outline']},
 {id:'show-archived',list:true,name:'Show archived',place:'app',key:'Alt+Shift+Semicolon',run:{click:'#show-archived-branches'},words:['archive','hidden','outline']},
 {id:'show-sums',list:true,name:'Show sums',place:'app',key:'Alt+Minus',run:{click:'#show-sums'},words:['priority','maths','calculation','importance','urgency','why','list']},
 {id:'app-more',name:'More in the top bar',place:'app',key:'Alt+Shift+Digit6',run:{click:'#native-toolbar-more'},words:['menu','overflow','phone']},
 {id:'account',name:'Account and sync',place:'app',key:'Mod+Shift+KeyK',run:{act:'account'},when:'hosted',words:['cloud','sync','sign in','plan']},
 {id:'email-to-task',name:'Email to task',place:'app',key:'Mod+Shift+KeyX',run:{act:'email'},when:'hosted',words:['address','forward','bcc','inbox','gmail','mail']},
 {id:'done',name:'Complete or reopen',place:'task',key:'Mod+KeyD',run:{click:'#done'},legacy:true,words:['done','finish','tick']},
 {id:'save',name:'Save',place:'task',key:'Mod+KeyS',run:{press:'Mod+KeyS',needs:'#edit-title'},legacy:true},
 {id:'timer',name:'Start or stop the timer',place:'task',key:'Alt+Shift+KeyC',run:{click:'#timer'},words:['clock','time','track']},
 {id:'focus',name:'Focus',place:'task',key:'Alt+Shift+Digit4',run:{act:'focus'},words:['concentrate','only','selected','these']},
 {id:'not-now',name:'Not now',place:'task',key:'Alt+Shift+KeyL',run:{click:'#later'},words:['later','snooze','hour']},
 {id:'add-step',name:'Add a step',place:'task',key:'Alt+Shift+KeyS',run:{click:'#add-step'},words:['subtask','child']},
 {id:'dates',name:'Time',place:'task',key:'Alt+Shift+KeyD',run:{act:'task-time'},controls:'[data-flag-heading="time"]',words:['dates and times','calendar','flag','deadline','start','estimate','repeat','review']},
 {id:'requirements',name:'Blockers',place:'task',key:'Alt+Shift+KeyQ',run:{act:'task-needs'},controls:'[data-flag-heading="needs"]',words:['requirements','flag','place','device','person','task','needs','needs first','blocked','dependency','predecessor','prerequisite','precedent','waiting for']},
 {id:'priority',name:'Priority',place:'task',key:'Alt+Shift+KeyP',run:{act:'priority'},controls:'#heading-priority',words:['flag','importance','urgency','schedule','status','calculator','breadcrumbs','trail']},
 {id:'start-date',name:'Start date',place:'task',key:'Alt+KeyS',run:{click:'#property-flag [data-property="start"]'},words:['set aside','until','later','dates']},
 {id:'deadline',name:'Deadline',place:'task',key:'Alt+KeyL',run:{click:'#property-flag [data-property="deadline"]'},words:['due','dates']},
 {id:'aim',name:'Target',place:'task',key:'Alt+KeyA',run:{click:'#property-flag [data-property="aim"]'},words:['aim to finish by','finish','soft','dates']},
 {id:'review',name:'Review on',place:'task',key:'Alt+KeyR',run:{click:'#property-flag [data-property="review"]'},words:['reminder','look again','dates']},
 {id:'estimate',name:'Estimate',place:'task',key:'Alt+KeyH',run:{click:'#property-flag [data-property="estimate"]'},words:['how long','minutes','duration']},
 {id:'repeat',name:'Repeat',place:'task',key:'Alt+KeyO',run:{click:'#property-flag [data-property="repeat"]'},words:['recurring','daily','weekly','monthly']},
 {id:'place',name:'Place',place:'task',key:'Alt+KeyW',run:{click:'#property-flag [data-property="place"]'},words:['where','location','requirements']},
 {id:'device',name:'Device',place:'task',key:'Alt+KeyC',run:{click:'#property-flag [data-property="device"]'},words:['computer','phone','mac','requirements']},
 {id:'needs-first',name:'Blocked by task',place:'task',key:'Alt+KeyB',run:{click:'#property-flag [data-property="needs"]'},words:['needs first','before','depends','dependency','predecessor','prerequisite','precedent','waiting for','requirements']},
 {id:'blocked',name:'Blocked or unblock',place:'task',key:'Alt+KeyK',run:{click:'#property-flag :is(#block,[data-unblock])'},words:['waiting','outside','requirements']},
 {id:'wait-steps',name:'Wait for steps, or stop waiting',place:'task',key:'Alt+KeyZ',run:{click:'#property-flag [data-wait-steps]'},words:['subtasks','children','requirements']},
 {id:'assign',name:'Assign',place:'task',key:'Alt+Shift+KeyG',run:{click:'#task-assignee'},words:['agent','who','person']},
 {id:'notes',name:'Go to notes',place:'task',key:'Alt+Shift+KeyJ',run:{click:'#jump-notes'},words:['notes','context']},
 {id:'messages',name:'Go to messages',place:'task',key:'Alt+Quote',run:{click:'#jump-messages'},words:['conversation','chat','message box','reply','down']},
 {id:'copy-link',name:'Copy link',place:'task',key:'Alt+KeyG',run:{click:'#share-task-copy'},words:['url','share','clipboard']},
 {id:'share-app',name:'Share with another app',place:'task',key:'Alt+KeyX',run:{click:'#share-task-system'},words:['send','share sheet','system']},
 {id:'tags',name:'Tags',place:'task',key:'Alt+KeyT',run:{click:'#property-overflow [data-property="tags"]'},words:['label','tag']},
 {id:'promised',name:'Promised to',place:'task',key:'Alt+KeyY',run:{click:'#property-overflow [data-property="promised"]'},words:['person','owe','commitment']},
 {id:'agent-project',name:'Agent project',place:'task',key:'Alt+KeyJ',run:{click:'#property-overflow [data-property="project"]'},words:['vibe','repository','folder']},
 {id:'expand-steps',list:true,name:'Expand all steps',place:'task',key:'Alt+Shift+Period',run:{act:'expand-steps'},words:['open','unfold','outline','subtasks']},
 {id:'collapse-steps',list:true,name:'Collapse all steps',place:'task',key:'Alt+Shift+Comma',run:{act:'collapse-steps'},words:['close','fold','outline','subtasks']},
 {id:'connect-subtree',name:'Connect subtree',place:'task',key:'Alt+Shift+Quote',run:{act:'connect-subtree'},words:['native','mac','project']},
 {id:'share',name:'Share',place:'task',key:'Alt+Shift+KeyX',run:{click:'#share-task-link'},words:['link','copy','send']},
 {id:'task-more',name:'More for this task',place:'task',key:'Alt+Shift+KeyM',run:{click:'#task-more'},words:['menu','overflow']},
 {id:'show-in-outline',list:true,name:'Show in outline',place:'task',key:'Alt+Shift+KeyO',run:{click:'#reveal-task'},words:['reveal','find','list']},
 {id:'move',name:'Move to',place:'task',key:'Alt+Shift+Digit2',run:{click:'#task-move>summary'},words:['parent','nest','reparent']},
 {id:'merge',name:'Merge into',place:'task',key:'Alt+Shift+Backslash',run:{click:'#task-merge>summary'},words:['combine','join','duplicate','same']},
 {id:'add-time',name:'Add time',place:'task',key:'Alt+Shift+KeyE',run:{click:'.manual-time>summary'},words:['log','manual','spent']},
 {id:'history',name:'Task history',place:'task',key:'Alt+Shift+KeyY',run:{click:'#task-history>summary'},words:['changes','log']},
 {id:'template',name:'New from template',place:'task',key:'Alt+Shift+Digit3',run:{click:'#template-new'},words:['template','copy','reuse','make']},
 {id:'abandon',name:'Abandon or reopen',place:'task',key:'Alt+Shift+KeyK',run:{click:'#abandon-task,#reopen-abandoned'},words:['drop','give up','restore']},
 {id:'archive',name:'Archive',place:'task',key:'Alt+Shift+KeyH',run:{click:'#archive-task'},words:['hide','put away']},
 {id:'delete',name:'Delete task',place:'task',key:'Alt+Shift+KeyZ',run:{click:'#delete-task'},words:['remove','erase']},
 {id:'open-email',name:'Open email',place:'task',key:'Alt+KeyV',run:{click:'.email-open'},when:'hosted',words:['view','gmail','mail','message']},
 {id:'email-reply',name:'Email: reply needed',place:'task',key:'Alt+KeyP',run:{click:'[data-email-choice="reply"]'},when:'hosted',words:['email','answer','mail']},
 {id:'email-read',name:'Email: read',place:'task',key:'Alt+KeyQ',run:{click:'[data-email-choice="read"]'},when:'hosted',words:['email','mail']},
 {id:'email-waiting',name:'Email: waiting for them',place:'task',key:'Mod+Shift+KeyU',run:{click:'[data-email-choice="waiting"]'},when:'hosted',words:['email','mail','reply']},
 {id:'send',name:'Send',place:'message',key:'Enter',run:{click:'#message-form .post-message'},legacy:true,fixed:true,words:['post','message']},
 {id:'send-and-next',name:'Send and next',place:'message',key:'Mod+Enter',run:{click:'#post-next'},legacy:true,words:['post','message','next']},
 {id:'note-to-self',name:'To Myself, and back',place:'message',key:'Alt+KeyM',run:{act:'to-me'},controls:'#message-to',legacy:true,words:['note to self','me','you','private','recipient']},
 {id:'to-diary',name:'To Diary, and back',place:'message',key:'Mod+Shift+Comma',run:{act:'to-diary'},words:['journal','entry','private','recipient']},
 {id:'deny-if-wrong',name:'Deny if wrong',place:'message',key:'Alt+Shift+Slash',run:{act:'deny'},controls:'#deny-chip,[data-reply-choice=deny]',words:['tick','check','believe','confirm','no reply']},
 {id:'attach',name:'Attach a picture',place:'message',key:'Alt+Shift+KeyU',run:{click:'#message-image-input'},words:['image','photo','screenshot','upload']},
 {id:'live',name:'Urgent message',place:'message',key:'Alt+Shift+Digit1',run:{click:'#live-mode'},words:['live','now','agent']},
];
// Those that are only about agents, which Hide AI leaves out (hide-ai.ts).
const ABOUT_AI=new Set(['waiting','check-denies','assign','agent-project','note-to-self','deny-if-wrong','live']);
export const commandShown=(c:Command):boolean=>(c.when!=='hosted'||!!globalThis.TASKANDEYE_HOSTED)&&!(aiHidden()&&ABOUT_AI.has(c.id));
export const commandById=(id:string):Command|undefined=>COMMANDS.find(c=>c.id===id);

const CODE=/^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9])|Period|Comma|Slash|Backslash|Quote|Semicolon|BracketLeft|BracketRight|Minus|Equal|Backquote|Enter|Space|Backspace|Delete|Escape|Tab|Arrow(?:Left|Right|Up|Down)|Home|End|PageUp|PageDown)$/;
// Keys are written Mod+Ctrl+Alt+Shift+<KeyboardEvent.code>, the modifiers in that order. Mod is ⌘ on a Mac, iPhone or iPad
// and Ctrl elsewhere; Ctrl is the Mac's own Control key. The code, not the character, so ⌥ (which changes the character) and
// any keyboard layout name the same key.
export function validChord(chord:string):boolean{
 const m=/^(Mod\+)?(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Za-z0-9]+)$/.exec(chord);
 return !!m&&CODE.test(m[5])&&(!!(m[1]||m[2]||m[3])||/^F\d/.test(m[5])||chord==='Enter');
}
const letters=(mods:string,keys:string)=>[...keys].map(k=>`${mods}Key${k}`);
const RESERVED_BOTH=new Set([
 ...letters('Mod+','ABCFGHIJLMNOPQRTUVWXY'),...letters('Mod+Shift+','ABCDFGHIJLMNOQRTVW'),
 ...[...'0123456789'].map(d=>`Mod+Digit${d}`),'Mod+Shift+Digit3','Mod+Shift+Digit4','Mod+Shift+Digit5','Mod+Shift+Digit6','Mod+Shift+Digit7','Mod+Shift+Digit8',
 'Mod+Equal','Mod+Minus','Mod+Shift+Equal','Mod+Shift+Minus','Mod+Tab','Mod+Shift+Tab','Mod+Space','Mod+Backquote','Mod+Shift+Backquote',
 'Mod+ArrowLeft','Mod+ArrowRight','Mod+ArrowUp','Mod+ArrowDown','Mod+Backspace','Mod+Delete','Mod+Shift+Backspace','Mod+Shift+Delete',
 'Mod+Shift+BracketLeft','Mod+Shift+BracketRight','Mod+Shift+Backslash','Mod+Home','Mod+End',
 'Alt+ArrowLeft','Alt+ArrowRight','Alt+ArrowUp','Alt+ArrowDown','Alt+Shift+ArrowRight','Alt+Shift+ArrowUp','Alt+Shift+ArrowDown','Alt+Backspace','Alt+Delete','Alt+Tab',
 'F1','F3','F5','F6','F7','F11','F12','Mod+F5','Shift+F10',
]);
// macOS: ⌃ moves between Spaces and opens Mission Control, ⌃Space and ⌃⌘Space change the input and show emoji, ⌃⌘F is full
// screen, ⌃⌘Q locks the screen, ⌥⌘ is the browsers' tools and ⌥⌘Escape is Force Quit; ⌥E, ⌥U, ⌥I, ⌥N and ⌥` start accents.
const RESERVED_APPLE=new Set([
 'Ctrl+ArrowLeft','Ctrl+ArrowRight','Ctrl+ArrowUp','Ctrl+ArrowDown','Ctrl+Space','Mod+Ctrl+Space','Mod+Ctrl+KeyF','Mod+Ctrl+KeyQ',
 ...letters('Mod+Alt+','ABCDEFHIJLMNPRSTUVW'),'Mod+Alt+Escape','Mod+Alt+Space','Mod+Alt+ArrowLeft','Mod+Alt+ArrowRight','Mod+Alt+Digit8',
 'Alt+KeyE','Alt+KeyU','Alt+KeyI','Alt+KeyN','Alt+Backquote',
]);
// Windows and the rest: Alt opens the browser's menu and address bar, Alt+Shift+A, B, I and T reach Chrome's toolbars and
// feedback, Ctrl+Alt is AltGr on many keyboards, and Ctrl+Shift+Escape opens Task Manager.
const RESERVED_OTHER=new Set([
 'Alt+F4','Alt+Space','Alt+Home','Alt+KeyD','Alt+KeyE','Alt+KeyF',...letters('Alt+Shift+','ABIT'),'Mod+Shift+Escape','Mod+PageUp','Mod+PageDown',
 ...letters('Mod+Alt+','ABCDEFGHIJKLMNOPQRSTUVWXYZ'),'Mod+Alt+Delete','Mod+KeyE','Mod+KeyK',
]);
// Ctrl+K: Chrome on Windows puts the address bar in search mode, but lets a page take it, as GitHub and Slack do; so ⌘K and Ctrl+K
// open All commands. It is the one key the list above names that a command may have, and only All commands has it.
const PAGE_MAY_TAKE=new Set(['Mod+KeyK']);
export function reserved(chord:string,apple:boolean):boolean{
 if(PAGE_MAY_TAKE.has(chord))return false;
 if(RESERVED_BOTH.has(chord))return true;
 // Ctrl is only a key of its own on Apple platforms; elsewhere it is Mod.
 if(!apple&&/(^|\+)Ctrl\+/.test(chord))return true;
 return (apple?RESERVED_APPLE:RESERVED_OTHER).has(chord);
}
export function chordProblem(chord:string):string|null{
 if(!validChord(chord)||!/(^|\+)(Mod|Ctrl|Alt)\+/.test(chord)&&!/^F\d/.test(chord))return'Add ⌘, Ctrl or ⌥ (Alt), so typing never runs a command.';
 if(reserved(chord,true)||reserved(chord,false))return'The browser or the system keeps those keys.';
 return null;
}

// The keys an event is: null for a lone modifier, while composing, or with a Windows key or AltGr held.
type KeyEventLike=Pick<KeyboardEvent,'code'|'metaKey'|'ctrlKey'|'altKey'|'shiftKey'|'isComposing'|'keyCode'>&{getModifierState?:(k:string)=>boolean};
export function eventChord(e:KeyEventLike,apple:boolean):string|null{
 if(e.isComposing||e.keyCode===229||!CODE.test(e.code)||e.getModifierState?.('AltGraph'))return null;
 if(!apple&&e.metaKey)return null;
 const mod=apple?e.metaKey:e.ctrlKey,ctrl=apple&&e.ctrlKey;
 return `${mod?'Mod+':''}${ctrl?'Ctrl+':''}${e.altKey?'Alt+':''}${e.shiftKey?'Shift+':''}${e.code}`;
}
const LABELS:Record<string,string>={Period:'.',Comma:',',Slash:'/',Backslash:'\\',Quote:"'",Semicolon:';',BracketLeft:'[',BracketRight:']',Minus:'-',Equal:'=',Backquote:'`',Space:'Space',Escape:'Esc',Tab:'Tab',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Home:'Home',End:'End',PageUp:'Page Up',PageDown:'Page Down'};
// The keycaps to show, in each platform's order: ⌃⌥⇧⌘ then the key on Apple platforms, Ctrl Alt Shift then the key elsewhere.
// Shift with / shows ?, as the key is printed.
export function chordCaps(chord:string,apple:boolean):string[]{
 const parts=chord.split('+'),code=parts.pop()!,has=(m:string)=>parts.includes(m),question=code==='Slash'&&has('Shift');
 const key=code.startsWith('Key')?code.slice(3):code.startsWith('Digit')?code.slice(5):question?'?':code==='Enter'?(apple?'↩':'Enter'):code==='Backspace'?(apple?'⌫':'Backspace'):code==='Delete'?(apple?'⌦':'Delete'):LABELS[code]??code;
 const shift=has('Shift')&&!question;
 return apple?[...has('Ctrl')?['⌃']:[],...has('Alt')?['⌥']:[],...shift?['⇧']:[],...has('Mod')?['⌘']:[],key]:[...has('Mod')?['Ctrl']:[],...has('Alt')?['Alt']:[],...shift?['Shift']:[],key];
}
export const chordText=(chord:string,apple:boolean):string=>chordCaps(chord,apple).join(apple?'':'+');
// The character a key gives, for an event sent to an older handler that reads event.key.
export function chordKey(chord:string):string{
 const parts=chord.split('+'),code=parts.pop()!,shift=parts.includes('Shift');
 if(code.startsWith('Key'))return shift?code.slice(3):code.slice(3).toLowerCase();
 if(code.startsWith('Digit'))return code.slice(5);
 if(code.startsWith('Arrow'))return code;
 if(code==='Slash'&&shift)return'?';
 if(code==='Period'&&shift)return'>';
 return LABELS[code]&&LABELS[code].length===1?LABELS[code]:code===`Space`?' ':code;
}

export type CommandPref={command:string;at:number;key?:string|null;pins?:Place[]};
const ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A newer build's command or place is kept as it is and passed over here, so an older device never refuses the workspace.
export function validateCommandPrefs(w:Pick<Workspace,'commandPrefs'>):void{
 const list:unknown=w.commandPrefs,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid keys and buttons. Nothing has been replaced.');
 for(const r of list){
  const keys=r&&typeof r==='object'&&!Array.isArray(r)?Object.keys(r):[];
  if(!keys.includes('command')||!keys.includes('at')||keys.some(k=>!['command','at','key','pins'].includes(k))||typeof r.command!=='string'||!ID.test(r.command)||seen.has(r.command)||!timestamp(r.at)
   ||r.key!==undefined&&r.key!==null&&(typeof r.key!=='string'||!validChord(r.key))
   ||r.pins!==undefined&&(!Array.isArray(r.pins)||r.pins.some((p:unknown)=>typeof p!=='string'||!ID.test(p))||new Set(r.pins).size!==r.pins.length))throw new Error('Invalid key or button choice. Nothing has been replaced.');
  seen.add(r.command);
 }
}
const prefOf=(w:Pick<Workspace,'commandPrefs'>,id:string)=>w.commandPrefs?.find(r=>r.command===id);
export function commandKey(w:Pick<Workspace,'commandPrefs'>,c:Command):string|null{
 const r=prefOf(w,c.id);return c.fixed||r?.key===undefined?c.key:r.key;
}
export function commandPins(w:Pick<Workspace,'commandPrefs'>,c:Command):Place[]{
 const pins=prefOf(w,c.id)?.pins??[];return PLACES.filter(p=>pins.includes(p));
}
// The command these keys run now, if any.
export function commandFor(w:Pick<Workspace,'commandPrefs'>,chord:string):Command|undefined{
 return COMMANDS.find(c=>commandKey(w,c)===chord);
}
function write(w:Workspace,id:string,change:{key?:string|null;pins?:Place[]},now:number):void{
 const before=prefOf(w,id),next:CommandPref={command:id,at:Math.max(now,(before?.at??-1)+1)};
 const key='key' in change?change.key:before?.key,pins='pins' in change?change.pins:before?.pins;
 const c=commandById(id);
 if(key!==undefined&&!(c&&key===c.key))next.key=key;
 if(pins!==undefined&&pins.length)next.pins=pins;
 const rest=(w.commandPrefs??[]).filter(r=>r.command!==id);
 w.commandPrefs=next.key===undefined&&next.pins===undefined&&!before?rest:[...rest,next];
 declareFeatures(w);
}
export type KeyChange={changed:boolean;problem?:string;took?:Command};
export function setCommandKey(w:Workspace,id:string,chord:string|null|undefined,now:number):KeyChange{
 const c=commandById(id);if(!c||c.fixed)return{changed:false,problem:'Those keys cannot be changed.'};
 const wanted=chord===undefined?c.key:chord;
 if(wanted!==null&&wanted!==c.key){const problem=chordProblem(wanted);if(problem)return{changed:false,problem};}
 if(commandKey(w,c)===wanted)return{changed:false};
 const holder=wanted===null?undefined:COMMANDS.find(o=>o!==c&&commandKey(w,o)===wanted);
 if(holder?.fixed)return{changed:false,problem:`Those keys are ${holder.name}.`};
 if(holder)write(w,holder.id,{key:null},now);
 write(w,id,{key:chord===undefined?c.key:chord},now);
 return{changed:true,...holder?{took:holder}:{}};
}
export function setCommandPinned(w:Workspace,id:string,place:Place,pinned:boolean,now:number):boolean{
 const c=commandById(id);if(!c)return false;
 const pins=commandPins(w,c);if(pins.includes(place)===pinned)return false;
 write(w,id,{pins:pinned?PLACES.filter(p=>p===place||pins.includes(p)):pins.filter(p=>p!==place)},now);return true;
}
// Words a search looks in: the name, the synonyms and the place.
const words=(text:string):string[]=>text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').split(/[^a-z0-9]+/).filter(Boolean);
// The commands whose words start with every word typed, those matching on their name first, in list order otherwise.
export function searchCommands(query:string,list:readonly Command[]=COMMANDS):Command[]{
 const asked=words(query);if(!asked.length)return[...list];
 return list.map((c,i)=>{const name=words(c.name),all=[...name,...(c.words??[]).flatMap(words),...words(PLACE_NAMES[c.place])];
  return{c,i,ok:asked.every(a=>all.some(w=>w.startsWith(a))),named:asked.every(a=>name.some(w=>w.startsWith(a)))};})
  .filter(x=>x.ok).sort((a,b)=>Number(b.named)-Number(a.named)||a.i-b.i).map(x=>x.c);
}
// The workspace whose keys are shown, for views drawn without the app's state (About's keyboard card). app/commands.ts keeps it.
export const shownPrefs:{w:Pick<Workspace,'commandPrefs'>}={w:{}};
