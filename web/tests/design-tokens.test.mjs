import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {test} from 'node:test';

const src=new URL('../src/',import.meta.url),names=dir=>readdirSync(new URL(dir,src)).filter(f=>f.endsWith('.css')).map(f=>dir+f);
const files=[...names('./'),...names('app/')].map(f=>f.replace(/^\.\//,''));
const read=f=>readFileSync(new URL(f,src),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
// Every declaration, with the selector or at-rule it sits in.
function declarations(css){
 const out=[];
 for(const [,selector,body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g))for(const d of body.split(/;(?![^(]*\))/)){
  const at=d.indexOf(':');if(at>0)out.push({selector:selector.trim(),property:d.slice(0,at).trim(),value:d.slice(at+1).trim()});
 }
 return out;
}
const all=files.filter(f=>f!=='tokens.css').flatMap(file=>declarations(read(file)).map(d=>({file,...d})));
const said=d=>`${d.file}: ${d.selector.slice(-90)} { ${d.property}:${d.value} }`;
const none=(list,why)=>assert.deepEqual(list.map(said),[],why);

const OWN=d=>d.selector.includes('hosted-paper')||d.selector.includes('.hosted-colour-any')||d.file==='present.css'&&d.selector===':root';
test('no stylesheet writes a colour out: tokens.css has them all',()=>{
 none(all.filter(d=>!OWN(d)&&/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(|\b(?:white|black|gr[ae]y)\b/i.test(d.value)));
});
test('text has four sizes, and a long title two smaller ones of its own',()=>{
 none(all.filter(d=>d.property==='font-size'&&!/^(var\(--t-(small|body|read|title)\)|inherit|100%)(!important)?$/.test(d.value)&&!d.selector.startsWith('.awaiting-count')));
 none(all.filter(d=>d.property==='font'&&/\d(px|r?em)/.test(d.value)&&!d.selector.startsWith('.awaiting-count')));
});
test('corners have four sizes',()=>{
 none(all.filter(d=>/radius$/.test(d.property)&&/\d(px|r?em|%)/.test(d.value)));
});
test('gaps come from the one scale; only room kept for something else (over 48 px) is written out',()=>{
 none(all.filter(d=>/^(padding|margin)(-[a-z-]+)?$|^((row|column)-)?gap$/.test(d.property)&&[...d.value.matchAll(/(\d*\.?\d+)(px|r?em)\b/g)].some(([,n,unit])=>+n&&(unit!=='px'||+n<=48))));
});
// The top bar, the task bar and the list's view button are drawn in bar-glyphs.ts and keep their own weights.
const BAR=/toolbar|bar-glyph|toggle|mode-icon|#next|task-share|task-more|heading-priority|property-icon|command-more/;
test('icons and edges have one set of line weights',()=>{
 none(all.filter(d=>d.property==='stroke-width'&&!d.value.startsWith('var(--')&&!BAR.test(d.selector)));
 none(all.filter(d=>/^(border(-(top|right|bottom|left))?|outline)(-width)?$/.test(d.property)&&/\d(px|r?em)/.test(d.value)));
});
test('shadows are the two lifts, or a ring in a token colour',()=>{
 none(all.filter(d=>d.property==='box-shadow'&&/\.\d+px/.test(d.value)));
});

const tokens=read('tokens.css'),block=re=>Object.fromEntries([...re.exec(tokens)[1].matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)].map(m=>[m[1],m[2].trim()]));
const light=block(/^:root\{([^}]*)\}/m),dark={...light,...block(/prefers-color-scheme:dark\)\{:root\{([^}]*)\}/)};
test('every name used is defined, and every token is used',()=>{
 const css=files.map(read).join('\n'),defined=new Set([...css.matchAll(/--([\w-]+)\s*:/g)].map(m=>m[1])),used=new Set([...css.matchAll(/var\(--([\w-]+)/g)].map(m=>m[1]));
 const measured=['pc-on','box-height','look-height','task-head','box-tall','side-props','toolbar-h','toolbar-split','settings-top','settings-height','c','fg','kb-inset','kb-vvh','kb-top','vv-top','tint','messages-w','card','card-ribbon','card-words','crumb-max'];
 assert.deepEqual([...used].filter(n=>!defined.has(n)&&!measured.includes(n)),[]);
 assert.deepEqual(Object.keys(light).filter(n=>!used.has(n)),[]);
});

const channel=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
function luminance(hex){const h=hex.slice(1),full=h.length<6?[...h].map(c=>c+c).join(''):h;return [.2126,.7152,.0722].reduce((sum,w,i)=>sum+w*channel(parseInt(full.slice(i*2,i*2+2),16)),0);}
const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const GROUNDS=['page','side','raised','field','wash'];
// WCAG 2.2: 4.5 for words (1.4.3), 3 for what a control or an icon is known by (1.4.11).
const PAIRS=[...['ink','soft','accent-ink','blue','danger','warn','ok'].flatMap(ink=>GROUNDS.map(ground=>[ink,ground,4.5])),['ink','mark',4.5],
 ...['accent','accent-deep','danger-fill','mode'].map(fill=>['on-accent',fill,4.5]),...GROUNDS.map(ground=>['edge',ground,3]),['accent','page',3],['accent','side',3],['mode','page',3],['mode','side',3]];
for(const [scheme,values] of [['light',light],['dark',dark]])test(`every pair of colours read together is far enough apart, ${scheme}`,()=>{
 for(const [a,b,least] of PAIRS)assert.ok(contrast(values[a],values[b])>=least,`${a} ${values[a]} on ${b} ${values[b]}: ${contrast(values[a],values[b]).toFixed(2)}, needs ${least}`);
 const people=scheme==='light'?tokens.split('@media(prefers-color-scheme:dark){[data-colour')[0]:tokens.split('@media(prefers-color-scheme:dark){[data-colour')[1];
 for(const [,name,text] of people.matchAll(/\[data-colour=(\w+)\]\{(?:--pc:#\w+;)?--pc-text:(#\w+)/g))for(const ground of GROUNDS)assert.ok(contrast(text,values[ground])>=4.5,`${name} words on ${ground}: ${contrast(text,values[ground]).toFixed(2)}`);
});
test('Increase Contrast takes the grey out of words and lines',()=>{
 assert.deepEqual(block(/prefers-contrast:more\)\{:root\{([^}]*)\}/),{soft:'var(--ink)',line:'var(--edge)'});
 for(const values of [light,dark])for(const ground of GROUNDS)assert.ok(contrast(values.ink,values[ground])>=7,ground);
});
test('words are never in the fill colour, which is too close to a dark ground: that is --accent-ink',()=>{
 none(all.filter(d=>d.property==='color'&&d.value.startsWith('var(--accent)')));
});
