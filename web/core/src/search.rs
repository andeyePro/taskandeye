//! Shared search source eligibility. Only message authors are filtered.
//! scope0all/1titles/2notes/3conversation/4action/5metadata;
//! kind0title/1notes/2message/3action/4metadata;
//! filter0any/1human/2agent; actor0unknown/1local/2fixture/3imported-local/4imported-agent.
#[no_mangle]
pub extern "C" fn search_source_allowed(scope:u32,kind:u32,author:u32,actor:u32)->u32{
 if scope>5||kind>4||author>2||actor>4{return u32::MAX;}
 let included=scope==0||match scope{1=>kind==0,2=>kind==1,3=>kind==2,4=>kind==3,5=>kind==4,_=>false};
 u32::from(included&&(kind!=2||author==0||author==1&&matches!(actor,1|3)||author==2&&matches!(actor,2|4)))
}
#[cfg(test)]mod tests{use super::*;
 #[test]fn fields_and_extra_web_scopes(){for scope in 0..=5{for kind in 0..=4{for author in 0..=2{let expected=scope==0||[0,0,1,2,3,4][scope as usize]==kind;let actual=search_source_allowed(scope,kind,author,1);assert_eq!(actual,u32::from(expected&&(kind!=2||author!=2)));}}}}
 #[test]fn author_only_affects_messages(){for kind in[0,1,3,4]{for actor in 0..=4{for author in 0..=2{assert_eq!(search_source_allowed(0,kind,author,actor),1);}}}for actor in 0..=4{assert_eq!(search_source_allowed(0,2,0,actor),1);assert_eq!(search_source_allowed(0,2,1,actor),u32::from(matches!(actor,1|3)));assert_eq!(search_source_allowed(0,2,2,actor),u32::from(matches!(actor,2|4)));}}
 #[test]fn unknown_codes_fail_closed(){for(scope,kind,author,actor)in[(6,0,0,0),(0,5,0,0),(0,0,3,0),(0,0,0,5),(u32::MAX,0,0,0)]{assert_eq!(search_source_allowed(scope,kind,author,actor),u32::MAX);}}
}

/// Outline view membership by own stored state. Not-done is not actionability.
/// filter0all/1not-done/2done; state0open/1done/2blocked/3dropped.
#[no_mangle]
pub extern "C" fn outline_status_allowed(filter:u32,state:u32)->u32{
 if filter>2||state>3{return u32::MAX;}
 u32::from(filter==0||if filter==2{state==1}else{state!=1})
}
#[cfg(test)]mod status_tests{use super::*;
 #[test]fn own_stored_status_only(){for state in 0..=3{assert_eq!(outline_status_allowed(0,state),1);assert_eq!(outline_status_allowed(1,state),u32::from(state!=1));assert_eq!(outline_status_allowed(2,state),u32::from(state==1));}}
 #[test]fn reject_unknown_status_and_filter(){for(filter,state)in[(3,0),(0,4),(u32::MAX,0),(0,u32::MAX)]{assert_eq!(outline_status_allowed(filter,state),u32::MAX);}}
}
