import{SOURCE_COMMIT,VERSION}from'../build-profile';
type BuildIdentifier={app:string;core:string};

export function buildIdentifier(moduleURL:string):BuildIdentifier|null{
 const url=new URL(moduleURL);
 const app=url.searchParams.getAll('v'),core=url.searchParams.getAll('core');
 if(app.length!==1||core.length!==1||![app[0],core[0]].every(value=>/^[a-f0-9]{64}$/.test(value)))return null;
 return{app:app[0],core:core[0]};
}

const loadedBuild=buildIdentifier(import.meta.url);
const named=`Task&I${VERSION?` ${VERSION}`:''} web`;
const fullIdentifier=():string=>loadedBuild?`${named} app=${loadedBuild.app} core=${loadedBuild.core}${SOURCE_COMMIT?` source=${SOURCE_COMMIT}`:''}`:`${named} source=${SOURCE_COMMIT||'unrecorded'}`;

export function appendBuildIdentifier(parent:Element):void{
 const section=document.createElement('section'),line=document.createElement('p'),code=document.createElement('code');
 line.append('Loaded build: ',code);
 if(VERSION){const version=document.createElement('p');version.textContent=`Task&I ${VERSION}`;section.append(version);}
 section.append(line);
 if(SOURCE_COMMIT){const source=document.createElement('p'),commit=document.createElement('code');commit.textContent=SOURCE_COMMIT.slice(0,12);source.append('Source commit: ',commit);section.append(source);}
 if(!loadedBuild){code.textContent='Unavailable (unversioned payload)';parent.append(section);return;}
 const {app,core}=loadedBuild,identifier=fullIdentifier();
 code.textContent=`${app.slice(0,12)} / ${core.slice(0,12)}`;
 const details=document.createElement('details'),summary=document.createElement('summary'),label=document.createElement('label'),input=document.createElement('input'),copy=document.createElement('button'),status=document.createElement('p');
 summary.textContent='Full build identifier';input.type='text';input.readOnly=true;input.value=identifier;
 label.append('Build identifier ',input);details.append(summary,label);
 copy.type='button';copy.textContent='Copy build identifier';status.setAttribute('role','status');
 copy.onclick=async()=>{
  copy.disabled=true;
  try{await navigator.clipboard.writeText(identifier);status.textContent='Build identifier copied.';}
  catch{details.open=true;input.focus();input.select();status.textContent='Copy unavailable. Copy the selected build identifier manually.';}
  finally{copy.disabled=false;}
 };
 section.append(copy,details,status);parent.append(section);
}

// The beta's About shows the build's short code under the version, for support: tapping it copies the full identifier, or shows it when copying is unavailable.
export function buildCopyButton():string{
 return `<button id="about-build" type="button" aria-label="Copy build identifier" title="Copy build identifier"><code>${(SOURCE_COMMIT||loadedBuild?.app||'unrecorded').slice(0,12)}</code></button>`;
}
export function bindBuildCopy(parent:ParentNode):void{
 const button=parent.querySelector<HTMLButtonElement>('#about-build'),status=parent.querySelector<HTMLElement>('#about-build-status');if(!button)return;
 button.onclick=async()=>{
  try{await navigator.clipboard.writeText(fullIdentifier());if(status)status.textContent='Copied';}
  catch{if(status)status.textContent=fullIdentifier();}
 };
}
