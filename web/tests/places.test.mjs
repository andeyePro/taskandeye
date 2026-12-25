process.env.TZ='Europe/London';
import{test}from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
const{workspace,newTask,validate,declareFeatures,upgradeWorkspace,WORKSPACE_FEATURES}=await import('../.test-output/model.mjs');
const{mergeWorkspaces}=await import('../.test-output/merge.mjs');
const nav=await import('../.test-output/priority-navigation.mjs');
const pl=await import('../.test-output/places.mjs');
const core=(await WebAssembly.instantiate(await readFile(new URL('../dist/core.wasm',import.meta.url)),{})).instance.exports;
const STUDIO='00000000-0000-4000-8000-0000000000b1',HOME='00000000-0000-4000-8000-0000000000b2',SILVER='00000000-0000-4000-8000-0000000000b3',GONE='00000000-0000-4000-8000-0000000000b4';
const fri=(h,m=0)=>Date.UTC(2026,9,30,h,m);
const memory=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};

function desk(){
 const w=workspace('empty'),mix=newTask('Mix the demo'),bills=newTask('Pay the bills'),post=newTask('Post the parcel'),call=newTask('Call the garage');
 mix.priority=1;mix.tags=[`at:place:${STUDIO}`];bills.priority=2;bills.tags=[`at:place:${HOME}`];post.priority=3;post.tags=[`at:place:${STUDIO}`,`at:place:${SILVER}`];call.priority=3;
 w.tasks=[mix,bills,post,call];
 pl.addPlace(w,STUDIO,'Studio',1000);pl.addPlace(w,HOME,'Home',1000);pl.addPlace(w,SILVER,'Shed',1000);
 return validate(w);
}
const titles=(w,place,now=fri(9))=>nav.nextCandidates(core,w,[],now,0,2,new Set(),'auto',undefined,null,place).map(c=>c.task.title);

test('Next offers a task tied to this place, skips one tied only to other places, always offers an untied one, and Elsewhere offers only the untied',()=>{
 const w=desk();
 assert.deepEqual(titles(w,STUDIO),['Mix the demo','Post the parcel','Call the garage']);
 assert.deepEqual(titles(w,HOME),['Pay the bills','Call the garage']);
 assert.deepEqual(titles(w,SILVER),['Post the parcel','Call the garage'],'a task tied to two places is offered at either');
 assert.deepEqual(titles(w,null),['Call the garage']);
});

test('with no place set, Next skips a task tied to Studio, one that inherits the tie, and offers an untied one',()=>{
 const w=workspace('empty'),mix=newTask('Mix the demo'),step=newTask('Bounce the stems'),free=newTask('Call the garage');
 mix.priority=1;mix.tags=[`at:place:${STUDIO}`];step.parent=mix.id;step.priority=1;free.priority=3;w.tasks=[mix,step,free];
 pl.addPlace(w,STUDIO,'Studio',1000);validate(w);
 assert.equal(pl.activePlace(w,()=>memory()),null);
 assert.deepEqual(titles(w,pl.activePlace(w,()=>memory())),['Call the garage']);
 assert.deepEqual(titles(w,STUDIO),['Bounce the stems','Call the garage']);
});

test('a step takes its nearest ancestor’s places; a tie to a removed place needs nothing; a removed current place counts as Elsewhere',()=>{
 const w=desk(),parent=w.tasks[0],step=newTask('Bounce the stems');step.parent=parent.id;w.tasks.push(step);
 const needs=pl.placeNeeds(w);assert.deepEqual(needs(step),[STUDIO]);assert.equal(pl.inheritedPlaces(w,step).from.id,parent.id);
 w.tasks[1].tags=[`at:place:${GONE}`];assert.deepEqual(pl.placeNeeds(w)(w.tasks[1]),[],'a place never on the list, or removed, is no need');
 assert.equal(pl.doableAt([],HOME),true);assert.equal(pl.doableAt([STUDIO],null),false);assert.equal(pl.doableAt([],null),true);assert.equal(pl.doableAt([STUDIO],HOME),false);
 const store=memory();pl.setCurrentPlace(HOME,()=>store);assert.equal(pl.activePlace(w,()=>store),HOME);
 assert.equal(pl.removePlace(w,HOME,2000),true);assert.equal(pl.activePlace(w,()=>store),null,'the place it was set to is gone');
});

test('Next says why it left a task out by place, and the empty message names the place and what is needed',()=>{
 const w=desk(),waits=place=>nav.nextWaits(core,w,[],fri(9),0,new Set(),'auto',undefined,null,place);
 assert.equal(waits(STUDIO).get(w.tasks[1].id),'place');assert.equal(waits(STUDIO).has(w.tasks[0].id),false);assert.equal(waits(null).get(w.tasks[0].id),'place');assert.equal(waits(null).has(w.tasks[3].id),false);
 w.tasks.splice(2,2);
 assert.equal(nav.emptyNextMessage(w,waits(HOME)&&nav.nextWaits(core,w,[],fri(9),0,new Set(),'auto',undefined,null,SILVER),0,undefined,null,SILVER),'Nothing to do at Shed. 2 tasks need Studio or Home.');
 assert.equal(nav.emptyNextMessage(w,nav.nextWaits(core,w,[],fri(9),0,new Set(),'auto',undefined,null,null),0,undefined,null,null),'Nothing to do here. 2 tasks need Studio or Home.');
});

test('an urgent task tied to another place is warned by that place; one tied here is not; Elsewhere warns of a task needing any place',()=>{
 const w=desk(),mix=w.tasks[0];mix.hardDeadline=fri(17);mix.estimate=60;w.requiredFeatures=['basic-date-continuity-v1','places-v1','retained-task-metadata-v1'];
 const urgent=place=>nav.urgentElsewhere(core,validate(w),[],fri(9),new Set(),'auto',undefined,null,place);
 assert.deepEqual(urgent(HOME).map(c=>c.task.title),['Mix the demo']);
 assert.equal(nav.elsewhereText(w,urgent(HOME),fri(9),'en-GB'),'Needs Studio, due today 17:00: Mix the demo');
 assert.deepEqual(urgent(STUDIO),[]);assert.deepEqual(urgent(null).map(c=>c.task.title),['Mix the demo']);
 assert.equal(nav.elsewhereText(w,urgent(null),fri(9),'en-GB'),'Needs Studio, due today 17:00: Mix the demo');
});

test('add, rename and remove time each record after the one it replaces; names stay unique among live places; a removed place stays removed in a merge',()=>{
 let w=desk();assert.equal(pl.renamePlace(w,STUDIO,'Studio',5),false,'the same name writes nothing');
 assert.equal(pl.renamePlace(w,STUDIO,'Mix room',5),true);assert.equal(w.places.find(p=>p.id===STUDIO).at,1001,'timed after the one it replaces, whatever the clock says');
 assert.equal(pl.placeProblem('home',pl.takenPlaces(w)),'Another place has that name');assert.equal(pl.placeProblem('Home',pl.takenPlaces(w,HOME)),null);assert.equal(pl.placeProblem(' ',new Set()),'Type a name');
 const base=validate(w),left=structuredClone(base),right=structuredClone(base);
 pl.removePlace(left,HOME,3000);pl.renamePlace(right,HOME,'Flat',9000);
 for(const[a,b]of[[left,right],[right,left]]){const m=mergeWorkspaces(base,validate(a),validate(b),validate);assert.ok('workspace' in m,m.cannot);
  assert.equal(pl.livePlaces(m.workspace).some(p=>p.id===HOME),false,'removing beats a later rename on another device');assert.deepEqual(m.workspace.requiredFeatures.includes('places-v1'),true);}
 const both=structuredClone(base);pl.addPlace(both,GONE,'Cafe',4000);const m=mergeWorkspaces(base,validate(left),validate(both),validate);
 assert.deepEqual(pl.livePlaces(m.workspace).map(p=>p.name).sort(),['Cafe','Mix room','Shed'],'places added on two devices both stay');
 assert.match(pl.removePlaceQuestion(base,STUDIO),/^Remove Mix room\? 2 tasks are tied to it and can then be done anywhere\.$/);
});

test('where this device is, and each place’s centre, are kept in browser storage only, never in the workspace',()=>{
 const store=memory(),use=()=>store,w=desk();
 pl.setCurrentPlace(null,use);assert.equal(pl.currentPlace(use),null);pl.setCurrentPlace(STUDIO,use);assert.equal(pl.currentPlace(use),STUDIO);assert.equal(store.getItem('taskandeye-place-v1'),STUDIO);pl.setCurrentPlace(null,use);assert.equal(store.getItem('taskandeye-place-v1'),null);
 pl.setPlaceGeo(STUDIO,{lat:55.8642,lon:-4.2518,r:250},use);pl.setGeoAuto(true,use);
 assert.deepEqual(pl.loadGeo(use),{auto:true,spots:{[STUDIO]:{lat:55.8642,lon:-4.2518,r:250}}});
 assert.doesNotMatch(JSON.stringify(w),/55\.86|-4\.25|"lat"|"lon"/,'no coordinate in the synced workspace');
 store.setItem('taskandeye-place-geo-v1',JSON.stringify({auto:true,spots:{[HOME]:{lat:200,lon:0,r:5},nonsense:{lat:1,lon:1,r:1},[SILVER]:{lat:1,lon:1,r:-1}}}));assert.deepEqual(pl.loadGeo(use).spots,{},'a bad record is ignored');
 store.setItem('taskandeye-place-geo-v1','{');assert.deepEqual(pl.loadGeo(use),{auto:false,spots:{}});
});

test('Use my location picks the place whose circle holds the position, the nearest centre if two do, and none outside',()=>{
 const w=desk(),spots={[STUDIO]:{lat:55.8642,lon:-4.2518,r:250},[HOME]:{lat:55.8700,lon:-4.2518,r:250}};
 assert.equal(pl.placeAtPosition(w,spots,{lat:55.8645,lon:-4.2518}),STUDIO);
 assert.equal(pl.placeAtPosition(w,spots,{lat:55.8698,lon:-4.2518}),HOME);
 assert.equal(pl.placeAtPosition(w,spots,{lat:55.9,lon:-4.2518}),null);
 assert.equal(pl.placeAtPosition(w,{[STUDIO]:{lat:55.8642,lon:-4.2518,r:2000},[HOME]:{lat:55.8700,lon:-4.2518,r:2000}},{lat:55.8690,lon:-4.2518}),HOME);
 assert.ok(Math.abs(pl.metres({lat:0,lon:0},{lat:0,lon:1})-111195)<200);
});

test('#here= names a place by name, ignoring case, or by id; the link a place shows opens it',()=>{
 const w=desk();
 assert.equal(pl.hereRequest('#here=Studio'),'Studio');assert.equal(pl.hereRequest('#here=Garden%20shed'),'Garden shed');assert.equal(pl.hereRequest('#here='),null);assert.equal(pl.hereRequest('#window-title=on'),null);assert.equal(pl.hereRequest('#here=%E0%A4%A'),null);
 assert.equal(pl.findPlace(w,'studio').id,STUDIO);assert.equal(pl.findPlace(w,'SHED').id,SILVER);assert.equal(pl.findPlace(w,HOME).name,'Home');assert.equal(pl.findPlace(w,'Nowhere'),undefined);
 pl.removePlace(w,HOME,2000);assert.equal(pl.findPlace(w,'Home'),undefined,'a removed place is not found');
 assert.equal(pl.arrivalLink('https://example.test/app/#task-1','Shed'),'https://example.test/app/#here=Shed');
 assert.equal(pl.hereRequest(new URL(pl.arrivalLink('https://example.test/','Mix room 🎚')).hash),'Mix room 🎚');
});
