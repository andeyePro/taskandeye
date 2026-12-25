export const TASK_DRAG_TYPE='application/x-taskandeye-node';
// Another app gets a Markdown link, which a note here also turns into a task link.
export const dragLinkText=(title:string,url:string):string=>`[${(title||'Untitled task').replace(/[\\[\]]/g,'\\$&')}](${url})`;
// A bare link needs a space between it and the words around it to read as a link.
export function linkInsertion(value:string,at:number,url:string):string{
  return (at>0&&!/\s/.test(value[at-1])?' ':'')+url+(/\s/.test(value[at]??'')?'':' ');
}
