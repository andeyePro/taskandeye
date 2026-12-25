import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const {build}=createRequire(import.meta.url)('esbuild');
const out=await build({entryPoints:[fileURLToPath(new URL('../src/reply-choice.ts',import.meta.url))],bundle:true,format:'esm',write:false});
const {AGENT_CHOICES,OWN_CHOICES,CHOICE_NAMES,choiceLine,choiceNow,choicesFor,saidBy}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].contents).toString('base64'));

test('one choice for each thing a message can want back, and to himself nothing about replies',()=>{
 assert.deepEqual(choicesFor(true),AGENT_CHOICES);assert.deepEqual(choicesFor(false),OWN_CHOICES);
 for(const c of OWN_CHOICES)assert.doesNotMatch(CHOICE_NAMES[c]+choiceLine(c,'Claude'),/repl|answer|Claude/i);
 const all=[...AGENT_CHOICES,...OWN_CHOICES];assert.equal(new Set(all.map(c=>CHOICE_NAMES[c])).size,all.length);
 // Each says what Next does with the task meanwhile, which is what told No reply from Blocks task.
 for(const c of all)assert.match(choiceLine(c,'Claude'),/›/,c);
});
test('what is saved of a choice gives the same choice back',()=>{
 for(const agent of [true,false])for(const c of choicesFor(agent)){
  if(c==='deny'){assert.equal(saidBy(c),null,'the words say it');assert.equal(choiceNow({agent,deny:true,noReply:true,blocking:true}),'deny');continue;}
  const s=saidBy(c);assert.equal(choiceNow({agent,deny:false,noReply:!!s.noReply,blocking:!!s.blocking}),c);
 }
 assert.equal(choiceNow({agent:false,deny:true,noReply:true,blocking:false}),'note','to himself a Deny is a note');
});
