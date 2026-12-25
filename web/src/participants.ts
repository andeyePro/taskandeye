import{declareFeatures,timestamp,type Workspace}from'./model';
import{COLOURS,SWATCH_HEX,contrast,isHex,linear,luminance,type Hex,type Swatch}from'./colour';
export{COLOURS,SWATCH_HEX,contrast,isHex,luminance,type Hex,type Swatch};
export const SELF='Myself';
export const AGENT_COLOURS:readonly Swatch[]=COLOURS.filter(c=>c!=='graphite');
export type Colour=Swatch|Hex;
export const validColour=(x:unknown):x is Colour=>isHex(x)||COLOURS.includes(x as Swatch);
// What a person types for a colour: three or six hex digits, any case, with or without the hash, spaces around; three
// expand to six. Only what this returns is ever stored.
export function parseHex(text:string):Hex|null{
 const m=/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());if(!m)return null;
 const d=m[1]!.toLowerCase();return `#${d.length===3?[...d].map(x=>x+x).join(''):d}` as Hex;
}
export type ParticipantId='owner'|`grant:${string}`;
export type Choice={name?:string;colour?:Colour;emoji?:string;photo?:string};
export type Participant=Choice&{id:ParticipantId;at:number};
const ID=/^(owner|grant:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export const validName=(x:unknown):x is string=>typeof x==='string'&&!!x&&x.trim()===x&&[...x].length<=40;
// A picture as stored: at most 16 UTF-16 units, no white space or control character. Whether it is one emoji depends on
// the browser's Unicode version, so only the sheet that sets it checks that (validEmoji); a device never refuses a
// workspace for it.
export const validPicture=(x:unknown):x is string=>typeof x==='string'&&!!x&&x.length<=16&&!/[\s\p{Cc}]/u.test(x);
export const validEmoji=(x:unknown):x is string=>validPicture(x)&&[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(x)].length===1;
export const PHOTO_SIDE=144,PHOTO_BYTES=24*1024;
export const validPhoto=(x:unknown):x is string=>typeof x==='string'&&x.length<=Math.ceil(PHOTO_BYTES/3)*4&&x.length%4===0&&/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(x);
export function validateParticipants(w:Pick<Workspace,'participants'>):void{
 const list:unknown=w.participants,seen=new Set<string>();
 if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid participants. Nothing has been replaced.');
 for(const p of list){
  if(!p||typeof p!=='object'||Object.keys(p).some(k=>!['id','at','name','colour','emoji','photo'].includes(k))||typeof p.id!=='string'||!ID.test(p.id)||seen.has(p.id)||!timestamp(p.at)||p.name!==undefined&&!validName(p.name)||p.colour!==undefined&&!validColour(p.colour)||p.emoji!==undefined&&!validPicture(p.emoji)||p.photo!==undefined&&!validPhoto(p.photo))throw new Error('Invalid participant. Nothing has been replaced.');
  seen.add(p.id);
 }
}
export const participant=(w:Pick<Workspace,'participants'>,id:ParticipantId):Participant|undefined=>w.participants?.find(p=>p.id===id);
const BRANDS:readonly{name:string;colour:Hex;forms:readonly string[];words:readonly string[];prefix:readonly string[]}[]=[
 {name:'Task&I',colour:'#9b8cff',words:['task'],forms:['taski','taskandi','taskandeye'],prefix:['taskandeye']},
 {name:'Money&I',colour:'#7fd69e',words:['money'],forms:['moneyi','moneyandi','moneyandeye'],prefix:['moneyandeye']},
 {name:'Mail&I',colour:'#d32f2f',words:['mail'],forms:['maili','mailandi','mailandeye'],prefix:['mailandeye']},
 {name:'Time&I',colour:'#f0a13a',words:['time'],forms:['timei','timeandi','timeandeye'],prefix:['timeandeye']},
 {name:'Help&I',colour:'#009a44',words:['help'],forms:['helpi','helpandi','helpandeye'],prefix:['helpandeye']},
 {name:'Docs&I',colour:'#f5c451',words:['docs'],forms:['docsi','docsandi','docsandeye'],prefix:['docsandeye']},
 {name:'Events&I',colour:'#ff8fab',words:['events'],forms:['eventsi','eventsandi','eventsandeye'],prefix:['eventsandeye']},
 {name:'andeye',colour:'#56c1ff',words:[],forms:['andeye','andeyecom'],prefix:['andeye']},
 {name:'vibe',colour:'#eef1f6',words:['vibe'],forms:['vibe'],prefix:[]},
 {name:'AMYBO',colour:'#007cbb',words:[],forms:['amybo','amybomc','amyboorg'],prefix:['amybo']},
];
export const BRAND_COLOURS:readonly Hex[]=BRANDS.map(b=>b.colour);
function brandOf(text:string|null|undefined,project:boolean){
 const tokens=(text??'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);if(!tokens.length)return undefined;
 const whole=tokens.join('');
 if(!project)return BRANDS.find(b=>b.forms.includes(whole));
 const forms=[whole,tokens[0]!,tokens.slice(0,2).join('')];
 return BRANDS.find(b=>forms.some(f=>b.forms.includes(f)||b.words.includes(f))||b.prefix.some(p=>whole.startsWith(p)));
}
export function brandColour(o:{project?:string|null;label?:string|null;scope?:string|null}):{name:string;colour:Hex}|null{
 const b=brandOf(o.project,true)??brandOf(o.label,false)??brandOf(o.scope,false);return b?{name:b.name,colour:b.colour}:null;
}
export const brandUsable=(w:Pick<Workspace,'participants'>,c:Hex):boolean=>colourDistance(c,participant(w,'owner')?.colour??'blue')>=CLOSE;
const home=(id:ParticipantId)=>1+parseInt(id.slice(6,14),16)%(COLOURS.length-1);
const round=(start:number)=>COLOURS.map((_,k)=>COLOURS[(start+k)%COLOURS.length]!).filter(c=>c!=='blue'&&c!=='graphite');
// brands: a product colour for a connection (brandColour). Colours are worked out for every connection exactly as without
// brands, so no connection's own colour moves because another is a product's; then a connection with no choice of its own
// and a usable product colour shows that instead, as does every other connection of that product. A palette default may
// still land near a product colour on show: stability comes first, and the editor warns when two look alike.
export function participantColours(w:Pick<Workspace,'participants'>,ids:readonly ParticipantId[],brands:ReadonlyMap<ParticipantId,Hex>=new Map()):Map<ParticipantId,Colour>{
 const out=new Map<ParticipantId,Colour>(),grants=ids.filter(id=>id!=='owner').sort(),own=participant(w,'owner')?.colour??'blue',taken=new Set<Colour>([own]);
 if(ids.includes('owner'))out.set('owner',own);
 const defaults=new Map<ParticipantId,Swatch>();
 for(const id of grants)defaults.set(id,round(home(id)).find(c=>![...defaults.values()].includes(c))??round(home(id))[0]!);
 const choices=grants.map(id=>({id,p:participant(w,id)})).filter(x=>x.p?.colour!==undefined&&x.p.colour!=='graphite').sort((a,b)=>b.p!.at-a.p!.at||(a.id<b.id?-1:1));
 for(const {id,p} of choices)if(!taken.has(p!.colour!)){taken.add(p!.colour!);out.set(id,p!.colour!);}
 const rest=grants.filter(id=>!out.has(id)),keep=rest.filter(id=>!taken.has(defaults.get(id)!));
 for(const id of keep){taken.add(defaults.get(id)!);out.set(id,defaults.get(id)!);}
 for(const id of rest.filter(id=>!out.has(id))){const colour=round(home(id)).find(c=>!taken.has(c))??round(home(id))[0]!;taken.add(colour);out.set(id,colour);}
 for(const id of grants){const brand=brands.get(id);if(brand&&participant(w,id)?.colour===undefined&&brandUsable(w,brand))out.set(id,brand);}
 return new Map(ids.map(id=>[id,out.get(id)!]));
}
const hexOf=(c:Colour):Hex=>isHex(c)?c:SWATCH_HEX[c];
const mix=(c:Hex,to:number,k:number)=>[1,3,5].map(i=>{const x=parseInt(c.slice(i,i+2),16);return x+(to-x)*k;});
const hex=(v:number[]):Hex=>`#${v.map(x=>Math.round(Math.min(255,Math.max(0,x))).toString(16).padStart(2,'0')).join('')}`;
const lab=(c:Hex)=>{
 const [r,g,b]=linear(c),f=(t:number)=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116;
 const x=f((r*.4124+g*.3576+b*.1805)/.95047),y=f(r*.2126+g*.7152+b*.0722),z=f((r*.0193+g*.1192+b*.9505)/1.08883);
 return [116*y-16,500*(x-y),200*(y-z)] as const;
};
export const colourDistance=(a:Colour,b:Colour):number=>{const x=lab(hexOf(a)),y=lab(hexOf(b));return Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]);};
// What a name in a participant's colour is drawn on, light and dark: the page (style.css --surface), the beta's sheets
// and another's grey bubble (--segment).
const PAGES={light:['#ffffff','#f5f5f7','#e6e6e8'],dark:['#1e1e1e','#2c2c2e','#3a3a3c']} as const;
export const DARK_TEXT:Hex='#1d1d1f';
export function derivedColour(c:Hex):{on:Hex;onContrast:number;light:Hex;dark:Hex;edgeLight:boolean;edgeDark:boolean}{
 const on:Hex=contrast('#ffffff',c)>=4.5||contrast('#ffffff',c)>=contrast(DARK_TEXT,c)?'#ffffff':DARK_TEXT;
 const fit=(pages:readonly Hex[],to:number)=>{for(let k=0;k<=1;k+=.05){const x=hex(mix(c,to,k));if(pages.every(p=>contrast(x,p)>=4.5))return x;}return hex([to,to,to]);};
 // edge: a fill that is under 2:1 against the page would vanish there, so it is drawn with an outline in its ink.
 return {on,onContrast:contrast(on,c),light:fit(PAGES.light,0),dark:fit(PAGES.dark,255),edgeLight:contrast(c,PAGES.light[0])<2,edgeDark:contrast(c,PAGES.dark[0])<2};
}
// Below this CIE76 distance two colours are hard to tell apart at a glance; the palette's closest pair is further.
export const CLOSE=20;
// What the sheet says about a colour, none of which stops Save: text on it reads below 4.5:1, or it is close to the
// colour another participant shows. others: each other participant's name and colour.
export function colourWarnings(c:Colour,others:readonly (readonly [string,Colour])[]):string[]{
 const near=others.find(([,o])=>colourDistance(c,o)<CLOSE),said:string[]=[];
 if(isHex(c)&&derivedColour(c).onContrast<4.5)said.push('Text on this colour may be hard to read.');
 if(near)said.push(`This looks like ${near[0]===SELF?'your':`${near[0]}’s`} colour.`);
 return said;
}
export const initials=(name:string):string=>name.split(/\s+/).filter(Boolean).slice(0,2).map(word=>[...word][0]!.toUpperCase()).join('');
export const needsV2=(w:Pick<Workspace,'participants'>):boolean=>!!w.participants?.some(p=>p?.photo!==undefined||isHex(p?.colour));
// A revoked connection's record goes with it.
export function dropParticipant(w:Workspace,id:ParticipantId):boolean{if(!participant(w,id))return false;w.participants=w.participants!.filter(p=>p.id!==id);return true;}
// The records of connections no longer granted, as a device that has just read the grants sees them. Disconnect removes
// its own; this catches one another device brought back by changing a participant before it synced.
export function dropGone(w:Workspace,granted:ReadonlySet<string>):boolean{const kept=(w.participants??[]).filter(p=>p.id==='owner'||granted.has(p.id.slice(6)));if(kept.length===(w.participants??[]).length)return false;w.participants=kept;return true;}
export function setParticipant(w:Workspace,id:ParticipantId,choice:Choice,now:number):boolean{
 const before=participant(w,id),next:Participant={id,at:Math.max(now,(before?.at??-1)+1),...(choice.name?{name:choice.name}:{}),...(choice.colour?{colour:choice.colour}:{}),...(choice.emoji?{emoji:choice.emoji}:{}),...(choice.photo?{photo:choice.photo}:{})};
 if(before?.name===next.name&&before?.colour===next.colour&&before?.emoji===next.emoji&&before?.photo===next.photo)return false;
 w.participants=[...(w.participants??[]).filter(p=>p.id!==id),next];declareFeatures(w);return true;
}
