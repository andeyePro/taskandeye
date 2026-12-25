import MarkdownIt from'markdown-it/browser';
import{nativeLinkIdentity}from'./native-inline';
import{nativeHash,parseNativeBridge}from'./native-schema';
import{currentRevision,currentText}from'./personal-schema';
import type{Workspace,Message}from'./model';
type NativeReplyIdentity={nodeID:string;messageID:string};
type NativeReplyMessage={nodeID:string;messageID:string;sequence:number;generation:number|null;localAuthored:boolean;deleted:boolean;text:string;replyTo:string|null;postImportOrder?:number};
let fullParser:InstanceType<typeof MarkdownIt>|undefined,graphemes:Intl.Segmenter|undefined;

export function nativeReplyLinks(source:string):NativeReplyIdentity[]{
  const prefix='[Reply to comment](<',suffix='>)\n\n',out:NativeReplyIdentity[]=[],seen=new Set<string>();let cursor=0;
  while(cursor<source.length){
    const start=source.indexOf(prefix,cursor);if(start<0)break;
    const destinationStart=start+prefix.length,suffixStart=source.indexOf(suffix,destinationStart);if(suffixStart<0)break;
    const end=suffixStart+suffix.length;cursor=end;
    const identity=nativeLinkIdentity(source.slice(destinationStart,suffixStart));if(!identity?.messageID)continue;
    const before=source.slice(0,start);
    if(before.endsWith('\\')){let slashes=0;for(let i=before.length-1;i>=0&&before[i]==='\\';i--)slashes++;if(slashes%2)continue;}
    // Swift Character iteration treats CRLF and combining marks as graphemes.
    const lines:string[]=[''];
    graphemes??=new Intl.Segmenter('en',{granularity:'grapheme'});
    for(const{segment}of graphemes.segment(before)){if(segment==='\n')lines.push('');else lines[lines.length-1]+=segment;}
    let fenced=false,fence:string|undefined;
    for(const line of lines){const trimmed=line.replace(/^[ \t]*/,'');if(trimmed.startsWith('```')||trimmed.startsWith('~~~')){const marker=trimmed[0];if(!fenced){fenced=true;fence=marker;}else if(fence===marker){fenced=false;fence=undefined;}}}
    if(fenced)continue;
    const line=[...graphemes.segment(lines.at(-1)!)].map(p=>p.segment);
    if(line[0]==='\t'||line.length>=4&&line.slice(0,4).every(c=>c===' '))continue;
    let ticks=0,escaped=false;
    for(const character of line){if(character==='\\'){escaped=!escaped;continue;}if(character==='`'&&!escaped)ticks++;escaped=false;}
    if(ticks%2)continue;
    let marker='https://taskandeye.invalid/__multi_reply_candidate__';while(source.includes(marker))marker+='x';
    const marked=source.slice(0,start)+'[Reply to comment](<'+marker+'>)\n\n'+source.slice(end);
    fullParser??=new MarkdownIt({html:true});
    const tokens=[...fullParser.parse(marked,{})];let exposed=false;
    while(tokens.length){const token=tokens.pop()!;if(token.type==='link_open'&&token.attrGet('href')===marker){exposed=true;break;}if(token.children)tokens.push(...token.children);}
    const key=identity.nodeID+'/'+identity.messageID;
    if(exposed&&!seen.has(key)){seen.add(key);out.push({nodeID:identity.nodeID,messageID:identity.messageID});}
  }
  return out;
}

function generationBefore(a:NativeReplyMessage,b:NativeReplyMessage,inclusive:boolean):boolean{
  if(a.postImportOrder!==undefined||b.postImportOrder!==undefined){
    if(a.postImportOrder!==undefined&&b.postImportOrder!==undefined)return inclusive?a.postImportOrder<=b.postImportOrder:a.postImportOrder<b.postImportOrder;
    return a.generation!==null&&b.postImportOrder!==undefined;
  }
  return a.generation!==null&&b.generation!==null&&(inclusive?a.generation<=b.generation:a.generation<b.generation);
}

export function nativeSemanticTargets(nodeID:string,messages:readonly NativeReplyMessage[],legacyMessageIDs:readonly string[]):NativeReplyIdentity[]{
  const out:NativeReplyIdentity[]=[],seen=new Set<string>(),modern=new Map<string,NativeReplyMessage>(),legacy=new Set(legacyMessageIDs);
  for(const m of messages)if(m.nodeID===nodeID&&!modern.has(m.messageID))modern.set(m.messageID,m);
  for(const referrer of messages)if(referrer.nodeID===nodeID&&referrer.localAuthored&&!referrer.deleted){
    for(const identity of nativeReplyLinks(referrer.text))if(identity.nodeID===nodeID){
      const target=modern.get(identity.messageID),valid=legacy.has(identity.messageID)||!!target&&!target.deleted&&(target.sequence<referrer.sequence||target.sequence===referrer.sequence&&generationBefore(target,referrer,false));
      if(valid&&!seen.has(identity.messageID)){seen.add(identity.messageID);out.push(identity);}
    }
  }
  for(const reply of messages)if(reply.nodeID===nodeID&&reply.replyTo!==null){
    const target=modern.get(reply.replyTo),valid=legacy.has(reply.replyTo)||!!target&&generationBefore(target,reply,true);
    if(valid&&!seen.has(reply.replyTo)){seen.add(reply.replyTo);out.push({nodeID,messageID:reply.replyTo});}
  }
  return out;
}

export function nativeVisibleMessageIDs(nodeID:string,messages:readonly NativeReplyMessage[],legacyMessageIDs:readonly string[],archived:ReadonlyMap<string,string>,history:boolean):Set<string>{
  const closed=new Set(history?[]:nativeSemanticTargets(nodeID,messages,legacyMessageIDs).map(m=>m.messageID));
  return new Set(messages.filter(m=>m.nodeID===nodeID&&(history||!closed.has(m.messageID)&&archived.get(nodeID+':'+m.messageID)!==nativeHash(m.text))).map(m=>m.messageID));
}

export function nativeReplyClosedIDs(w:Workspace,nodeID:string,flags:ReadonlyMap<string,number>,messages:readonly Message[]):Set<string>{
  if(!w.nativeImport)return new Set(messages.filter(m=>Boolean((flags.get(m.id)??0)&4)).map(m=>m.id));
  const{bridge}=parseNativeBridge(w.nativeImport.bridgeJSON,w.dependencyPolicy);
  const node=bridge.snapshot.nodes.find(n=>n.id===nodeID),source=new Map((node?.activity.messages??[]).map(m=>[m.id,m]));
  const legacy=messages.filter(m=>m.sourceAttribution?.protocol==='legacy-exchange-v1').map(m=>m.id),legacyIDs=new Set(legacy),amendments=new Map<string,number>();
  w.nativeMessageAmendments?.forEach((a,index)=>{if(a.taskId===nodeID)amendments.set(a.messageId,index);});
  let sequence=0;for(const m of source.values())sequence=Math.max(sequence,m.sequence);
  const rows:NativeReplyMessage[]=messages.filter(m=>!legacyIDs.has(m.id)).map(m=>{
    const original=source.get(m.id),postImportOrder=amendments.get(m.id);
    return{nodeID,messageID:m.id,sequence:original?.sequence??++sequence,generation:original&&postImportOrder===undefined?original.generation:null,
      ...(postImportOrder===undefined?{}:{postImportOrder}),localAuthored:m.author==='local'||m.sourceAttribution?.actor==='local',deleted:m.withdrawnAt!==undefined,
      text:m.withdrawnAt===undefined?currentText(m):'Deleted message',replyTo:m.replyTo};
  });
  const closed=new Set(nativeSemanticTargets(nodeID,rows,legacy).map(m=>m.messageID)),byID=new Map(messages.map(m=>[m.id,m]));
  // Older web messages have no native generation. Their exact pinned revision
  // can establish a current reply; timestamps cannot establish that ordering.
  for(const row of rows)if(row.generation===null&&row.replyTo!==null){
    const reply=byID.get(row.messageID)!,target=byID.get(row.replyTo);
    if(target&&reply.replyRevision!==undefined&&reply.replyRevision===currentRevision(target))closed.add(target.id);
  }
  for(const m of messages)if(!source.has(m.id)&&!legacyIDs.has(m.id)&&Boolean((flags.get(m.id)??0)&4))closed.add(m.id);
  return closed;
}
