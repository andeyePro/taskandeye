//! Additive native-numeric graph ABI. Legacy priority1..3 ABIs stay unchanged.
use super::*;
pub const NO_PRIORITY:u32=1_000_000;
#[no_mangle]
pub unsafe extern "C" fn pick_numeric_task(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,
    messages:*const u32,message_count:u32,metadata:*const u32,lo:u32,hi:u32,available:u32,modes:*mut u32,out:*mut u32)->u32{
    if count==0{return NONE;}
    if count>1_000_000||dep_count>6_000_000||message_count>750_000||ptr.is_null()||modes.is_null()||out.is_null()||(dep_count>0&&deps.is_null())||(message_count>0&&(messages.is_null()||metadata.is_null())){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);
    let dependencies=if dep_count==0{&[]}else{std::slice::from_raw_parts(deps,dep_count as usize)};
    // Reuse existing lifecycle/eligibility rules with the validated legacy
    // priority placeholder. Actual numeric ordering is applied only below.
    let mut normalized=lifecycle_tasks(rows);for t in &mut normalized{t[0]=2;}
    let now=wide(lo,hi);
    let mut flags=match task_blockers(&normalized,dependencies,now,available){Some(v)=>v,None=>return NONE};
    for(i,t)in rows.iter().enumerate(){if t[0]>NO_PRIORITY{flags[i]|=INVALID_PRIORITY;}if t[3]==3{flags[i]=(flags[i]&!DONE)|ABANDONED;}}
    let personal=if metadata.is_null(){vec![0;count as usize]}else{
        let meta=std::slice::from_raw_parts(metadata.cast::<[u32;2]>(),count as usize);
        let msgs=if message_count==0{&[]}else{std::slice::from_raw_parts(messages.cast::<[u32;PERSONAL_WIDTH]>(),message_count as usize)};
        match personal_modes(msgs,meta){Some(v)=>v,None=>return NONE}
    };
    let selected=pick_eligible(rows,&personal,&flags,now);
    std::ptr::copy_nonoverlapping(personal.as_ptr(),modes,personal.len());
    std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());selected
}
#[cfg(test)]mod tests{
    use super::*;
    fn t(p:u32,order:u32)->[u32;TASK_WIDTH]{[p,0,15,0,NONE,0,0,0,0,order]}
    fn pick(rows:&[[u32;TASK_WIDTH]],deps:&[u32])->(u32,Vec<u32>){let mut modes=vec![99;rows.len()];let mut out=modes.clone();let n=unsafe{pick_numeric_task(rows.as_ptr().cast(),rows.len()as u32,deps.as_ptr(),deps.len()as u32,std::ptr::null(),0,std::ptr::null(),0,0,0,modes.as_mut_ptr(),out.as_mut_ptr())};(n,out)}
    #[test]fn exact_order_and_absent_sentinel(){let rows=[t(NO_PRIORITY,0),t(999999,1),t(4,2),t(0,3)];assert_eq!(pick(&rows,&[]).0,3);assert_eq!(pick(&rows[..3],&[]).0,2);assert_eq!(pick(&rows[..2],&[]).0,1);assert_eq!(pick(&rows[..1],&[]).0,0);assert_eq!(pick(&[t(4,9),t(4,1)],&[]).0,1);}
    #[test]fn lifecycle_and_invalid_priority(){let mut rows=[t(0,0),t(4,1),t(NO_PRIORITY+1,2)];rows[0][3]=3;rows[1][7]=0;rows[1][8]=1;assert_eq!(pick(&rows,&[0]),(1,vec![ABANDONED,0,INVALID_PRIORITY]));assert_eq!(select(&[[9,0,15,0,0,0]],0,0),None);}
    #[test]fn malformed_graph_leaves_outputs_untouched(){let rows=[t(0,0)];let mut modes=[77];let mut flags=[88];let n=unsafe{pick_numeric_task(rows.as_ptr().cast(),1,std::ptr::null(),1,std::ptr::null(),0,std::ptr::null(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!((n,modes,flags),(NONE,[77],[88]));}
}
