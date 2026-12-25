use std::collections::BTreeMap;
const NONE:u32=u32::MAX;
// Native canonical calendar, encoded as milliseconds since 0001-01-01.
const MAX_TIME:u64=315_537_897_599_999;
const MAX_LAG:i64=3_155_760_000;
pub const RECORD_WIDTH:usize=6;
pub const OP_WIDTH:usize=11;
#[derive(Clone,Copy)]struct Slot{seq:u32,row:Option<usize>,contested:bool}
fn wide(lo:u32,hi:u32)->u64{u64::from(lo)|(u64::from(hi)<<32)}
pub fn claims(records:&[[u32;RECORD_WIDTH]],ops:&[[u32;OP_WIDTH]],identities:u32)->Option<Vec<[u32;5]>>{
 if identities==0||identities>1_000_000||records.len()>1_000_000||ops.len()>1_000_000{return None;}
 let mut offset=0usize;
 for r in records{
  if r[0]>=identities||r[1]!=r[0]||r[2]==0||r[3]>=r[2]||r[4]as usize!=offset{return None;}
  offset=offset.checked_add(r[5]as usize)?;if offset>ops.len(){return None;}
  for o in &ops[r[4]as usize..offset]{
   if o[0]>=identities||o[0]==r[0]||o[10]!=0{return None;}
   match o[1]{
    0=>{let lag=wide(o[5],o[6])as i64;if o[2]>=identities||o[3]>=identities||o[0]==o[2]||o[0]==o[3]||o[4]>4||o[7]>1||wide(o[8],o[9])>MAX_TIME||!(-MAX_LAG..=MAX_LAG).contains(&lag)||(if o[4]==4{o[2]}else{o[3]})!=r[0]{return None;}}
    1=>if o[2..5]!=[NONE,NONE,NONE]||o[5..10]!=[0,0,0,0,0]{return None;},
    _=>return None,
   }
  }
 }
 if offset!=ops.len(){return None;}
 let mut order:Vec<_>=(0..records.len()).collect();order.sort_by_key(|&i|(records[i][0],records[i][2],i));
 let mut heads=BTreeMap::<u32,u32>::new();let mut states=BTreeMap::<(u32,u32),Slot>::new();
 for i in order{let r=records[i];let head=heads.entry(r[0]).or_default();if r[2]!=head.checked_add(1)?||r[3]>*head{return None;}*head=r[2];
  for j in r[4]as usize..(r[4]+r[5])as usize{let o=ops[j];let key=(r[0],o[0]);let contested=o[1]==0&&states.get(&key).is_some_and(|s|s.seq>r[3]);states.insert(key,Slot{seq:r[2],row:if o[1]==0{Some(j)}else{None},contested});}
 }
 Some(states.into_iter().filter_map(|((owner,link),slot)|slot.row.map(|row|[owner,link,row as u32,u32::from(slot.contested),0])).collect())
}
pub fn fold(records:&[[u32;RECORD_WIDTH]],ops:&[[u32;OP_WIDTH]],identities:u32)->Option<Vec<[u32;5]>>{
 let mut table=BTreeMap::<u32,[u32;5]>::new();
 for row in claims(records,ops,identities)?{if let Some(winner)=table.get_mut(&row[1]){winner[4]=1;}else{table.insert(row[1],row);}}
 Some(table.into_values().collect())
}
#[no_mangle]
pub unsafe extern "C" fn fold_typed_link_claims(records:*const u32,count:u32,ops:*const u32,op_count:u32,identities:u32,out:*mut u32,capacity:u32)->u32{
 if count>1_000_000||op_count>1_000_000||capacity>1_000_000||count>0&&records.is_null()||op_count>0&&ops.is_null(){return NONE;}
 let records=if count==0{&[]}else{std::slice::from_raw_parts(records.cast::<[u32;RECORD_WIDTH]>(),count as usize)};
 let ops=if op_count==0{&[]}else{std::slice::from_raw_parts(ops.cast::<[u32;OP_WIDTH]>(),op_count as usize)};
 match claims(records,ops,identities){Some(rows)if rows.len()<=capacity as usize&&(rows.is_empty()||!out.is_null())=>{if !rows.is_empty(){std::ptr::copy_nonoverlapping(rows.as_ptr().cast::<u32>(),out,rows.len()*5);}rows.len()as u32},_=>NONE}
}
/// Compatibility gate until event-graph evaluation is available. References
/// and inert endpoints need no blocking semantics; live typed edges do.
#[no_mangle]
pub extern "C" fn typed_link_requires_events(from_live:u32,to_live:u32,same:u32,kind:u32,blocking:u32)->u32{
 if from_live>1||to_live>1||same>1||kind>4||blocking>1{return NONE;}
 u32::from(kind!=4&&blocking==1&&from_live==1&&to_live==1&&same==0)
}
#[no_mangle]
pub unsafe extern "C" fn fold_typed_links(records:*const u32,count:u32,ops:*const u32,op_count:u32,identities:u32,out:*mut u32,capacity:u32)->u32{
 if count>1_000_000||op_count>1_000_000||capacity>1_000_000||count>0&&records.is_null()||op_count>0&&ops.is_null(){return NONE;}
 let records=if count==0{&[]}else{std::slice::from_raw_parts(records.cast::<[u32;RECORD_WIDTH]>(),count as usize)};
 let ops=if op_count==0{&[]}else{std::slice::from_raw_parts(ops.cast::<[u32;OP_WIDTH]>(),op_count as usize)};
 match fold(records,ops,identities){Some(rows)if rows.len()<=capacity as usize&&(rows.is_empty()||!out.is_null())=>{if !rows.is_empty(){std::ptr::copy_nonoverlapping(rows.as_ptr().cast::<u32>(),out,rows.len()*5);}rows.len()as u32},_=>NONE}
}
#[cfg(test)]mod tests{
 use super::*;
 fn set(link:u32,from:u32,to:u32,kind:u32)->[u32;11]{[link,0,from,to,kind,0,0,1,1000,0,0]}
 fn clear(link:u32)->[u32;11]{[link,1,NONE,NONE,NONE,0,0,0,0,0,0]}
 #[test]fn class_l_clear_and_contest(){let records=[[0,0,1,0,0,1],[0,0,2,0,1,1],[0,0,3,2,2,1]];let ops=[set(3,0,1,4),clear(3),set(3,0,1,4)];assert_eq!(fold(&records,&ops,4),Some(vec![[0,3,2,0,0]]));let r=[[0,0,1,0,0,1],[0,0,2,0,1,1]];assert_eq!(fold(&r,&ops[..2],4),Some(vec![]));let ops=[set(3,0,1,4),set(3,0,1,4)];assert_eq!(fold(&r,&ops,4),Some(vec![[0,3,1,1,0]]));}
 #[test]fn canonical_owner_only_and_parallel_ids(){let r=[[1,1,1,0,0,1],[0,0,1,0,1,1],[1,1,2,0,2,1],[0,0,2,1,3,1]];let ops=[set(3,1,2,4),set(3,0,2,4),set(3,1,2,4),set(4,0,2,4)];assert_eq!(fold(&r,&ops,5),Some(vec![[0,3,1,0,1],[0,4,3,0,0]]));let r=[[0,0,1,0,0,1],[0,0,2,1,1,1],[1,1,1,0,2,1]];let ops=[set(3,0,2,4),clear(3),set(3,1,2,4)];assert_eq!(fold(&r,&ops,4),Some(vec![[1,3,2,0,0]]));}
 #[test]fn unordered_records_and_context_errors(){let r=[[0,0,2,1,0,1],[0,0,1,0,1,0]];assert_eq!(fold(&r,&[set(3,0,1,4)],4),Some(vec![[0,3,0,0,0]]));for r in [[[0,1,1,0,0,1]],[[0,0,2,0,0,1]],[[0,0,1,1,0,1]],[[0,0,1,0,1,1]]]{assert_eq!(fold(&r,&[set(3,0,1,4)],4),None);}}
 #[test]fn cycles_self_dangling_are_not_rejected_on_face(){for kind in 0..5{let o=set(3,0,0,kind);assert_eq!(fold(&[[0,0,1,0,0,1]],&[o],4),Some(vec![[0,3,0,0,0]]));}}
 #[test]fn invalid_metadata_no_abi_output(){let r=[[0,0,1,0,0,1]];let good=set(3,0,1,4);let changes:[fn(&mut[u32;11]);6]=[|o:&mut[u32;11]|o[4]=5,|o:&mut[u32;11]|o[2]=2,|o:&mut[u32;11]|o[0]=0,|o:&mut[u32;11]|o[10]=1,|o:&mut[u32;11]|o[7]=2,|o:&mut[u32;11]|o[6]=0x7fffffff];for change in changes{let mut o=good;change(&mut o);let mut out=[77;5];assert_eq!(unsafe{fold_typed_links(r.as_ptr().cast(),1,o.as_ptr(),1,4,out.as_mut_ptr(),1)},NONE);assert_eq!(out,[77;5]);}let mut out=[77;5];assert_eq!(unsafe{fold_typed_links(r.as_ptr().cast(),1,good.as_ptr(),1,4,out.as_mut_ptr(),0)},NONE);assert_eq!(out,[77;5]);}
}
