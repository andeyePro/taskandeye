import{STRATEGY_KEY}from'./strategy';

export type Scope='device'|'all'|'account'|'browser';
export const SCOPE_WORDS:Record<Scope,string>={device:'This device',all:'All your devices',account:'Account',browser:'This browser'};
const SHOW_AGENT_STRATEGY=true;
export type StrategyRow='quick'|'margin'|'hours'|'ranking'|'habit'|'ask'|'schedule'|'budget'|'silence'|'notify';
export type Sheet='backups'|'backups-more'|'backup-plan'|'strategy'|'about'|'shortcuts'|'help'|'account'|'agents'|'you'|'devices'|'pair'|'passkeys'|'email'|'recovery'|'sign-out'|'delete-account'|'time-and-i'|'move-in'|'keep-safe'|'how-to-connect';
export type Control=
 |{kind:'strategy';row:StrategyRow}
 |{kind:'switch';id:'window-title'|'scroll-log'|'focus-time'|'away-apps'|'away-idle'|'step-arrows'|'show-importance'|'problem-reports'|'diary-readable'|'show-side-panel'|'show-notes'|'show-messages'|'hide-ai'}
 |{kind:'action';id:'reset-sidebar'|'reset-panels'|'copy-scroll-log';label:string}
 |{kind:'sheet';open:Sheet}
 |{kind:'link';href:string;chat?:true}
 // Drawn in the row itself: the Devices editor (app/settings-devices.ts), which settings.ts loads when the row shows.
 |{kind:'editor';id:'devices'|'places'|'commands'|'time'|'time-and-i'|'deny'};
export type When='hosted'|'hosted-mac'|'touch'|'wide'|'numbers'|'logging'|'clearable';
export type Setting={path:string;name:string;explain:string;scope:Scope;control:Control;synonyms?:readonly string[];words?:readonly string[];
 usedIn?:string;keys?:readonly string[];fields?:readonly string[];when?:When;
 movesHere?:true;
};
export type Category={path:string;name:string;explain:string;when?:When};

export const HIDE_AI='workspace/hide-ai';
export const CATEGORIES:readonly Category[]=[
 {path:'strategy',name:'Next and Strategy',explain:'How Next chooses your next task.'},
 {path:'agents',name:'Agents',explain:'Who can work on your tasks, and what they may do.',when:'hosted'},
 {path:'people',name:'People',explain:'Names, colours and pictures in conversations.',when:'hosted'},
 {path:'devices',name:'Devices',explain:'The computers and phones you do your tasks on.'},
 {path:'places',name:'Places',explain:'Where you do your tasks: Studio, Home.'},
 {path:'account',name:'Account and security',explain:'Your plan, and how you sign in and unlock.',when:'hosted'},
 {path:'backups',name:'Backups',explain:'Copies of your tasks you keep yourself.'},
 {path:'workspace',name:'Workspace',explain:'This set of tasks.'},
 {path:'this-device',name:'This device',explain:'How Task&I behaves here.'},
 {path:'commands',name:'Keys and buttons',explain:'A key for every command, and the buttons you pin.'},
 {path:'about',name:'About',explain:'Shortcuts, source and licence.'},
];
const STRATEGY={usedIn:'Strategy',keys:[STRATEGY_KEY],scope:'device'} as const;
const ON_OFF=['on','off','switch'] as const;
export const SETTINGS:readonly Setting[]=/* @__PURE__ */(():Setting[]=>[
 {...STRATEGY,path:'strategy/quick-wins',name:'Quick wins',explain:'How short a task counts as one. The clock at the top puts them first.',control:{kind:'strategy',row:'quick'},synonyms:['short','small','fast','momentum','minutes','first'],words:['2m','3m','5m','10m','15m']},
 {...STRATEGY,path:'strategy/start-early',name:'Start early',explain:'How early a deadline brings its task back to Next.',control:{kind:'strategy',row:'margin'},synonyms:['deadline','margin','due','late'],words:['auto','30m','2h','1d']},
 {...STRATEGY,path:'strategy/working-hours',name:'Working hours',explain:'The hours you work. Next counts only these before a deadline.',control:{kind:'strategy',row:'hours'},scope:'all',fields:['strategyShared'],synonyms:['work','time','day','week','office'],when:'numbers'},
 {...STRATEGY,path:'strategy/rank-by',name:'Rank by',explain:'Multiply: importance times the tasks above it. Own: its own only.',control:{kind:'strategy',row:'ranking'},scope:'all',fields:['strategyShared'],synonyms:['importance','priority','order','sort'],words:['multiply','own']},
 {...STRATEGY,path:'strategy/still-doing',name:'Still doing?',explain:'Next asks about tasks nothing has changed on for this long.',control:{kind:'strategy',row:'ask'},synonyms:['stale','untouched','old','archive','forgotten'],words:['off','30d','60d','90d']},
 {...STRATEGY,path:'strategy/schedule',name:'Schedule',explain:'Give a top-level task more or less weight at set times.',control:{kind:'strategy',row:'schedule'},synonyms:['context','weekend','evening','rule','family','work']},
 {path:'agents/connected',movesHere:true,name:'Connected agents',explain:'Connect Claude, Codex or Time&I, and choose what each can see.',scope:'account',control:{kind:'sheet',open:'agents'},synonyms:['claude','codex','ai','assistant','connect','disconnect','skill'],when:'hosted'},
 {path:'agents/how',name:'How to connect an agent',explain:'Every step, from Help: Claude, Codex, Mistral or another.',scope:'device',control:{kind:'sheet',open:'how-to-connect'},synonyms:['mistral','help','steps','instructions'],when:'hosted'},
 {path:'agents/allowed',movesHere:true,name:'Allowed without asking',explain:'What each kind of agent may change without asking you first.',scope:'all',control:{kind:'sheet',open:'agents'},fields:['agentAuthority'],synonyms:['permission','authority','grant','trust'],when:'hosted'},
 {path:'agents/eta-after',movesHere:true,name:'Ask for an ETA',explain:'When Task&I asks a working agent how long it will be.',scope:'device',control:{kind:'sheet',open:'agents'},keys:['taskandeye-eta-after'],synonyms:['eta','estimate','how long','working','minutes'],when:'hosted'},
 ...SHOW_AGENT_STRATEGY?[
  {path:'agents/deny-checks',name:'Check every Deny again',explain:'Ask your agents whether all they ticked is still right.',scope:'all',control:{kind:'editor',id:'deny'},fields:['denySchedule'],synonyms:['deny','denials','denies','tick','recheck','schedule','check all','still true'],when:'hosted'},
  {...STRATEGY,path:'agents/budget',name:'Budget',explain:'Credit windows an agent may spend on one task.',control:{kind:'strategy',row:'budget'},synonyms:['credit','cost','spend','allowance','windows','limit'],when:'hosted'},
  {...STRATEGY,path:'agents/default-on-silence',name:'Default on silence',explain:'With no answer in time, an agent may go ahead with its stated default.',control:{kind:'strategy',row:'silence'},synonyms:['answer','question','wait','proceed','silence'],when:'hosted'},
  {...STRATEGY,path:'agents/urgent-notifications',name:'Urgent notifications',explain:'A notification when an agent’s question must be answered now.',control:{kind:'strategy',row:'notify'},synonyms:['notify','alert','question','banner','notification'],words:ON_OFF,when:'hosted'},
 ] satisfies Setting[]:[],
 {path:'people/you',movesHere:true,name:'Myself',explain:'Your name, colour and picture.',scope:'all',control:{kind:'sheet',open:'you'},fields:['participants'],synonyms:['me','you','name','colour','color','photo','avatar','emoji','face','picture','initials'],when:'hosted'},
 {path:'people/agents',movesHere:true,name:'Each agent',explain:'An agent’s name, colour and picture.',scope:'all',control:{kind:'sheet',open:'agents'},fields:['participants'],synonyms:['claude','codex','name','colour','color','photo','avatar','emoji','face','picture'],when:'hosted'},
 {path:'devices/devices',movesHere:true,name:'Devices',explain:'Your devices by name, and the kinds the Device list offers.',scope:'all',control:{kind:'editor',id:'devices'},fields:['deviceNames','unlinkedDevices','deviceKinds'],synonyms:['mac','iphone','ipad','laptop','phone','computer','rename','remove','name']},
 {path:'places/places',name:'Places',explain:'Your places by name, and the link a phone opens when you arrive.',scope:'all',control:{kind:'editor',id:'places'},fields:['places'],synonyms:['studio','home','office','where','location','arrive','arrival','geofence','shortcut','here','gps']},
 {path:'devices/pair',movesHere:true,name:'Add a device',explain:'Approve a new device with its code.',scope:'account',control:{kind:'sheet',open:'pair'},synonyms:['pair','pairing','qr','code','mac','iphone','laptop','phone','new'],when:'hosted'},
 {path:'account/plan',movesHere:true,name:'Plan and sync',explain:'Your subscription, and syncing your tasks.',scope:'account',control:{kind:'sheet',open:'account'},synonyms:['billing','subscription','subscribe','pay','payment','price','upgrade','cloud','storage','sync','syncing'],when:'hosted'},
 {path:'account/email-to-task',movesHere:true,name:'Email to task',explain:'Your private address: forward or BCC an email to it and it becomes a task.',scope:'account',control:{kind:'sheet',open:'email'},synonyms:['email','mail','forward','bcc','inbox','gmail','address'],when:'hosted'},
 {path:'account/passkeys',movesHere:true,name:'Passkeys',explain:'The passkeys that sign you in, and adding one.',scope:'account',control:{kind:'sheet',open:'passkeys'},synonyms:['sign in','login','face id','touch id','password','security'],when:'hosted'},
 {path:'account/recovery-key',movesHere:true,name:'Recovery key',explain:'The key that gets you back in if every device is lost.',scope:'account',control:{kind:'sheet',open:'recovery'},synonyms:['lost','recover','replace','security','protected'],when:'hosted'},
 {path:'account/sign-out',movesHere:true,name:'Sign out',explain:'Your tasks leave this device and come back when you sign in.',scope:'account',control:{kind:'sheet',open:'sign-out'},synonyms:['log out','logout','leave'],when:'hosted'},
 {path:'account/delete',movesHere:true,name:'Delete account',explain:'Your account and its tasks, everywhere, and any subscription.',scope:'account',control:{kind:'sheet',open:'delete-account'},synonyms:['close','erase','remove','cancel','gdpr','privacy'],when:'hosted'},
 {path:'backups/automatic',name:'Automatic backups',explain:'A backup every day or week, and when the last one was. Free.',scope:'device',control:{kind:'sheet',open:'backup-plan'},synonyms:['schedule','daily','weekly','encrypt','password','folder','icloud'],when:'hosted'},
 {path:'backups/download-restore',name:'Download, restore and import',explain:'A backup file now, or your tasks back from one.',scope:'device',control:{kind:'sheet',open:'backups'},keys:['taskandeye.beta.last-backup.v1.*'],synonyms:['export','file','opml','outline','time log','csv'],words:['download','restore','import']},
 {path:'backups/move-in',name:'Move in from another app',explain:'Your tasks from Todoist, Things or Reminders.',scope:'all',control:{kind:'sheet',open:'move-in'},synonyms:['import','migrate','switch','transfer','todoist','things','reminders','clean slate','csv','ics']},
 {path:'backups/keep-safe',name:'Keep your tasks safe',explain:'This browser can clear them if you don’t use them for a while. What to do.',scope:'device',control:{kind:'sheet',open:'keep-safe'},keys:['taskandeye-keep-safe-told-v1'],synonyms:['safari','storage','lost','home screen','dock','install','persistent','missing'],when:'clearable'},
 {path:'workspace/name',name:'Name',explain:'The name of this set of tasks.',scope:'all',control:{kind:'sheet',open:'backups-more'},synonyms:['workspace','title','rename']},
 {path:'workspace/diary',name:'Readable diary',explain:'Others read entries on tasks they see. A task only you see stays private.',scope:'all',control:{kind:'switch',id:'diary-readable'},fields:['diary'],synonyms:['diary','journal','private','privacy','share','agents','entries','access'],words:ON_OFF},
 {path:HIDE_AI,name:'Hide AI',explain:'Leaves out all mention of it. To bring it back, search Settings for AI.',scope:'all',control:{kind:'switch',id:'hide-ai'},fields:['commandPrefs'],keys:['taskandeye-hide-ai-v1'],synonyms:['ai','artificial intelligence','agent','agents','assistant','claude','chatgpt'],words:ON_OFF},
 {path:'workspace/start-again',name:'Start again',explain:'Replace your tasks with an empty or sample workspace.',scope:'device',control:{kind:'sheet',open:'backups-more'},synonyms:['reset','empty','sample','clear','new']},
 {path:'this-device/show-importance',name:'Show importance',explain:'Each task’s importance beside its name and in the trail above it.',scope:'device',control:{kind:'switch',id:'show-importance'},keys:['taskandeye-show-importance-v1'],synonyms:['importance','priority','score','number','breadcrumbs','trail','hide'],words:ON_OFF,when:'numbers'},
 {path:'this-device/step-arrows',name:'Back and forward buttons',explain:'Beside the task’s name on a phone, for when you can’t swipe.',scope:'device',control:{kind:'switch',id:'step-arrows'},keys:['taskandeye-step-arrows-v1'],synonyms:['back','forward','arrows','swipe','previous','history','phone'],words:ON_OFF},
 {path:'this-device/window-title',name:'Window title names the task',explain:'Time trackers can then see which task you are on.',scope:'device',control:{kind:'switch',id:'window-title'},keys:['taskandeye-window-title-v1'],synonyms:['title','timing','tracker','time&i','tab','history'],words:ON_OFF},
 {path:'this-device/focus-time',name:'Log focused time',explain:'The open task gathers time while this window is in front and in use.',scope:'device',control:{kind:'switch',id:'focus-time'},keys:['taskandeye-focus-time-v1'],synonyms:['focus','time','log','track','timer','automatic'],words:ON_OFF},
 {path:'this-device/time-branches',name:'Track time by branch',explain:'Switch any task off, or on again, with everything under it.',scope:'all',control:{kind:'editor',id:'time'},synonyms:['time','track','tracking','timer','off','tree','subtasks','private','exclude','pause'],words:ON_OFF},
 {path:'this-device/time-and-i',name:'Time&I keeps time on this Mac',explain:'Task&I counts nothing by itself while Time&I is running. Timers still work.',scope:'device',control:{kind:'editor',id:'time-and-i'},keys:['taskandeye-timeandi-v1'],fields:['timeDevices'],synonyms:['time&i','timeandi','timer','tracker','menu bar','automatic','twice','away'],words:ON_OFF,when:'hosted-mac'},
 {path:'this-device/away-apps',name:'Keep counting in other apps',explain:'The task you were in counts on until this device sleeps or you come back.',scope:'device',control:{kind:'switch',id:'away-apps'},keys:['taskandeye-away-apps-v1'],synonyms:['away','app','switch','time','timer','counting','meter','link'],words:ON_OFF},
 {path:'this-device/away-idle',name:'Idle and screen lock',explain:'Chrome only. A locked screen stops counting in other apps. Chrome asks first.',scope:'device',control:{kind:'switch',id:'away-idle'},keys:['taskandeye-away-idle-v1'],synonyms:['idle','lock','away','timer','left running','screen','sleep'],words:ON_OFF},
 {path:'this-device/show-side-panel',name:'Show side panel',explain:'The list of tasks. Hidden, it leaves a strip that brings it back.',scope:'device',control:{kind:'switch',id:'show-side-panel'},keys:['taskandeye-side-panel-hidden-v1'],synonyms:['sidebar','list','panel','hide','outline'],words:ON_OFF,when:'wide'},
 {path:'this-device/show-notes',name:'Show notes',explain:'On every task. Off, messages have the room, under the title.',scope:'device',control:{kind:'switch',id:'show-notes'},keys:['taskandeye-panels-v1'],synonyms:['panel','hide','messages only','full width','column','steps'],words:ON_OFF},
 {path:'this-device/show-messages',name:'Show messages',explain:'On every task. Off, notes have the room. One of the two always shows.',scope:'device',control:{kind:'switch',id:'show-messages'},synonyms:['panel','hide','notes only','full width','column','conversation','chat'],words:ON_OFF},
 {path:'this-device/sidebar-width',name:'Side panel width',explain:'Goes back to growing with the window.',scope:'device',control:{kind:'action',id:'reset-sidebar',label:'Reset'},keys:['taskandeye.beta.sidebar-width.v1'],synonyms:['sidebar','list','wide','narrow','size'],words:['reset'],when:'wide'},
 {path:'this-device/messages-width',name:'Notes and messages width',explain:'Goes back to sharing the window.',scope:'device',control:{kind:'action',id:'reset-panels',label:'Reset'},keys:['taskandeye-messages-width-v1'],synonyms:['panel','wide','narrow','size','edge','column'],words:['reset'],when:'wide'},
 {path:'this-device/scroll-log',name:'Scroll log',explain:'Records sizes and times here, for a scrolling fault. Never any text.',scope:'device',control:{kind:'switch',id:'scroll-log'},keys:['taskandeye-scroll-log-v1'],synonyms:['scroll','log','jump','fault','debug','record'],words:ON_OFF},
 {path:'this-device/copy-scroll-log',name:'Copy scroll log',explain:'To paste into a message about the fault.',scope:'device',control:{kind:'action',id:'copy-scroll-log',label:'Copy'},synonyms:['scroll','log','clipboard','paste'],words:['copy'],when:'logging'},
 {path:'commands/keys',name:'Keys and buttons',explain:'Change any command’s keys, or pin it as a button where you use it.',scope:'all',control:{kind:'editor',id:'commands'},fields:['commandPrefs'],synonyms:['shortcut','shortcuts','keyboard','hotkey','pin','button','toolbar','customise','customize','rebind','palette']},
 {path:'about/ask',name:'Ask Help',explain:'Finds answers in the guide, on this device. No AI.',scope:'device',control:{kind:'sheet',open:'help'},synonyms:['question','guide','how do i','stuck','answer','support','bot']},
 {path:'about/shortcuts',name:'Keyboard shortcuts',explain:'Every shortcut, in About.',scope:'device',control:{kind:'sheet',open:'shortcuts'},synonyms:['keys','keyboard','help','cmd','ctrl']},
 {path:'about/source',name:'About & privacy',explain:'Source code, licence, feedback and privacy.',scope:'device',control:{kind:'sheet',open:'about'},synonyms:['source','licence','license','agpl','code','github','feedback','privacy','version','build']},
 {path:'about/problem-reports',name:'Report failed syncs',explain:'Says which rule broke, the app’s version and record counts. Never your words.',scope:'device',control:{kind:'switch',id:'problem-reports'},keys:['taskandeye-problem-reports-v1'],synonyms:['report','problem','sync','privacy','telemetry','error','send'],words:ON_OFF,when:'hosted'},
 {path:'about/product',name:'About Task&I',explain:'What Task&I is for, on the andeye website.',scope:'device',control:{kind:'link',href:'/about/'},synonyms:['product','features','website'],when:'hosted'},
 {path:'about/pricing',name:'Pricing',explain:'What each plan costs and includes.',scope:'device',control:{kind:'link',href:'/pricing/'},synonyms:['price','plus','subscription','cost','plan','upgrade'],when:'hosted'},
 {path:'about/docs',name:'Docs',explain:'How to use Task&I, page by page.',scope:'device',control:{kind:'link',href:'/docs/'},synonyms:['documentation','guide','manual','how to'],when:'hosted'},
 {path:'about/help',name:'Help & support',explain:'Ask andeye a question or report a problem.',scope:'device',control:{kind:'link',href:'https://contact.andeye.com/?source=task.andeye.com&topic=support&product=taskandeye',chat:true},synonyms:['support','chat','contact','question','problem','bug'],when:'hosted'},
])();
// Storage keys and Workspace fields that are not settings, each with why.
const DATA='task data, not a choice';
export const NOT_SETTINGS:Readonly<Record<string,string>>={
 'taskandeye.beta.message-box-height.v1':'a height earlier versions kept for the message box, taken away as the page opens (app/box-resize.ts)',
 'taskandeye-wake-tried-v1':'the message two starts of your own Claude did not get answered, so a reload spends no more on it',
 'taskandeye-quick-first-v1':'Quick wins first, switched on in the clock’s panel, where it goes off by itself',
 'taskandeye-quick-run-v1':'how many quick wins, or how long, chosen beside Quick wins first in the clock’s panel',
 'taskandeye-busy-v1':'counts of the last hour\'s work on this device, for About; nothing to choose',
 'focus':'the one task Next is limited to until you end it or its time comes, the same on every device',
 'energy':'your current body and mind energy, what you refused this session and when it goes up, kept as you press the buttons beside Next and the same on every device',
 'energyLog':'a record of what happened, not a choice: each refusal, finish and level change, kept in the workspace',
 'folds':'which tasks you have opened or closed in the outline, kept as you fold them and the same on every device',
 'taskandeye-fold-v1:*':'which tasks you have opened or closed in the outline, kept as you fold them, for each workspace on this device',
 'taskandeye-task-content-v1':'which Task details groups are open, kept as you open and close them',
 'taskandeye-sheet-folds-v1':'which sections of Settings and the cloud icon’s sheet are open, kept as you open and close them, this device only',
 'taskandeye.legacy-recipients-2.*':'marks a one-time upgrade as done',
 'taskandeye.note-to-self.*':'the tasks whose message box you set to Myself or Diary, kept as you choose, for each workspace on this device',
 'taskandeye-agent-pending-v1':'a record of what happened, not a choice: agent tickets made here and not yet granted',
 'taskandeye.assistant-model':'a choice made beside To in a message to the Assistant, which is where it shows',
 'taskandeye.assistant-agreed':'a record of what happened, not a choice: that what the Assistant sends, and to whom, was read before the first question',
 'taskandeye.assistant-asked':'a record of what happened, not a choice: the questions to the Assistant this browser asked, so one it left unanswered is known at once',
 'taskandeye.support-chat:*':'a record of what happened, not a choice: where this device is in the Support chat, for each account on it, with what the workspace does not hold yet',
 'taskandeye-help-last-v1':'the last question asked in Help’s own sheet, its answer and where it was scrolled, until another is asked or it is cleared; not a choice',
 'taskandeye-support-accepts-v1':'what support’s server last said it reads, sent nowhere; not a choice',
 'taskandeye-paid':'a payment made here that the service has not seen yet, waited for across a reload',
 'taskandeye-presents':'the tokens of the presents bought in this browser, which show their codes',
 'taskandeye-present-card-':'the card made for a present, its words, colours and picture’s name: one for each code and one not yet bought, cleared on that page',
 'taskandeye-present-lists':'the people someone is sending cards to, with each one’s code and whether it is sent, cleared on that page',
 'taskandeye-presents-given':'a record of what happened, not a choice: the codes copied, shared or saved here, so that none goes to two people',
 'taskandeye-present-batch':'the free presents the owner asked for and has had no answer about yet, so that asking again makes no more',
 'taskandeye-present-photo-':'the buyer’s photo on that card, cleared on that page',
 'taskandeye-purchase':'a link’s purchase or gift code, kept in this tab only until sign-in takes it',
 'taskandeye-urgent-questions-v1':'a record of what happened, not a choice: questions already notified',
 'taskandeye-urgent-dismissed-v1':'a record of what happened, not a choice: banners dismissed',
 'taskandeye-notification-test-v1':'a record of what happened, not a choice: whether a test notification showed; the Urgent notifications row says it',
 'taskandeye-meeting-told-v1':'a record of what happened, not a choice: which meeting reminders you have dismissed on this device',
 'taskandeye-limits-told-v1':'a record of what happened, not a choice: which usage limits this device has been told of, so each is told once',
 'taskandeye-copy-told-v1':'a record of what happened, not a choice: which notices about a synced copy being deleted this device has shown, so each is told once',
 'taskandeye-notification-test':'the test notification’s tag, not stored',
 'taskandeye-reviewed-v1':'a record of what happened, not a choice: which Review on dates Next has already brought up on this device',
 'taskandeye-still-doing-v1':'a record of what happened, not a choice: answers to Still doing?',
 'taskandeye-clock-v1':'how far this device’s clock is from the service’s, where over a minute (clock.ts); measured, not a choice',
 'taskandeye-activity-v1':'when any Task&I tab here was last used, shared between tabs so a timer left running is noticed; not a choice',
 'taskandeye-timeandi-seen-v1':'a record of what happened, not a choice: when Time&I on each Mac last checked in, this device only',
 'taskandeye-tasks-gone-v1':'a record of what happened, not a choice: this browser was used before and its tasks are gone, until the person answers the card that says so',
 'taskandeye-first-send-v1':'sync bookkeeping for the first send of a new workspace',
 'taskandeye-agent-working':'a record of what happened, not a choice: when an agent was at work',
 'taskandeye-conflict-hold-v1':'a sync comparison set aside for later',
 'taskandeye-sync-problems-v1':'a record of what happened, not a choice: the last sync problems and their detail for support, shown in About',
 'taskandeye-place-v1':'where you are, set from the header’s place control or an arrival link, this device only',
 'taskandeye-place-geo-v1':'each place’s centre and radius and Use my location, this device only; coordinates never leave it',
 'taskandeye-filter-pins-v1':'the filters pinned to the outline menu, chosen from the filter menu itself, this device only',
 'taskandeye-next-mode':'Next’s device mode, chosen from Next’s own menu each time',
 'taskandeye-backup':'a Web Lock name that keeps one tab’s automatic backup at a time, not stored',
 'taskandeye-agent-round':'a Web Lock name that keeps one tab’s agent round at a time, not stored',
 'taskandeye-newer-build-tried':'a record of what happened, not a choice: the newer release this tab already reloaded into',
 'taskandeye-typed-v1:':'the words typed on this device that are not seen in the saved workspace yet, one record for each open page, each gone once it is; put back if they are missing',
 'taskandeye-typed-page':'which of those records this tab’s page wrote, so a reload finds them at once',
 'taskandeye-held-before-update':'typing held across the reload into a newer release, this tab only',
 'taskandeye-shake-to-undo':'the answer to the one-time shake offer; iOS holds the motion permission itself, and no Settings row changes it yet',
 'taskandeye-shake-to-undo-offered':'a record of what happened, not a choice: the shake offer was shown',
 'taskandeye-browser-agent-active':'the private build’s agent consent token',
 'taskandeye-browser-agent-drafts':'a database name, not Web Storage',
 'taskandeye-browser-agent-v1':'a protocol name, not stored',
 'taskandeye-codex-onboarding':'the private build’s Codex onboarding in progress, this tab only',
 'taskandeye-backups':'the folder picker’s id, not stored',
 'taskandeye-this-device':'a backup file name',
 'taskandeye-support-chat-*':'the name of a saved support chat’s file',
 'taskandeye-archive-*':'a backup file name',
 'taskandeye-*':'a backup file name',
 'taskandeye-incremental-*':'a backup file name',
 'taskandeye-unsaved-text-review':'a downloaded file’s format name',
 'taskandeye.native-sidebar.layout.v1':'the side panel shown or hidden in this tab, set by its button',
 'taskandeye-priority-sums-v1':'whether the Priority list shows its sums, chosen in the menu beside the list, this device only',
 'taskandeye-list-order-v1':'the side panel’s order (Priority, Importance or Urgency; none for the Tree), chosen above the list, this device only',
 'taskandeye-focus-others-v1':'whether the line With others at the end of a focus is open, this device only',
 requiredFeatures:'format bookkeeping',priorityPolicy:'set by the upgrade to number importances; no choice offered',
 assistanceAcceptances:DATA,dependencyPolicy:'format bookkeeping',linkEdits:DATA,nativeLinks:DATA,nativeHistoricalTime:DATA,
 timerTerminals:DATA,timerHandoffs:DATA,timerCorrections:DATA,parentReviews:DATA,parentReviewQueue:DATA,nativeImport:DATA,nativeLive:DATA,
 nativeTaskDrafts:DATA,nativeDraftDecisions:DATA,nativeCaptureDraft:DATA,nativeCaptureDecisions:DATA,nativeMessageDrafts:DATA,
 nativeMessageDraftDecisions:DATA,nativeMessageAmendments:DATA,nativeAmendmentDrafts:DATA,nativeAmendmentDraftDecisions:DATA,
 nativeOrphanDrafts:DATA,nativeOrphanDecisions:DATA,nativeRawTaskDrafts:DATA,nativeRawTaskDecisions:DATA,archiveOperations:DATA,
 taskOperations:DATA,personal:'the private build’s routing ids',personalAcks:DATA,nativeBatchRecoveries:DATA,batchExecution:DATA,
 batchReply:DATA,nativeCapacity:DATA,nativeConversationVisibility:DATA,messages:DATA,drafts:DATA,editDrafts:DATA,threadsDone:DATA,readMarks:DATA,messageChecks:DATA,denyChecks:DATA,noReplyReceipts:DATA,statusAsks:DATA,answeredElsewhere:DATA,awaitingDismissals:DATA,briefs:DATA,
};
// The words a search looks in: the name, the line under it, its synonyms, the words on its control and its category's name.
const words=(text:string):string[]=>text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').split(/[^a-z0-9&?]+/).filter(Boolean);
// named: every word typed starts a word of its name.
type Match={setting:Setting;category:Category;named:boolean};
// Settings whose words start with every word typed, those matching on their name first, in tree order otherwise.
export function searchSettings(query:string,shown:readonly Setting[]=SETTINGS):Match[]{
 const asked=words(query);if(!asked.length)return[];
 const found:{m:Match;i:number}[]=[];
 shown.forEach((setting,i)=>{
  const category=categoryOf(setting),name=words(setting.name),all=[...name,...words(setting.explain),...(setting.synonyms??[]).flatMap(words),...(setting.words??[]).flatMap(words),...words(category.name)];
  if(asked.every(a=>all.some(w=>w.startsWith(a))))found.push({m:{setting,category,named:asked.every(a=>name.some(w=>w.startsWith(a)))},i});
 });
 return found.sort((a,b)=>Number(b.m.named)-Number(a.m.named)||a.i-b.i).map(f=>f.m);
}
export const categoryOf=(setting:Setting):Category=>CATEGORIES.find(c=>setting.path.startsWith(c.path+'/'))!;
// A path a link or data-setting may name: '' (the top), a category or a setting.
export const isSettingPath=(path:string):boolean=>path===''||CATEGORIES.some(c=>c.path===path)||SETTINGS.some(s=>s.path===path);
