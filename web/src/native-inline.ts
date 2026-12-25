import MarkdownIt from'markdown-it/browser';
import{escapeHtml as esc}from'./plain-links';
import{NATIVE_LINK,SHORT_HEAD,SHORT_ID,headTask,hostToShow,linkPlace,type TitledTask}from'./app-links';
import{checkLines,withItems}from'./message-checks';
import{occurrenceMatches,type SearchOccurrence}from'./search-occurrences';
export{nativeLinkIdentity}from'./app-links';
type InlineRun={text:string;intent:number;link:string|null};
const parser=new MarkdownIt({html:true,linkify:true});
// Parsing preserves labels even when the browser must leave a URL inactive.
parser.validateLink=()=>true;
parser.inline.ruler.at('newline',(state,silent)=>{if(state.src.charCodeAt(state.pos)!==10)return false;if(!silent){const t=state.push('softbreak','br',0);t.content='\n';}state.pos++;return true;});
parser.inline.ruler.at('escape',(state,silent)=>{
  if(state.src[state.pos]!=='\\')return false;
  const next=state.src[state.pos+1];if(next==='\n'){if(!silent){const t=state.push('hardbreak','br',0);t.content='\n';}state.pos+=2;return true;}
  const escaped=next!==undefined&&/[!-/:-@\[-`{-~]/.test(next);if(!silent)state.pending+=escaped?next:'\\';state.pos+=escaped?2:1;return true;
});
parser.inline.ruler.at('strikethrough',(state,silent)=>{
  if(silent||state.src[state.pos]!=='~')return false;
  const scan=state.scanDelims(state.pos,true),token=state.push('text','',0);token.content='~'.repeat(scan.length);state.pos+=scan.length;
  if(scan.length===1||scan.length===2)state.delimiters.push({marker:scan.length===1?126:0x1007e,length:0,token:state.tokens.length-1,end:-1,open:scan.can_open,close:scan.can_close});return true;
});
parser.inline.ruler2.at('strikethrough',state=>{
  const mark=(delimiters:typeof state.delimiters)=>{for(const d of delimiters)if((d.marker===126||d.marker===0x1007e)&&d.end!==-1){const a=state.tokens[d.token],b=state.tokens[delimiters[d.end].token];a.type='s_open';a.tag='s';a.nesting=1;a.markup=a.content;a.content='';b.type='s_close';b.tag='s';b.nesting=-1;b.markup=b.content;b.content='';}};
  mark(state.delimiters);for(const meta of state.tokens_meta)if(meta?.delimiters)mark(meta.delimiters);
});
type Env={web?:boolean};
const INSIDE=/^(?:[A-Za-z0-9]\*[A-Za-z0-9]|\d\*+[A-Za-z0-9]|[A-Za-z0-9]\*+\d)$/;
parser.inline.ruler.at('emphasis',(state,silent)=>{
  const marker=state.src.charCodeAt(state.pos);if(silent||marker!==42&&marker!==95)return false;
  let end=state.pos;while(state.src.charCodeAt(end)===marker)end++;
  const inside=marker===42&&(state.env as Env).web&&INSIDE.test(state.src.slice(Math.max(0,state.pos-1),end+1)),scan=state.scanDelims(state.pos,marker===42);
  for(let i=0;i<scan.length;i++){state.push('text','',0).content=state.src[state.pos];state.delimiters.push({marker,length:scan.length,token:state.tokens.length-1,end:-1,open:scan.can_open&&!inside,close:scan.can_close});}
  state.pos+=scan.length;return true;
});
parser.linkify.add('www.',{validate(text,pos,self){const prefix='http://www.',match=self.matchAtStart(prefix+text.slice(pos));return match?match.lastIndex-prefix.length:0;},normalize(match){match.url='http://'+match.text;}});
export function nativeInlineRuns(text:string,web=false):InlineRun[]{
  const out:InlineRun[]=[],stack:{intent:number;link:string|null}[]=[{intent:0,link:null}],tokens=parser.parseInline(text,{web})[0]?.children??[];
  const append=(value:string,intent=stack.at(-1)!.intent,link=stack.at(-1)!.link||null)=>{if(!value)return;const last=out.at(-1);if(last&&last.intent===intent&&last.link===link)last.text+=value;else out.push({text:value,intent,link});};
  for(const token of tokens){const current=stack.at(-1)!;
    if(token.nesting===1){const bit=current.link!==null?0:token.type==='strong_open'?2:token.type==='em_open'?1:token.type==='s_open'?32:0;stack.push({intent:current.intent|bit,link:token.type==='link_open'?token.attrGet('href')?.toString()??null:current.link});}
    else if(token.nesting===-1)stack.pop();
    else if(token.type==='softbreak'||token.type==='hardbreak')append('\n',current.intent|(token.type==='hardbreak'?128:0));
    else if(token.type==='code_inline')append(token.content,current.link!==null?current.intent:current.intent|4);
    else if(token.type==='html_inline')append(token.content,current.link!==null?current.intent:current.intent|256);
    else if(token.type==='image'){const alt=token.children?.map(t=>t.content).join('')??token.content,src=token.attrGet('src')?.toString()||null;if(web)append(alt||src||'',current.intent,current.link||src);else append(alt);}
    else append(token.content);
  }
  return out;
}
// A link to a task by its short form, #t/<words->8 hex> (navigation.ts), written bare or as a URL, shows the task's current
// title in place of what was written; a Markdown link keeps its own label. A head that names no task, or two, is left alone.
// So are Settings and the time view, and any of them after / or /app.
const BARE_TASK=new RegExp(`(?:(?:/(?:app)?)?#t/(?:[a-z0-9-]*-)?${SHORT_ID}(?:/${SHORT_ID})?|${NATIVE_LINK}|(?:/(?:app)?)?#(?:settings|time)(?:/[a-z0-9/-]*[a-z0-9])?)(?![\\p{L}\\p{N}_-])`,'gu');
function titled(runs:InlineRun[],tasks:readonly TitledTask[]):InlineRun[]{
  const title=(head:string)=>{const task=headTask(head,tasks);return task&&(task.title||'Untitled task');};
  return runs.flatMap(run=>{
    if(run.link!==null){
      const at=run.link.indexOf('#t/'),head=at>=0&&run.text.replace(/^https?:\/\//,'')===run.link.replace(/^https?:\/\//,'')?SHORT_HEAD.exec(run.link.slice(at))?.[1]:undefined,name=head&&title(head);
      return name?[{...run,text:name}]:[run];
    }
    if(run.intent&(4|256))return [run];
    const out:InlineRun[]=[];let from=0;
    for(const match of run.text.matchAll(BARE_TASK)){
      if(match.index>0&&/[\p{L}\p{N}_/.:#-]/u.test(run.text[match.index-1]))continue;
      if(match.index>from)out.push({...run,text:run.text.slice(from,match.index)});
      out.push({text:title(match[1]??match[3]!)??match[0],intent:run.intent,link:match[0]});from=match.index+match[0].length;
    }
    if(from<run.text.length||!out.length)out.push({...run,text:run.text.slice(from)});
    return out;
  });
}
const blocks=new MarkdownIt('zero',{html:false}).enable(['table','fence','heading','list','paragraph','blockquote']);
// Lines stay where they were typed: a line back at the margin, under a list or a quote, is not drawn into it, as Markdown would.
const paragraph:Parameters<typeof blocks.block.ruler.at>[1]=(state,start,end)=>{
  const ends=state.md.block.ruler.getRules('paragraph'),was=state.parentType;let next=start+1;state.parentType='paragraph';
  for(;next<end&&!state.isEmpty(next);next++){
    const indent=state.sCount[next];
    if(indent<state.blkIndent&&indent<=Math.max(0,state.listIndent))break;
    if(indent-state.blkIndent<=3&&ends.some(rule=>rule(state,next,end,true)))break;
  }
  const content=state.getLines(start,next,state.blkIndent,false).replace(/^[ \t\n]+|[ \t\n]+$/g,'');state.line=next;
  state.push('paragraph_open','p',1).map=[start,next];
  const inline=state.push('inline','',0);inline.content=content;inline.map=[start,next];inline.children=[];
  state.push('paragraph_close','p',-1);state.parentType=was;return true;
};
blocks.block.ruler.at('paragraph',paragraph);
// ">5 people" is not a quote: a quote's first mark has a space after it, or another mark, or nothing.
blocks.block.ruler.before('blockquote','more-than',(state,start,end,silent)=>!silent&&/^>[^\s>]/.test(state.src.slice(state.bMarks[start]+state.tShift[start],state.eMarks[start]))&&(paragraph(state,start,end,silent),true));
const BLOCK_OPENS=new Set(['heading_open','bullet_list_open','ordered_list_open','table_open','fence','blockquote_open']);
export const blockTokens=(text:string)=>{const tokens=blocks.parse(text,{});return tokens.some(t=>t.level===0&&BLOCK_OPENS.has(t.type))?tokens:null;};
// Whether the page draws this text with blocks; the native app's text rules have none.
type Tokens=NonNullable<ReturnType<typeof blockTokens>>;
// A numbered list shows the numbers typed (5. after 2. is not 3.), unless every item has the same one, which is how some leave the
// counting to Markdown.
function typedNumbers(tokens:Tokens):void{
  const open:Tokens[]=[];
  for(const token of tokens){
    if(token.type.endsWith('_list_open'))open.push([]);
    else if(token.type==='list_item_open')open.at(-1)!.push(token);
    else if(token.type.endsWith('_list_close')){
      const items=open.pop()!,numbers=items.map(item=>Number(item.info));
      if(token.type==='ordered_list_close'&&numbers.some(n=>n!==numbers[0]))items.forEach((item,i)=>{if(i&&numbers[i]!==numbers[i-1]!+1)item.attrSet('value',String(numbers[i]));});
    }
  }
}
// No words in the button: the message's own text, for quoting and searching, stays as it was written.
export const COPY_ICON='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="6.5" y="6.5" width="10" height="10" rx="1.5"/><path d="M13.5 6.5V4.5a1 1 0 0 0-1-1h-8a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2"/></svg>';
const COPY_BUTTON=`<button type="button" class="copy-box-button" data-copy-box aria-label="Copy this text" title="Copy this text">${COPY_ICON}</button>`;
// A table or a box of text wider than its panel moves sideways inside its own frame, and this shows all of it across the window (app/wide.ts).
const WIDE_BUTTON='<button type="button" class="wide-open" data-wide-open aria-label="Show across the window" title="Show across the window" hidden><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 10h15M6 6.5 2.5 10 6 13.5M14 6.5l3.5 3.5-3.5 3.5"/></svg></button>';
// Several lines keep their shape, so they move sideways. One line, or lines as long as prose, wrap: they are read or copied, not lined up.
const PROSE=120,shaped=(html:string):boolean=>{const lines=html.replace(/<[^>]+>/g,'').replace(/\n$/,'').split('\n');return lines.length>1&&lines.every(l=>l.length<=PROSE);};
// A cell with many words keeps room for some of them on a line; a table too wide with that moves sideways instead of standing in slivers.
const cellSize=(words:number):string|null=>words>48?'long':words>16?'some':null;
const STARTS_LINE=new Set(['paragraph_open','heading_open','list_item_open','tr_open','fence']);
// line: the first line of this text in a note, for each block to say which line it is (app/notes-view.ts finds the place pressed by it).
function blockHtml(text:string,workspaceId:string,tasks:readonly TitledTask[],line?:number):string|null{
  const tokens=blockTokens(text);
  if(!tokens)return null;
  typedNumbers(tokens);
  let out='';
  tokens.forEach((token,i)=>{
    if(line!==undefined&&token.map&&STARTS_LINE.has(token.type))token.attrSet('data-line',String(line+token.map[0]+(token.type==='fence'?1:0)));
    if((token.type==='td_open'||token.type==='th_open')&&cellSize(tokens[i+1]!.content.length))token.attrSet('data-cell',cellSize(tokens[i+1]!.content.length)!);
    out+=token.type==='inline'?nativeInlineHtml(token.content,workspaceId,[],null,tasks):blocks.renderer.rules[token.type]?blocks.renderer.rules[token.type]!(tokens,i,blocks.options,{},blocks.renderer):blocks.renderer.renderToken(tokens,i,blocks.options);
  });
  // The message text is laid out with its line breaks kept; the break after each block tag would show as an empty line.
  out=out.replace(/<pre>([\s\S]*?)<\/pre>/g,(_,box:string)=>shaped(box)?`<div class="copy-box wide">${COPY_BUTTON}<pre class="wide-frame">${box}</pre>${WIDE_BUTTON}</div>`:`<div class="copy-box">${COPY_BUTTON}<pre>${box}</pre></div>`)
    .replace(/<table>([\s\S]*?)<\/table>/g,`<div class="wide"><div class="wide-frame"><table>$1</table></div>${WIDE_BUTTON}</div>`);
  return `<div class="message-blocks">${out.replace(/>\n</g,'><').replace(/\n(?=<\/?(?:ul|ol|li|blockquote)>)/g,'').replace(/\n$/,'')}</div>`;
}
// The marks that turn text round, which would show an address backwards.
const TURNS=/[\u202a-\u202e\u2066-\u2069]/g;
export function nativeInlineHtml(text:string,workspaceId:string,searchOccurrences:SearchOccurrence[]=[],active:SearchOccurrence|null=null,tasks:readonly TitledTask[]=[]):string{
  const runs=tasks.length?titled(nativeInlineRuns(text,true),tasks):nativeInlineRuns(text,true),first=searchOccurrences[0];
  // Markdown can hide source matches; match again in displayed coordinates.
  const visible=first&&first.highlight?occurrenceMatches([{kind:'message',id:first.source.id,text:runs.map(run=>run.text).join('')}],first.source.text.slice(first.start,first.end)):[];
  const activeIndex=active&&visible.length===searchOccurrences.length?searchOccurrences.indexOf(active):-1;
  let offset=0;
  return runs.map(run=>{
    const start=offset;offset+=run.text.length;
    const style=(text:string)=>{if(!text)return '';let value=esc(text);if(run.intent&4)value='<code>'+value+'</code>';if(run.intent&1)value='<em>'+value+'</em>';if(run.intent&2)value='<strong>'+value+'</strong>';if(run.intent&32)value='<s>'+value+'</s>';return value;};
    let value='',from=start;
    for(const [index,match]of visible.entries()){
      const lower=Math.max(start,match.start),upper=Math.min(offset,match.end);if(lower>=upper)continue;
      value+=style(run.text.slice(from-start,lower-start));
      const current=index===activeIndex,part=style(run.text.slice(lower-start,upper-start));
      value+=`<mark data-rendered-match="${index}"${current?' aria-current="true"':''}>${current?'<b>'+part+'</b>':part}</mark>`;from=upper;
    }
    value+=style(run.text.slice(from-start));
    const place=run.link?linkPlace(run.link,workspaceId,tasks):null;if(!place)return value;
    const host=place.external?hostToShow(run.text,place.host):null;
    return `<a href="${esc(place.href)}"${place.external?' target="_blank" rel="noopener noreferrer"':''}${host?` title="${esc(run.link!)}" data-host="${esc(host)}"`:''}>${value.replace(TURNS,'')}</a>`;
  }).join('');
}
// What the page drew of a text is kept, up to this many characters of it, since a redraw draws every message and the notes again. Not
// of one with a link to a task: that shows the task's title now.
const KEEP=2_000_000,NAMES_TASK=/#t\/|#task=|taskandeye:/;
const kept=new Map<string,string>();let keptSize=0;
function keep(key:string,draw:()=>string):string{
  const was=kept.get(key);if(was!==undefined){kept.delete(key);kept.set(key,was);return was;}
  const html=draw();kept.set(key,html);keptSize+=key.length+html.length;
  for(const [old,drawn]of kept){if(keptSize<=KEEP||old===key)break;kept.delete(old);keptSize-=old.length+drawn.length;}
  return html;
}
export function messageBodyHtml(text:string,workspaceId:string,searchOccurrences:SearchOccurrence[]=[],active:SearchOccurrence|null=null,tasks:readonly TitledTask[]=[],line?:number):string{
  if(searchOccurrences.length)return nativeInlineHtml(text,workspaceId,searchOccurrences,active,tasks);
  const draw=()=>blockHtml(text,workspaceId,tasks,line)??(line===undefined?nativeInlineHtml(text,workspaceId,[],null,tasks):`<span data-line="${line}">${nativeInlineHtml(text,workspaceId,[],null,tasks)}</span>`);
  return NAMES_TASK.test(text)?draw():keep(JSON.stringify([line??null,workspaceId])+text,draw);
}
// A tick box, in a note or a message. The text it stands for stays in the page, out of sight, so choosing and copying lines gives them as
// they were written.
const TICK='<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3.5" y="3.5" width="13" height="13" rx="3"/><path d="m6.8 10.3 2.2 2.2 4.2-4.8"/></svg>';
export function tickHtml(prefix:string,words:string,html:string,on:boolean,data:string,after='',line?:number):string{
  const indent=/^\s*/.exec(prefix)![0];
  return `${esc(indent)}<span class="check-item"><span class="check-source" aria-hidden="true">${esc(prefix.slice(indent.length))}</span><button type="button" class="check-box" role="checkbox" aria-checked="${on}" aria-label="${esc(words||'Checklist item')}" ${data}>${TICK}</button><span class="check-text"${line===undefined?'':` data-line="${line}"`}>${html}</span>${after}</span>`;
}
// A note as the page draws it: as a message is, with its ticks in its own text (app/notes-view.ts).
export function notesHtml(text:string,workspaceId:string,tasks:readonly TitledTask[],canTick=true):string{
  return withItems(text,checkLines(text),(part,line)=>messageBodyHtml(part,workspaceId,[],null,tasks,line),item=>tickHtml(item.prefix,item.text,nativeInlineHtml(item.text,workspaceId,[],null,tasks),item.initial,`data-note-line="${item.line}"${canTick?'':' disabled'}`,'',item.line));
}
