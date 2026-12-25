//! Validation-only selection policy. No I/O, clock, network or platform APIs.
//! ABI rows: priority, due epoch minutes + 1 (0=none), estimate minutes,
//! eligibility flags (0=actionable), manual order, reserved (must be zero).
//! A due task is urgent when its remaining window is no larger than its estimate.
//! This deliberately does not claim parity with the complete Swift scheduler.
mod search;
mod basic_dates;
mod manual_planning;
mod occurrence_context;
mod original_history;
mod estimate_duration;
mod assistance;
mod task_metadata;
pub const WIDTH: usize = 6;
pub const NONE: u32 = u32::MAX;
/// Exact u64 from the low/high u32 words every 64-bit ABI value is split into.
pub fn wide(lo:u32,hi:u32)->u64{u64::from(lo)|(u64::from(hi)<<32)}

fn urgent_due(due:u32,estimate:u32,now:u32)->bool {due!=0 && due<=now.saturating_add(estimate)}

mod numeric;
mod capabilities;
mod native_completion;
mod priority_navigation;
mod typed_links;
mod link_writer;
mod dependencies;
fn ranking_key(r:&[u32;WIDTH],now:u32,index:usize)->(bool,u32,u32,u32,usize){
    let urgent=urgent_due(r[1],r[2],now);
    (!urgent,if urgent{r[1]}else{0},r[0],r[4],index)
}

pub fn select(rows: &[[u32; WIDTH]], now: u32, available: u32) -> Option<usize> {
    rows.iter().enumerate()
        .filter(|(_, r)| r[3] == 0 && r[5] == 0 && r[0] >= 1 && r[0] <= 3
            && (available == 0 || r[2] <= available))
        .min_by_key(|(index,r)|ranking_key(r,now,*index)).map(|(index, _)| index)
}

/// Graph rows: priority, due minute+1, estimate, state (0=open,1=done,2=blocked),
/// parent index/NONE, hold epoch ms low/high, dependency offset/count, manual order.
/// Identity mapping and JSON/schema validation belong to the caller. All policy
/// exclusions below are shared by native and WASM clients. No recursive traversal.
pub const TASK_WIDTH: usize = 10;
pub const MAX_TIME: u64 = 253_402_300_799_999;
pub const DONE:u32=1;
pub const BLOCKED:u32=2;
pub const HELD:u32=4;
pub const HAS_CHILDREN:u32=8;
pub const DEPENDENCY:u32=16;
pub const AVAILABLE_TIME:u32=32;
pub const INVALID_PRIORITY:u32=64;
pub const INVALID_STATE:u32=128;
pub fn task_blockers(tasks: &[[u32; TASK_WIDTH]], dependencies: &[u32], now: u64, available: u32) -> Option<Vec<u32>> {
    if now > MAX_TIME { return None; }
    let mut parents = vec![false; tasks.len()];
    for t in tasks {
        if t[4] != NONE {
            let parent = parents.get_mut(t[4] as usize)?;
            *parent = true;
        }
    }
    let mut blockers = Vec::with_capacity(tasks.len());
    for (i, t) in tasks.iter().enumerate() {
        let hold = wide(t[5],t[6]);
        if hold > MAX_TIME || t[2] == 0 { return None; }
        let start = t[7] as usize;
        let end = start.checked_add(t[8] as usize)?;
        let deps = dependencies.get(start..end)?;
        // A missing dependency never counts as completed. State alone governs
        // dependency satisfaction, as in the current web policy (not scheduling).
        let unfinished = deps.iter().any(|d| tasks.get(*d as usize).map(|row| row[3]) != Some(1));
        let mut flags=match t[3] {0=>0,1=>DONE,2=>BLOCKED,_=>INVALID_STATE};
        if hold>now {flags|=HELD;}
        if parents[i] {flags|=HAS_CHILDREN;}
        if unfinished {flags|=DEPENDENCY;}
        if available!=0 && t[2]>available {flags|=AVAILABLE_TIME;}
        if t[0]<1 || t[0]>3 {flags|=INVALID_PRIORITY;}
        blockers.push(flags);
    }
    Some(blockers)
}

pub fn select_tasks(tasks:&[[u32;TASK_WIDTH]],dependencies:&[u32],now:u64,available:u32)->Option<usize> {
    let blockers=task_blockers(tasks,dependencies,now,available)?;
    let ranked:Vec<_>=tasks.iter().zip(blockers).map(|(t,flags)|[t[0],t[1],t[2],u32::from(flags!=0),t[9],0]).collect();
    let now_minutes=u32::try_from(now/60_000+1).ok()?;
    // Time eligibility is already in the shared blockers. Legacy select keeps
    // its independent six-word ABI and policy unchanged.
    select(&ranked,now_minutes,0)
}

#[no_mangle]
pub unsafe extern "C" fn pick_task(ptr: *const u32, count: u32, deps: *const u32, dep_count: u32,
                                  now_low: u32, now_high: u32, available: u32) -> u32 {
    if ptr.is_null() || count > 1_000_000 || dep_count > 6_000_000 || (dep_count > 0 && deps.is_null()) { return NONE; }
    let tasks = std::slice::from_raw_parts(ptr.cast::<[u32; TASK_WIDTH]>(), count as usize);
    let dependencies = if dep_count == 0 { &[] } else { std::slice::from_raw_parts(deps,dep_count as usize) };
    let now = wide(now_low,now_high);
    select_tasks(tasks,dependencies,now,available).map(|i| i as u32).unwrap_or(NONE)
}

#[no_mangle]
pub unsafe extern "C" fn explain_tasks(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,
                                       now_low:u32,now_high:u32,available:u32,out:*mut u32)->u32 {
    if ptr.is_null() || out.is_null() || count>1_000_000 || dep_count>6_000_000 || (dep_count>0 && deps.is_null()){return NONE;}
    let tasks=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);
    let dependencies=if dep_count==0 {&[]}else{std::slice::from_raw_parts(deps,dep_count as usize)};
    let now=wide(now_low,now_high);
    match task_blockers(tasks,dependencies,now,available){Some(flags)=>{std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());0},None=>NONE}
}

/// Deadline explanation shares the exact minute quantization/saturation used
/// by both graph selection and the legacy six-word ranking ABI. No clock I/O.
#[no_mangle]
pub extern "C" fn deadline_urgency(has_due:u32,due_low:u32,due_high:u32,estimate:u32,now_low:u32,now_high:u32)->u32 {
    let now=wide(now_low,now_high);
    if has_due>1 || estimate==0 || now>MAX_TIME{return NONE;}
    if has_due==0{return 0;}
    let due=wide(due_low,due_high);
    if due>MAX_TIME{return NONE;}
    let due_minutes=match u32::try_from(due/60_000+1){Ok(n)=>n,Err(_)=>return NONE};
    let now_minutes=match u32::try_from(now/60_000+1){Ok(n)=>n,Err(_)=>return NONE};
    u32::from(urgent_due(due_minutes,estimate,now_minutes))
}

pub const NONE_TIME: u64 = u64::MAX;
pub const MAX_EXACT_TIME: u64 = 9_007_199_254_740_991;
pub fn clamped_timer_end(start: u64, now: u64) -> Option<u64> {
    if start > MAX_TIME || now > MAX_TIME { return None; }
    Some(start.max(now))
}
fn interval_bounds(row:&[u32;4])->Option<(u64,u64)> {
    let start=wide(row[0],row[1]);
    let end=wide(row[2],row[3]);
    if start>MAX_TIME || end>MAX_TIME || end<start {None}else{Some((start,end))}
}
pub fn elapsed_intervals(rows: &[[u32;4]], active: Option<u64>, now: u64) -> Option<u64> {
    if now > MAX_TIME { return None; }
    let mut total = 0u64;
    for row in rows {
        let (start,end)=interval_bounds(row)?;
        total=total.checked_add(end-start)?;
        if total>MAX_EXACT_TIME { return None; }
    }
    if let Some(start)=active { total=total.checked_add(clamped_timer_end(start,now)?-start)?; }
    if total>MAX_EXACT_TIME {None} else {Some(total)}
}
/// Exact epoch ms split into low/high words; UINT64_MAX signals invalid input.
#[no_mangle]
pub extern "C" fn timer_end(start_low: u32,start_high: u32,now_low: u32,now_high: u32) -> u64 {
    clamped_timer_end(wide(start_low,start_high),wide(now_low,now_high)).unwrap_or(NONE_TIME)
}
#[no_mangle]
pub unsafe extern "C" fn elapsed_time(ptr: *const u32,count: u32,has_active: u32,start_low: u32,start_high: u32,now_low: u32,now_high: u32) -> u64 {
    if count>1_500_000 || (count>0 && ptr.is_null()) || has_active>1 { return NONE_TIME; }
    let rows=if count==0 {&[]} else {std::slice::from_raw_parts(ptr.cast::<[u32;4]>(),count as usize)};
    let active=if has_active==1 {Some(wide(start_low,start_high))} else {None};
    elapsed_intervals(rows,active,wide(now_low,now_high)).unwrap_or(NONE_TIME)
}

#[no_mangle]
pub extern "C" fn allocate(words: u32) -> *mut u32 {
    if words > 6_000_000 { return std::ptr::null_mut(); }
    let mut data = vec![0u32; words as usize].into_boxed_slice();
    let p = data.as_mut_ptr();
    std::mem::forget(data);
    p
}

/// Pointer/length must be the unmodified allocation returned by allocate.
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u32, words: u32) {
    if !ptr.is_null() {
        drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, words as usize)));
    }
}

#[no_mangle]
pub unsafe extern "C" fn pick_next(ptr: *const u32, count: u32, now: u32, available: u32) -> u32 {
    if ptr.is_null() || count > 1_000_000 { return NONE; }
    let rows = std::slice::from_raw_parts(ptr.cast::<[u32; WIDTH]>(), count as usize);
    select(rows, now, available).map(|i| i as u32).unwrap_or(NONE)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(priority: u32, due: u32, estimate: u32, flags: u32, order: u32) -> [u32; WIDTH] {
        [priority, due, estimate, flags, order, 0]
    }
    #[test] fn empty_has_no_task() { assert_eq!(select(&[], 100, 0), None); }
    #[test] fn explicit_priority_wins() { assert_eq!(select(&[row(3,0,10,0,0),row(1,0,10,0,1)],100,0),Some(1)); }
    #[test] fn urgent_deadline_wins() { assert_eq!(select(&[row(1,0,10,0,0),row(3,110,10,0,1)],100,0),Some(1)); }
    #[test] fn earliest_urgent_deadline_wins() { assert_eq!(select(&[row(1,109,10,0,0),row(3,105,10,0,1)],100,0),Some(1)); }
    #[test] fn future_deadline_does_not_trump_priority() { assert_eq!(select(&[row(1,0,10,0,0),row(3,500,10,0,1)],100,0),Some(0)); }
    #[test] fn blocked_done_and_waiting_are_excluded() { assert_eq!(select(&[row(1,0,10,1,0),row(1,0,10,2,1),row(1,0,10,4,2)],100,0),None); }
    #[test] fn available_time_filters() { assert_eq!(select(&[row(1,0,30,0,0),row(2,0,5,0,1)],100,10),Some(1)); }
    #[test] fn ties_keep_manual_order() { assert_eq!(select(&[row(1,0,10,0,9),row(1,0,10,0,2)],100,0),Some(1)); }
    #[test] fn overflow_is_saturating() { assert_eq!(select(&[row(1,u32::MAX,100,0,0)],u32::MAX-1,0),Some(0)); }
    #[test] fn invalid_rows_are_excluded() { assert_eq!(select(&[row(9,0,1,0,0)],100,0),None); }
}

#[cfg(test)]
mod eligibility_tests {
    use super::*;
    fn task(state: u32,parent: u32,hold: u64,start: u32,count: u32,order: u32) -> [u32;TASK_WIDTH] {
        [1,0,10,state,parent,hold as u32,(hold>>32) as u32,start,count,order]
    }
    #[test] fn open_leaf_and_exact_hold_boundary() {
        for now in [0,60_000,u32::MAX as u64,1u64<<32,MAX_TIME] {
            assert_eq!(select_tasks(&[task(0,NONE,now,0,0,0)],&[],now,0),Some(0));
            if now<MAX_TIME { assert_eq!(select_tasks(&[task(0,NONE,now+1,0,0,0)],&[],now,0),None); }
        }
    }
    #[test] fn states_parents_and_dependency_states() {
        for state in [1,2,3] { assert_eq!(select_tasks(&[task(state,NONE,0,0,0,0)],&[],100,0),None); }
        let mut rows=[task(0,NONE,0,0,0,0),task(1,0,0,0,0,1)];
        assert_eq!(select_tasks(&rows,&[],100,0),None); // even completed child makes a parent non-leaf
        rows[0]=task(0,NONE,0,0,1,0); rows[1][4]=NONE;
        assert_eq!(select_tasks(&rows,&[1],100,0),Some(0));
        for state in [0,2] { rows[1][3]=state;rows[1][5]=101;assert_eq!(select_tasks(&rows,&[1],100,0),None); }
        assert_eq!(select_tasks(&rows,&[NONE],100,0),None);
    }
    #[test] fn malformed_graph_metadata_fails_closed() {
        assert_eq!(select_tasks(&[task(0,1,0,0,0,0)],&[],0,0),None);
        assert_eq!(select_tasks(&[task(0,NONE,0,1,1,0)],&[],0,0),None);
        assert_eq!(select_tasks(&[task(0,NONE,MAX_TIME+1,0,0,0)],&[],0,0),None);
        assert_eq!(select_tasks(&[task(0,NONE,0,0,0,0)],&[],MAX_TIME+1,0),None);
    }
    #[test] fn maximum_timestamp_due_still_beats_no_due_priority() {
        assert_eq!(MAX_TIME/60_000+1,4_223_371_680);
        assert!(MAX_TIME/60_000+1 <= u32::MAX as u64);
        let mut rows=[task(0,NONE,0,0,0,0),task(0,NONE,0,0,0,1)];
        rows[1][0]=3;rows[1][1]=(MAX_TIME/60_000+1) as u32;
        assert_eq!(select_tasks(&rows,&[],MAX_TIME,0),Some(1));
    }
    #[test] fn deep_graph_is_iterative() {
        let rows: Vec<_> = (0..10_000).map(|i|task(0,if i==0 {NONE} else {i-1},0,0,0,i)).collect();
        assert_eq!(select_tasks(&rows,&[],0,0),Some(9_999));
    }
}

#[cfg(test)]
mod time_tests {
    use super::*;
    fn interval(start:u64,end:u64)->[u32;4] {[start as u32,(start>>32) as u32,end as u32,(end>>32) as u32]}
    #[test] fn stop_clamps_backward_clock_and_keeps_full_millisecond_range() {
        for start in [0,1000,u32::MAX as u64,(u32::MAX as u64)+1,MAX_TIME] {
            assert_eq!(clamped_timer_end(start,0),Some(start));
            assert_eq!(clamped_timer_end(start,MAX_TIME),Some(MAX_TIME));
        }
        assert_eq!(clamped_timer_end(MAX_TIME+1,0),None);
    }
    #[test] fn stopped_plus_active_sum_and_rollback() {
        let rows=[interval(1000,2000),interval(3u64<<32,(3u64<<32)+700)];
        assert_eq!(elapsed_intervals(&rows,Some(4000),6000),Some(3700));
        assert_eq!(elapsed_intervals(&rows,Some(4000),1000),Some(1700));
        assert_eq!(elapsed_intervals(&[],None,MAX_TIME),Some(0));
    }
    #[test] fn invalid_ranges_and_timestamps_fail_closed() {
        assert_eq!(elapsed_intervals(&[interval(2,1)],None,0),None);
        assert_eq!(elapsed_intervals(&[interval(0,MAX_TIME+1)],None,0),None);
        assert_eq!(elapsed_intervals(&[],Some(MAX_TIME+1),0),None);
        assert_eq!(elapsed_intervals(&[],None,MAX_TIME+1),None);
    }
    #[test] fn exact_integer_ceiling_never_wraps() {
        let mut rows=vec![interval(0,MAX_TIME);35];
        let rest=MAX_EXACT_TIME-35*MAX_TIME;rows.push(interval(0,rest));
        assert_eq!(elapsed_intervals(&rows,None,0),Some(MAX_EXACT_TIME));
        rows[35]=interval(0,rest+1);assert_eq!(elapsed_intervals(&rows,None,0),None);
    }
}

// Shared forest validation over parent index/NONE. All walks are iterative.
fn forest(n:usize,parent:&dyn Fn(usize)->u32)->Option<Vec<Vec<usize>>> {
    let mut children=vec![Vec::new();n];
    for i in 0..n {let p=parent(i);if p!=NONE {children.get_mut(p as usize)?.push(i);}}
    // Validate the entire forest in linear time without recursive stack growth.
    let mut colors=vec![0u8;n];let mut path=Vec::new();
    for i in 0..n {
        let mut cursor=i as u32;
        while cursor!=NONE && colors[cursor as usize]==0 {
            colors[cursor as usize]=1;path.push(cursor as usize);cursor=parent(cursor as usize);
        }
        if cursor!=NONE && colors[cursor as usize]==1 {return None;}
        for node in path.drain(..) {colors[node]=2;}
    }
    Some(children)
}
// Completion/move rows: parent, state0..2.
fn forest_children(rows:&[[u32;2]])->Option<Vec<Vec<usize>>> {
    if rows.iter().any(|r|r[1]>2) {return None;}
    forest(rows.len(),&|i|rows[i][0])
}
// Roots first, every parent before its children.
fn preorder(n:usize,parent:&dyn Fn(usize)->u32,children:&[Vec<usize>])->Vec<usize> {
    let mut order=Vec::with_capacity(n);let mut stack:Vec<_>=(0..n).filter(|&i|parent(i)==NONE).collect();
    while let Some(i)=stack.pop() {order.push(i);stack.extend(children[i].iter().copied());}
    order
}

/// Completion input: parent index/NONE and state (0=open,1=done,2=blocked).
/// Mode 0 completes only target, 1 completes its subtree, 2 reopens only a
/// completed target. Output mask follows input order. No I/O or mutation here.
pub fn completion_mask(rows: &[[u32;2]], target: u32, mode: u32) -> Option<Vec<u32>> {
    if target as usize>=rows.len() || mode>2 {return None;}
    let children=forest_children(rows)?;
    let mut mask=vec![0;rows.len()];let mut pending=vec![target as usize];
    while let Some(i)=pending.pop() {
        mask[i]=u32::from(if mode==2 {rows[i][1]==1} else {rows[i][1]!=1});
        if mode==1 {pending.extend(children[i].iter().copied());}
    }
    Some(mask)
}
#[no_mangle]
pub unsafe extern "C" fn plan_completion(ptr:*const u32,count:u32,target:u32,mode:u32,out:*mut u32)->u32 {
    if ptr.is_null() || out.is_null() || count>1_000_000 {return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;2]>(),count as usize);
    match completion_mask(rows,target,mode) {
        Some(mask)=>{let changed=mask.iter().sum();std::ptr::copy_nonoverlapping(mask.as_ptr(),out,mask.len());changed},
        None=>NONE,
    }
}
#[cfg(test)]
mod completion_tests {
    use super::*;
    #[test] fn task_subtree_reopen_and_boundaries() {
        let rows=[[NONE,0],[0,1],[1,2],[NONE,0]];
        assert_eq!(completion_mask(&rows,0,0),Some(vec![1,0,0,0]));
        assert_eq!(completion_mask(&rows,0,1),Some(vec![1,0,1,0]));
        assert_eq!(completion_mask(&rows,1,1),Some(vec![0,0,1,0]));
        assert_eq!(completion_mask(&rows,1,2),Some(vec![0,1,0,0]));
        assert_eq!(completion_mask(&rows,0,2),Some(vec![0,0,0,0]));
    }
    #[test] fn invalid_forests_and_modes_fail_closed() {
        for rows in [vec![[0,0]],vec![[1,0],[0,0]],vec![[NONE,0],[2,0]],vec![[NONE,3]]] {
            assert_eq!(completion_mask(&rows,0,0),None);
        }
        assert_eq!(completion_mask(&[[NONE,0]],0,3),None);
        assert_eq!(completion_mask(&[[NONE,0]],1,0),None);
    }
    #[test] fn completion_deep_tree_is_iterative() {
        let rows:Vec<_>=(0..10_000).map(|i|[if i==0 {NONE}else{i-1},0]).collect();
        assert_eq!(completion_mask(&rows,0,1).unwrap().iter().sum::<u32>(),10_000);
    }
}

/// Allowed parent mask excludes the target and every descendant, including
/// completed/blocked tasks. Root placement is always allowed for a valid forest.
pub fn parent_mask(rows:&[[u32;2]],target:u32)->Option<Vec<u32>> {
    if target as usize>=rows.len(){return None;}
    Some(parent_choices(&forest_children(rows)?,target as usize))
}
fn parent_choices(children:&[Vec<usize>],target:usize)->Vec<u32> {
    let mut mask=vec![1;children.len()];let mut pending=vec![target];
    while let Some(i)=pending.pop(){mask[i]=0;pending.extend(children[i].iter().copied());}
    mask
}
#[no_mangle]
pub unsafe extern "C" fn plan_parents(ptr:*const u32,count:u32,target:u32,out:*mut u32)->u32 {
    if ptr.is_null() || out.is_null() || count>1_000_000{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;2]>(),count as usize);
    match parent_mask(rows,target){
        Some(mask)=>{let allowed=mask.iter().sum();std::ptr::copy_nonoverlapping(mask.as_ptr(),out,mask.len());allowed},
        None=>NONE,
    }
}
#[cfg(test)]
mod parent_tests {
    use super::*;
    #[test] fn self_descendants_excluded_other_roots_and_current_parent_allowed(){
        let rows=[[NONE,0],[0,1],[1,2],[NONE,0]];
        assert_eq!(parent_mask(&rows,0),Some(vec![0,0,0,1]));
        assert_eq!(parent_mask(&rows,1),Some(vec![1,0,0,1]));
        assert_eq!(parent_mask(&rows,2),Some(vec![1,1,0,1]));
    }
    #[test] fn invalid_forests_rejected_without_repair(){
        for rows in [vec![[0,0]],vec![[1,0],[0,0]],vec![[NONE,0],[2,0]],vec![[NONE,3]]]{assert_eq!(parent_mask(&rows,0),None);}
        assert_eq!(parent_mask(&[[NONE,0]],1),None);
    }
    #[test] fn deep_move_tree_is_iterative(){
        let rows:Vec<_>=(0..10_000).map(|i|[if i==0{NONE}else{i-1},0]).collect();
        assert_eq!(parent_mask(&rows,0).unwrap().iter().sum::<u32>(),0);
        assert_eq!(parent_mask(&rows,9999).unwrap().iter().sum::<u32>(),9999);
    }
}

#[cfg(test)]
mod readiness_tests {
    use super::*;
    fn task(state:u32,parent:u32,hold:u64,start:u32,count:u32)->[u32;TASK_WIDTH]{[1,0,15,state,parent,hold as u32,(hold>>32)as u32,start,count,0]}
    #[test] fn reason_combinations_and_time_boundary(){
        let rows=[task(2,NONE,1001,0,1),task(1,0,0,0,0)];
        assert_eq!(task_blockers(&rows,&[0],1000,5),Some(vec![BLOCKED|HELD|HAS_CHILDREN|DEPENDENCY|AVAILABLE_TIME,DONE|AVAILABLE_TIME]));
        assert_eq!(task_blockers(&[task(0,NONE,1000,0,0)],&[],1000,15),Some(vec![0]));
        assert_eq!(task_blockers(&[task(0,NONE,1001,0,0)],&[],1000,0),Some(vec![HELD]));
    }
    #[test] fn dependency_completion_only_and_completed_children_still_exclude_parent(){
        let rows=[task(0,NONE,0,0,1),task(1,0,MAX_TIME,0,0)];
        assert_eq!(task_blockers(&rows,&[1],1000,0),Some(vec![HAS_CHILDREN,DONE|HELD]));
        assert_eq!(task_blockers(&rows,&[NONE],1000,0).unwrap()[0],HAS_CHILDREN|DEPENDENCY);
    }
    #[test] fn invalid_metadata_and_nonactionable_raw_rows(){
        assert_eq!(task_blockers(&[task(0,1,0,0,0)],&[],0,0),None);
        assert_eq!(task_blockers(&[task(0,NONE,MAX_TIME+1,0,0)],&[],0,0),None);
        let mut row=task(9,NONE,0,0,0);row[0]=9;
        assert_eq!(task_blockers(&[row],&[],0,0),Some(vec![INVALID_PRIORITY|INVALID_STATE]));
    }
}

#[cfg(test)]
mod urgency_tests {
    use super::*;
    fn urgent(due:u64,estimate:u32,now:u64)->u32 {deadline_urgency(1,due as u32,(due>>32)as u32,estimate,now as u32,(now>>32)as u32)}
    #[test] fn minute_boundary_counterexample_and_equality(){
        assert_eq!(urgent(119999,1,59000),1);
        assert_eq!(urgent(120000,1,59000),0);
        assert_eq!(urgent(120000,1,60000),1);
        assert_eq!(urgent(0,1,0),1);
        assert_eq!(deadline_urgency(0,0,0,1,0,0),0);
    }
    #[test] fn saturation_maximum_and_invalid_inputs(){
        assert_eq!(urgent(MAX_TIME,u32::MAX,MAX_TIME),1);
        assert_eq!(urgent(MAX_TIME,1,0),0);
        assert_eq!(urgent(MAX_TIME+1,1,0),NONE);
        assert_eq!(urgent(0,0,0),NONE);
        assert_eq!(urgent(0,1,MAX_TIME+1),NONE);
        assert_eq!(deadline_urgency(2,0,0,1,0,0),NONE);
    }
}

/// Manual addition policy: positive past interval; existing zero-length entries
/// remain valid. Half-open overlaps are disclosed, never merged or removed.
pub fn manual_time_plan(rows:&[[u32;4]],active:Option<u64>,start:u64,end:u64,now:u64)->Option<(u64,u32,bool)> {
    if now>MAX_TIME || start>=end || end>now {return None;}
    let duration=end.checked_sub(start)?;
    let overlap=|a:u64,b:u64| a<b && a<end && start<b;
    let mut count=0u32;
    for row in rows {let (a,b)=interval_bounds(row)?;if overlap(a,b){count=count.checked_add(1)?;}}
    let running=if let Some(a)=active {overlap(a,clamped_timer_end(a,now)?)}else{false};
    Some((duration,count,running))
}
#[no_mangle]
pub unsafe extern "C" fn manual_time(ptr:*const u32,count:u32,has_active:u32,active_low:u32,active_high:u32,
                                     start_low:u32,start_high:u32,end_low:u32,end_high:u32,now_low:u32,now_high:u32,out:*mut u32)->u64 {
    if count>1_500_000 || (count>0&&ptr.is_null()) || out.is_null() || has_active>1{return NONE_TIME;}
    let rows=if count==0 {&[]}else{std::slice::from_raw_parts(ptr.cast::<[u32;4]>(),count as usize)};
    let active=if has_active==1 {Some(wide(active_low,active_high))}else{None};
    match manual_time_plan(rows,active,wide(start_low,start_high),wide(end_low,end_high),wide(now_low,now_high)){
        Some((duration,overlaps,running))=>{*out=overlaps;*out.add(1)=u32::from(running);duration},None=>NONE_TIME,
    }
}
#[cfg(test)]
mod manual_time_tests {
    use super::*;
    fn row(a:u64,b:u64)->[u32;4]{[a as u32,(a>>32)as u32,b as u32,(b>>32)as u32]}
    #[test] fn positive_past_and_half_open_overlap(){
        let rows=[row(0,100),row(100,200),row(200,200),row(300,400)];
        assert_eq!(manual_time_plan(&rows,Some(250),100,300,500),Some((200,1,true)));
        assert_eq!(manual_time_plan(&rows,Some(300),200,300,500),Some((100,0,false)));
        assert_eq!(manual_time_plan(&[],Some(600),100,200,500),Some((100,0,false)));
    }
    #[test] fn invalid_manual_ranges_and_legacy_rows_fail_without_repair(){
        for (a,b,n) in [(1,1,2),(2,1,3),(0,4,3),(0,MAX_TIME+1,MAX_TIME+1)]{assert_eq!(manual_time_plan(&[],None,a,b,n),None);}
        assert_eq!(manual_time_plan(&[row(2,1)],None,0,1,2),None);
        assert_eq!(manual_time_plan(&[],Some(MAX_TIME+1),0,1,2),None);
    }
    #[test] fn exact_maximum_interval_and_many_overlaps(){
        assert_eq!(manual_time_plan(&[],None,0,MAX_TIME,MAX_TIME),Some((MAX_TIME,0,false)));
        let rows=vec![row(0,MAX_TIME);100];
        assert_eq!(manual_time_plan(&rows,None,0,MAX_TIME,MAX_TIME),Some((MAX_TIME,100,false)));
    }
}

// Personal conversation ABI v1. Identities are validated/mapped by adapters.
// Message row: task, sender, recipient, current revision token, reply index/NONE,
// replied revision token/NONE, archived-current boolean, withdrawn boolean.
pub const PERSONAL_WIDTH:usize=8;
pub fn personal_messages(rows:&[[u32;PERSONAL_WIDTH]],tasks:usize)->Option<Vec<u32>> {
    let mut answered=vec![false;rows.len()];
    for (i,r) in rows.iter().enumerate(){
        if r[0] as usize>=tasks||r[1]>1||r[2]>1||r[1]==r[2]||r[3]==NONE||r[6]>1||r[7]>1{return None;}
        if r[4]!=NONE {
            if r[4] as usize>=i{return None;}
            let target=&rows[r[4] as usize];
            if target[0]!=r[0]||target[1]!=r[2]||target[2]!=r[1]||r[5]==NONE{return None;}
            if r[1]==0&&r[7]==0&&r[5]==target[3]{answered[r[4] as usize]=true;}
        } else if r[5]!=NONE{return None;}
    }
    Some(rows.iter().enumerate().map(|(i,r)|{
        let mut flags=0;
        if r[2]==0 {flags|=2;}
        if answered[i]{flags|=4;}
        if r[6]!=0{flags|=8;}
        if r[7]!=0{flags|=16;}
        if r[2]==0&&!answered[i]&&r[6]==0&&r[7]==0{flags|=1;}
        flags
    }).collect())
}
// Per-task metadata: assignment (NONE/unassigned,0/human,1/fixture), changed draft.
// Result task mode:0ordinary,1reply,2draft,3waiting,4assigned elsewhere.
pub fn personal_modes(rows:&[[u32;PERSONAL_WIDTH]],meta:&[[u32;2]])->Option<Vec<u32>>{
    let flags=personal_messages(rows,meta.len())?;
    let mut has=vec![false;meta.len()];let mut incoming=has.clone();
    for (r,f) in rows.iter().zip(flags){has[r[0] as usize]=true;if f&1!=0{incoming[r[0] as usize]=true;}}
    meta.iter().enumerate().map(|(i,m)|{
        if (m[0]!=NONE&&m[0]>1)||m[1]>1{return None;}
        Some(if m[1]!=0{2}else if incoming[i]{1}else if has[i]{3}else if m[0]==1{4}else{0})
    }).collect()
}
#[no_mangle]
pub unsafe extern "C" fn personal_visibility(messages:*const u32,count:u32,tasks:u32,out:*mut u32)->u32{
    if count>1_000_000||tasks>1_000_000||(count>0&&(messages.is_null()||out.is_null())){return NONE;}
    if count==0{return 0;}
    let rows=std::slice::from_raw_parts(messages.cast::<[u32;PERSONAL_WIDTH]>(),count as usize);
    match personal_messages(rows,tasks as usize){Some(flags)=>{std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());0},None=>NONE}
}
#[no_mangle]
pub unsafe extern "C" fn pick_personal_task(tasks:*const u32,count:u32,deps:*const u32,dep_count:u32,
    messages:*const u32,message_count:u32,metadata:*const u32,now_low:u32,now_high:u32,available:u32,out_modes:*mut u32)->u32{
    if count==0||count>1_000_000||dep_count>6_000_000||message_count>750_000||tasks.is_null()||metadata.is_null()||out_modes.is_null()||(dep_count>0&&deps.is_null())||(message_count>0&&messages.is_null()){return NONE;}
    let tasks=std::slice::from_raw_parts(tasks.cast::<[u32;TASK_WIDTH]>(),count as usize);
    let deps=if dep_count==0{&[]}else{std::slice::from_raw_parts(deps,dep_count as usize)};
    let rows=if message_count==0{&[]}else{std::slice::from_raw_parts(messages.cast::<[u32;PERSONAL_WIDTH]>(),message_count as usize)};
    let metadata=std::slice::from_raw_parts(metadata.cast::<[u32;2]>(),count as usize);
    let now=wide(now_low,now_high);
    let blockers=match task_blockers(tasks,deps,now,available){Some(b)=>b,None=>return NONE};
    let modes=match personal_modes(rows,metadata){Some(m)=>m,None=>return NONE};
    std::ptr::copy_nonoverlapping(modes.as_ptr(),out_modes,modes.len());
    pick_eligible(tasks,&modes,&blockers,now)
}
// Reply and draft modes stay actionable past hold, hierarchy and dependency
// blockers; waiting and assigned-elsewhere modes never are.
const PERSONAL_BLOCKERS:u32=DONE|ABANDONED|AVAILABLE_TIME|INVALID_PRIORITY|INVALID_STATE;
fn personal_eligible(mode:u32,flags:u32)->bool{match mode{0=>flags==0,1|2=>flags&PERSONAL_BLOCKERS==0,_=>false}}
/// Shared graph ranking over validated rows, personal modes and blocker flags.
/// The caller has checked now<=MAX_TIME, so the minute fits in u32.
fn pick_eligible(rows:&[[u32;TASK_WIDTH]],modes:&[u32],flags:&[u32],now:u64)->u32{
    rows.iter().enumerate().filter(|(i,_)|personal_eligible(modes[*i],flags[*i]))
        .min_by_key(|(i,r)|ranking_key(&[r[0],r[1],r[2],0,r[9],0],(now/60_000+1) as u32,*i)).map(|(i,_)|i as u32).unwrap_or(NONE)
}
#[no_mangle]
pub extern "C" fn personal_ack_allowed(actor:u32,recipient:u32,kind:u32,receipt_matches:u32,current:u32,withdrawn:u32)->u32{
    u32::from(actor<=1&&actor==recipient&&current==1&&withdrawn==0&&match kind{0=>actor==0,1=>actor==1,2=>actor==1&&receipt_matches==1,_=>false})
}
#[cfg(test)]
mod personal_tests {
    use super::*;
    #[test] fn personal_modes_share_one_eligibility_rule() {
        assert!(personal_eligible(0,0));assert!(!personal_eligible(0,HELD));
        assert!(personal_eligible(1,BLOCKED|HELD|HAS_CHILDREN|DEPENDENCY));assert!(personal_eligible(2,BLOCKED|capabilities::NOT_COMPLETABLE));
        for flag in [DONE,ABANDONED,AVAILABLE_TIME,INVALID_PRIORITY,INVALID_STATE] {assert!(!personal_eligible(1,flag));assert!(!personal_eligible(2,flag));}
        assert!(!personal_eligible(3,0));assert!(!personal_eligible(4,0));
    }
    #[test]fn exact_revision_reply_archive_withdrawal(){
        let question=[0,1,0,10,NONE,NONE,0,0];let reply=[0,0,1,11,0,10,0,0];
        assert_eq!(personal_messages(&[question],1),Some(vec![3]));
        assert_eq!(personal_messages(&[question,reply],1),Some(vec![6,0]));
        let mut revised=question;revised[3]=12;assert_eq!(personal_messages(&[revised,reply],1).unwrap()[0],3);
        revised[6]=1;assert_eq!(personal_messages(&[revised,reply],1).unwrap()[0],10);
        let mut withdrawn=reply;withdrawn[7]=1;assert_eq!(personal_messages(&[question,withdrawn],1).unwrap()[0],3);
    }
    #[test]fn personal_decision_precedence(){
        let question=[0,1,0,10,NONE,NONE,0,0];
        assert_eq!(personal_modes(&[question],&[[1,0],[1,0],[NONE,1],[NONE,0]]),Some(vec![1,4,2,0]));
        let archived=[0,1,0,10,NONE,NONE,1,0];assert_eq!(personal_modes(&[archived],&[[0,0]]),Some(vec![3]));
    }
    #[test]fn acknowledgment_roles_and_incorporation(){
        assert_eq!(personal_ack_allowed(0,0,0,0,1,0),1);assert_eq!(personal_ack_allowed(1,1,1,0,1,0),1);
        assert_eq!(personal_ack_allowed(1,1,2,0,1,0),0);assert_eq!(personal_ack_allowed(1,1,2,1,1,0),1);
        assert_eq!(personal_ack_allowed(1,0,0,1,1,0),0);assert_eq!(personal_ack_allowed(0,0,0,0,0,0),0);
    }
}

#[no_mangle]
pub extern "C" fn personal_effect_allowed(actor:u32,effect:u32,is_author:u32,fixture_enabled:u32)->u32{
    if actor>1||effect>6||is_author>1||fixture_enabled>1{return 0;}
    u32::from(match effect{
        0|1=>is_author==1&&(actor==0||fixture_enabled==1),
        2=>actor==0&&is_author==1,
        3|4=>actor==0,
        5|6=>actor==1&&fixture_enabled==1,
        _=>false
    })
}
#[cfg(test)]
mod personal_effect_tests{
    use super::*;
    #[test]fn owner_and_fixture_effect_boundaries(){
        for effect in 0..=6{assert_eq!(personal_effect_allowed(2,effect,1,1),0);}
        assert_eq!(personal_effect_allowed(0,0,1,0),1);
        assert_eq!(personal_effect_allowed(0,1,0,1),0);
        assert_eq!(personal_effect_allowed(1,1,1,0),0);
        assert_eq!(personal_effect_allowed(1,1,1,1),1);
        assert_eq!(personal_effect_allowed(1,2,1,1),0);
        assert_eq!(personal_effect_allowed(0,4,0,0),1);
        assert_eq!(personal_effect_allowed(1,5,1,0),0);
        assert_eq!(personal_effect_allowed(1,6,1,1),1);
    }
}

// Additive lifecycle ABI: legacy state3 remains invalid in older exports.
// Lifecycle state3=dropped; it resolves predecessor edges, excludes own work,
// and never changes a descendant's state. Normalization is internal only.
pub const ABANDONED:u32=256;
fn lifecycle_tasks(rows:&[[u32;TASK_WIDTH]])->Vec<[u32;TASK_WIDTH]>{rows.iter().map(|r|{let mut t=*r;if t[3]==3{t[3]=1;}t}).collect()}
#[no_mangle]
pub unsafe extern "C" fn pick_lifecycle_task(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,lo:u32,hi:u32,available:u32)->u32{
    if ptr.is_null()||count>1_000_000{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);let normalized=lifecycle_tasks(rows);
    pick_task(normalized.as_ptr().cast(),count,deps,dep_count,lo,hi,available)
}
#[no_mangle]
pub unsafe extern "C" fn explain_lifecycle_tasks(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,lo:u32,hi:u32,available:u32,out:*mut u32)->u32{
    if ptr.is_null()||out.is_null()||count>1_000_000||dep_count>6_000_000||(dep_count>0&&deps.is_null()){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);let normalized=lifecycle_tasks(rows);
    let dependencies=if dep_count==0{&[]}else{std::slice::from_raw_parts(deps,dep_count as usize)};
    match task_blockers(&normalized,dependencies,wide(lo,hi),available){Some(mut flags)=>{
        for(i,r)in rows.iter().enumerate(){if r[3]==3{flags[i]=(flags[i]&!DONE)|ABANDONED;}}
        std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());0
    },None=>NONE}
}
#[no_mangle]
pub unsafe extern "C" fn pick_personal_lifecycle_task(ptr:*const u32,count:u32,deps:*const u32,dep_count:u32,messages:*const u32,message_count:u32,metadata:*const u32,lo:u32,hi:u32,available:u32,modes:*mut u32)->u32{
    if ptr.is_null()||count>1_000_000{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;TASK_WIDTH]>(),count as usize);let normalized=lifecycle_tasks(rows);
    pick_personal_task(normalized.as_ptr().cast(),count,deps,dep_count,messages,message_count,metadata,lo,hi,available,modes)
}
// Lifecycle forest rows parent,state. mode0complete an open/blocked task,1complete open/blocked
// subtree rows (dropped stay dropped),2reopen done/dropped,3abandon task,4parent
// choices. Legacy exports unchanged.
#[no_mangle]
pub unsafe extern "C" fn plan_lifecycle(ptr:*const u32,count:u32,target:u32,mode:u32,out:*mut u32)->u32{
    if ptr.is_null()||out.is_null()||count>1_000_000||target>=count||mode>4{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;2]>(),count as usize);
    if rows.iter().any(|r|r[1]>3){return NONE;}
    let children=match forest(rows.len(),&|i|rows[i][0]){Some(c)=>c,None=>return NONE};
    let mut mask=vec![0;count as usize];
    match mode{
        0=>{mask[target as usize]=u32::from(matches!(rows[target as usize][1],0|2));},
        1=>{let mut pending=vec![target as usize];while let Some(i)=pending.pop(){mask[i]=u32::from(matches!(rows[i][1],0|2));pending.extend(children[i].iter().copied());}},
        2=>{mask[target as usize]=u32::from(matches!(rows[target as usize][1],1|3));},
        3=>{mask[target as usize]=u32::from(rows[target as usize][1]!=3);},
        4=>{mask=parent_choices(&children,target as usize);},
        _=>return NONE
    }
    let result=mask.iter().sum();std::ptr::copy_nonoverlapping(mask.as_ptr(),out,mask.len());result
}
pub fn lifecycle_flags(rows:&[[u32;4]],active:u32)->Option<Vec<u32>>{
    if active!=NONE&&active as usize>=rows.len(){return None;}
    if rows.iter().any(|r|r[1]>3||r[2]>1||r[3]>7){return None;}
    let children=forest(rows.len(),&|i|rows[i][0])?;let order=preorder(rows.len(),&|i|rows[i][0],&children);
    let mut flags=vec![0;rows.len()];
    for &i in order.iter().rev(){
        let closed=matches!(rows[i][1],1|3);let descendants_closed=children[i].iter().all(|&c|flags[c]&2!=0);
        let timer=active as usize==i||children[i].iter().any(|&c|flags[c]&64!=0);
        let pending=rows[i][3]&1!=0||children[i].iter().any(|&c|flags[c]&128!=0);
        flags[i]=u32::from(closed)|if closed&&descendants_closed{2}else{32};
        if !children[i].is_empty(){flags[i]|=4;}
        if rows[i][3]&4==0&&!closed&&((!children[i].is_empty()&&descendants_closed)||(children[i].is_empty()&&rows[i][3]&2!=0)){flags[i]|=8;}
        if timer{flags[i]|=64;}if pending{flags[i]|=128;}
        if rows[i][2]==1&&flags[i]&2!=0&&!timer&&!pending{flags[i]|=256;}
    }
    for &i in &order{if rows[i][0]!=NONE{let p=rows[i][0]as usize;if flags[p]&(16|256)!=0{flags[i]|=16;}}}
    Some(flags)
}
#[no_mangle]
pub unsafe extern "C" fn explain_lifecycle(ptr:*const u32,count:u32,active:u32,out:*mut u32)->u32{
    if ptr.is_null()||out.is_null()||count>1_000_000{return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;4]>(),count as usize);
    match lifecycle_flags(rows,active){Some(flags)=>{std::ptr::copy_nonoverlapping(flags.as_ptr(),out,flags.len());0},None=>NONE}
}
#[cfg(test)]
mod lifecycle_tests{
    use super::*;
    #[test]fn archive_inheritance_and_obligation_reveal(){
        let mut rows=[[NONE,1,1,0],[0,3,0,0],[1,1,0,0]];
        let f=lifecycle_flags(&rows,NONE).unwrap();assert_eq!(f[0],1|2|4|256);assert_ne!(f[2]&16,0);
        rows[2][1]=0;let f=lifecycle_flags(&rows,NONE).unwrap();assert_eq!(f[0]&256,0);assert_eq!(f[2]&16,0);
        rows[2][1]=1;rows[2][3]=1;assert_eq!(lifecycle_flags(&rows,NONE).unwrap()[0]&256,0);
        rows[2][3]=0;assert_eq!(lifecycle_flags(&rows,2).unwrap()[0]&256,0);
    }
    #[test]fn parent_guidance_is_derived_never_automatic(){
        let rows=[[NONE,0,0,0],[0,1,0,0],[0,3,0,0]];assert_ne!(lifecycle_flags(&rows,NONE).unwrap()[0]&8,0);
        let mut rows=rows;rows[2][1]=2;assert_eq!(lifecycle_flags(&rows,NONE).unwrap()[0]&8,0);
        assert_eq!(lifecycle_flags(&[[NONE,0,0,0]],NONE),Some(vec![32]));
    }
    #[test]fn dropped_rows_share_the_parent_choices_of_closed_rows(){
        let rows=[[NONE,3],[0,0],[1,3],[NONE,1]];let mut out=[77;4];
        assert_eq!(unsafe{plan_lifecycle(rows.as_ptr().cast(),4,1,4,out.as_mut_ptr())},2);assert_eq!(out,[1,0,0,1]);
        assert_eq!(parent_mask(&[[NONE,1],[0,0],[1,1],[NONE,1]],1),Some(out.to_vec()));
        let cycle=[[1,3],[0,0]];assert_eq!(unsafe{plan_lifecycle(cycle.as_ptr().cast(),2,0,4,out.as_mut_ptr())},NONE);assert_eq!(out,[1,0,0,1]);
    }
    #[test]fn invalid_and_deep_lifecycle_forests(){
        for rows in [vec![[0,1,0,0]],vec![[1,1,0,0],[0,1,0,0]],vec![[NONE,4,0,0]],vec![[NONE,1,2,0]]]{assert!(lifecycle_flags(&rows,NONE).is_none());}
        let rows:Vec<_>=(0..10000).map(|i|[if i==0{NONE}else{i-1},1,u32::from(i==0),0]).collect();assert_ne!(lifecycle_flags(&rows,NONE).unwrap()[9999]&16,0);
    }
}

#[no_mangle]
pub extern "C" fn timer_correction_allowed(start_lo:u32,start_hi:u32,end_lo:u32,end_hi:u32,has_limit:u32,limit_lo:u32,limit_hi:u32)->u32{
    let start=wide(start_lo,start_hi);
    let end=wide(end_lo,end_hi);
    let limit=wide(limit_lo,limit_hi);
    u32::from(has_limit<=1&&start<=MAX_TIME&&end<=MAX_TIME&&end>=start&&(has_limit==0||limit<=MAX_TIME&&end<=limit))
}
#[cfg(test)]mod correction_tests{
    use super::*;
    #[test]fn explicit_interval_and_handoff_boundaries(){assert_eq!(timer_correction_allowed(100,0,100,0,0,0,0),1);assert_eq!(timer_correction_allowed(100,0,99,0,0,0,0),0);assert_eq!(timer_correction_allowed(100,0,200,0,1,200,0),1);assert_eq!(timer_correction_allowed(100,0,201,0,1,200,0),0);assert_eq!(timer_correction_allowed(100,0,200,0,2,200,0),0);}
}
