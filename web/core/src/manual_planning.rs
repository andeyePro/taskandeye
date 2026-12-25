//! Manual information only: no eligibility or allocation consumer.
const MAX:u64=253_402_300_799_999;
fn valid(start:u64,present:u32,days:&[u32])->bool{
 if present>3||start>MAX||(present&1==0&&start!=0)||days.len()>7||(present&2==0&&!days.is_empty()){return false;}
 let mut seen=0u32;for day in days{if *day>6||seen&(1<<day)!=0{return false;}seen|=1<<day;}true
}
#[no_mangle]
pub unsafe extern "C" fn validate_manual_planning(lo:u32,hi:u32,present:u32,days:*const u32,count:u32)->u32{
 if days.is_null()||count>7{return 0;}u32::from(valid(u64::from(lo)|(u64::from(hi)<<32),present,std::slice::from_raw_parts(days,count as usize)))
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn presence_order_and_bounds(){assert!(valid(0,0,&[]));assert!(valid(0,1,&[]));assert!(valid(0,2,&[]));assert!(valid(MAX,3,&[6,0,5,1,4,2,3]));assert!(!valid(MAX+1,1,&[]));assert!(!valid(1,0,&[]));assert!(!valid(0,0,&[1]));assert!(!valid(0,4,&[]));}
 #[test]fn all_days_and_duplicates(){for day in 0..7{assert!(valid(0,2,&[day]));assert!(!valid(0,2,&[day,day]));}assert!(!valid(0,2,&[7]));assert!(!valid(0,2,&[u32::MAX]));assert!(!valid(0,2,&[0,1,2,3,4,5,6,0]));}
}
fn allocation(pool:&[u8],rows:&[u32])->Option<bool>{
 if rows.len()%2!=0||rows.len()>14{return None;}let mut seen:Vec<&[u8]>=Vec::new();let mut unknown=false;
 for r in rows.chunks_exact(2){let end=r[0].checked_add(r[1])?;let bytes=pool.get(r[0]as usize..end as usize)?;let text=std::str::from_utf8(bytes).ok()?;if text.is_empty()||text.chars().count()>64||text.contains('\n')||seen.contains(&bytes){return None;}seen.push(bytes);unknown|=!matches!(text,"mon"|"tue"|"wed"|"thu"|"fri"|"sat"|"sun");}Some(unknown)
}
#[no_mangle]
pub unsafe extern "C" fn classify_native_allocation(pool:*const u8,len:u32,rows:*const u32,count:u32)->u32{
 if pool.is_null()||rows.is_null()||count>7||len>1792{return u32::MAX;}
 match allocation(std::slice::from_raw_parts(pool,len as usize),std::slice::from_raw_parts(rows,count as usize*2)){Some(unknown)=>u32::from(unknown),None=>u32::MAX}
}
#[cfg(test)]mod native_tests{use super::*;
 #[test]fn unknown_shape_and_duplicates(){assert_eq!(allocation(b"monfuture",&[0,3,3,6]),Some(true));assert_eq!(allocation(b"mon",&[0,3,0,3]),None);assert_eq!(allocation(b"mon",&[0,0]),None);assert_eq!(allocation(b"mon\n",&[0,4]),None);assert_eq!(allocation(&[255],&[0,1]),None);assert_eq!(allocation(b"mon",&[0,3]),Some(false));assert_eq!(allocation(b"",&[]),Some(false));}
}
