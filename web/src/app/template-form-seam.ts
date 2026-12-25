type TemplateFormOpener=(template:string,answers:Readonly<Record<string,string|number|boolean|string[]>>,created:(task:string)=>void)=>void;
let opener:TemplateFormOpener|null=null;
export const registerTemplateForm=(open:TemplateFormOpener):void=>{opener=open;};
export const templateFormOpener=():TemplateFormOpener|null=>opener;
