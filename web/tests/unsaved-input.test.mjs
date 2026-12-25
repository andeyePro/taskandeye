import {test} from 'node:test';
import assert from 'node:assert/strict';
import {holdsUnsavedInput} from '../.test-output/unsaved-input.mjs';

const empty=()=>({manualPlanning:new Map(),estimate:new Map(),basicDates:new Map(),metadata:new Map(),relation:new Map(),orphan:new Map(),rawTask:new Map(),nativeAmendment:new Map(),nativeMessage:new Map(),nativeCapture:new Map(),nativeDraft:new Map(),draft:new Map(),manual:new Map(),capture:new Map(),workspaceName:new Map()});
const held={
  estimate:{workspaceId:'w',taskId:'t',view:'v',mode:'duration',raw:'PT90M',minutes:'90'},
  manualPlanning:{workspaceId:'w',taskId:'t',view:'v',start:'2026-11-01T00:00:00.000Z',days:'mon',present:true},
  basicDates:{workspaceId:'w',taskId:'t',view:'v',values:{hardDeadline:'2026-11-01T00:00:00Z',softTarget:'',nextReviewAt:''}},
  metadata:{workspaceId:'w',taskId:'t',view:'v',proposal:{promisedTo:'A long promise'}},
  relation:{workspaceId:'w',taskId:'t',view:'v',query:'',request:{kind:'add',from:'t',to:'u',type:'depends-on',note:'Why'}},
  orphan:{workspaceId:'w',key:'k',fields:{}},rawTask:{workspaceId:'w',key:'k',fields:{}},nativeAmendment:{workspaceId:'w',key:'k',text:'Amend'},
  nativeMessage:{workspaceId:'w',key:'k',fields:{}},nativeCapture:{workspaceId:'w',fields:{}},nativeDraft:{workspaceId:'w',key:'k',fields:{}},
  draft:{text:'Reply',sequence:1},manual:{start:'09:00',end:''},capture:{workspaceId:'w',title:'New task',parent:null,sequence:0},
  workspaceName:{workspaceId:'w',name:'Renamed',savedName:'Original',sequence:0,failed:false},
};

test('a page holding no typed input lets the tab close without a prompt',()=>{
  assert.equal(holdsUnsavedInput(empty()),false);
});
for(const [kind,draft] of Object.entries(held))test(`a held ${kind} draft counts as unsaved input`,()=>{
  const input=empty();input[kind].set('key',draft);assert.equal(holdsUnsavedInput(input),true);
});
test('cleared manual-time, empty capture and unchanged workspace-name drafts are not unsaved input',()=>{
  const input=empty();input.manual.set('m',{start:'',end:''});input.capture.set('c',{title:''});input.workspaceName.set('n',{name:'Same',savedName:'Same'});
  assert.equal(holdsUnsavedInput(input),false);
});
