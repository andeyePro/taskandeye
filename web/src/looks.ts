import{timestamp,type Workspace}from'./model';
import{BUILT_IN,readTheme,type Theme}from'./themes';
export type Look={id:string;at:number;value?:unknown};
const ID=/^[a-z]+(?::[a-z0-9-]{1,64})?$/,LARGEST=20_000;
export function validateLooks(w:Pick<Workspace,'looks'>):void{
 const list:unknown=w.looks,seen=new Set<string>();if(list===undefined)return;
 if(!Array.isArray(list))throw new Error('Invalid themes. Nothing has been replaced.');
 for(const r of list){
  if(!r||typeof r!=='object'||Object.keys(r).some(k=>!['id','at','value'].includes(k))||typeof r.id!=='string'||!ID.test(r.id)||seen.has(r.id)||!timestamp(r.at)||r.value!==undefined&&JSON.stringify(r.value).length>LARGEST)throw new Error('Invalid theme. Nothing has been replaced.');
  seen.add(r.id);
 }
}
export const look=(w:Pick<Workspace,'looks'>,id:string):unknown=>w.looks?.find(r=>r.id===id)?.value;
export type Kept={id:string;theme:Theme};
const keptThemes=(w:Pick<Workspace,'looks'>):Kept[]=>(w.looks??[]).flatMap(r=>{const theme=r.id.startsWith('theme:')?readTheme(r.value):null;return theme?[{id:r.id,theme}]:[];}).sort((a,b)=>a.theme.name.localeCompare(b.theme.name)||(a.id<b.id?-1:1));
const allThemes=(w:Pick<Workspace,'looks'>):Kept[]=>[...keptThemes(w),...BUILT_IN.map(({id,...theme})=>({id,theme}))];
export function themeInUse(w:Pick<Workspace,'looks'>):Kept{
 const id=(look(w,'use') as {theme?:unknown}|null|undefined)?.theme,all=allThemes(w);
 return all.find(k=>k.id===id)??all.find(k=>k.id===BUILT_IN[0]!.id)!;
}
