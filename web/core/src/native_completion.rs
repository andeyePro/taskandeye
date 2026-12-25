use super::*;

/// Native completion: parent/state rows and capability words; modes are
/// task=0, subtree=1, reopen=2. Abandoned rows are unfinished, as in Swift.
/// Preflight every selected row before publishing any output.
#[no_mangle]
pub unsafe extern "C" fn plan_native_completion(ptr:*const u32,count:u32,caps:*const u32,target:u32,mode:u32,out:*mut u32)->u32 {
    if ptr.is_null()||caps.is_null()||out.is_null()||count==0||count>1_000_000||target>=count||mode>2{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;2]>(),count as usize);
    let caps=std::slice::from_raw_parts(caps,count as usize);
    if rows.iter().any(|r|r[1]>3)||caps.iter().any(|c|*c>3){return NONE;}
    let children=match forest(rows.len(),&|i|rows[i][0]){Some(c)=>c,None=>return NONE};
    let mut mask=vec![0;count as usize];
    if mode==2 {mask[target as usize]=u32::from(matches!(rows[target as usize][1],1|3));}
    else {
        let mut stack=vec![target as usize];
        while let Some(i)=stack.pop(){
            if mode==0||rows[i][1]!=1 {
                if caps[i]&1==0{return NONE;}
                mask[i]=u32::from(rows[i][1]!=1);
            }
            if mode==1{stack.extend(children[i].iter().copied());}
        }
    }
    let changed=mask.iter().sum();std::ptr::copy_nonoverlapping(mask.as_ptr(),out,mask.len());changed
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mixed_native_statuses_and_atomic_capability_refusal(){unsafe{
        let rows=[NONE,0,0,3,1,2,0,1];let caps=[3,3,3,2];let mut out=[77;4];
        assert_eq!(plan_native_completion(rows.as_ptr(),4,caps.as_ptr(),0,1,out.as_mut_ptr()),3);assert_eq!(out,[1,1,1,0]);
        let caps=[3,2,3,3];out.fill(77);assert_eq!(plan_native_completion(rows.as_ptr(),4,caps.as_ptr(),0,1,out.as_mut_ptr()),NONE);assert_eq!(out,[77;4]);
        assert_eq!(plan_native_completion(rows.as_ptr(),4,caps.as_ptr(),1,2,out.as_mut_ptr()),1);assert_eq!(out,[0,1,0,0]);
    }}
    #[test]
    fn invalid_graph_and_metadata_never_publish(){unsafe{
        let caps=[3,3];let mut out=[55;2];
        for rows in [[1,0,0,0],[NONE,0,4,0],[NONE,4,0,0]]{assert_eq!(plan_native_completion(rows.as_ptr(),2,caps.as_ptr(),0,1,out.as_mut_ptr()),NONE);assert_eq!(out,[55;2]);}
        let rows=[NONE,0,0,0];assert_eq!(plan_native_completion(rows.as_ptr(),2,caps.as_ptr(),0,3,out.as_mut_ptr()),NONE);assert_eq!(out,[55;2]);
    }}
}
