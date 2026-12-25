// Who a new message is for where nothing is chosen (default To), and the colours agents may wear. Invented data only.
import{test}from'node:test';import assert from'node:assert/strict';
import{workspace,newTask}from'../.test-output/model.mjs';
import{coveringAgent,defaultRecipient}from'../.test-output/agent-exchange.mjs';
import{AGENT_COLOURS,COLOURS,SWATCH_HEX,contrast,participantColours,setParticipant}from'../.test-output/participants.mjs';

// project > branch > leaf, with a second, unrelated project.
function tree(){
 const w=workspace('empty'),project=newTask('Invented project'),branch=newTask('Invented branch'),leaf=newTask('Invented leaf'),other=newTask('Invented other project');
 branch.parent=project.id;leaf.parent=branch.id;w.tasks=[project,branch,leaf,other];
 return {w,project,branch,leaf,other};
}
const whole={root:null,personas:['claude']};

test('an assigned agent is the default, ahead of everything else',()=>{
 const {w,leaf}=tree();leaf.tags=['agent:codex'];
 assert.equal(defaultRecipient(w,[whole],leaf,['Claude']),'Codex');
});

test('without an assignee, the one other author on the thread is the default',()=>{
 const {w,leaf}=tree();
 assert.equal(defaultRecipient(w,[whole],leaf,['Codex','Codex']),'Codex');
 assert.equal(defaultRecipient(w,[whole],leaf,['Codex','Claude']),'Claude','two authors name nobody, so the covering connection');
});

test('the agent that added the task is the default where no one else is',()=>{
 const {w,leaf}=tree();leaf.originSource='agent:codex';
 assert.equal(defaultRecipient(w,[whole],leaf,[]),'Codex');
});

test('an unassigned task goes to the connection whose root is nearest above it',()=>{
 const {w,project,branch,leaf}=tree();
 const connections=[whole,{root:project.id,personas:['codex']},{root:branch.id,personas:['claude']}];
 assert.equal(coveringAgent(w,connections,leaf.id),'claude','the branch, not the project or the workspace');
 assert.equal(defaultRecipient(w,connections,leaf,[]),'Claude');
 assert.equal(coveringAgent(w,connections,branch.id),'claude','a connection covers its own root');
 assert.equal(coveringAgent(w,connections,project.id),'codex');
 assert.equal(defaultRecipient(w,[{root:project.id,personas:['codex']}],leaf,[]),'Codex');
});

test('the whole-workspace connection covers what no branch connection does',()=>{
 const {w,branch,leaf,other}=tree();
 const connections=[{root:branch.id,personas:['codex']},whole];
 assert.equal(coveringAgent(w,connections,other.id),'claude');
 assert.equal(defaultRecipient(w,connections,other,[]),'Claude');
 assert.equal(coveringAgent(w,connections,leaf.id),'codex');
});

test('with no agent connection covering the task the default is the owner',()=>{
 const {w,project,leaf,other}=tree();
 assert.equal(defaultRecipient(w,[],leaf,[]),null);
 assert.equal(defaultRecipient(w,[{root:project.id,personas:['claude']}],other,[]),null,'a branch connection does not see another project');
});

const ids=n=>Array.from({length:n},(_,i)=>`grant:00000000-0000-4000-8000-${String(i*7919+1).padStart(12,'0')}`);

test('no agent is ever grey or the owner’s blue, whatever the ids',()=>{
 assert.ok(!AGENT_COLOURS.includes('graphite')&&COLOURS.includes('graphite'),'graphite stays a valid stored colour for the owner');
 for(let n=1;n<=9;n++)for(let k=0;k<40;k++){
  const grants=ids(n+k).slice(k),w=workspace('empty'),colours=participantColours(w,['owner',...grants]);
  for(const id of grants)assert.ok(AGENT_COLOURS.includes(colours.get(id))&&colours.get(id)!=='blue',`${id} is ${colours.get(id)}`);
 }
 const w=workspace('empty'),grants=ids(30),stored=structuredClone(w);
 setParticipant(stored,grants[0],{colour:'graphite'},1000);
 assert.notEqual(participantColours(stored,['owner',grants[0]]).get(grants[0]),'graphite','a stored graphite is not drawn on an agent');
});

test('a connection keeps its colour as others connect after it, and no two of the first six share one',()=>{
 const w=workspace('empty'),grants=ids(6).sort();
 const alone=participantColours(w,['owner',grants[0]]).get(grants[0]);
 for(let n=1;n<=6;n++)assert.equal(participantColours(w,['owner',...grants.slice(0,n)]).get(grants[0]),alone,'the lowest id never moves');
 assert.equal(new Set(grants.map(id=>participantColours(w,['owner',...grants]).get(id))).size,6);
 assert.deepEqual([...participantColours(w,['owner',...grants])],[...participantColours(w,['owner',...grants].reverse())].sort((a,b)=>['owner',...grants].indexOf(a[0])-['owner',...grants].indexOf(b[0])),'the order given does not matter');
});

test('every colour an agent may wear carries white text at 4.5:1',()=>{
 for(const c of AGENT_COLOURS)assert.ok(contrast('#ffffff',SWATCH_HEX[c])>=4.5,`${c} ${contrast('#ffffff',SWATCH_HEX[c]).toFixed(2)}`);
});
