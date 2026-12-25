const NONE:u32=u32::MAX;
const MAX_TIME:u64=253_402_300_799_999;
fn time(lo:u32,hi:u32)->u64{u64::from(lo)|(u64::from(hi)<<32)}
/// requested lo/hi, responded lo/hi, accepted lo/hi, after-action scalars, flags1.
pub fn valid(rows:&[[u32;8]])->bool{
 if rows.len()>10_000{return false;}
 let mut last=0;for r in rows{let start=time(r[0],r[1]);let response=time(r[2],r[3]);let accepted=time(r[4],r[5]);if start<last||response<start||accepted<response||accepted>MAX_TIME||!(1..=1000).contains(&r[6])||r[7]!=1{return false;}last=accepted;}true
}
#[no_mangle]
pub unsafe extern "C" fn validate_assistance(ptr:*const u32,count:u32)->u32{if count>10_000||count>0&&ptr.is_null(){return NONE;}let rows=if count==0{&[]}else{std::slice::from_raw_parts(ptr.cast::<[u32;8]>(),count as usize)};if valid(rows){0}else{NONE}}
#[no_mangle]
pub unsafe extern "C" fn plan_assistance_accept(ptr:*const u32,count:u32,candidate:*const u32,target:u32,same_scope:u32,same_action:u32,replay:u32,out:*mut u32)->u32{
 if validate_assistance(ptr,count)!=0||candidate.is_null()||target>1||same_scope>1||same_action>1||replay>2{return NONE;}
 let row=*(candidate.cast::<[u32;8]>());if !valid(&[row]){return NONE;}
 if replay==1{return 0;}if replay==2||target!=1||same_scope!=1||same_action!=1||count>=10_000||out.is_null(){return NONE;}
 if count>0{let last=*(ptr.cast::<[u32;8]>().add(count as usize-1));if time(row[0],row[1])<time(last[4],last[5]){return NONE;}}
 std::ptr::copy_nonoverlapping(row.as_ptr(),out,8);1
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn monotonic_bounded_history(){assert!(valid(&[[10,0,11,0,12,0,1000,1],[12,0,13,0,14,0,1,1]]));for r in[[11,0,10,0,12,0,1,1],[10,0,11,0,10,0,1,1],[0,0,0,0,0,0,0,1],[0,0,0,0,0,0,1001,1],[0,0,0,0,0,0,1,2]]{assert!(!valid(&[r]));}assert!(!valid(&[[10,0,10,0,12,0,1,1],[11,0,12,0,13,0,1,1]]));}
 #[test]fn stale_failure_and_exact_retry_are_atomic(){let row=[1,0,2,0,3,0,5,1];let mut out=[77;8];assert_eq!(unsafe{plan_assistance_accept(std::ptr::null(),0,row.as_ptr(),1,0,1,0,out.as_mut_ptr())},NONE);assert_eq!(out,[77;8]);assert_eq!(unsafe{plan_assistance_accept(std::ptr::null(),0,row.as_ptr(),0,0,0,1,out.as_mut_ptr())},0);assert_eq!(out,[77;8]);assert_eq!(unsafe{plan_assistance_accept(std::ptr::null(),0,row.as_ptr(),1,1,1,0,out.as_mut_ptr())},1);assert_eq!(out,row);}
}
