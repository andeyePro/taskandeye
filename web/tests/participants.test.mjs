import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask,validate,upgradeWorkspace,assertWorkspaceUpgrade}from'../.test-output/model.mjs';
import{BRAND_COLOURS,CLOSE,COLOURS,DARK_TEXT,PHOTO_BYTES,SWATCH_HEX,colourDistance,colourWarnings,contrast,derivedColour,dropGone,dropParticipant,brandUsable,initials,needsV2,parseHex,brandColour,participantColours,setParticipant,validColour,validEmoji,validName,validPhoto,validPicture,validateParticipants}from'../.test-output/participants.mjs';
import{mergeWorkspaces}from'../.test-output/merge.mjs';
const G1='grant:00000000-0000-4000-8000-000000000001',G2='grant:00000000-0000-4000-8000-000000000002',G3='grant:00000000-0000-4000-8000-000000000003';
const plain=()=>{const w=workspace('empty');w.tasks.push(newTask('Invented task'));return w;};
const named=(w,id,choice,at)=>{const x=structuredClone(w);assert.equal(setParticipant(x,id,choice,at),true);return validate(x);};

test('a participant is the owner or a grant, with a name of up to 40 characters, a palette colour and a short picture; anything else refuses',()=>{
 const w=named(plain(),'owner',{name:'Alex Example',colour:'teal',emoji:'🦊'},1000);
 assert.deepEqual(w.participants,[{id:'owner',at:1000,name:'Alex Example',colour:'teal',emoji:'🦊'}]);
 for(const emoji of['🦊','👩🏽‍💻','🇬🇧','A','★'])assert.equal(validEmoji(emoji),true,emoji);
 for(const emoji of['','🦊🦊','ab',' 🦊','🦊\n',1,null])assert.equal(validEmoji(emoji),false,JSON.stringify(emoji));
 for(const name of['A','x'.repeat(40),'Help&I vibe'])assert.equal(validName(name),true,name);
 for(const name of['','x'.repeat(41),' lead','trail ',1])assert.equal(validName(name),false,JSON.stringify(name));
 // Whether a picture is one emoji depends on the browser's Unicode version, so only the sheet checks it; a device loads any
 // short picture with no white space or control character, so a newer browser's emoji never makes an older one refuse.
 for(const pic of['🦊','ab','🦊🦊','<b>','x'.repeat(16)])assert.equal(validPicture(pic),true,pic);
 for(const pic of['','x'.repeat(17),'a b','a\u0007',1,null])assert.equal(validPicture(pic),false,JSON.stringify(pic));
 const two=structuredClone(w);two.participants[0].emoji='🦊🦊';assert.equal(validate(two).participants[0].emoji,'🦊🦊');
 for(const bad of[{id:'agent:claude',at:1},{id:'grant:not-a-uuid',at:1},{id:'owner',at:-1},{id:'owner',at:1,colour:'gold'},{id:'owner',at:1,emoji:'a b'},{id:'owner',at:1,name:''},{id:'owner',at:1,extra:true},null,[]]){
  const x=structuredClone(w);x.participants=[bad];assert.throws(()=>validate(x),/participant/i,JSON.stringify(bad));
 }
 const twice=structuredClone(w);twice.participants=[...w.participants,{id:'owner',at:2}];assert.throws(()=>validate(twice),/participant/i);
 assert.throws(()=>validateParticipants({participants:{}}),/participants/i);
});

test('colours: each takes its own choice, else the first free one from a place its id fixes; a connection gone or added moves no one else unless they clashed',()=>{
 const H=n=>`grant:${n}-0000-4000-8000-000000000001`,A=H('00000000'),C=H('00000002'),N=H('00000007');
 assert.deepEqual([...participantColours(plain(),['owner',A,C,N])],[['owner','blue'],[A,'teal'],[C,'purple'],[N,'green']],'the owner keeps today’s blue; a clash moves on');
 assert.deepEqual([...participantColours(plain(),['owner',C,N])],[['owner','blue'],[C,'purple'],[N,'teal']],'with A gone only the one that clashed with it moves');
 assert.deepEqual([...participantColours(named(plain(),'owner',{colour:'pink'},1),['owner',A,C])],[['owner','pink'],[A,'teal'],[C,'purple']],'the owner’s choice leaves the agents as they were');
 assert.deepEqual([...participantColours(named(plain(),A,{colour:'blue'},1),['owner',A])],[['owner','blue'],[A,'teal']],'a connection cannot take the owner’s colour by choosing it');
 assert.deepEqual([...participantColours(named(named(plain(),'owner',{colour:'pink'},1),A,{colour:'blue'},2),['owner',A])],[['owner','pink'],[A,'blue']],'it may choose blue once the owner has another');
 assert.deepEqual([...participantColours(named(plain(),G2,{colour:'red'},1),['owner',A])],[['owner','blue'],[A,'teal']],'a colour chosen for a connection that is gone is free again');
 assert.ok(Array.from({length:50},(_,i)=>H(String(i).padStart(8,'0'))).every(id=>participantColours(plain(),[id]).get(id)!=='blue'),'a connection’s own place is never the owner’s blue');
 const many=Array.from({length:10},(_,i)=>H(String(i).padStart(8,'0'))),shown=[...participantColours(plain(),['owner',...many]).values()];
 assert.equal(new Set(shown.slice(0,7)).size,7,'the owner and all six agent colours before any repeats');assert.ok(shown.slice(7).every(c=>COLOURS.includes(c)&&c!=='graphite'&&c!=='blue'),'a repeat is still a coloured tone');
});

test('a revoked connection’s record goes',()=>{
 const w=structuredClone(named(plain(),G1,{name:'Invented helper'},1));
 assert.equal(dropParticipant(w,G1),true);assert.deepEqual(w.participants,[]);assert.equal(dropParticipant(w,G1),false);validate(w);
});

test('initials come from the first two words of a name',()=>{
 assert.equal(initials('alex example person'),'AE');assert.equal(initials('Ödön'),'Ö');assert.equal(initials('  two   spaces '),'TS');
});

test('merge: two devices change different participants, or one changes a participant and the other a task; the same participant keeps the later change',()=>{
 const base=plain(),check=validate;
 const a=named(base,'owner',{colour:'green'},100),b=named(base,G1,{name:'Help&I vibe'},200);
 const both=mergeWorkspaces(base,a,b,check);assert.ok('workspace' in both,both.cannot);
 assert.deepEqual(both.workspace.participants.map(p=>p.id).sort(),[G1,'owner'].sort());assert.deepEqual(both.workspace.requiredFeatures,['participants-v1']);
 const edited=structuredClone(base);edited.tasks[0].title='Invented task, renamed';
 const task=mergeWorkspaces(base,a,edited,check);assert.ok('workspace' in task,task.cannot);assert.equal(task.workspace.tasks[0].title,'Invented task, renamed');assert.equal(task.workspace.participants[0].colour,'green');
 const first=named(base,'owner',{colour:'red'},300),second=named(base,'owner',{colour:'purple',emoji:'🦊'},400);
 for(const[l,r]of[[first,second],[second,first]]){const m=mergeWorkspaces(base,l,r,check);assert.ok('workspace' in m,m.cannot);assert.deepEqual(m.workspace.participants,[{id:'owner',at:400,colour:'purple',emoji:'🦊'}]);}
 const tieA=named(base,G1,{colour:'red'},500),tieB=named(base,G1,{colour:'teal'},500),one=mergeWorkspaces(base,tieA,tieB,check),other=mergeWorkspaces(base,tieB,tieA,check);
 assert.deepEqual(one.workspace.participants,other.workspace.participants,'two changes at one instant settle the same way on every device');
 const onTop=mergeWorkspaces(a,named(a,'owner',{colour:'orange'},150),named(a,G1,{colour:'pink'},160),check);assert.ok('workspace' in onTop,onTop.cannot);
 assert.deepEqual(Object.fromEntries(onTop.workspace.participants.map(p=>[p.id,p.colour])),{owner:'orange',[G1]:'pink'});
});

test('older data: a workspace with no participants loads unchanged; an older build refuses the new requirement; every backup path keeps the choices',async()=>{
 const w=plain();assert.deepEqual(validate(structuredClone(w)),w);assert.equal(validate(w).participants,undefined);
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs'),{backup,restore,validateLocal}=await import('../.test-output/storage.mjs'),{incrementalBackup,restoreBackupChain}=await import('../.test-output/incremental.mjs');
 const saved=named(w,'owner',{name:'Alex Example',colour:'pink',emoji:'🦊'},1);
 assert.throws(()=>validateWorkspaceFeatures(saved),/Unsupported workspace requirements/);
 const base=await backup(w),inc=await incrementalBackup([base],saved);
 assert.deepEqual(await restore(await backup(saved)),saved);assert.deepEqual(await restoreBackupChain([inc,base]),saved);
 assert.deepEqual(validateLocal({workspace:saved,generation:1,dirty:true,syncVersion:0,syncBound:false}).workspace,saved);
});

test('a device that has read the grants forgets the records of connections no longer granted, and keeps the owner’s',()=>{
 const gone=G1.slice(6),kept=G2.slice(6),w=structuredClone(named(named(named(plain(),'owner',{colour:'pink'},1),G1,{name:'Invented gone'},2),G2,{name:'Invented kept'},3));
 assert.equal(dropGone(w,new Set([kept])),true);assert.deepEqual(w.participants.map(p=>p.id),['owner',G2]);validate(w);
 assert.equal(dropGone(w,new Set([kept])),false,'nothing more to forget');assert.notEqual(gone,kept);
});

test('colours, exhaustively over the slot space: unique, never the owner’s, never a blue default, moved only when taken, the same in any order',()=>{
 const id=(home,pos)=>`grant:${((home-1)+7*pos).toString(16).padStart(8,'0')}-0000-4000-8000-000000000001`;
 const perms=a=>a.length<2?[a]:a.flatMap((x,i)=>perms([...a.slice(0,i),...a.slice(i+1)]).map(p=>[x,...p]));
 const tuples=n=>n?tuples(n-1).flatMap(t=>[1,2,3,4,5,6,7].map(h=>[...t,h])):[[]];
 let cases=0;
 for(const n of[2,3])for(const homes of tuples(n)){
  const grants=homes.map((h,pos)=>id(h,pos)),base=participantColours(plain(),['owner',...grants]);
  for(const choice of[undefined,...COLOURS]){
   const w=choice?named(plain(),'owner',{colour:choice},1):plain(),shown=participantColours(w,['owner',...grants]),own=shown.get('owner'),agents=grants.map(g=>shown.get(g));
   const at=`${homes} owner ${choice}`;
   assert.equal(own,choice??'blue',at);
   assert.equal(new Set(agents).size,agents.length,`no two connections alike: ${at}`);
   assert.ok(!agents.includes(own),`no connection shows the owner’s colour: ${at}`);
   assert.ok(!agents.includes('blue'),`no connection defaults to blue: ${at}`);
   for(const g of grants)if(shown.get(g)!==base.get(g))assert.equal(base.get(g),choice,`a connection moves only when the owner took its colour: ${at}`);
   for(const order of perms(['owner',...grants]))assert.deepEqual(Object.fromEntries(participantColours(w,order)),Object.fromEntries(shown),`any order: ${at}`);
   cases++;
  }
 }
 assert.equal(cases,(49+343)*9);
});

test('a connection’s own choice: kept unless it is the owner’s colour, or a later choice of another took it; the one it displaces moves',()=>{
 const A=G1,B=G2,two=named(named(plain(),A,{colour:'red'},5),B,{colour:'red'},9),shown=participantColours(two,['owner',A,B]);
 assert.equal(shown.get(B),'red','the later choice keeps it');assert.notEqual(shown.get(A),'red');assert.ok(!['blue','red'].includes(shown.get(A)));
 const owner=named(two,'owner',{colour:'red'},10),after=participantColours(owner,['owner',A,B]);
 assert.equal(after.get('owner'),'red');assert.ok(![after.get(A),after.get(B)].includes('red'));assert.notEqual(after.get(A),after.get(B));
});

const PHOTO='/9j/'+'A'.repeat(96);
test('a colour of the owner’s own is #rrggbb in lower case and nothing else; a photo is a short base64 JPEG; anything else refuses',()=>{
 for(const c of['#000000','#a1b2c3',...COLOURS])assert.equal(validColour(c),true,c);
 for(const c of['#A1B2C3','#abc','#abcdefg','a1b2c3','red;}','#12345g','url(x)','var(--pc)','',null,1,'gold'])assert.equal(validColour(c),false,JSON.stringify(c));
 assert.equal(validPhoto(PHOTO),true);
 for(const p of['','iVBORw0KGgo=','/9j/A','/9j/AAA"','/9j/AA)A','/9j/'+'A'.repeat(Math.ceil(PHOTO_BYTES/3)*4),'data:image/jpeg;base64,/9j/AAAA',1])assert.equal(validPhoto(p),false,String(p).slice(0,24));
 const w=named(plain(),'owner',{colour:'#a1b2c3',photo:PHOTO},1);
 assert.deepEqual(w.participants,[{id:'owner',at:1,colour:'#a1b2c3',photo:PHOTO}]);
 for(const bad of[{colour:'#A1B2C3'},{colour:'#fff'},{colour:'red}'},{photo:'iVBORw0KGgo='},{photo:''}]){const x=structuredClone(w);Object.assign(x.participants[0],bad);assert.throws(()=>validate(x),/participant/i,JSON.stringify(bad));}
});

test('a photo or a colour of his own declares participants-v2 as well; a palette choice still needs only v1; an older build refuses rather than lose them',async()=>{
 const v1=named(plain(),'owner',{colour:'teal',emoji:'🦊'},1);assert.deepEqual(v1.requiredFeatures,['participants-v1']);
 for(const choice of[{colour:'#a1b2c3'},{photo:PHOTO},{colour:'teal',photo:PHOTO}]){
  const w=named(plain(),G1,choice,1);assert.deepEqual(w.requiredFeatures,['participants-v1','participants-v2'],JSON.stringify(choice));
  assert.throws(()=>validate({...w,requiredFeatures:['participants-v1']}),/declaration is missing/,'v2 content without the declaration refuses');
 }
 const removed=named(named(plain(),'owner',{colour:'#a1b2c3',photo:PHOTO},1),'owner',{colour:'teal'},2);
 assert.deepEqual(removed.participants,[{id:'owner',at:2,colour:'teal'}],'Remove photo leaves no photo');
 assert.deepEqual(removed.requiredFeatures,['participants-v1','participants-v2'],'a declared feature stays, as every feature does');
 const{validateWorkspaceFeatures}=await import('./fixtures/workspace-v2-guard-47cf60c.mjs');
 assert.throws(()=>validateWorkspaceFeatures(named(plain(),'owner',{photo:PHOTO},1)),/Unsupported workspace requirements/);
});

test('merge: two devices change the same participant, one a photo and one a colour of his own; the later whole record wins on both, the photo included',()=>{
 const base=named(plain(),G1,{name:'Invented helper'},1),check=validate;
 const photo=named(base,G1,{name:'Invented helper',photo:PHOTO},100),colour=named(base,G1,{name:'Invented helper',colour:'#123456'},200);
 for(const[l,r]of[[photo,colour],[colour,photo]]){const m=mergeWorkspaces(base,l,r,check);assert.ok('workspace' in m,m.cannot);assert.deepEqual(m.workspace.participants,[{id:G1,at:200,name:'Invented helper',colour:'#123456'}]);assert.deepEqual(m.workspace.requiredFeatures,['participants-v1','participants-v2']);}
 const owner=named(base,'owner',{photo:PHOTO},300),both=mergeWorkspaces(base,owner,colour,check);assert.ok('workspace' in both,both.cannot);
 assert.deepEqual(Object.fromEntries(both.workspace.participants.map(p=>[p.id,p.photo??p.colour])),{owner:PHOTO,[G1]:'#123456'},'different participants keep both');
});

test('a colour of his own takes part in the colours as a palette one does: it holds, and is not given to a connection',()=>{
 const own=named(plain(),'owner',{colour:'#123456'},1),A=G1;
 assert.equal(participantColours(own,['owner',A]).get('owner'),'#123456');
 const chosen=named(own,A,{colour:'#abcdef'},2);assert.equal(participantColours(chosen,['owner',A]).get(A),'#abcdef');
 const same=named(own,A,{colour:'#123456'},3);assert.ok(COLOURS.includes(participantColours(same,['owner',A]).get(A)),'a connection cannot show the owner’s own colour');
});

test('colour arithmetic: WCAG contrast; text on a colour is white where that reads, else near-black; a name reaches 4.5:1 on the page and on a grey bubble, light and dark',()=>{
 assert.equal(Math.round(contrast('#ffffff','#000000')*100)/100,21);assert.equal(contrast('#777777','#777777'),1);
 assert.ok(Math.abs(contrast('#ffffff','#2f6eed')-4.59)<0.01,'the palette blue as the people CSS test measures it');
 for(const c of Object.values(SWATCH_HEX))assert.equal(derivedColour(c).on,'#ffffff',`white reads on the palette’s ${c}`);
 assert.equal(derivedColour('#ffeb3b').on,DARK_TEXT,'a light yellow takes dark text');
 for(const c of['#ffeb3b','#000000','#ffffff','#808080','#00ff00','#1e88e5','#3399ff']){
  const d=derivedColour(c);
  for(const page of['#ffffff','#f5f5f7','#e6e6e8'])assert.ok(contrast(d.light,page)>=4.5,`${c} light on ${page}: ${d.light}`);
  for(const page of['#1e1e1e','#2c2c2e','#3a3a3c'])assert.ok(contrast(d.dark,page)>=4.5,`${c} dark on ${page}: ${d.dark}`);
  assert.ok(/^#[0-9a-f]{6}$/.test(d.light)&&/^#[0-9a-f]{6}$/.test(d.dark));
 }
 assert.equal(derivedColour('#c62828').light,'#c62828','a colour that already reads on the page and the grey bubble is left as it is');
 assert.ok(contrast(derivedColour('#3399ff').light,'#e6e6e8')>=4.5&&contrast(derivedColour('#808080').dark,'#3a3a3c')>=4.5,'the two the review measured on a grey bubble');
});

test('hex input: three or six digits, any case, with or without the hash, spaces trimmed; three expand to six; anything else is refused',()=>{
 for(const [text,hex] of [['#0af','#00aaff'],['0AF','#00aaff'],['  #00AAFF ','#00aaff'],['00aaff','#00aaff'],['#ABC','#aabbcc'],['\t9b8cff\n','#9b8cff']])assert.equal(parseHex(text),hex,JSON.stringify(text));
 for(const bad of ['','#','#0a','#0aff','#0af0a','#00aaf','#00aaff0','#ggg','red','#0af ff','0x00aaff','rgb(0,170,255)','#00aaff;'])assert.equal(parseHex(bad),null,JSON.stringify(bad));
 assert.equal(validColour('#00AAFF'),false,'validation stays strict: only lower-case #rrggbb is stored');assert.equal(validColour('#0af'),false);
});
test('brand colours: a connection for a product has its colour from its project, name or scope, in any spelling',()=>{
 const want={'Task&I':'#9b8cff','Money&I':'#7fd69e','Mail&I':'#d32f2f','Time&I':'#f0a13a','Help&I':'#009a44','Docs&I':'#f5c451','Events&I':'#ff8fab',andeye:'#56c1ff',vibe:'#eef1f6',AMYBO:'#007cbb'};
 const forms={'Task&I':['taskandeye','TaskAndEye','Task&I','task & i','TASK','task-and-i','taskandeye-web'],'Money&I':['moneyandeye','Money&I','money'],'Mail&I':['mailandeye','Mail&I','mail'],'Time&I':['timeandeye','Time&I','time'],'Help&I':['helpandeye','Help&I','help'],'Docs&I':['docsandeye','Docs&I','docs'],'Events&I':['eventsandeye','Events&I','events'],andeye:['andeye','andeye_com','AndEye.com'],vibe:['vibe','VIBE'],AMYBO:['AMYBO','amybo','AMYBO-MC','Amybo_org']};
 for(const [name,spellings] of Object.entries(forms))for(const text of spellings)assert.deepEqual(brandColour({project:text}),{name,colour:want[name]},`${name}: ${text}`);
 assert.equal(brandColour({label:'taskandeye'})?.colour,'#9b8cff','the connection’s own name counts');
 assert.equal(brandColour({scope:'Task&I'})?.colour,'#9b8cff','so does its scope’s title');assert.equal(brandColour({scope:'AMYBO'})?.colour,'#007cbb');
 assert.equal(brandColour({project:'Mail&I',scope:'AMYBO'})?.colour,'#d32f2f','the project comes first');
 for(const none of ['Claude','Groceries','Mailing list','Sometime','Helpful notes','taskforce','vibes','Whole workspace',''])assert.equal(brandColour({project:none}),null,none);
 for(const none of ['Task','Money','Mail','vibe project','Mail the form','Mail&I-style helper','Time tracker','Help desk','Docs bot','Andeye website','Amybo notes','Amybot','Task&I notes','Events team'])for(const field of ['scope','label'])assert.equal(brandColour({[field]:none}),null,`a ${field} must be a known form of the product, whole: ${none}`);
 for(const known of ['Task&I','taskandeye','TASKANDI','AMYBO','AMYBO-MC','Amybo_org','andeye_com','vibe','Money&I','events and i'])for(const field of ['scope','label'])assert.ok(brandColour({[field]:known}),`${field}: ${known}`);
 assert.equal(brandColour({project:'Amybot'})?.name,'AMYBO','a project continues its product’s long form');
 assert.equal(brandColour({}),null);assert.deepEqual(BRAND_COLOURS.length,10);
});
test('a brand colour is a default only: nothing stored, no feature declared; his own colour wins; with no match nothing changes',()=>{
 const w=plain(),before=structuredClone(w),ids=['owner',G1,G2,G3],brands=new Map([[G1,'#9b8cff'],[G2,'#9b8cff']]);
 const shown=participantColours(w,ids,brands);
 assert.equal(shown.get(G1),'#9b8cff');assert.equal(shown.get(G2),'#9b8cff','two connections of one product share its colour');
 assert.deepEqual(w,before);assert.equal(needsV2(w),false);assert.equal(validate(structuredClone(w)).requiredFeatures?.includes('participants-v2')??false,false,'a default never declares participants-v2');
 assert.equal(shown.get(G3),participantColours(w,ids).get(G3),'a connection with no match is coloured as before');
 const saved=named(w,G1,{colour:'teal'},2000),after=participantColours(saved,ids,brands);
 assert.equal(after.get(G1),'teal','a colour he has saved always wins');assert.equal(after.get(G2),'#9b8cff');
 const savedHex=named(w,G1,{colour:'#112233'},2000);assert.equal(participantColours(savedHex,ids,brands).get(G1),'#112233');
 const mine=named(w,'owner',{colour:'#9b8cff'},2000);assert.notEqual(participantColours(mine,ids,brands).get(G1),'#9b8cff','no connection shows the owner’s colour');
 const without=named(w,G1,{name:'Robo'},2000);assert.equal(participantColours(without,ids,brands).get(G1),'#9b8cff','a name alone leaves the default');
 assert.equal(needsV2(without),false);
});
test('every brand colour: a name in it reaches 4.5:1 on the page, the sheets and a grey bubble in both themes; text on it reads; a fill that would vanish gets an outline',()=>{
 for(const c of BRAND_COLOURS){
  const d=derivedColour(c);
  for(const page of['#ffffff','#f5f5f7','#e6e6e8'])assert.ok(contrast(d.light,page)>=4.5,`${c} light on ${page}: ${d.light}`);
  for(const page of['#1e1e1e','#2c2c2e','#3a3a3c'])assert.ok(contrast(d.dark,page)>=4.5,`${c} dark on ${page}: ${d.dark}`);
  assert.ok(d.onContrast>=4.5,`text on ${c}: ${d.onContrast}`);
  assert.equal(d.edgeLight,contrast(c,'#ffffff')<2,c);assert.equal(d.edgeDark,contrast(c,'#1e1e1e')<2,c);
 }
 assert.equal(derivedColour('#eef1f6').edgeLight,true,'the near-white vibe colour is outlined on a light page');assert.equal(derivedColour('#eef1f6').edgeDark,false);
 assert.equal(derivedColour('#f5c451').edgeLight,true,'so is the light yellow');assert.equal(derivedColour('#2f6eed').edgeLight,false,'a palette colour needs none');
 assert.deepEqual(colourWarnings('#eef1f6',[]),[],'no readability warning: dark text reads on it');
});

// participantColours as it was before brand colours existed (apart from graphite, which no agent wears), kept here so that a deploy is shown not to move anyone.
const LEGACY_HOME=id=>1+parseInt(id.slice(6,14),16)%7,LEGACY_ROUND=start=>COLOURS.map((_,k)=>COLOURS[(start+k)%COLOURS.length]).filter(c=>c!=='blue'&&c!=='graphite');
function legacyColours(w,ids){
 const out=new Map(),grants=ids.filter(id=>id!=='owner').sort(),own=w.participants?.find(p=>p.id==='owner')?.colour??'blue',taken=new Set([own]);
 if(ids.includes('owner'))out.set('owner',own);
 const defaults=new Map();
 for(const id of grants)defaults.set(id,LEGACY_ROUND(LEGACY_HOME(id)).find(c=>![...defaults.values()].includes(c))??LEGACY_ROUND(LEGACY_HOME(id))[0]);
 const choices=grants.map(id=>({id,p:w.participants?.find(p=>p.id===id)})).filter(x=>x.p?.colour!==undefined&&x.p.colour!=='graphite').sort((a,b)=>b.p.at-a.p.at||(a.id<b.id?-1:1));
 for(const {id,p} of choices)if(!taken.has(p.colour)){taken.add(p.colour);out.set(id,p.colour);}
 const rest=grants.filter(id=>!out.has(id)),keep=rest.filter(id=>!taken.has(defaults.get(id)));
 for(const id of keep){taken.add(defaults.get(id));out.set(id,defaults.get(id));}
 for(const id of rest.filter(id=>!out.has(id))){const colour=LEGACY_ROUND(LEGACY_HOME(id)).find(c=>!taken.has(c))??LEGACY_ROUND(LEGACY_HOME(id))[0];taken.add(colour);out.set(id,colour);}
 return new Map(ids.map(id=>[id,out.get(id)]));
}
const gid=n=>`grant:${(n*2654435761>>>0).toString(16).padStart(8,'0')}-0000-4000-8000-000000000000`;
test('connections with no product are coloured exactly as before brand colours, whichever are products, saved or renamed',()=>{
 const slots=[1,2,3,4,5,6,7,8,9,10,11,12].map(gid);
 const sets=[slots.slice(0,2),slots.slice(0,5),slots.slice(2,9),slots,[...slots].reverse(),[slots[7],slots[1],slots[4],slots[10]]];
 for(const ids of sets)for(const owner of [undefined,'teal','#336699'])for(const saved of [false,true]){
  let w=plain();if(owner)w=named(w,'owner',{colour:owner},1000);if(saved)w=named(w,ids[1],{colour:'orange'},2000);
  const all=['owner',...ids],before=legacyColours(w,all);
  assert.deepEqual([...participantColours(w,all)],[...before],'no products: nothing moves');
  const brands=new Map([[ids[0],'#9b8cff'],[ids[2]??ids[0],'#007cbb']]),withBrands=participantColours(w,all,brands);
  for(const id of all)if(!brands.has(id))assert.equal(withBrands.get(id),before.get(id),`${id} is not a product's connection and does not move`);
  const savedBrand=named(w,ids[0],{colour:'#112233'},3000),after=participantColours(savedBrand,all,brands),base=legacyColours(savedBrand,all);
  for(const id of all)if(!brands.has(id))assert.equal(after.get(id),base.get(id),'saving a colour for a product’s connection moves no other');
  assert.equal(after.get(ids[0]),'#112233');
  const renamed=participantColours(w,all,new Map([[ids[0],'#9b8cff']])),gone=participantColours(w,all);
  for(const id of all)if(id!==ids[0])assert.equal(renamed.get(id),gone.get(id),'a scope renamed to or from a product moves no other connection');
 }
});
test('a product colour near the owner’s own is not used: the connection keeps its ordinary colour; far enough, it is',()=>{
 const ids=['owner',G1,G2],red=named(plain(),'owner',{colour:'red'},1000),green=named(plain(),'owner',{colour:'green'},1000),teal=named(plain(),'owner',{colour:'teal'},1000);
 assert.equal(brandUsable(red,'#d32f2f'),false,'Mail&I beside his red');assert.equal(brandUsable(green,'#009a44'),false,'Help&I beside his green');assert.equal(brandUsable(plain(),'#d32f2f'),true);assert.equal(brandUsable(named(plain(),'owner',{colour:'#d32f2f'},1000),'#d32f2f'),false);
 assert.equal(participantColours(red,ids,new Map([[G1,'#d32f2f']])).get(G1),participantColours(red,ids).get(G1),'an unusable product colour changes nothing');
 assert.equal(participantColours(green,ids,new Map([[G1,'#009a44']])).get(G1),participantColours(green,ids).get(G1));
 assert.equal(participantColours(teal,ids,new Map([[G1,'#d32f2f']])).get(G1),'#d32f2f');
});
