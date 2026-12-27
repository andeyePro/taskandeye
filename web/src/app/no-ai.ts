import{aiHidden,aiHiddenHere,hideAiHere,hideAiIn,setHideAi,usesAgents}from'../hide-ai';
import{declareFeatures}from'../model';
import{withoutAiStep}from'../sample';
import{connectedGrants}from'./agent-connections';
import{backgroundRender,commit,local}from'./state';
const keep=(on:boolean):Promise<unknown>=>{
 const id=local.workspace.id;
 return commit(c=>{
  if(c.workspace.id!==id)return null;
  const workspace={...on?withoutAiStep(c.workspace):c.workspace};setHideAi(workspace,on,Date.now());declareFeatures(workspace);return{...c,workspace,dirty:true};
 },true);
};
export async function chooseHideAi(on:boolean):Promise<void>{await keep(on);hideAiHere(on);}
// As the app starts and once each sync is in: this device follows what the tasks say, and a link's wish goes in with tasks that say nothing.
export async function settleHideAi():Promise<void>{
 const said=hideAiIn(local.workspace),before=aiHidden();
 if(said!==undefined){if(said!==aiHiddenHere())hideAiHere(said);return;}
 if(!aiHiddenHere()||usesAgents(local.workspace)||connectedGrants().length)return;
 await keep(true);if(!before)backgroundRender();
}
