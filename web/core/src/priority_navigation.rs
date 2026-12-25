use super::*;

/// Each row's children, after validating the seven native words.
fn outline<const W:usize>(rows:&[[u32;W]])->Option<Vec<Vec<usize>>> {
    if rows.iter().any(|r|r[0]>numeric::NO_PRIORITY||r[1]>3||r[3..7].iter().any(|v|*v>1)||r[4]>r[3]){return None;}
    forest(rows.len(),&|i|rows[i][2])
}
fn candidates<const W:usize>(rows:&[[u32;W]],children:&[Vec<usize>],inherit:bool,offer:impl Fn(usize,bool)->bool)->Vec<(usize,usize,u32)> {
    let mut stack:Vec<usize>=(0..rows.len()).rev().filter(|i|rows[*i][2]==NONE).collect();
    let mut effective=vec![numeric::NO_PRIORITY;rows.len()];
    let mut found=Vec::new();let mut preorder=0;
    while let Some(i)=stack.pop(){
        let (own,parent)=(rows[i][0],if rows[i][2]==NONE{numeric::NO_PRIORITY}else{effective[rows[i][2] as usize]});
        effective[i]=if !inherit||parent==numeric::NO_PRIORITY{own}else if own==numeric::NO_PRIORITY{parent}else{own.max(parent)};
        if offer(i,children[i].is_empty()){found.push((i,preorder,effective[i]));}
        preorder+=1;stack.extend(children[i].iter().rev().copied());
    }
    found
}

/// Native PriorityNavigation.forPerson, independent of readiness scheduling.
/// Rows: numeric priority (1_000_000=absent), state, parent index/NONE,
/// any conversation, visible agent message, assigned agent, changed draft.
/// Sibling input order is the adapter's retained manual outline order.
/// Returns candidate count, or NONE without touching output on invalid input.
#[no_mangle]
pub unsafe extern "C" fn native_priority_order(ptr:*const u32,count:u32,out:*mut u32)->u32 {
    if count==0{return 0;}
    if count>1_000_000||ptr.is_null()||out.is_null(){return NONE;}
    let rows=std::slice::from_raw_parts(ptr.cast::<[u32;7]>(),count as usize);
    let Some(children)=outline(rows) else {return NONE};
    // Personal obligations: changed draft, visible agent message, or an unassigned
    // leaf with no conversation. Only done tasks are left out.
    let found=candidates(rows,&children,true,|i,leaf|{let r=&rows[i];r[1]!=1&&(r[6]==1||r[4]==1||(r[3]==0&&r[5]==0&&leaf))});
    let mut ranked:Vec<_>=found.into_iter().map(|(i,preorder,_)|(rows[i][0],preorder,i as u32)).collect();
    ranked.sort_unstable_by_key(|r|(r.0,r.1));
    for (i,candidate) in ranked.iter().enumerate(){out.add(i).write(candidate.2);}
    ranked.len() as u32
}

pub const NEXT_PRIORITY:u32=0;
pub const NEXT_OVERDUE:u32=1;
pub const NEXT_WITHIN_ESTIMATE:u32=2;
pub const NEXT_DUE_TODAY:u32=3;
/// Overdue, and offered although its estimate is longer than the time available.
pub const NEXT_OVERDUE_LONGER:u32=4;
/// A quick win: its known estimate is below the quick-win minutes.
pub const NEXT_QUICK:u32=5;
/// Urgent by a deadline derived from a task that needs this one first (word 13).
pub const NEXT_NEEDED_BY:u32=6;
/// Inside the safety margin before its latest start: start now to finish in time.
pub const NEXT_START_SOON:u32=7;
/// A derived deadline (word 13) that has passed: overdue, never "needed by" in the past.
pub const NEXT_NEEDED_OVERDUE:u32=8;
/// Words per My next task row; see next_task_order.
pub const NEXT_WORDS:usize=22;
type NextRow=[u32;NEXT_WORDS];
/// The margin argument that asks for the automatic safety margin: the row's
/// margin basis (word 17), at least 15 minutes and at most a day.
pub const MARGIN_AUTO:u32=NONE;
const MARGIN_MAX:u32=1440;
fn margin_for(r:&NextRow,margin:u32)->u32 {if margin==MARGIN_AUTO{r[17].clamp(15,MARGIN_MAX)}else{margin}}
/// The deadline a row is judged by: epoch ms, whether it is derived, the row whose own deadline it is, and
/// whether it is fixed (a hard deadline, or derived from one).
type Deadline=Option<(u64,bool,usize,bool)>;
/// When urgency starts for a row: a deadline at or above it (epoch ms), the minutes of open work that must
/// fit before it, and the safety margin in minutes.
type Start=Option<(u64,u32,u32)>;
/// Open planning minutes in each row's subtree, its own included (a known estimate; done and abandoned rows
/// count nothing). Children are summed before their parent, so any depth is safe.
fn open_work(rows:&[NextRow],children:&[Vec<usize>])->Vec<u32> {
    let mut order:Vec<usize>=Vec::with_capacity(rows.len());let mut stack:Vec<usize>=(0..rows.len()).filter(|i|rows[*i][2]==NONE).collect();
    while let Some(i)=stack.pop(){order.push(i);stack.extend(children[i].iter().copied());}
    let mut work:Vec<u32>=rows.iter().map(|r|if r[1]!=1&&r[1]!=3&&r[11]==1{r[10]}else{0}).collect();
    for &i in order.iter().rev(){let p=rows[i][2] as usize;if p!=NONE as usize{work[p]=work[p].saturating_add(work[i]);}}
    work
}
fn deadlines(rows:&[NextRow],children:&[Vec<usize>],margin:u32)->(Vec<Deadline>,Vec<Start>) {
    let work=open_work(rows,children);
    let mut passed:Vec<Deadline>=vec![None;rows.len()];let mut effective=passed.clone();
    let mut passed_start:Vec<Start>=vec![None;rows.len()];let mut starts=passed_start.clone();
    let onset=|s:(u64,u32,u32)|i128::from(s.0)-60_000*(i128::from(s.1)+i128::from(s.2));
    let mut stack:Vec<usize>=(0..rows.len()).filter(|i|rows[*i][2]==NONE).collect();
    while let Some(i)=stack.pop(){
        let r=&rows[i];
        let own=(r[9]==1).then(||(wide(r[7],r[8]),r[13]==1,i,r[13]==1||r[19]==1));
        let own_start=own.map(|(due,..)|(due,work[i],if margin==MARGIN_AUTO{r[17].max(work[i]).clamp(15,MARGIN_MAX)}else{margin}));
        let (parent,parent_start)=if r[2]==NONE{(None,None)}else{(passed[r[2] as usize],passed_start[r[2] as usize])};
        let best=match (own,parent){(Some(a),Some(b)) if b.0<a.0=>Some(b),(None,b)=>b,(a,_)=>a};
        let first=match (own_start,parent_start){(Some(a),Some(b)) if onset(b)<onset(a)=>Some(b),(None,b)=>b,(a,_)=>a};
        if r[1]!=1&&r[1]!=3{passed[i]=best;passed_start[i]=first;}
        if r[18]==0{effective[i]=best;starts[i]=first;}
        stack.extend(children[i].iter().copied());
    }
    (effective,starts)
}
fn next_reason(r:&NextRow,deadline:Deadline,start:Start,now:u64,day_end:u64)->Option<u32> {
    let (Some((due,..)),Some((by,work,margin)))=(deadline,start) else {return Some(NEXT_PRIORITY)};
    if due<now{return Some(NEXT_OVERDUE);}
    let minutes=|ms:u64|u32::try_from(ms/60_000+1).ok();
    let (by_minutes,now_minutes)=(minutes(by)?,minutes(now)?);
    Some(if work>0&&urgent_due(by_minutes,work,now_minutes){NEXT_WITHIN_ESTIMATE}
        else if r[11]==0&&due<day_end{NEXT_DUE_TODAY}
        else if urgent_due(by_minutes,work.saturating_add(margin),now_minutes){NEXT_START_SOON}
        else{NEXT_PRIORITY})
}

pub const WAIT_NONE:u32=0;
pub const WAIT_DONE:u32=1;
pub const WAIT_ABANDONED:u32=2;
pub const WAIT_STEPS:u32=3;
pub const WAIT_AGENT:u32=4;
pub const WAIT_REPLY:u32=5;
pub const WAIT_TIME:u32=6;
/// Waiting for another task that must be done first (word 12), or marked Blocked (state 2) for something outside Task&I.
pub const WAIT_BLOCKED:u32=7;
/// Set aside until a later time (words 15 and 16): a repeat before its day, Later.
pub const WAIT_HELD:u32=8;
fn held(r:&NextRow,hold:u64,deadline:Deadline,now:u64,margin:u32)->bool {
    let minutes=|ms:u64|u32::try_from(ms/60_000+1).unwrap_or(u32::MAX);
    let lead=(if r[11]==1{r[10]}else{0}).saturating_add(margin_for(r,margin));
    hold>now&&!deadline.is_some_and(|(due,_,_,fixed)|fixed&&(due<now||urgent_due(minutes(due),lead,minutes(now))))
}
fn hold_until(rows:&[NextRow],children:&[Vec<usize>])->Vec<u64> {
    let mut holds=vec![0u64;rows.len()];let mut passed=holds.clone();
    let mut stack:Vec<usize>=(0..rows.len()).filter(|i|rows[*i][2]==NONE).collect();
    while let Some(i)=stack.pop(){
        let r=&rows[i];
        holds[i]=wide(r[15],r[16]).max(if r[2]==NONE{0}else{passed[r[2] as usize]});
        if r[1]!=1&&r[1]!=3{passed[i]=holds[i];}
        stack.extend(children[i].iter().copied());
    }
    holds
}
/// A known estimate longer than the minutes available (0 means any length).
fn longer(r:&NextRow,available:u32)->bool {available!=0&&r[11]==1&&r[10]>available}
fn next_wait(r:&NextRow,leaf:bool,reason:u32,held:bool,available:u32)->u32 {
    let personal=r[6]==1||r[4]==1;
    match r[1] {
        1=>WAIT_DONE,
        3=>WAIT_ABANDONED,
        _ if !leaf&&!personal=>WAIT_STEPS,
        2=>WAIT_BLOCKED,
        _ if held=>WAIT_HELD,
        _ if personal=>WAIT_NONE,
        _ if r[12]==1=>WAIT_BLOCKED,
        _ if r[5]==1=>WAIT_AGENT,
        _ if r[3]==1=>WAIT_REPLY,
        _ if reason!=NEXT_OVERDUE&&longer(r,available)=>WAIT_TIME,
        _=>WAIT_NONE,
    }
}
/// Word 14 of a row in a context that is switched off: after every other non-urgent row.
pub const CONTEXT_OFF:u32=numeric::NO_PRIORITY+1;
fn next_row_valid(r:&NextRow)->bool {
    r[9]<=1&&r[10]!=0&&r[11]<=1&&r[12]<=1&&r[13]<=1&&(r[9]==1||(r[7]|r[8]|r[13])==0)&&wide(r[7],r[8])<=MAX_TIME
        &&r[14]<=CONTEXT_OFF&&wide(r[15],r[16])<=MAX_TIME&&r[18]<=1&&(r[18]==0||(r[9]|r[11])==0)&&r[19]<=1&&(r[19]==0||r[9]==1)&&r[20]<=1&&r[21]<=1
}
/// Validated rows with their children, deadlines and NEXT_* base reasons, or
/// None when a word is invalid. Word 14 must match the parent's.
unsafe fn next_rows<'a>(ptr:*const u32,count:u32,now:u64,day_end:u64,margin:u32)->Option<(&'a [NextRow],Vec<Vec<usize>>,Vec<Deadline>,Vec<u32>,Vec<u64>)> {
    let rows=std::slice::from_raw_parts(ptr.cast::<NextRow>(),count as usize);
    if margin!=MARGIN_AUTO&&margin>MARGIN_MAX{return None;}
    if rows.iter().any(|r|!next_row_valid(r)||rows.get(r[2] as usize).is_some_and(|p|p[14]!=r[14])){return None;}
    let children=outline(rows)?;
    let (deadlines,starts)=deadlines(rows,&children,margin);
    let reasons=rows.iter().enumerate().map(|(i,r)|next_reason(r,deadlines[i],starts[i],now,day_end)).collect::<Option<Vec<_>>>()?;
    let holds=hold_until(rows,&children);
    Some((rows,children,deadlines,reasons,holds))
}

#[no_mangle]
pub unsafe extern "C" fn next_task_order(ptr:*const u32,count:u32,now_low:u32,now_high:u32,end_low:u32,end_high:u32,available:u32,quick:u32,margin:u32,out:*mut u32)->u32 {
    task_order(ptr,count,now_low,now_high,end_low,end_high,available,quick,margin,true,out)
}
#[no_mangle]
pub unsafe extern "C" fn next_task_order_ranked(ptr:*const u32,count:u32,now_low:u32,now_high:u32,end_low:u32,end_high:u32,available:u32,quick:u32,margin:u32,out:*mut u32)->u32 {
    task_order(ptr,count,now_low,now_high,end_low,end_high,available,quick,margin,false,out)
}
unsafe fn task_order(ptr:*const u32,count:u32,now_low:u32,now_high:u32,end_low:u32,end_high:u32,available:u32,quick:u32,margin:u32,inherit:bool,out:*mut u32)->u32 {
    let (now,day_end)=(wide(now_low,now_high),wide(end_low,end_high));
    if now>MAX_TIME||day_end>MAX_TIME{return NONE;}
    if count==0{return 0;}
    if count>1_000_000||ptr.is_null()||out.is_null(){return NONE;}
    let Some((rows,children,deadlines,reasons,holds))=next_rows(ptr,count,now,day_end,margin) else {return NONE};
    let found=candidates(rows,&children,inherit,|i,leaf|next_wait(&rows[i],leaf,reasons[i],held(&rows[i],holds[i],deadlines[i],now,margin),available)==WAIT_NONE);
    // A held row offered for its fixed deadline is never a quick win: its reason is the deadline.
    let quick_win=|i:usize|rows[i][21]==0&&rows[i][11]==1&&rows[i][10]<quick&&(rows[i][14]!=CONTEXT_OFF||reasons[i]!=NEXT_PRIORITY)&&holds[i]<=now;
    let mut ranked:Vec<_>=found.into_iter().map(|(i,preorder,effective)|{
        let urgent=reasons[i]!=NEXT_PRIORITY;
        ((rows[i][21],!quick_win(i),!urgent,if urgent{deadlines[i].map_or(0,|d|d.0)}else{0},!(urgent&&rows[i][20]==1),rows[i][14],effective,rows[i][0],preorder),i)
    }).collect();
    ranked.sort_unstable_by_key(|r|r.0);
    let n=count as usize;
    for (k,(_,i)) in ranked.iter().enumerate(){
        let (reason,deadline)=(reasons[*i],deadlines[*i]);
        let derived=deadline.is_some_and(|d|d.1);
        out.add(k).write(*i as u32);
        out.add(n+k).write(if quick_win(*i){NEXT_QUICK}else if derived&&reason==NEXT_OVERDUE{NEXT_NEEDED_OVERDUE}else if derived&&reason!=NEXT_PRIORITY{NEXT_NEEDED_BY}else if reason==NEXT_OVERDUE&&longer(&rows[*i],available){NEXT_OVERDUE_LONGER}else{reason});
        out.add(2*n+k).write(match deadline{Some((_,_,from,_)) if from!=*i=>from as u32,_=>NONE});
    }
    ranked.len() as u32
}

/// For each row of next_task_order's input, the WAIT_* reason it is not
/// offered (WAIT_NONE when it is), so the app can say why. Same validation,
/// now, available and margin (a fixed deadline inside its margin breaks a hold); the local day end changes no wait.
/// Returns count, or NONE without touching output on invalid input.
#[no_mangle]
pub unsafe extern "C" fn next_wait_reasons(ptr:*const u32,count:u32,now_low:u32,now_high:u32,available:u32,margin:u32,out:*mut u32)->u32 {
    let now=wide(now_low,now_high);
    if now>MAX_TIME{return NONE;}
    if count==0{return 0;}
    if count>1_000_000||ptr.is_null()||out.is_null(){return NONE;}
    let Some((rows,children,deadlines,reasons,holds))=next_rows(ptr,count,now,now,margin) else {return NONE};
    for (i,r) in rows.iter().enumerate(){out.add(i).write(next_wait(r,children[i].is_empty(),reasons[i],held(r,holds[i],deadlines[i],now,margin),available));}
    count
}

#[cfg(test)]
mod tests {
    use super::*;
    fn order(rows:&[[u32;7]])->Vec<u32>{let mut out=vec![77;rows.len()];let n=unsafe{native_priority_order(rows.as_ptr().cast(),rows.len()as u32,out.as_mut_ptr())};assert_ne!(n,NONE);out.truncate(n as usize);out}
    #[test]
    fn priority_then_outline_preorder_without_readiness_exclusions(){
        let rows=[[2,0,NONE,0,0,0,0],[2,2,NONE,0,0,0,0],[2,3,0,0,0,0,0],[0,1,NONE,0,0,0,1],[1,0,NONE,0,0,0,0],[numeric::NO_PRIORITY,0,NONE,0,0,0,0]];
        assert_eq!(order(&rows),[4,2,1,5]);
    }
    #[test]
    fn personal_obligations_override_waiting_assignment_and_parent_only(){
        let rows=[[1,0,NONE,0,0,0,1],[2,0,0,1,0,0,0],[2,0,NONE,1,1,1,0],[2,0,NONE,0,0,1,0],[2,0,NONE,1,0,1,1],[2,1,NONE,1,1,0,1]];
        assert_eq!(order(&rows),[0,2,4]);
    }
    #[test]
    fn malformed_input_does_not_publish_and_empty_is_valid(){unsafe{
        let mut out=[88;2];
        for rows in [[[1,0,1,0,0,0,0],[2,0,0,0,0,0,0]],[[1,0,NONE,0,1,0,0],[2,0,NONE,0,0,0,0]],[[1,4,NONE,0,0,0,0],[2,0,NONE,0,0,0,0]],[[1,0,NONE,0,0,0,2],[2,0,NONE,0,0,0,0]]]{assert_eq!(native_priority_order(rows.as_ptr().cast(),2,out.as_mut_ptr()),NONE);assert_eq!(out,[88;2]);}
        assert_eq!(native_priority_order(std::ptr::null(),0,std::ptr::null_mut()),0);
    }}
    #[test]
    fn deep_outline_has_iterative_stable_order(){
        let mut rows=vec![[2,0,NONE,0,0,0,1];20_000];for(i,row)in rows.iter_mut().enumerate().skip(1){row[2]=(i-1)as u32;}
        assert_eq!(order(&rows),(0..20_000).collect::<Vec<_>>());
    }
    const H:u64=3_600_000;
    fn next(rows:&[NextRow],now:u64,day_end:u64)->Vec<(u32,u32)>{within(rows,now,day_end,0)}
    fn within(rows:&[NextRow],now:u64,day_end:u64,available:u32)->Vec<(u32,u32)>{offered(rows,now,day_end,available,0)}
    fn offered(rows:&[NextRow],now:u64,day_end:u64,available:u32,quick:u32)->Vec<(u32,u32)>{ranked(rows,now,day_end,available,quick,0).into_iter().map(|(i,reason,_)|(i,reason)).collect()}
    // (row, reason, row of an inherited deadline or NONE), with a safety margin in minutes or MARGIN_AUTO.
    fn ranked(rows:&[NextRow],now:u64,day_end:u64,available:u32,quick:u32,margin:u32)->Vec<(u32,u32,u32)>{
        let mut out=vec![77;rows.len()*3];
        let n=unsafe{next_task_order(rows.as_ptr().cast(),rows.len()as u32,now as u32,(now>>32)as u32,day_end as u32,(day_end>>32)as u32,available,quick,margin,out.as_mut_ptr())};
        assert_ne!(n,NONE);let n=n as usize;(0..n).map(|k|(out[k],out[rows.len()+k],out[2*rows.len()+k])).collect()
    }
    // priority, state, due ms (None=absent), estimate minutes, estimate known; not blocked, deadline not derived, no context priority,
    // not held, margin basis the known estimate, not ranked by priority only, not a blocking agent question, not delegated.
    fn task(priority:u32,state:u32,due:Option<u64>,estimate:u32,known:u32)->NextRow{
        let d=due.unwrap_or(0);[priority,state,NONE,0,0,0,0,d as u32,(d>>32)as u32,u32::from(due.is_some()),estimate,known,0,0,numeric::NO_PRIORITY,0,0,estimate*known,0,0,0,0]
    }
    #[test]
    fn abandoned_tasks_are_never_offered_and_done_stays_excluded(){
        let now=100*H;
        let rows=[task(1,3,None,15,1),task(1,3,Some(now-H),15,1),task(1,1,None,15,1),task(3,0,None,15,1),task(2,2,None,15,1)];
        assert_eq!(next(&rows,now,now+H),[(3,NEXT_PRIORITY)]);
        let mut draft=rows[0];draft[6]=1;assert_eq!(next(&[draft],now,now+H),[]);
    }
    #[test]
    fn urgent_deadlines_rank_before_priority_and_by_deadline(){
        let now=100*H;
        let rows=[task(1,0,None,15,1),task(3,0,Some(now+2*H),120,1),task(3,0,Some(now-H),15,1),task(2,0,Some(now+3*H),60,1),task(2,0,Some(now+H/2),15,0)];
        // Due in 3 h with 1 h of work is not urgent yet; the unknown estimate due before day end is.
        assert_eq!(next(&rows,now,now+H),[(2,NEXT_OVERDUE),(4,NEXT_DUE_TODAY),(1,NEXT_WITHIN_ESTIMATE),(0,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
        assert_eq!(next(&rows,now,now+H/4)[..3],[(2,NEXT_OVERDUE),(1,NEXT_WITHIN_ESTIMATE),(0,NEXT_PRIORITY)]);
    }
    #[test]
    fn estimate_window_shares_the_scheduler_minute_rule(){
        // Same counterexample as the legacy urgency vectors: due 119999 ms, 1 min estimate, now 59000 ms.
        assert_eq!(next(&[task(3,0,Some(119_999),1,1),task(1,0,None,1,1)],59_000,0),[(0,NEXT_WITHIN_ESTIMATE),(1,NEXT_PRIORITY)]);
        assert_eq!(next(&[task(3,0,Some(120_000),1,1),task(1,0,None,1,1)],59_000,0),[(1,NEXT_PRIORITY),(0,NEXT_PRIORITY)]);
        assert_eq!(next(&[task(3,0,Some(120_000),1,1)],60_000,0),[(0,NEXT_WITHIN_ESTIMATE)]);
        assert_eq!(next(&[task(3,0,Some(0),1,1)],0,0),[(0,NEXT_WITHIN_ESTIMATE)]);
        assert_eq!(next(&[task(3,0,Some(0),1,1)],1,0),[(0,NEXT_OVERDUE)]);
    }
    #[test]
    fn next_keeps_native_obligations_and_outline_order(){
        let mut rows=[[0;NEXT_WORDS];3];
        for (i,r) in [[2,0,NONE,0,0,0,0],[2,0,0,0,0,0,0],[2,0,NONE,1,0,1,0]].iter().enumerate(){rows[i][..7].copy_from_slice(r);rows[i][10]=15;rows[i][11]=1;}
        assert_eq!(next(&rows,0,0),[(1,NEXT_PRIORITY)]);
        rows[0][6]=1;rows[2][4]=1;rows[2][3]=1;
        assert_eq!(next(&rows,0,0),[(0,NEXT_PRIORITY),(1,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
    }
    #[test]
    fn next_rejects_malformed_input_without_output(){unsafe{
        let good=task(1,0,None,15,1);let mut out=[88;4];
        for bad in [task(1,0,None,0,1),task(1,0,None,15,2),{let mut r=good;r[9]=2;r},{let mut r=good;r[7]=5;r},task(1,0,Some(MAX_TIME+1),15,1),task(1,4,None,15,1),{let mut r=good;r[12]=2;r},{let mut r=good;r[13]=2;r},{let mut r=good;r[13]=1;r},{let mut r=good;r[14]=CONTEXT_OFF+1;r},{let mut r=good;r[2]=0;r[14]=1;r},{let mut r=good;r[15]=u32::MAX;r[16]=u32::MAX;r},{let mut r=good;r[18]=2;r},{let mut r=good;r[18]=1;r},{let mut r=task(1,0,Some(5),15,0);r[18]=1;r},{let mut r=good;r[19]=1;r},{let mut r=task(1,0,Some(5),15,1);r[19]=2;r}]{
            let rows=[good,bad];assert_eq!(next_task_order(rows.as_ptr().cast(),2,0,0,0,0,0,0,0,out.as_mut_ptr()),NONE);assert_eq!(out,[88;4]);
        }
        let rows=[good];let late=MAX_TIME+1;
        assert_eq!(next_task_order(rows.as_ptr().cast(),1,late as u32,(late>>32)as u32,0,0,0,0,0,out.as_mut_ptr()),NONE);
        assert_eq!(next_wait_reasons(rows.as_ptr().cast(),1,late as u32,(late>>32)as u32,0,0,out.as_mut_ptr()),NONE);assert_eq!(out,[88;4]);
        assert_eq!(next_task_order(std::ptr::null(),0,0,0,0,0,0,0,0,std::ptr::null_mut()),0);
        // A fixed margin above a day is refused; a day and Auto are accepted.
        assert_eq!(next_task_order(rows.as_ptr().cast(),1,0,0,0,0,0,0,MARGIN_MAX+1,out.as_mut_ptr()),NONE);assert_eq!(out,[88;4]);
        let mut wide_out=[88;3];for margin in [MARGIN_MAX,MARGIN_AUTO]{assert_eq!(next_task_order(rows.as_ptr().cast(),1,0,0,0,0,0,0,margin,wide_out.as_mut_ptr()),1);}
    }}
    fn step(priority:u32,parent:u32)->NextRow{let mut r=task(priority,0,None,15,1);r[2]=parent;r[6]=1;r}
    fn ids(offered:&[(u32,u32)])->Vec<u32>{offered.iter().map(|c|c.0).collect()}
    #[test]
    fn a_task_without_a_priority_takes_its_parents_effective_priority(){
        // Next root; Now parent with an unprioritised step; unprioritised root with an unprioritised step.
        let rows=[step(2,NONE),step(1,NONE),step(numeric::NO_PRIORITY,1),step(numeric::NO_PRIORITY,NONE),step(numeric::NO_PRIORITY,3)];
        assert_eq!(ids(&next(&rows,0,0)),[1,2,0,3,4]);
        // The parents offer their steps instead: the step that inherits Now still comes before the Next root.
        let mut leaves=rows;leaves[1][6]=0;leaves[3][6]=0;
        assert_eq!(next(&leaves,0,0),[(2,NEXT_PRIORITY),(0,NEXT_PRIORITY),(4,NEXT_PRIORITY)]);
        // A grandchild inherits through an unprioritised parent.
        let rows=[step(numeric::NO_PRIORITY,NONE),step(3,NONE),step(numeric::NO_PRIORITY,1),step(numeric::NO_PRIORITY,2)];
        assert_eq!(ids(&next(&rows,0,0)),[1,2,3,0]);
    }
    #[test]
    fn a_tasks_own_priority_ranks_no_higher_than_its_parents(){
        // A Now step under a Later parent ranks as Later, behind a Next root; its own Now still puts it before its Later sibling.
        let rows=[step(3,NONE),step(1,0),step(3,0),step(2,NONE)];
        assert_eq!(ids(&next(&rows,0,0)),[3,1,0,2]);
        assert_eq!(order(&[[3,0,NONE,0,0,0,1],[1,0,0,0,0,0,1],[3,0,0,0,0,0,1],[2,0,NONE,0,0,0,1]]),[1,3,0,2],"native parity order is unchanged");
        // The cap follows the parent's effective priority, so a Now step under a Next step under a Later root ranks as Later.
        let rows=[step(3,NONE),step(2,0),step(1,1),step(2,NONE)];
        assert_eq!(ids(&next(&rows,0,0)),[3,2,1,0]);
        // An unprioritised parent sets no cap: its Now step ranks as Now.
        let rows=[step(numeric::NO_PRIORITY,NONE),step(1,0),step(2,NONE)];
        assert_eq!(ids(&next(&rows,0,0)),[1,2,0]);
    }
    #[test]
    fn ranked_order_takes_each_rows_own_rank_without_inheritance_or_cap(){
        // Every step is a changed draft, so parents are offered too. Inherited, the rank 1 step is capped at its
        // parent's 3 and the rank 4 step stays 4; ranked, the rank 1 step leads on its own.
        let rows=[step(3,NONE),step(1,0),step(2,NONE),step(4,2),step(4,NONE)];
        assert_eq!(ids(&next(&rows,0,0)),[2,1,0,3,4]);
        let mut out=vec![77;rows.len()*3];
        assert_eq!(unsafe{next_task_order_ranked(rows.as_ptr().cast(),rows.len()as u32,0,0,0,0,0,0,0,out.as_mut_ptr())},5);
        assert_eq!(out[..5],[1,2,0,3,4]);
    }
    #[test]
    fn siblings_with_an_equal_effective_priority_order_by_their_own_priority_then_outline(){
        // Under a Later parent every step is effectively Later: own Now first, then own Later, then no priority, outline order within ties.
        let rows=[step(3,NONE),step(numeric::NO_PRIORITY,0),step(3,0),step(1,0),step(3,0),step(1,0)];
        assert_eq!(ids(&next(&rows,0,0)),[3,5,0,2,4,1]);
    }
    #[test]
    fn deep_chains_inherit_and_cap_iteratively(){
        // A 20,000-deep chain under a Next root: every step inherits Next; the Now step halfway down is capped at Next and leads on its own priority.
        let mut rows=vec![step(numeric::NO_PRIORITY,NONE);20_000];for(i,row)in rows.iter_mut().enumerate().skip(1){row[2]=(i-1)as u32;}
        rows[0][0]=2;rows[10_000][0]=1;
        let offered=next(&rows,0,0);assert_eq!(offered.len(),20_000);
        assert_eq!(offered[0],(10_000,NEXT_PRIORITY));assert_eq!(ids(&offered[1..]),(0..20_000).filter(|i|*i!=10_000).collect::<Vec<_>>());
        // A Now root puts its whole unprioritised chain before a Next root added at the end.
        rows[0][0]=1;rows[10_000][0]=numeric::NO_PRIORITY;rows.push(step(2,NONE));
        assert_eq!(ids(&next(&rows,0,0)),(0..20_001).collect::<Vec<_>>());
    }
    #[test]
    fn quick_wins_come_before_everything_else_and_0_disables_them(){
        let now=100*H;
        // Overdue Later 60 min; Now 1 min; Next 30 min; Later 1 min unknown; Next 2 min; overdue Later 1 min.
        let rows=[task(3,0,Some(now-H),60,1),task(1,0,None,1,1),task(2,0,None,30,1),task(3,0,None,1,0),task(2,0,None,2,1),task(3,0,Some(now-2*H),1,1)];
        // Among quick wins the overdue one leads; 2 min is not below 2; an unknown estimate is never a quick win.
        assert_eq!(offered(&rows,now,now+H,0,2),[(5,NEXT_QUICK),(1,NEXT_QUICK),(0,NEXT_OVERDUE),(2,NEXT_PRIORITY),(4,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
        assert_eq!(offered(&rows,now,now+H,0,3),[(5,NEXT_QUICK),(1,NEXT_QUICK),(4,NEXT_QUICK),(0,NEXT_OVERDUE),(2,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
        assert_eq!(offered(&rows,now,now+H,0,0),[(5,NEXT_OVERDUE),(0,NEXT_OVERDUE),(1,NEXT_PRIORITY),(2,NEXT_PRIORITY),(4,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
        // Time available still applies: the overdue hour is offered as longer, after the quick wins.
        assert_eq!(offered(&rows,now,now+H,30,2),[(5,NEXT_QUICK),(1,NEXT_QUICK),(0,NEXT_OVERDUE_LONGER),(2,NEXT_PRIORITY),(4,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
        // Quick wins inherit priority like any other task: a 1 min step under a Later parent ranks after a 1 min Next root.
        let mut parent=task(3,0,None,60,1);parent[6]=1;let mut quick_step=task(1,0,None,1,1);quick_step[2]=0;
        assert_eq!(offered(&[parent,quick_step,task(2,0,None,1,1)],now,now+H,0,2),[(2,NEXT_QUICK),(1,NEXT_QUICK),(0,NEXT_PRIORITY)]);
    }
    #[test]
    fn a_quick_win_is_still_subject_to_every_wait(){
        let now=100*H;
        let mut parent=task(1,0,Some(now-H),1,1);let mut child=task(3,0,None,30,1);child[2]=0;
        let mut agent=task(1,0,None,1,1);agent[5]=1;let mut reply=task(1,0,None,1,1);reply[3]=1;
        let rows=[parent,child,task(1,1,None,1,1),agent,reply,task(1,3,None,1,1)];
        assert_eq!(offered(&rows,now,now+H,0,2),[(1,NEXT_OVERDUE)]);
        assert_eq!(waits_within(&rows,now,0),[WAIT_STEPS,WAIT_NONE,WAIT_DONE,WAIT_AGENT,WAIT_REPLY,WAIT_ABANDONED]);
        // A changed draft brings the parent back, as a quick win and first.
        parent[6]=1;assert_eq!(offered(&[parent,child],now,now+H,0,2),[(0,NEXT_QUICK),(1,NEXT_OVERDUE)]);
        // With less time available than the quick minutes, a quick win longer than the time waits unless it is overdue.
        let seven=task(2,0,None,7,1);assert_eq!(offered(&[seven],now,now+H,5,10),[]);assert_eq!(waits_within(&[seven],now,5),[WAIT_TIME]);
        assert_eq!(offered(&[task(2,0,Some(now-H),7,1)],now,now+H,5,10),[(0,NEXT_QUICK)]);
    }
    #[test]
    fn delegated_rows_come_after_every_other_row_and_are_never_quick_wins(){
        let now=10*H;let delegated=|mut r:NextRow|{r[21]=1;r};
        // Delegated: a top priority, an overdue task and a quick win; then a plain task at the lowest priority.
        let rows=[delegated(task(0,0,None,15,1)),delegated(task(1,0,Some(now-H),15,1)),delegated(task(2,0,None,1,1)),task(3,0,None,15,1)];
        assert_eq!(offered(&rows,now,now+H,0,2),[(3,NEXT_PRIORITY),(1,NEXT_OVERDUE),(0,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
        assert_eq!(waits(&rows),[WAIT_NONE;4]);
        let mut bad=rows;bad[0][21]=2;let mut out=[88;12];
        assert_eq!(unsafe{next_task_order(bad.as_ptr().cast(),4,0,0,0,0,0,0,0,out.as_mut_ptr())},NONE);assert_eq!(out,[88;12]);
    }
    fn waits(rows:&[NextRow])->Vec<u32>{waits_within(rows,0,0)}
    fn waits_within(rows:&[NextRow],now:u64,available:u32)->Vec<u32>{
        let mut out=vec![77;rows.len()];let n=unsafe{next_wait_reasons(rows.as_ptr().cast(),rows.len()as u32,now as u32,(now>>32)as u32,available,0,out.as_mut_ptr())};
        assert_eq!(n,rows.len()as u32);out
    }
    #[test]
    fn only_someone_elses_reply_or_an_agent_at_work_makes_a_task_wait(){
        // Word 3 is set only when someone else has written; the user's own notes leave it 0.
        let w=|state:u32,parent:u32,conv:u32,incoming:u32,agent:u32,draft:u32|{let mut r=task(2,state,None,15,1);r[2..7].copy_from_slice(&[parent,conv,incoming,agent,draft]);r};
        let rows=[w(0,NONE,0,0,0,0),w(1,NONE,0,0,0,0),w(3,NONE,0,0,0,1),w(0,NONE,0,0,0,0),w(0,3,0,0,0,0),w(0,NONE,0,0,1,0),w(0,NONE,1,0,0,0),w(0,NONE,1,1,0,0),w(0,NONE,1,0,1,1),w(2,NONE,1,1,1,0)];
        assert_eq!(waits(&rows),[WAIT_NONE,WAIT_DONE,WAIT_ABANDONED,WAIT_STEPS,WAIT_NONE,WAIT_AGENT,WAIT_REPLY,WAIT_NONE,WAIT_NONE,WAIT_BLOCKED]);
        assert_eq!(next(&rows,0,0).iter().map(|c|c.0).collect::<Vec<_>>(),[0,4,7,8]);
    }
    #[test]
    fn time_available_leaves_out_longer_known_estimates_unless_overdue(){
        let now=100*H;
        // 60 min Now, 15 min Later, unknown estimate, overdue 60 min, due soon 60 min, 15 min exactly.
        let rows=[task(1,0,None,60,1),task(3,0,None,10,1),task(2,0,None,60,0),task(3,0,Some(now-H),60,1),task(2,0,Some(now+H/2),60,1),task(2,0,None,15,1)];
        assert_eq!(within(&rows,now,now+H,15),[(3,NEXT_OVERDUE_LONGER),(2,NEXT_PRIORITY),(5,NEXT_PRIORITY),(1,NEXT_PRIORITY)]);
        assert_eq!(waits_within(&rows,now,15),[WAIT_TIME,WAIT_NONE,WAIT_NONE,WAIT_NONE,WAIT_TIME,WAIT_NONE]);
        // Any time (0) restores the unfiltered order and reasons.
        assert_eq!(within(&rows,now,now+H,0),next(&rows,now,now+H));
        assert_eq!(within(&rows,now,now+H,0)[..3],[(3,NEXT_OVERDUE),(4,NEXT_WITHIN_ESTIMATE),(0,NEXT_PRIORITY)]);
        assert_eq!(waits_within(&rows,now,0),[WAIT_NONE;6]);
        // An overdue task that fits keeps the plain overdue reason.
        assert_eq!(within(&rows,now,now+H,60)[0],(3,NEXT_OVERDUE));
        // Other waits come first; a changed draft or a message to the user keeps a long task in.
        let mut agent=rows[0];agent[5]=1;let mut draft=rows[0];draft[6]=1;let mut incoming=rows[0];incoming[3]=1;incoming[4]=1;
        assert_eq!(waits_within(&[agent,draft,incoming],now,15),[WAIT_AGENT,WAIT_NONE,WAIT_NONE]);
        assert_eq!(within(&[agent,draft,incoming],now,now+H,15),[(1,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
        let mut parent=rows[0];let mut step=rows[1];step[2]=0;parent[10]=5;
        assert_eq!(waits_within(&[parent,step],now,5),[WAIT_STEPS,WAIT_TIME]);
    }
    #[test]
    fn offered_rows_are_exactly_those_without_a_wait(){
        let mut seed=7u32;let mut rand=|n:u32|{seed=seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);(seed>>8)%n};
        for _ in 0..500{
            let n=1+rand(25)as usize;let mut rows=Vec::with_capacity(n);
            for i in 0..n{
                let due=match rand(3){0=>None,1=>Some(50*H),_=>Some(150*H)};
                let mut r=task(1+rand(3),rand(4),due,1+rand(90),rand(2));
                r[2]=if i>0&&rand(2)==1{rand(i as u32)}else{NONE};
                r[3]=rand(2);r[4]=r[3]&rand(2);r[5]=rand(2);r[6]=u32::from(rand(4)==0);r[12]=u32::from(rand(3)==0);r[13]=r[9]&u32::from(rand(2)==0);
                let hold=[0,99*H,100*H,101*H][rand(4)as usize];r[15]=hold as u32;r[16]=(hold>>32)as u32;r[17]=rand(3000);
                if r[9]==0&&r[11]==0&&rand(2)==1{r[18]=1;}r[19]=r[9]&rand(2);rows.push(r);
            }
            let available=[0,15,30,60][rand(4)as usize];let quick=[0,2,5,20][rand(4)as usize];
            let shown:std::collections::BTreeSet<u32>=offered(&rows,100*H,101*H,available,quick).iter().map(|c|c.0).collect();
            let none:std::collections::BTreeSet<u32>=waits_within(&rows,100*H,available).iter().enumerate().filter(|(_,w)|**w==WAIT_NONE).map(|(i,_)|i as u32).collect();
            assert_eq!(shown,none);
        }
    }
    #[test]
    fn a_task_waiting_for_a_blocker_is_not_offered_and_a_parent_still_waits_for_its_steps(){
        let now=100*H;
        let blocked=|mut r:NextRow|{r[12]=1;r};
        // Blocked Now root; blocked overdue root; free Later root; blocked parent with a free step; blocked quick win.
        let mut parent=blocked(task(1,0,None,60,1));parent[6]=0;let mut step=task(numeric::NO_PRIORITY,0,None,15,1);step[2]=3;
        let rows=[blocked(task(1,0,None,15,1)),blocked(task(3,0,Some(now-H),15,1)),task(3,0,None,15,1),parent,step,blocked(task(2,0,None,1,1))];
        assert_eq!(offered(&rows,now,now+H,0,2),[(4,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
        assert_eq!(waits_within(&rows,now,0),[WAIT_BLOCKED,WAIT_BLOCKED,WAIT_NONE,WAIT_STEPS,WAIT_NONE,WAIT_BLOCKED]);
        // A changed draft or an unanswered message to the user still brings a blocked task in; done and abandoned come first.
        let mut draft=rows[0];draft[6]=1;let mut incoming=rows[0];incoming[3]=1;incoming[4]=1;let mut done=rows[0];done[1]=1;let mut dropped=rows[0];dropped[1]=3;
        assert_eq!(waits_within(&[draft,incoming,done,dropped],now,0),[WAIT_NONE,WAIT_NONE,WAIT_DONE,WAIT_ABANDONED]);
        // The blocker wait comes before the agent, reply and time waits.
        let mut agent=rows[0];agent[5]=1;let mut reply=rows[0];reply[3]=1;
        assert_eq!(waits_within(&[agent,reply,blocked(task(1,0,None,60,1))],now,15),[WAIT_BLOCKED,WAIT_BLOCKED,WAIT_BLOCKED]);
    }
    // Marked Blocked: never offered, whatever its priority or deadline, nor alone; a free step under it is.
    #[test]
    fn a_task_marked_blocked_is_not_offered_and_a_free_step_under_it_is(){
        let now=100*H;let mut step=task(3,0,None,15,1);step[2]=1;let mut fixed=task(1,2,Some(now-H),15,1);fixed[19]=1;
        let rows=[task(1,2,None,1,1),task(1,2,None,60,1),step,fixed,task(3,0,None,15,1)];
        assert_eq!(offered(&rows,now,now+H,0,2),[(2,NEXT_PRIORITY),(4,NEXT_PRIORITY)]);
        assert_eq!(waits_within(&rows,now,0),[WAIT_BLOCKED,WAIT_STEPS,WAIT_NONE,WAIT_BLOCKED,WAIT_NONE]);
        assert_eq!(offered(&rows[..1],now,now+H,0,2),[]);
        let mut draft=rows[0];draft[6]=1;let mut incoming=rows[0];incoming[3]=1;incoming[4]=1;let mut parent=rows[1];parent[6]=1;
        assert_eq!(waits_within(&[draft,parent,step,incoming],now,0),[WAIT_BLOCKED,WAIT_BLOCKED,WAIT_NONE,WAIT_BLOCKED]);
    }
    #[test]
    fn a_derived_deadline_ranks_by_the_urgency_rules_and_says_needed_by(){
        let now=100*H;
        let derived=|mut r:NextRow|{r[13]=1;r};
        // Derived and overdue; own overdue later; derived within its estimate; derived far off; derived and due today without an estimate.
        let rows=[derived(task(3,0,Some(now-H),15,1)),task(1,0,Some(now-H/2),15,1),derived(task(2,0,Some(now+H),120,1)),derived(task(1,0,Some(now+50*H),15,1)),derived(task(3,0,Some(now+H/2),15,0))];
        assert_eq!(next(&rows,now,now+H),[(0,NEXT_NEEDED_OVERDUE),(1,NEXT_OVERDUE),(4,NEXT_NEEDED_BY),(2,NEXT_NEEDED_BY),(3,NEXT_PRIORITY)]);
        // Quick wins still come first; a long overdue derived deadline is offered as overdue for the task that needs it, not overdue-longer, and the time wait still applies when not overdue.
        assert_eq!(offered(&rows,now,now+H,0,20),[(0,NEXT_QUICK),(1,NEXT_QUICK),(3,NEXT_QUICK),(4,NEXT_NEEDED_BY),(2,NEXT_NEEDED_BY)]);
        assert_eq!(within(&[derived(task(3,0,Some(now-H),60,1)),derived(task(3,0,Some(now+H),60,1))],now,now+H,15),[(0,NEXT_NEEDED_OVERDUE)]);
        assert_eq!(waits_within(&[derived(task(3,0,Some(now+H),60,1))],now,15),[WAIT_TIME]);
        // A derived flag without a deadline is malformed; the wait function rejects it too.
        let mut out=[88;2];let mut bad=task(1,0,None,15,1);bad[13]=1;
        assert_eq!(unsafe{next_wait_reasons([bad].as_ptr().cast(),1,0,0,0,0,out.as_mut_ptr())},NONE);assert_eq!(out,[88;2]);
    }
    #[test]
    fn wait_reasons_reject_malformed_input_without_output(){unsafe{
        let good=task(1,0,None,15,1);let mut out=[88;2];
        for bad in [task(1,0,None,0,1),{let mut r=good;r[2]=1;r},{let mut r=good;r[4]=1;r},task(1,4,None,15,1)]{
            let rows=[good,bad];assert_eq!(next_wait_reasons(rows.as_ptr().cast(),2,0,0,0,0,out.as_mut_ptr()),NONE);assert_eq!(out,[88;2]);
        }
        assert_eq!(next_wait_reasons(std::ptr::null(),0,0,0,0,0,std::ptr::null_mut()),0);
    }}
    fn within_context(context:u32,mut r:NextRow)->NextRow{r[14]=context;r}
    #[test]
    fn a_contexts_precedence_ranks_before_a_tasks_own_priority(){
        // Family (Now) with a Later step and an unprioritised step; Work (Next) with a Now step; a loose Now task with no context priority.
        let rows=[within_context(1,step(3,NONE)),within_context(1,step(3,0)),within_context(1,step(numeric::NO_PRIORITY,0)),within_context(2,step(2,NONE)),within_context(2,step(1,3)),step(1,NONE)];
        assert_eq!(ids(&next(&rows,0,0)),[0,1,2,4,3,5]);
        // Without context words the old order returns: the Now steps lead on effective priority.
        let plain:Vec<_>=rows.iter().map(|r|within_context(numeric::NO_PRIORITY,*r)).collect();
        assert_eq!(ids(&next(&plain,0,0)),[5,4,3,0,1,2]);
        assert_eq!(next(&rows,0,0).iter().map(|c|c.1).collect::<Vec<_>>(),[NEXT_PRIORITY;6]);
    }
    #[test]
    fn urgent_tasks_break_through_context_precedence_and_off(){
        let now=100*H;
        // Family (Now) step; Work (Next) step due today without an estimate; Work off: an overdue step and a plain step.
        let rows=[within_context(1,task(3,0,None,15,1)),within_context(2,task(3,0,Some(now+H/2),15,0)),within_context(CONTEXT_OFF,task(3,0,Some(now-H),15,1)),within_context(CONTEXT_OFF,task(1,0,None,15,1))];
        assert_eq!(next(&rows,now,now+H),[(2,NEXT_OVERDUE),(1,NEXT_DUE_TODAY),(0,NEXT_PRIORITY),(3,NEXT_PRIORITY)]);
    }
    #[test]
    fn off_ranks_below_contexts_with_no_priority(){
        // A Now task in an Off context; an unprioritised loose task; a Later context's step.
        let rows=[within_context(CONTEXT_OFF,task(1,0,None,15,1)),task(numeric::NO_PRIORITY,0,None,15,1),within_context(3,task(3,0,None,15,1))];
        assert_eq!(ids(&next(&rows,0,0)),[2,1,0]);
        // Off is not a wait: the row is still offered, and only a real wait leaves it out.
        assert_eq!(waits(&rows),[WAIT_NONE;3]);
    }
    #[test]
    fn quick_wins_stay_first_but_not_from_an_off_context_unless_urgent(){
        let now=100*H;
        // Family (Now) 60 min; Work (Next) 1 min; Off 1 min; Off 1 min overdue; Later context 1 min.
        let rows=[within_context(1,task(1,0,None,60,1)),within_context(2,task(2,0,None,1,1)),within_context(CONTEXT_OFF,task(1,0,None,1,1)),within_context(CONTEXT_OFF,task(3,0,Some(now-H),1,1)),within_context(3,task(3,0,None,1,1))];
        // The overdue Off quick win leads; then quick wins by context precedence; the plain Off quick win is last and not a quick win.
        assert_eq!(offered(&rows,now,now+H,0,2),[(3,NEXT_QUICK),(1,NEXT_QUICK),(4,NEXT_QUICK),(0,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
        assert_eq!(offered(&rows,now,now+H,0,0),[(3,NEXT_OVERDUE),(0,NEXT_PRIORITY),(1,NEXT_PRIORITY),(4,NEXT_PRIORITY),(2,NEXT_PRIORITY)]);
    }
    #[test]
    fn deep_context_chains_rank_and_validate_iteratively(){
        // A 20,000-deep chain in an Off context, then a loose unprioritised task: the loose task leads, the chain keeps outline order.
        let mut rows=vec![within_context(CONTEXT_OFF,step(numeric::NO_PRIORITY,NONE));20_000];for(i,row)in rows.iter_mut().enumerate().skip(1){row[2]=(i-1)as u32;}
        rows[0][0]=1;rows.push(step(numeric::NO_PRIORITY,NONE));
        let offered=next(&rows,0,0);assert_eq!(offered[0].0,20_000);assert_eq!(ids(&offered[1..]),(0..20_000).collect::<Vec<_>>());
        // One row at the bottom of the chain with a different context word is malformed.
        rows[19_999][14]=1;let mut out=vec![88;rows.len()*2];
        assert_eq!(unsafe{next_task_order(rows.as_ptr().cast(),rows.len()as u32,0,0,0,0,0,0,0,out.as_mut_ptr())},NONE);assert!(out.iter().all(|v|*v==88));
        assert_eq!(unsafe{next_wait_reasons(rows.as_ptr().cast(),rows.len()as u32,0,0,0,0,out.as_mut_ptr())},NONE);assert!(out.iter().all(|v|*v==88));
    }

    fn under(parent:u32,mut r:NextRow)->NextRow{r[2]=parent;r}
    #[test]
    fn a_step_takes_the_earliest_deadline_above_it(){
        let now=100*H;
        // Next parent due in 10 min with two steps; a Now task with no deadline.
        let rows=[task(2,0,Some(now+H/6),60,1),under(0,task(numeric::NO_PRIORITY,0,None,15,1)),under(0,task(numeric::NO_PRIORITY,0,None,30,1)),task(1,0,None,15,1)];
        assert_eq!(ranked(&rows,now,now+10*H,0,0,0),[(1,NEXT_WITHIN_ESTIMATE,0),(2,NEXT_WITHIN_ESTIMATE,0),(3,NEXT_PRIORITY,NONE)]);
        // An hour after the deadline both steps are overdue by it; a day before it the Now task leads.
        assert_eq!(ranked(&rows,now+H,now+10*H,0,0,0)[..2],[(1,NEXT_OVERDUE,0),(2,NEXT_OVERDUE,0)]);
        assert_eq!(ranked(&rows,now-24*H,now,0,0,0),[(3,NEXT_PRIORITY,NONE),(1,NEXT_PRIORITY,0),(2,NEXT_PRIORITY,0)]);
        // A step's own earlier deadline wins, its own later one loses to the parent's, and a tie keeps its own.
        let mut own=rows;own[1]=under(0,task(numeric::NO_PRIORITY,0,Some(now-H),15,1));own[2]=under(0,task(numeric::NO_PRIORITY,0,Some(now+5*H),30,1));
        assert_eq!(ranked(&own,now,now+10*H,0,0,0)[..2],[(1,NEXT_OVERDUE,NONE),(2,NEXT_WITHIN_ESTIMATE,0)]);
        own[2]=under(0,task(numeric::NO_PRIORITY,0,Some(now+H/6),30,1));assert_eq!(ranked(&own,now,now+10*H,0,0,0)[1],(2,NEXT_WITHIN_ESTIMATE,NONE));
        // A grandchild inherits through a step with no deadline, from the row whose deadline it is.
        let deep=[rows[0],under(0,task(numeric::NO_PRIORITY,0,None,15,1)),under(1,task(numeric::NO_PRIORITY,0,None,15,1))];
        assert_eq!(ranked(&deep,now+H,now+10*H,0,0,0),[(2,NEXT_OVERDUE,0)]);
        // A derived deadline inherits as derived, so its step says overdue for the task that needs it.
        let mut derived=deep;derived[0][13]=1;assert_eq!(ranked(&derived,now+H,now+10*H,0,0,0),[(2,NEXT_NEEDED_OVERDUE,0)]);
    }
    #[test]
    fn closed_rows_pass_no_deadline_and_priority_only_rows_take_none(){
        let now=100*H;
        // An abandoned parent with a passed deadline and an open step: the step has no deadline.
        let rows=[task(2,3,Some(now-H),15,1),under(0,task(2,0,None,15,1))];
        assert_eq!(ranked(&rows,now,now+H,0,0,0),[(1,NEXT_PRIORITY,NONE)]);
        // A step ranked by priority only (an agent's task not yet kept) has no deadline, but its own step still inherits through it.
        let mut only=task(2,0,None,15,0);only[18]=1;
        let rows=[task(2,0,Some(now-H),15,1),under(0,only),under(0,task(2,0,None,15,1)),under(1,task(2,0,None,15,1))];
        let mut changed=rows;changed[1][6]=1;
        // The grandchild comes first in outline preorder.
        assert_eq!(ranked(&changed,now,now+H,0,0,0),[(3,NEXT_OVERDUE,0),(2,NEXT_OVERDUE,0),(1,NEXT_PRIORITY,NONE)]);
    }
    #[test]
    fn deep_outlines_inherit_a_deadline_iteratively(){
        let now=100*H;
        let mut rows=vec![task(3,0,None,15,1);20_000];for(i,row)in rows.iter_mut().enumerate().skip(1){row[2]=(i-1)as u32;}
        rows[0]=task(3,0,Some(now-H),15,1);rows.push(task(1,0,None,15,1));
        assert_eq!(ranked(&rows,now,now+H,0,0,0),[(19_999,NEXT_OVERDUE,0),(20_000,NEXT_PRIORITY,NONE)]);
    }
    // Remaining work (walk-through 2, M-a): a deadline leaves room for all the open work under its task.
    #[test]
    fn an_inherited_deadline_counts_the_open_work_of_every_step(){
        let m=60_000u64;let now=100*H;let due=now+90*m;
        // The grant report (15 min of its own) is due at 17:00 with two 15-minute steps, the second waiting for the
        // first; a Now task has no deadline. 45 minutes of work, and Auto adds a 45-minute margin: from 15:30 the
        // first step says start now, and from 16:15 it is inside the work itself.
        let mut signatures=under(0,task(numeric::NO_PRIORITY,0,None,15,1));signatures[12]=1;
        let rows=[task(2,0,Some(due),15,1),under(0,task(numeric::NO_PRIORITY,0,None,15,1)),signatures,task(1,0,None,15,1)];
        assert_eq!(ranked(&rows,due-91*m,now,0,0,MARGIN_AUTO),[(3,NEXT_PRIORITY,NONE),(1,NEXT_PRIORITY,0)]);
        assert_eq!(ranked(&rows,due-90*m,now,0,0,MARGIN_AUTO),[(1,NEXT_START_SOON,0),(3,NEXT_PRIORITY,NONE)]);
        assert_eq!(ranked(&rows,due-46*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_START_SOON,0));
        assert_eq!(ranked(&rows,due-45*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_WITHIN_ESTIMATE,0));
        // With no margin urgency starts at the latest start for all 45 minutes, not the step's own 15.
        assert_eq!(ranked(&rows,due-46*m,now,0,0,0)[0],(3,NEXT_PRIORITY,NONE));
        assert_eq!(ranked(&rows,due-45*m,now,0,0,0)[0],(1,NEXT_WITHIN_ESTIMATE,0));
        // Once the first step is done, 30 minutes remain: the second step starts urgency at 16:00 (Auto margin 30 min).
        let mut later=rows;later[1][1]=1;later[2][12]=0;
        assert_eq!(ranked(&later,due-61*m,now,0,0,MARGIN_AUTO)[0],(3,NEXT_PRIORITY,NONE));
        assert_eq!(ranked(&later,due-60*m,now,0,0,MARGIN_AUTO)[0],(2,NEXT_START_SOON,0));
        // A fixed deadline uses the same arithmetic.
        let mut fixed=rows;fixed[0][19]=1;
        assert_eq!(ranked(&fixed,due-91*m,now,0,0,MARGIN_AUTO)[0],(3,NEXT_PRIORITY,NONE));
        assert_eq!(ranked(&fixed,due-90*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_START_SOON,0));
        // A step's own later deadline still starts with the work above it; abandoned work counts nothing.
        let mut own=rows;own[1][7]=(due+5*H)as u32;own[1][8]=((due+5*H)>>32)as u32;own[1][9]=1;
        assert_eq!(ranked(&own,due-90*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_START_SOON,0));
        let mut dropped=rows;dropped[2][1]=3;
        assert_eq!(ranked(&dropped,due-61*m,now,0,0,MARGIN_AUTO)[0],(3,NEXT_PRIORITY,NONE));
        assert_eq!(ranked(&dropped,due-60*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_START_SOON,0));
    }
    #[test]
    fn the_automatic_margin_is_the_estimate_between_15_minutes_and_a_day(){
        let m=60_000u64;let now=100*H;
        // Latest start (deadline less estimate) and the moment urgency starts, for the automatic margin.
        let starts=|estimate:u32,basis:u32,lead_minutes:u64|{let mut r=task(3,0,Some(now+lead_minutes*m),estimate,1);r[17]=basis;ranked(&[r],now,now,0,0,MARGIN_AUTO)[0].1};
        // A 15-minute task due in 30 minutes is inside its 15-minute margin; due in 31 it is not yet.
        assert_eq!(starts(15,15,30),NEXT_START_SOON);assert_eq!(starts(15,15,31),NEXT_PRIORITY);assert_eq!(starts(15,15,15),NEXT_WITHIN_ESTIMATE);
        // A 5-minute task still gets 15 minutes; a 2-hour task gets 2 hours.
        assert_eq!(starts(5,5,20),NEXT_START_SOON);assert_eq!(starts(5,5,21),NEXT_PRIORITY);
        assert_eq!(starts(120,120,240),NEXT_START_SOON);assert_eq!(starts(120,120,241),NEXT_PRIORITY);
        // A two-day path gets one day at most.
        assert_eq!(starts(60,2880,60+1440),NEXT_START_SOON);assert_eq!(starts(60,2880,60+1441),NEXT_PRIORITY);
        // An unknown estimate has no work before the deadline, so the margin alone applies.
        let mut unknown=task(3,0,Some(now+15*m),15,0);unknown[17]=0;assert_eq!(ranked(&[unknown],now,now,0,0,MARGIN_AUTO)[0].1,NEXT_START_SOON);
        unknown[7]=(now+16*m)as u32;assert_eq!(ranked(&[unknown],now,now,0,0,MARGIN_AUTO)[0].1,NEXT_PRIORITY);
    }
    #[test]
    fn a_fixed_margin_replaces_the_automatic_one_and_0_restores_the_latest_start(){
        let m=60_000u64;let now=100*H;
        let reason=|margin:u32,lead:u64|{let mut r=task(3,0,Some(now+lead*m),30,1);r[17]=30;ranked(&[r],now,now,0,0,margin)[0].1};
        assert_eq!(reason(0,30),NEXT_WITHIN_ESTIMATE);assert_eq!(reason(0,31),NEXT_PRIORITY);
        for margin in [30,120,1440]{assert_eq!(reason(margin,30+u64::from(margin)),NEXT_START_SOON);assert_eq!(reason(margin,31+u64::from(margin)),NEXT_PRIORITY);}
        // Inside the margin a Later task comes before a Now task, by its deadline.
        let rows=[task(1,0,None,15,1),task(3,0,Some(now+16*m),15,1)];
        assert_eq!(ranked(&rows,now,now,0,0,MARGIN_AUTO),[(1,NEXT_START_SOON,NONE),(0,NEXT_PRIORITY,NONE)]);
        assert_eq!(ranked(&rows,now,now,0,0,0),[(0,NEXT_PRIORITY,NONE),(1,NEXT_PRIORITY,NONE)]);
        // A derived deadline inside its margin is needed-by.
        let mut derived=rows[1];derived[13]=1;assert_eq!(ranked(&[derived],now,now,0,0,MARGIN_AUTO)[0].1,NEXT_NEEDED_BY);
    }
    #[test]
    fn a_passed_derived_deadline_is_needed_overdue_and_an_own_one_overdue(){
        let now=100*H;
        let mut derived=task(3,0,Some(now-H),60,1);derived[13]=1;
        assert_eq!(ranked(&[derived,task(3,0,Some(now-H/2),60,1)],now,now,15,0,MARGIN_AUTO),[(0,NEXT_NEEDED_OVERDUE,NONE),(1,NEXT_OVERDUE_LONGER,NONE)]);
        assert_eq!(ranked(&[derived],now-2*H,now,0,0,MARGIN_AUTO)[0].1,NEXT_NEEDED_BY);
        // At the derived date itself it is still needed-by; a millisecond later it is overdue.
        assert_eq!(ranked(&[derived],now-H,now,0,0,MARGIN_AUTO)[0].1,NEXT_NEEDED_BY);
        assert_eq!(ranked(&[derived],now-H+1,now,0,0,MARGIN_AUTO)[0].1,NEXT_NEEDED_OVERDUE);
    }
    // Walk-through 3, M-a: once the open work no longer fits before the deadline the row is inside its work
    // (NEXT_WITHIN_ESTIMATE, which the app words as late); while it still fits inside the margin it is start-soon.
    #[test]
    fn work_that_no_longer_fits_is_within_estimate_at_the_walk_through_moments(){
        let m=60_000u64;let now=100*H;let due=now+90*m;
        // The grant report due 17:00 with 45 minutes of open work: 16:14 still fits, 16:15 fits exactly, 16:30 and 16:45 do not.
        let mut signatures=under(0,task(numeric::NO_PRIORITY,0,None,15,1));signatures[12]=1;
        let rows=[task(2,0,Some(due),15,1),under(0,task(numeric::NO_PRIORITY,0,None,15,1)),signatures,task(1,0,None,15,1)];
        assert_eq!(ranked(&rows,due-46*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_START_SOON,0));
        for minutes_before in [45,30,15]{assert_eq!(ranked(&rows,due-minutes_before*m,now,0,0,MARGIN_AUTO)[0],(1,NEXT_WITHIN_ESTIMATE,0));}
        // A single 15-minute task due 11:00: 10:44 is inside the margin, 10:46 no longer fits.
        let single=|lead:u64|ranked(&[task(3,0,Some(now+lead*m),15,1),task(1,0,None,15,1)],now,now,0,0,MARGIN_AUTO)[0];
        assert_eq!(single(16),(0,NEXT_START_SOON,NONE));assert_eq!(single(14),(0,NEXT_WITHIN_ESTIMATE,NONE));
    }
    // Walk-through 3: among urgent rows with the same deadline, an open agent question that blocks the agent's work
    // (word 20) comes first, so My next task offers the question the urgent notification is about.
    #[test]
    fn a_blocking_agent_question_leads_rows_with_the_same_deadline(){
        let m=60_000u64;let now=100*H;
        // The export project has a fixed deadline in 40 minutes; Write the exporter comes first in the outline, then the question.
        let mut project=task(2,0,Some(now+40*m),15,1);project[19]=1;
        let rows=[project,under(0,task(numeric::NO_PRIORITY,0,None,30,1)),under(0,task(numeric::NO_PRIORITY,0,None,5,1))];
        assert_eq!(ranked(&rows,now,now,0,0,MARGIN_AUTO)[..2],[(1,NEXT_WITHIN_ESTIMATE,0),(2,NEXT_WITHIN_ESTIMATE,0)]);
        let mut asking=rows;asking[2][20]=1;
        assert_eq!(ranked(&asking,now,now,0,0,MARGIN_AUTO)[..2],[(2,NEXT_WITHIN_ESTIMATE,0),(1,NEXT_WITHIN_ESTIMATE,0)]);
        // An earlier deadline still wins over the question, and a question that is not urgent keeps its outline place.
        let mut earlier=asking;earlier[1]=under(0,task(numeric::NO_PRIORITY,0,Some(now+10*m),30,1));
        assert_eq!(ranked(&earlier,now,now,0,0,MARGIN_AUTO)[0].0,1);
        assert_eq!(ranked(&asking,now-24*H,now,0,0,MARGIN_AUTO).iter().map(|r|r.0).collect::<Vec<_>>(),[1,2]);
        // The word is a flag.
        let mut invalid=asking;invalid[2][20]=2;let mut out=vec![88;9];
        assert_eq!(unsafe{next_task_order(invalid.as_ptr().cast(),3,0,0,0,0,0,0,0,out.as_mut_ptr())},NONE);
    }
    #[test]
    fn a_task_set_aside_until_later_waits_until_then(){
        let now=100*H;
        let held=|until:u64,mut r:NextRow|{r[15]=until as u32;r[16]=(until>>32)as u32;r};
        let mut draft=held(now+1,task(1,0,None,15,1));draft[6]=1;let mut incoming=held(now+1,task(1,0,None,15,1));incoming[3]=1;incoming[4]=1;
        let rows=[held(now+1,task(1,0,Some(now-H),1,1)),held(now,task(2,0,None,15,1)),draft,incoming,held(now+1,task(1,1,None,15,1)),task(3,0,None,15,1)];
        assert_eq!(waits_within(&rows,now,0),[WAIT_HELD,WAIT_NONE,WAIT_HELD,WAIT_HELD,WAIT_DONE,WAIT_NONE]);
        assert_eq!(offered(&rows,now,now+H,0,2),[(1,NEXT_PRIORITY),(5,NEXT_PRIORITY)]);
        // Once the hold has passed the task comes back with its own reason.
        assert_eq!(offered(&rows,now+1,now+H,0,2)[0],(0,NEXT_QUICK));
        let rows=[held(now+H,task(1,0,None,15,1)),under(0,task(1,0,None,15,1))];
        assert_eq!(waits_within(&rows,now,0),[WAIT_STEPS,WAIT_HELD]);assert_eq!(offered(&rows,now,now,0,0),[]);
        assert_eq!(offered(&rows,now+H,now+H,0,0),[(1,NEXT_PRIORITY)]);
        // A done or abandoned project passes no hold on.
        let mut done=rows;done[0][1]=1;assert_eq!(offered(&done,now,now,0,0),[(1,NEXT_PRIORITY)]);
    }
    #[test]
    fn a_fixed_deadline_breaks_a_hold_and_a_plain_one_does_not(){
        let m=60_000u64;let now=100*H;
        let held=|mut r:NextRow|{let until=now+10*H;r[15]=until as u32;r[16]=(until>>32)as u32;r};
        let fixed=|mut r:NextRow|{r[19]=1;r};
        // Fixed due in 15 min with 1 min of work: inside the 15-minute margin, offered despite the hold, and not as a quick win.
        let rows=[held(fixed(task(3,0,Some(now+15*m),1,1))),task(1,0,None,15,1)];
        assert_eq!(ranked(&rows,now,now,0,2,MARGIN_AUTO),[(0,NEXT_START_SOON,NONE),(1,NEXT_PRIORITY,NONE)]);
        let mut out=[77;2];assert_eq!(unsafe{next_wait_reasons(rows.as_ptr().cast(),2,now as u32,(now>>32)as u32,0,MARGIN_AUTO,out.as_mut_ptr())},2);assert_eq!(out,[WAIT_NONE;2]);
        // Before the margin it stays held; with no margin it waits until the latest start.
        assert_eq!(ranked(&rows,now-10*m,now,0,2,MARGIN_AUTO)[..1],[(1,NEXT_PRIORITY,NONE)]);
        assert_eq!(ranked(&rows,now,now,0,2,0),[(1,NEXT_PRIORITY,NONE)]);
        // Overdue on a fixed deadline: offered.
        assert_eq!(ranked(&[held(fixed(task(3,0,Some(now-m),15,1)))],now,now,0,0,0),[(0,NEXT_OVERDUE,NONE)]);
        // A derived date (always from a hard deadline) breaks it too, overdue or inside its margin.
        let mut derived=held(task(3,0,Some(now+20*m),15,1));derived[13]=1;assert_eq!(ranked(&[derived],now,now,0,0,MARGIN_AUTO)[0].1,NEXT_NEEDED_BY);
        // A plain due date never breaks a hold, even overdue; nor does a fixed one due later today with an unknown estimate.
        assert_eq!(ranked(&[held(task(3,0,Some(now-m),15,1))],now,now,0,0,MARGIN_AUTO),[]);
        assert_eq!(ranked(&[held(fixed(task(3,0,Some(now+5*H),15,0)))],now,now+6*H,0,0,0),[]);
        // An unknown estimate breaks it once the margin before the deadline itself has arrived.
        assert_eq!(ranked(&[held(fixed(task(3,0,Some(now+15*m),15,0)))],now,now+6*H,0,0,MARGIN_AUTO),[(0,NEXT_DUE_TODAY,NONE)]);
        // A held step inherits a fixed deadline from its parent, so its hold yields.
        let rows=[fixed(task(2,0,Some(now-m),15,1)),under(0,held(task(2,0,None,15,1)))];
        assert_eq!(ranked(&rows,now,now,0,0,0),[(1,NEXT_OVERDUE,0)]);
        // A step with a fixed deadline of its own breaks the hold of the project above it, which a plain one does not.
        let rows=[held(task(2,0,None,15,1)),under(0,fixed(task(2,0,Some(now-m),15,1)))];
        assert_eq!(ranked(&rows,now,now,0,0,0),[(1,NEXT_OVERDUE,NONE)]);
        let rows=[held(task(2,0,None,15,1)),under(0,task(2,0,Some(now-m),15,1))];
        assert_eq!(ranked(&rows,now,now,0,0,0),[]);
    }
}
