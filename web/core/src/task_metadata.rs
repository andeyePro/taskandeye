const NONE:u32=u32::MAX;
/// Row: field(0tags/1promise/2origin), scalar count, flags(1validUnicodeNFCnoLF).
/// Tags header uses field3/count/0; it is always present, with count0 if absent.
pub fn valid(rows:&[[u32;3]],present:u32)->bool{
 if present>7||rows.is_empty()||rows[0][0]!=3||rows[0][2]!=0||rows[0][1]>64{return false;}
 let count=rows[0][1]as usize;if present&1==0&&count!=0{return false;}
 let expected=1+count+usize::from(present&2!=0)+usize::from(present&4!=0);if rows.len()!=expected{return false;}
 let mut i=1;for _ in 0..count{if rows[i][0]!=0||!(1..=64).contains(&rows[i][1])||rows[i][2]!=1{return false;}i+=1;}
 for(field,bit)in[(1,2),(2,4)]{if present&bit!=0{if rows[i][0]!=field||!(0..=256).contains(&rows[i][1])||rows[i][2]!=1{return false;}i+=1;}}
 true
}
#[no_mangle]
pub unsafe extern "C" fn validate_task_metadata(ptr:*const u32,count:u32,present:u32)->u32{
 if ptr.is_null()||count==0||count>67{return NONE;}
 if valid(std::slice::from_raw_parts(ptr.cast::<[u32;3]>(),count as usize),present){0}else{NONE}
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn exact_bounds_and_presence(){assert!(valid(&[[3,0,0]],0));assert!(valid(&[[3,0,0]],1));assert!(valid(&[[3,2,0],[0,1,1],[0,64,1],[1,256,1],[2,1,1]],7));for n in[0,65]{assert!(!valid(&[[3,1,0],[0,n,1]],1));}assert!(!valid(&[[3,1,0],[0,1,0]],1));assert!(!valid(&[[3,0,0],[1,257,1]],2));assert!(valid(&[[3,0,0],[1,0,1]],2));}
 #[test]fn malformed_layout_refuses(){for(rows,p)in[(vec![],0),(vec![[3,0,0]],8),(vec![[3,1,0],[0,1,1]],0),(vec![[3,0,0],[2,1,1]],2),(vec![[3,0,0],[1,1,2]],2)]{assert!(!valid(&rows,p));}}
}
