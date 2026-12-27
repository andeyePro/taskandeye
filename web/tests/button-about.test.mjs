// The two lines a press and hold shows (src/button-about.ts): a button's name without its keys or a mouse's hint, and what it does.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {COMMANDS} from '../.test-output/commands.mjs';
const {ABOUT,buttonTip,plainTitle}=await import('data:text/javascript,'+encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL('../src/button-about.ts',import.meta.url),'utf8'))));

test('a title loses its keys, its later lines and what only a mouse can do',()=>{
 assert.equal(plainTitle('Not now: Next leaves this task out for an hour (⌥⇧L)'),'Not now: Next leaves this task out for an hour');
 assert.equal(plainTitle('Next (⌘. or Ctrl+., Option-.)'),'Next');assert.equal(plainTitle('Tired body (Option-,), level 6. Right-click or hold to set your level.'),'Tired body, level 6');
 assert.equal(plainTitle('Priority 3: importance 3\nDeadline: Friday'),'Priority 3: importance 3');
});
test('the name is the button’s own and the line says what it does, once',()=>{
 assert.deepEqual(buttonTip({label:'Not now',text:'',title:'Not now: Next leaves this task out for an hour',about:undefined}),{name:'Not now',line:'Next leaves this task out for an hour'});
 assert.deepEqual(buttonTip({label:null,text:'Not until…',title:'Next leaves this task out until the day you choose',about:undefined}),{name:'Not until…',line:'Next leaves this task out until the day you choose'});
 assert.deepEqual(buttonTip({label:'Settings',text:'',title:'Settings (⌘,)',about:undefined}),{name:'Settings',line:''});
 assert.equal(buttonTip({label:'Priority 379: importance 30 × status 1 × urgency 12.64',text:'',title:'',about:'What makes it.'}).name,'Priority 379');
});
test('each line is one short sentence or two, and no button has two of them',()=>{
 const all=ABOUT.flatMap(([s])=>s.split(','));assert.equal(new Set(all).size,all.length);
 for(const [selector,line,name] of ABOUT){assert.ok(line.length<=80&&line.endsWith('.')&&!line.includes('—'),`${selector}: ${line}`);assert.ok(name===undefined||name&&name.length<=30&&!/[.—]$/.test(name),selector);}
});
test('a name given here is the one said, whatever the button’s own is made of',()=>{
 assert.deepEqual(buttonTip({label:'Collapse Invented task',text:'',title:'0 of 9 done',about:'Shows or hides what is under it.',called:'Triangle'}),{name:'Triangle',line:'Shows or hides what is under it.'});
});
test('every command has a picture to show when its button is not on screen',()=>{
 const source=readFileSync(new URL('../src/app/key-press.ts',import.meta.url),'utf8'),drawn=[...source.matchAll(/(?:^| |,)'?([a-z-]+)'?:(?:'M|OPEN|LIST|MAIL)/gm)].map(m=>m[1]);
 for(const c of COMMANDS)if(!('click' in c.run)&&!c.controls)assert.ok(drawn.includes(c.id),`${c.id} has none`);
});
