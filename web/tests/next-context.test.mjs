process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask}=await import('../.test-output/model.mjs');
const{DEVICES,deviceLabel,deviceNames}=await import('../.test-output/platform.mjs');
const{nextCandidates,nextWaits,emptyNextMessage,urgentElsewhere,elsewhereText,ownNeeds,deviceNeeds,doableHere,needText}=await import('../.test-output/priority-navigation.mjs');
const{readinessDetails}=await import('../.test-output/readiness.mjs');
const{analyze}=await import('../.test-output/core.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const fri=(h,m=0)=>Date.UTC(2026,9,30,h,m);
const IPHONE=['phone','iphone'],MAC=['computer','mac'];
const UA={
 iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
 ipad:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
 mac:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
 windows:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
 android:'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
 androidTablet:'Mozilla/5.0 (Linux; Android 15; Tab S9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
 linux:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
};
test('device detection: the kind and the make where the browser says so, and null when it cannot be told',()=>{
 assert.deepEqual(deviceNames({userAgent:UA.iphone,maxTouchPoints:5}),IPHONE);
 assert.deepEqual(deviceNames({userAgent:UA.ipad,maxTouchPoints:5}),['tablet','ipad']);
 assert.deepEqual(deviceNames({userAgent:UA.mac,maxTouchPoints:5}),['tablet','ipad'],'an iPad asking for the Mac page');
 assert.deepEqual(deviceNames({userAgent:UA.mac,maxTouchPoints:0}),MAC);
 assert.deepEqual(deviceNames({userAgent:UA.windows,maxTouchPoints:10}),['computer','windows'],'a Windows touch screen is still a computer');
 assert.deepEqual(deviceNames({userAgent:UA.android}),['phone','android']);
 assert.deepEqual(deviceNames({userAgent:UA.androidTablet}),['tablet','android']);
 assert.deepEqual(deviceNames({userAgent:UA.linux}),['computer']);
 for(const nav of [{userAgent:'Node.js/22'},{userAgent:''},{},undefined])assert.equal(deviceNames(nav),null,JSON.stringify(nav));
});
test('the eligibility rule: on:<device> tags, any of several, taken from the nearest ancestor, and nothing hidden when unsure',()=>{
 assert.deepEqual(ownNeeds({tags:['on:Mac',' on:iphone ','on:toaster','if:mac','mac','agent:claude']}),['mac','iphone'],'known names only, any case');
 assert.deepEqual(ownNeeds({}),[]);
 const w=workspace('empty'),setup=newTask('Set up the printer'),driver=newTask('Install the driver',setup.id),photo=newTask('Photograph the label',setup.id),loose=newTask('Water the plants');
 setup.tags=['on:mac'];photo.tags=['on:phone'];w.tasks=[setup,driver,photo,loose];
 const needs=deviceNeeds(w);
 assert.deepEqual([setup,driver,photo,loose].map(needs),[['mac'],['mac'],['phone'],[]],'a step takes its parent\'s need unless it has its own');
 assert.equal(doableHere(['mac'],IPHONE),false);assert.equal(doableHere(['mac','phone'],IPHONE),true,'any of them');
 assert.equal(doableHere(['computer'],MAC),true);assert.equal(doableHere(['mac'],['computer','windows']),false);
 assert.equal(doableHere([],IPHONE),true);assert.equal(doableHere(['mac'],null),true,'an unknown device leaves nothing out');
 assert.deepEqual(Object.keys(DEVICES).map(deviceLabel),['Computer','Mac','Windows PC','Phone','iPhone','Android phone','Tablet','iPad'],'labels capitalised, iPhone and iPad as they are');
 assert.equal(needText(['mac']),'a Mac');assert.equal(needText(['iphone','computer']),'an iPhone or a computer');
});
function desk(){
 const w=workspace('empty'),token=newTask('Paste the token into the terminal'),call=newTask('Call the garage'),page=newTask('Open the address in the browser');
 token.priority=1;token.tags=['on:mac'];call.priority=2;page.priority=3;page.tags=['on:computer'];w.tasks=[token,call,page];return{w,token,call,page};
}
test('a task left out on this device is warned when due by the end of today or urgent to the core, overdue first, then by deadline',()=>{
 const{w,token,page}=desk(),urgent=(here,now=fri(9))=>urgentElsewhere(core,w,[],now,new Set(),'auto',undefined,here),sat=h=>Date.UTC(2026,9,31,h);
 const domain=newTask('Renew the domain'),video=newTask('Render the video'),backup=newTask('Back up the laptop');
 domain.tags=['on:computer'];domain.due=sat(17);video.tags=['on:mac'];video.due=sat(8);video.estimate=1440;backup.tags=['on:computer'];w.tasks.push(domain,video,backup);
 assert.deepEqual(urgent(IPHONE).map(c=>c.task.title),['Render the video'],'only the core-urgent one before the deadlines of today');
 token.estimate=1;token.due=fri(17);page.hardDeadline=fri(8);w.version=2;w.requiredFeatures=['basic-date-continuity-v1'];
 const reasons=new Map(nextCandidates(core,w,[],fri(9),0,0,new Set(),'auto',undefined,null).map(c=>[c.task.title,c.reason]));
 assert.deepEqual([reasons.get('Paste the token into the terminal'),reasons.get('Renew the domain'),reasons.get('Render the video'),reasons.get('Back up the laptop')],['priority','priority','within-estimate','priority'],'the core calls only the video urgent at 09:00');
 assert.deepEqual(urgent(IPHONE).map(c=>c.task.title),['Open the address in the browser','Paste the token into the terminal','Render the video'],'overdue; due today though not urgent to the core; urgent to the core though due tomorrow. Not the domain due tomorrow, nor the backup with no date');
 assert.equal(elsewhereText(w,urgent(IPHONE),fri(9),'en-GB'),'Needs a computer, overdue since 08:00: Open the address in the browser · 2 more urgent tasks need another device');
 page.state='done';
 assert.equal(elsewhereText(w,urgent(IPHONE),fri(9),'en-GB'),'Needs a Mac, due today 17:00: Paste the token into the terminal · 1 more urgent task needs another device');
 video.state='done';
 assert.equal(elsewhereText(w,urgent(IPHONE),fri(9),'en-GB'),'Needs a Mac, due today 17:00: Paste the token into the terminal');
 assert.deepEqual(urgent(IPHONE,sat(9)).map(c=>c.task.title),['Paste the token into the terminal','Renew the domain'],'the next day the domain is due today too');
 assert.deepEqual(urgent(MAC),[],'a Mac can do them, so Next offers them there');
 assert.deepEqual(urgent(null),[],'an unknown device hides nothing, so there is nothing to warn about');
 assert.deepEqual(nextCandidates(core,w,[],fri(9),0,2,new Set(),'auto',undefined,IPHONE).map(c=>c.task.title),['Call the garage'],'Next still offers what this device can do');
});
