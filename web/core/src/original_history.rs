//! Bounded original scalar assertions; no reference allocation or scheduling.
const NONE:u32=u32::MAX;
fn plain(s:&str)->bool{let b=s.as_bytes();!b.is_empty()&&b[0].is_ascii_alphabetic()&&b.iter().all(|c|c.is_ascii_alphanumeric()||b"_.:/-".contains(c))&&!matches!(s.to_ascii_lowercase().as_str(),"true"|"false"|"yes"|"no"|"on"|"off"|"null"|"none"|"y"|"n"|"nan"|"inf")}
fn string<'a>(pool:&'a[u8],r:&[u32])->Option<&'a str>{let end=r[2].checked_add(r[3])?;let s=std::str::from_utf8(pool.get(r[2]as usize..end as usize)?).ok()?;if s.contains('\n'){return None;}Some(s)}
fn plan(pool:&[u8],rows:&[u32])->Result<[u32;12],u32>{
 if rows.len()%5!=0{return Err(NONE);}let mut winners=[NONE;8];let mut present=0u32;
 for(i,r)in rows.chunks_exact(5).enumerate(){let bad=i as u32+1;let field=r[0];if field>7||r[4]!=0{return Err(bad);}
  if r[1]==0{if r[2]!=0||r[3]!=0{return Err(bad);}if field!=0{winners[field as usize]=i as u32;present&=!(1<<field);}continue;}
  if field==0||field==7{let value=u64::from(r[2])|(u64::from(r[3])<<32);if r[1]!=2||value==0||value>9_007_199_254_740_991{return Err(bad);}}
  else{if r[1]!=1{return Err(bad);}let s=string(pool,r).ok_or(bad)?;let count=s.chars().count();if field<=4{if count>64||!plain(s){return Err(bad);}}else if field==5{if count==0||count>1024{return Err(bad);}}else if crate::estimate_duration::parse(s.as_bytes()).map_err(|_|bad)?<1{return Err(bad);}}
  if field!=0||winners[0]==NONE{winners[field as usize]=i as u32;present|=1<<field;}
 }
 let mut unknown=0u32;let mut mode=0;
 for field in [1usize,3,4]{if present&(1<<field)==0{continue;}let i=winners[field]as usize;let s=string(pool,&rows[i*5..i*5+5]).ok_or(NONE)?;let known=match field{1=>matches!(s,"C0"|"C1"|"C2"|"C3"),3=>matches!(s,"hard-regulatory"|"hard-reputational"|"soft"),_=>{mode=match s{"fixed"=>1,"after_completion"=>2,_=>0};mode!=0}};if !known{unknown|=1<<field;}}
 let mut projected=present&!unknown;let incoherent=projected&0xf0!=0&&!((mode==1&&projected&(1<<5)!=0)||(mode==2&&projected&(1<<6)!=0));if incoherent{projected&=!0xf0;}
 let mut out=[NONE;12];out[..8].copy_from_slice(&winners);out[8]=present;out[9]=projected;out[10]=unknown;out[11]=u32::from(incoherent);Ok(out)
}
#[no_mangle]
pub unsafe extern "C" fn plan_original_history(pool:*const u8,len:u32,rows:*const u32,count:u32,out:*mut u32)->u32{
 if pool.is_null()||rows.is_null()||out.is_null()||len>64*1024*1024||count>1_000_000{return NONE;}
 match plan(std::slice::from_raw_parts(pool,len as usize),std::slice::from_raw_parts(rows,count as usize*5)){Ok(result)=>{std::ptr::copy_nonoverlapping(result.as_ptr(),out,12);0},Err(e)=>e}
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn write_once_clear_and_unknown_projection(){let rows=[0,0,0,0,0,0,2,7,0,0,0,2,8,0,0,1,1,0,2,0,1,0,0,0,0,4,1,2,6,0];let out=plan(b"C2future",&rows).unwrap();assert_eq!(&out[..5],&[1,4,NONE,NONE,5]);assert_eq!(&out[8..],&[17,1,16,0]);}
 #[test]fn repeat_group_order(){let pool=b"fixedFREQ=DAILYPT1M";let rows=[4,1,0,5,0,5,1,5,10,0,6,1,15,4,0];assert_eq!(plan(pool,&rows[..5]).unwrap()[11],1);assert_eq!(plan(pool,&rows).unwrap()[9],112);let mut invalid=rows;invalid[13]=3;assert_eq!(plan(pool,&invalid),Err(3));}
 #[test]fn malformed_losing_reference_and_scalar_shapes(){assert_eq!(plan(b"",&[0,2,1,0,0,0,2,0,0,0]),Err(2));assert_eq!(plan(b"yes",&[2,1,0,3,0]),Err(1));assert_eq!(plan(b"PT59S",&[6,1,0,5,0]),Err(1));assert_eq!(plan(b"PT1M\n",&[6,1,0,5,0]),Err(1));assert_eq!(plan(b"",&[5,1,0,0,0]),Err(1));}
}
