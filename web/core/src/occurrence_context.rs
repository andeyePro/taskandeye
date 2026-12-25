//! Bounded native write-once identity assertions; no recurrence generation.
const NONE:u32=u32::MAX;
fn uuid(v:&[u8])->bool{v.len()==36&&v.iter().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){*b==b'-'}else if i==14{(b'1'..=b'8').contains(b)}else if i==19{b"89ab".contains(b)}else{b.is_ascii_digit()||(b'a'..=b'f').contains(b)})}
fn key(v:&[u8])->bool{
 !v.is_empty()&&v.len()<=64&&((v[0]>=b'1'&&v[0]<=b'9'&&v.iter().all(u8::is_ascii_digit))||(v.len()==16&&v[8]==b'T'&&v[15]==b'Z'&&v[..8].iter().chain(v[9..15].iter()).all(u8::is_ascii_digit)))
}
fn plan(node:&[u8],pool:&[u8],rows:&[u32])->Result<[u32;5],u32>{
 if !uuid(node)||rows.len()%5!=0{return Err(NONE);}
 let mut winners=[NONE;3];
 for (i,r) in rows.chunks_exact(5).enumerate(){
  let bad=i as u32+1;let [field,kind,offset,len,value]=<[u32;5]>::try_from(r).unwrap();
  if field>2{return Err(bad);}
  if kind==0{if offset!=0||len!=0||value!=0{return Err(bad);}continue;}
  if field==2{if kind!=2||offset!=0||len!=0||value>1{return Err(bad);}}
  else{if kind!=1||value!=0{return Err(bad);}let end=offset.checked_add(len).ok_or(bad)?;let text=pool.get(offset as usize..end as usize).ok_or(bad)?;
   if (field==0&&(!uuid(text)||text==node))||(field==1&&!key(text)){return Err(bad);}
  }
  if winners[field as usize]==NONE{winners[field as usize]=i as u32;}
 }
 let present=winners.iter().enumerate().fold(0,|mask,(i,w)|mask|if *w==NONE{0}else{1<<i});
 let partial=present!=0&&present&3!=3;
 Ok([winners[0],winners[1],winners[2],if partial{0}else{present},u32::from(partial)])
}
#[no_mangle]
pub unsafe extern "C" fn plan_native_occurrence(node:*const u8,node_len:u32,pool:*const u8,pool_len:u32,rows:*const u32,count:u32,out:*mut u32)->u32{
 if node.is_null()||pool.is_null()||rows.is_null()||out.is_null()||node_len!=36||count>1_000_000||pool_len>64*1024*1024{return NONE;}
 match plan(std::slice::from_raw_parts(node,node_len as usize),std::slice::from_raw_parts(pool,pool_len as usize),std::slice::from_raw_parts(rows,count as usize*5)){
  Ok(result)=>{std::ptr::copy_nonoverlapping(result.as_ptr(),out,5);0},Err(error)=>error
 }
}
#[cfg(test)]mod tests{use super::*;
 const NODE:&[u8]=b"00000000-0000-7000-8000-000000000001";
 const OTHER:&[u8]=b"00000000-0000-7000-8000-000000000002";
 #[test]fn first_nonnull_false_and_projection(){let mut pool=OTHER.to_vec();pool.extend_from_slice(b"12");let rows=[0,0,0,0,0,0,1,0,36,0,1,1,36,2,0,2,2,0,0,0,2,2,0,0,1,0,0,0,0,0];assert_eq!(plan(NODE,&pool,&rows),Ok([1,2,3,7,0]));assert_eq!(plan(NODE,&pool,&rows[..10]),Ok([1,NONE,NONE,0,1]));assert_eq!(plan(NODE,&pool,&[]),Ok([NONE,NONE,NONE,0,0]));}
 #[test]fn exact_native_field_shapes(){for good in ["1","123","20269999T999999Z"]{assert!(key(good.as_bytes()));}assert!(key("1".repeat(64).as_bytes()));for bad in ["","0","01","1\n","20260907T080000Z\n","١","20260907t080000Z","20260907T08000Z","20260907T0800000Z","2026090T7080000Z","20260907T080000z","20260907T08000/Z"]{assert!(!key(bad.as_bytes()));}assert!(!key("1".repeat(65).as_bytes()));assert!(uuid(OTHER));let mut bad=OTHER.to_vec();bad[14]=b'0';assert!(!uuid(&bad));bad[14]=b'7';bad[19]=b'7';assert!(!uuid(&bad));}
 #[test]fn empty_abi_buffers_and_envelope_bounds(){let pool=[0u8];let rows=[0u32];let mut out=[77;5];assert_eq!(unsafe{plan_native_occurrence(NODE.as_ptr(),36,pool.as_ptr(),0,rows.as_ptr(),0,out.as_mut_ptr())},0);assert_eq!(out,[NONE,NONE,NONE,0,0]);for (count,size) in [(1_000_001,0),(0,64*1024*1024+1)]{assert_eq!(unsafe{plan_native_occurrence(NODE.as_ptr(),36,pool.as_ptr(),size,rows.as_ptr(),count,out.as_mut_ptr())},NONE);}assert_eq!(out,[NONE,NONE,NONE,0,0]);assert_eq!(unsafe{plan_native_occurrence(NODE.as_ptr(),36,std::ptr::null(),0,rows.as_ptr(),0,out.as_mut_ptr())},NONE);}
 #[test]fn invalid_inert_write_and_abi_leave_outputs(){let mut pool=OTHER.to_vec();pool.extend_from_slice(NODE);let rows=[0,1,0,36,0,0,1,36,36,0];let mut out=[77;5];assert_eq!(unsafe{plan_native_occurrence(NODE.as_ptr(),36,pool.as_ptr(),72,rows.as_ptr(),2,out.as_mut_ptr())},2);assert_eq!(out,[77;5]);assert_eq!(plan(NODE,&pool,&[1,1,u32::MAX,2,0]),Err(1));assert_eq!(plan(NODE,&pool,&[2,2,0,0,2]),Err(1));assert_eq!(plan(NODE,&pool,&[0,0,1,0,0]),Err(1));}
}
