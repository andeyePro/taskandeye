use super::*;
pub const NOT_COMPLETABLE:u32=512;
fn valid_caps(caps:&[u32],n:usize)->bool{caps.len()==n&&caps.iter().all(|c|*c<=3)}

/// Existing graph/message layouts; an extra count-word caps table and numeric
/// policy0(legacy1..3)/1(native0..1000000). All outputs disjoint; error no writes.
#[no_mangle]
pub unsafe extern "C" fn pick_capability_task(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,messages:*const u32,message_count:u32,metadata:*const u32,caps:*const u32,numeric:u32,lo:u32,hi:u32,available:u32,modes:*mut u32,out:*mut u32)->u32{
    if count==0||count>1_000_000||caps.is_null()||ptr.is_null()||modes.is_null()||out.is_null()||numeric>1{return NONE;}
    let caps=std::slice::from_raw_parts(caps,count as usize);if !valid_caps(caps,count as usize){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);
    if rows.iter().any(|r|r[3]>3)||forest(rows.len(),&|i|rows[i][4]).is_none(){return NONE;}
    let mut personal=vec![NONE;count as usize];let mut flags=personal.clone();
    // Reuse the accepted numeric adapter for validation, lifecycle exclusions
    // and personal modes. Scratch outputs prevent publication on failure.
    numeric::pick_numeric_task(ptr,count,deps,dep_count,messages,message_count,metadata,lo,hi,available,personal.as_mut_ptr(),flags.as_mut_ptr());
    if personal.iter().any(|m|*m>4)||flags.iter().any(|f|*f>511){return NONE;}
    for(i,r)in rows.iter().enumerate(){if numeric==0&&(r[0]<1||r[0]>3){flags[i]|=INVALID_PRIORITY;}if caps[i]&1==0{flags[i]|=NOT_COMPLETABLE;}}
    let now=wide(lo,hi);
    let selected=pick_eligible(rows,&personal,&flags,now);
    std::ptr::copy_nonoverlapping(personal.as_ptr(),modes,personal.len());std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());selected
}

/// Existing lifecycle parent/state input. Completion preflight is atomic;
/// mode0guards target even on no-op, mode1guards every open or blocked subtree
/// row it would complete; dropped descendants stay dropped and are not guarded.
#[no_mangle]
pub unsafe extern "C" fn plan_capability_lifecycle(ptr:*const u32,count:u32,caps:*const u32,target:u32,mode:u32,out:*mut u32)->u32{
    if count==0||count>1_000_000||ptr.is_null()||caps.is_null()||out.is_null()||target>=count||mode>3{return NONE;}
    let caps=std::slice::from_raw_parts(caps,count as usize);if !valid_caps(caps,count as usize){return NONE;}
    let mut mask=vec![0;count as usize];let result=plan_lifecycle(ptr,count,target,mode,mask.as_mut_ptr());if result==NONE{return NONE;}
    if mode==0&&caps[target as usize]&1==0||mode==1&&mask.iter().enumerate().any(|(i,m)|*m!=0&&caps[i]&1==0){return NONE;}
    std::ptr::copy_nonoverlapping(mask.as_ptr(),out,mask.len());result
}

pub fn capability_lifecycle_flags(rows:&[[u32;4]],caps:&[u32],active:u32)->Option<Vec<u32>>{
    if !valid_caps(caps,rows.len())||rows.iter().any(|r|r[1]>3){return None;}
    // Transparent closure affects branch eligibility, never stored status.
    let normalized:Vec<_>=rows.iter().enumerate().map(|(i,r)|[r[0],if caps[i]&1==0{1}else{r[1]},r[2],r[3]]).collect();
    let mut flags=lifecycle_flags(&normalized,active)?;
    for(i,r)in rows.iter().enumerate(){if caps[i]&1==0&&!matches!(r[1],1|3){flags[i]&=!1;}}
    Some(flags)
}
#[no_mangle]
pub unsafe extern "C" fn explain_capability_lifecycle(ptr:*const u32,count:u32,caps:*const u32,active:u32,out:*mut u32)->u32{
    if count==0||count>1_000_000||ptr.is_null()||caps.is_null()||out.is_null(){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;4]>(),count as usize);let caps=std::slice::from_raw_parts(caps,count as usize);
    match capability_lifecycle_flags(rows,caps,active){Some(flags)=>{std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());0},None=>NONE}
}

/// Rows parent,state,caps. Proper-descendant counts open(includes blocked),
/// done,dropped. Membership affects own contribution only, not descendants.
pub fn capability_counts(rows:&[[u32;3]])->Option<Vec<[u32;3]>>{
    if rows.iter().any(|r|r[1]>3||r[2]>3){return None;}
    let children=forest(rows.len(),&|i|rows[i][0])?;let order=preorder(rows.len(),&|i|rows[i][0],&children);
    let mut totals=vec![[0u32;3];rows.len()];for &i in order.iter().rev(){for &c in &children[i]{for k in 0..3{totals[i][k]=totals[i][k].checked_add(totals[c][k])?;}if rows[c][2]==3{let k=match rows[c][1]{1=>1,3=>2,_=>0};totals[i][k]=totals[i][k].checked_add(1)?;}}}Some(totals)
}
#[no_mangle]
pub unsafe extern "C" fn count_capability_members(ptr:*const u32,count:u32,out:*mut u32)->u32{
    if count==0||count>1_000_000||ptr.is_null()||out.is_null(){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;3]>(),count as usize);
    match capability_counts(rows){Some(totals)=>{std::ptr::copy_nonoverlapping(totals.as_ptr().cast::<u32>(),out,totals.len()*3);0},None=>NONE}
}
#[cfg(test)]mod tests{
    use super::*;
    #[test]fn proper_members_and_transparent_axes(){let rows=[[NONE,0,3],[0,0,2],[1,1,3],[0,0,1],[3,3,3],[0,2,3]];assert_eq!(capability_counts(&rows),Some(vec![[1,1,1],[0,1,0],[0,0,0],[0,0,1],[0,0,0],[0,0,0]]));}
    #[test]fn transparent_closure_preserves_own_status_and_obligations(){let mut rows=[[NONE,0,1,0],[0,1,0,0]];let caps=[2,3];let f=capability_lifecycle_flags(&rows,&caps,NONE).unwrap();assert_eq!(f[0]&1,0);assert_ne!(f[0]&2,0);assert_ne!(f[0]&256,0);assert_eq!(f[0]&8,0);rows[1][1]=0;assert_eq!(capability_lifecycle_flags(&rows,&caps,NONE).unwrap()[0]&2,0);rows[1][1]=1;rows[0][3]=1;assert_eq!(capability_lifecycle_flags(&rows,&caps,NONE).unwrap()[0]&256,0);rows[0][3]=0;assert_eq!(capability_lifecycle_flags(&rows,&caps,1).unwrap()[0]&256,0);}
    #[test]fn atomic_prepass_and_reversible_recovery(){let rows=[[NONE,0],[0,0],[0,1]];let caps=[3,2,3];let mut out=[77;3];assert_eq!(unsafe{plan_capability_lifecycle(rows.as_ptr().cast(),3,caps.as_ptr(),0,1,out.as_mut_ptr())},NONE);assert_eq!(out,[77;3]);assert_eq!(unsafe{plan_capability_lifecycle(rows.as_ptr().cast(),3,caps.as_ptr(),0,0,out.as_mut_ptr())},1);assert_eq!(out,[1,0,0]);assert_eq!(unsafe{plan_capability_lifecycle(rows.as_ptr().cast(),3,caps.as_ptr(),1,3,out.as_mut_ptr())},1);}
    #[test]fn invalid_and_deep_counts(){for rows in [vec![[0,0,3]],vec![[1,0,3],[0,0,3]],vec![[NONE,4,3]],vec![[NONE,0,4]]]{assert!(capability_counts(&rows).is_none());}let rows:Vec<_>=(0..10000).map(|i|[if i==0{NONE}else{i-1},1,if i%2==0{3}else{2}]).collect();assert_eq!(capability_counts(&rows).unwrap()[0],[0,4999,0]);}
    #[test]fn capability_selection_preserves_personal_actions_and_noncounting_work(){
        let rows=[[1,0,15,0,NONE,0,0,0,0,0],[2,0,15,0,NONE,0,0,0,0,1]];let caps=[2,1];let mut modes=[99;2];let mut flags=[99;2];
        let ordinary=unsafe{pick_capability_task(rows.as_ptr().cast(),2,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!((ordinary,flags),(1,[NOT_COMPLETABLE,0]));
        let messages=[[0,1,0,0,NONE,NONE,0,0]];let meta=[[0,0],[NONE,0]];
        let personal=unsafe{pick_capability_task(rows.as_ptr().cast(),2,std::ptr::null(),0,messages.as_ptr().cast(),1,meta.as_ptr().cast(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!(personal,0);assert_eq!(modes,[1,0]);assert_eq!(flags[0],NOT_COMPLETABLE);
    }
    #[test]fn malformed_selection_never_publishes_scratch_outputs(){let rows=[[1,0,15,0,0,0,0,0,0,0]];let caps=[3];let mut modes=[77];let mut flags=[88];assert_eq!(unsafe{pick_capability_task(rows.as_ptr().cast(),1,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));
        let rows=[[1,0,15,4,NONE,0,0,0,0,0]];assert_eq!(unsafe{pick_capability_task(rows.as_ptr().cast(),1,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));}
    #[test]fn nested_numeric_failures_leave_public_outputs_untouched(){
        let rows=[[1,0,15,0,NONE,0,0,0,0,0]];let caps=[3];let mut modes=[77];let mut flags=[88];
        assert_eq!(unsafe{pick_capability_task(rows.as_ptr().cast(),1,std::ptr::null(),1,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));
        let messages=[[99,1,0,0,NONE,NONE,0,0]];let meta=[[0,0]];assert_eq!(unsafe{pick_capability_task(rows.as_ptr().cast(),1,std::ptr::null(),0,messages.as_ptr().cast(),1,meta.as_ptr().cast(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));
        // NONE can also mean a valid graph with no actionable row; those
        // explanations still must publish, so the nested return is not status.
        let caps=[2];assert_eq!(unsafe{pick_capability_task(rows.as_ptr().cast(),1,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([0],[NOT_COMPLETABLE]));
    }
    #[test]fn default_capabilities_match_legacy_lifecycle(){let rows=[[NONE,0,0,0],[0,1,0,0],[0,3,0,0]];assert_eq!(capability_lifecycle_flags(&rows,&[3;3],NONE),lifecycle_flags(&rows,NONE));}
}

#[no_mangle]
pub unsafe extern "C" fn pick_typed_task(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,messages:*const u32,message_count:u32,metadata:*const u32,caps:*const u32,numeric:u32,starts:*const u32,lo:u32,hi:u32,available:u32,modes:*mut u32,out:*mut u32)->u32{
 if count==0||count>10_000||starts.is_null()||modes.is_null()||out.is_null()||ptr.is_null(){return NONE;}
 let starts=std::slice::from_raw_parts(starts,count as usize);if starts.iter().any(|v|*v>1){return NONE;}
 let mut personal=vec![NONE;count as usize];let mut flags=personal.clone();
 pick_capability_task(ptr,count,deps,dep_count,messages,message_count,metadata,caps,numeric,lo,hi,available,personal.as_mut_ptr(),flags.as_mut_ptr());
 if personal.iter().any(|m|*m>4)||flags.iter().any(|f|*f>1023){return NONE;}
 for(i,f)in flags.iter_mut().enumerate(){if starts[i]==1{*f|=1024;}}
 let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);let now=wide(lo,hi);
 let selected=pick_eligible(rows,&personal,&flags,now);
 std::ptr::copy_nonoverlapping(personal.as_ptr(),modes,personal.len());std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());selected
}

#[cfg(test)]mod typed_selection_tests{
 use super::*;
 #[test]fn typed_start_mask_preserves_personal_eligibility_and_valid_no_selection(){
  let rows=[[1,0,15,0,NONE,0,0,0,0,0],[2,0,15,0,NONE,0,0,0,0,1]];let caps=[3;2];let starts=[1,0];let mut modes=[77;2];let mut flags=[88;2];
  let pick=unsafe{pick_typed_task(rows.as_ptr().cast(),2,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,starts.as_ptr(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!((pick,flags),(1,[1024,0]));
  let messages=[[0,1,0,0,NONE,NONE,0,0]];let meta=[[0,0],[NONE,0]];let pick=unsafe{pick_typed_task(rows.as_ptr().cast(),2,std::ptr::null(),0,messages.as_ptr().cast(),1,meta.as_ptr().cast(),caps.as_ptr(),0,starts.as_ptr(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!((pick,modes,flags),(0,[1,0],[1024,0]));
  let starts=[1,1];let pick=unsafe{pick_typed_task(rows.as_ptr().cast(),2,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,starts.as_ptr(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())};assert_eq!((pick,modes,flags),(NONE,[0,0],[1024,1024]));
 }
 #[test]fn typed_adapter_never_publishes_nested_failures(){
  let rows=[[1,0,15,0,NONE,0,0,0,0,0]];let caps=[3];let mut modes=[77];let mut flags=[88];let starts=[2];
  assert_eq!(unsafe{pick_typed_task(rows.as_ptr().cast(),1,std::ptr::null(),0,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,starts.as_ptr(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));
  let starts=[1];assert_eq!(unsafe{pick_typed_task(rows.as_ptr().cast(),1,std::ptr::null(),1,std::ptr::null(),0,std::ptr::null(),caps.as_ptr(),0,starts.as_ptr(),0,0,0,modes.as_mut_ptr(),flags.as_mut_ptr())},NONE);assert_eq!((modes,flags),([77],[88]));
 }
}
