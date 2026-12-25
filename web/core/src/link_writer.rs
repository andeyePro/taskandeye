use std::collections::{BTreeMap,BTreeSet};
const NONE:u32=u32::MAX;
const MAX_TIME:u64=315_537_897_599_999;
fn wide(lo:u32,hi:u32)->u64{u64::from(lo)|(u64::from(hi)<<32)}
pub fn plan(rows:&[[u32;8]],live:&[u32],mode:u32,target:u32,candidate:u32,from:u32,to:u32,kind:u32)->Option<Vec<[u32;5]>>{
 if rows.len()>100_000||live.is_empty()||live.len()>1_000_000||live.iter().any(|v|*v>1)||mode>2{return None;}
 let identities=live.len()as u32;let mut seen=BTreeSet::new();
 for r in rows{if r[0]>=identities||r[1]>=identities||r[2]>=identities||r[3]>=identities||r[4]>4||r[7]!=0||r[1]==r[0]||r[1]==r[2]||r[1]==r[3]||(if r[4]==4{r[2]}else{r[3]})!=r[0]||wide(r[5],r[6])>MAX_TIME||!seen.insert((r[0],r[1])){return None;}}
 if mode>0&&target>=identities{return None;}
 let canonical=rows.iter().enumerate().filter(|(_,r)|r[1]==target).min_by_key(|(_,r)|r[0]).map(|(i,_)|i);
 if mode==2{
  let Some(i)=canonical else{return Some(Vec::new())};let r=rows[i];let clears:BTreeSet<_>=rows.iter().filter(|c|c[1]==target||(c[0]==r[0]&&c[2..5]==r[2..5])).map(|c|(c[0],c[1])).collect();return Some(group(clears,None));
 }
 if from>=identities||to>=identities||kind>4{return None;}
 let owner=if kind==4{from}else{to};if live[owner as usize]!=1{return None;}
 let matches=|r:&&[u32;8]|r[0]==owner&&r[2]==from&&r[3]==to&&r[4]==kind;
 let matching:Vec<_>=rows.iter().enumerate().filter(|(_,r)|matches(r)).map(|(i,_)|i).collect();
 let mut clears=BTreeSet::new();let(link,source)=if mode==0{
  if let Some(i)=matching.iter().copied().min_by_key(|&i|rows[i][1]){for &j in &matching{if rows[j][1]!=rows[i][1]{clears.insert((owner,rows[j][1]));}}(rows[i][1],i as u32)}else{
   if candidate>=identities||rows.iter().any(|r|r[1]==candidate){return None;}(candidate,NONE)
  }
 }else{
  let i=canonical?;let old=rows[i];let same=old[0]==owner&&old[2]==from&&old[3]==to&&old[4]==kind;
  if !same&&matching.iter().any(|&j|rows[j][1]!=target){return None;}
  if old[0]!=owner{for r in rows.iter().filter(|r|r[1]==target){clears.insert((r[0],r[1]));}}
  for &j in &matching{if rows[j][1]!=target{clears.insert((owner,rows[j][1]));}}
  (target,i as u32)
 };
 if link==owner||link==from||link==to{return None;}
 Some(group(clears,Some((owner,link,source))))
}
fn group(clears:BTreeSet<(u32,u32)>,set:Option<(u32,u32,u32)>)->Vec<[u32;5]>{
 let mut groups=BTreeMap::new();let mut next=0u32;let mut out=Vec::new();
 for &(owner,link)in &clears{let g=*groups.entry(owner).or_insert_with(||{let g=next;next+=1;g});out.push([owner,link,1,NONE,g]);}
 if let Some((owner,link,source))=set{
  let g=if clears.contains(&(owner,link)){next}else{groups.get(&owner).copied().unwrap_or(next)};out.push([owner,link,0,source,g]);
 }out
}
#[no_mangle]
pub unsafe extern "C" fn plan_link_write(ptr:*const u32,count:u32,live:*const u32,identities:u32,mode:u32,target:u32,candidate:u32,from:u32,to:u32,kind:u32,out:*mut u32,capacity:u32)->u32{
 if count>100_000||identities==0||identities>1_000_000||live.is_null()||count>0&&ptr.is_null()||capacity>100_001{return NONE;}
 let rows=if count==0{&[]}else{std::slice::from_raw_parts(ptr.cast::<[u32;8]>(),count as usize)};let live=std::slice::from_raw_parts(live,identities as usize);
 match plan(rows,live,mode,target,candidate,from,to,kind){Some(rows)if rows.len()<=capacity as usize&&(rows.is_empty()||!out.is_null())=>{if !rows.is_empty(){std::ptr::copy_nonoverlapping(rows.as_ptr().cast::<u32>(),out,rows.len()*5);}rows.len()as u32},_=>NONE}
}
#[cfg(test)]mod tests{
 use super::*;
 fn r(owner:u32,link:u32,from:u32,to:u32,kind:u32)->[u32;8]{[owner,link,from,to,kind,100,0,0]}
 #[test]fn set_reuses_min_parallel_identity_and_birth(){let rows=[r(1,5,0,1,0),r(1,4,0,1,0)];assert_eq!(plan(&rows,&[1,1,1,0,0,0,0],0,NONE,6,0,1,0),Some(vec![[1,5,1,NONE,0],[1,4,0,1,0]]));}
 #[test]fn retarget_owner_transfer_clears_shadow_claims_without_self_contention(){let rows=[r(1,4,0,1,0),r(2,4,0,2,0)];assert_eq!(plan(&rows,&[1,1,1,0,0],1,4,4,0,2,0),Some(vec![[1,4,1,NONE,0],[2,4,1,NONE,1],[2,4,0,0,2]]));}
 #[test]fn removal_clears_parallel_and_shadow_without_global_tombstone(){let rows=[r(1,4,0,1,0),r(1,5,0,1,0),r(2,4,0,2,0)];assert_eq!(plan(&rows,&[1,1,1,0,0,0],2,4,NONE,NONE,NONE,NONE),Some(vec![[1,4,1,NONE,0],[1,5,1,NONE,0],[2,4,1,NONE,1]]));assert_eq!(plan(&rows,&[1,1,1,0,0,0,0],2,6,NONE,NONE,NONE,NONE),Some(vec![]));}
 #[test]fn collision_after_retarget_cannot_overwrite_unrelated_triple(){let rows=[r(2,4,0,2,0)];assert!(plan(&rows,&[1,1,1,0,0],0,NONE,4,0,1,0).is_none());let rows=[r(1,4,0,1,0),r(2,5,0,2,0)];assert!(plan(&rows,&[1,1,1,0,0,0],1,4,4,0,2,0).is_none());}
 #[test]fn invalid_input_or_capacity_never_publishes(){let rows=[r(1,4,0,1,0)];let live=[1,1,1,0,0,0];let mut out=[77;5];assert_eq!(unsafe{plan_link_write(rows.as_ptr().cast(),1,live.as_ptr(),6,1,4,4,0,2,0,out.as_mut_ptr(),0)},NONE);assert_eq!(out,[77;5]);assert!(plan(&rows,&[1,0,1,0,0,0],0,NONE,5,0,1,0).is_none());}
}
