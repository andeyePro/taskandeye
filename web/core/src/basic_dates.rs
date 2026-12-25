//! Shared basic deadline precedence and strict exact timestamp boundary.
const MAX:u64=253_402_300_799_999;
fn resolve(rows:&[u32;8],present:u32)->Option<(u32,u64)>{
 if present>15{return None;}
 let mut times=[0u64;4];
 for i in 0..4{times[i]=u64::from(rows[i*2])|(u64::from(rows[i*2+1])<<32);if times[i]>MAX||present&(1<<i)==0&&times[i]!=0{return None;}}
 for i in 0..3{if present&(1<<i)!=0{return Some((i+1,times[i as usize]));}}
 Some((0,0))
}
#[no_mangle]
pub unsafe extern "C" fn resolve_basic_dates(input:*const u32,present:u32,out:*mut u32)->u32{
 if input.is_null()||out.is_null(){return u32::MAX;}
 match resolve(&*input.cast::<[u32;8]>(),present){Some((kind,value))=>{*out=value as u32;*out.add(1)=(value>>32)as u32;kind},None=>u32::MAX}
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn all_presence_combinations_and_zero(){for present in 0..16{let rows=[0;8];assert_eq!(resolve(&rows,present),Some((if present&1!=0{1}else if present&2!=0{2}else if present&4!=0{3}else{0},0)));}}
 #[test]fn precedence_is_not_chronological(){assert_eq!(resolve(&[300,0,200,0,100,0,1,0],15),Some((1,300)));assert_eq!(resolve(&[0,0,200,0,100,0,0,0],6),Some((2,200)));assert_eq!(resolve(&[0,0,0,0,100,0,0,0],4),Some((3,100)));}
 #[test]fn invalid_boundaries_leave_output_intact(){let mut out=[77,88];let rows=[0,0,0,0,0,0,u32::MAX,u32::MAX];assert_eq!(unsafe{resolve_basic_dates(rows.as_ptr(),8,out.as_mut_ptr())},u32::MAX);assert_eq!(out,[77,88]);assert_eq!(resolve(&[1,0,0,0,0,0,0,0],0),None);assert_eq!(resolve(&[0;8],16),None);assert_eq!(resolve(&[MAX as u32,(MAX>>32)as u32,0,0,0,0,0,0],1),Some((1,MAX)));}
}
