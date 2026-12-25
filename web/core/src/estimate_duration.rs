//! Exact native duration spelling stays in storage; conversion is a shared rule.
//! Parser statuses: 1grammar,2integer digit bound,3resource bound. Planner4range.
pub const DURATION_BYTES:usize=65_536;
pub(crate) fn parse(bytes:&[u8])->Result<u64,u32>{
 if bytes.len()>DURATION_BYTES{return Err(3);}
 let b=if bytes.last()==Some(&b'\n'){&bytes[..bytes.len()-1]}else{bytes};
 if b.first()!=Some(&b'P')||b.len()<2{return Err(1);}
 let(mut i,mut time,mut slot,mut seen,mut time_seen)=(1,false,0usize,false,false);let mut parts=[0u64;7];
 while i<b.len(){
  if b[i]==b'T'&&!time{time=true;slot=0;i+=1;if i==b.len(){return Err(1);}continue;}
  let start=i;while i<b.len()&&b[i].is_ascii_digit(){i+=1;}
  if i==start||i==b.len(){return Err(1);}let end=i;
  // Fraction spelling is retained by the caller; native conversion discards it.
  let fraction=b[i]==b'.';if fraction{if !time{return Err(1);}i+=1;let f=i;while i<b.len()&&b[i].is_ascii_digit(){i+=1;}if i==f||i==b.len()||b[i]!=b'S'{return Err(1);}}
  let units=if time{&b"HMS"[..]}else{&b"YMWD"[..]};
  let pos=units.iter().position(|u|*u==b[i]).ok_or(1u32)?;
  if pos<slot||fraction&&pos!=2{return Err(1);}if end-start>12{return Err(2);}
  let value=b[start..end].iter().try_fold(0u64,|n,c|n.checked_mul(10)?.checked_add(u64::from(*c-b'0'))).ok_or(2u32)?;
  parts[if time{4+pos}else{pos}]=value;seen=true;if time{time_seen=true;}slot=pos+1;i+=1;
 }
 if !seen||time&&!time_seen{return Err(1);}
 let factors=[525_600u64,43_200,10_080,1_440,60,1];let mut minutes=0u64;
 for j in 0..6{minutes=minutes.checked_add(parts[j].checked_mul(factors[j]).ok_or(2u32)?).ok_or(2u32)?;}
 minutes.checked_add(parts[6]/60).ok_or(2)
}
#[no_mangle]
pub unsafe extern "C" fn parse_estimate_duration(input:*const u8,len:u32,out:*mut u32)->u32{
 if len as usize>DURATION_BYTES{return 3;}if input.is_null()||out.is_null(){return 1;}
 match parse(std::slice::from_raw_parts(input,len as usize)){Ok(m)=>{*out=m as u32;*out.add(1)=(m>>32)as u32;0},Err(code)=>code}
}
#[no_mangle]
pub unsafe extern "C" fn plan_estimate_duration(lo:u32,hi:u32,out:*mut u32)->u32{
 if out.is_null(){return 1;}if hi!=0{return 4;}*out=if lo==0{60}else{lo};*out.add(1)=u32::from(lo!=0);0
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn native_spelling_and_nominal_floor(){for(s,m)in[("P1Y2M3W4DT5H6M7.890S",648306),("PT59.999S",0),("PT60S",1),("P0001D\n",1440),("P1W1D",11520),("PT0.000S",0)]{assert_eq!(parse(s.as_bytes()),Ok(m),"{s}");}}
 #[test]fn scanner_bounds_not_fraction_bound(){for s in["P","PT","P1DT","P1D\n\n","\nP1D","P1D ","P1M1Y","PT1M2H","PT1.2H","PT1S2S","P١D","P1D\r\n"]{assert!(parse(s.as_bytes()).is_err(),"{s}");}assert_eq!(parse(b"P1234567890123D"),Err(2));assert_eq!(parse(format!("PT1.{}S","0".repeat(50)).as_bytes()),Ok(0));assert_eq!(parse(b"P999999999999Y"),Ok(525599999999474400));assert_eq!(parse(&vec![b'P';DURATION_BYTES+1]),Err(3));}
 #[test]fn plan_range_and_failure_outputs(){let mut out=[77,88];assert_eq!(unsafe{plan_estimate_duration(0,1,out.as_mut_ptr())},4);assert_eq!(out,[77,88]);assert_eq!(unsafe{parse_estimate_duration(b"P".as_ptr(),1,out.as_mut_ptr())},1);assert_eq!(out,[77,88]);assert_eq!(unsafe{plan_estimate_duration(0,0,out.as_mut_ptr())},0);assert_eq!(out,[60,0]);assert_eq!(unsafe{plan_estimate_duration(u32::MAX,0,out.as_mut_ptr())},0);assert_eq!(out,[u32::MAX,1]);}
}
/// Preserve established import semantics for already-admitted positive PT H/M
/// forms. Exact duration editing may opt these in separately; source stays raw.
#[no_mangle]
pub unsafe extern "C" fn legacy_estimate_duration(input:*const u8,len:u32)->u32{
 if input.is_null()||len as usize>DURATION_BYTES{return u32::MAX;}
 let bytes=std::slice::from_raw_parts(input,len as usize);
 match parse(bytes){Ok(m)=>u32::from(m>=1&&m<=u64::from(u32::MAX)&&bytes.starts_with(b"PT")&&!bytes.contains(&b'S')&&!bytes.contains(&b'\n')),Err(_)=>u32::MAX}
}
