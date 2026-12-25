const NONE: u32 = u32::MAX;
const CALENDAR_END: u64 = 315_537_897_599_999;
pub const NODE_WIDTH: usize = 10;
pub const EDGE_WIDTH: usize = 9;
pub const NODE_OUT: usize = 11;
pub const EDGE_OUT: usize = 7;
type Nodes = Vec<[u32; NODE_OUT]>;
type Edges = Vec<[u32; EDGE_OUT]>;
use crate::wide;
fn stamp(present: u32, lo: u32, hi: u32) -> Option<Option<u64>> {
    match present { 0 if lo == 0 && hi == 0 => Some(None), 1 if wide(lo, hi) <= CALENDAR_END => Some(Some(wide(lo, hi))), _ => None }
}
fn earlier(a: Option<u64>, b: Option<u64>) -> Option<u64> { match (a,b) { (Some(a),Some(b)) => Some(a.min(b)), (a,b) => a.or(b) } }
fn later(a: Option<u64>, b: Option<u64>) -> Option<u64> { match (a,b) { (Some(a),Some(b)) => Some(a.max(b)), (a,b) => a.or(b) } }
#[derive(Clone, Copy, Default)]
struct Event { happened: bool, at: Option<u64> }
#[derive(Clone, Copy)]
struct Fold { count: usize, open: usize, stamped: bool, latest: Option<u64> }
impl Default for Fold { fn default() -> Self { Self { count:0, open:0, stamped:true, latest:None } } }
fn reaches(adj: &[Vec<usize>], from: usize, to: usize, seen: &mut [u32], generation: u32) -> bool {
    if from == to { return true; }
    let mut stack=vec![from]; seen[from]=generation;
    while let Some(i)=stack.pop() { for &j in &adj[i] { if j==to { return true; } if seen[j]!=generation { seen[j]=generation; stack.push(j); } } }
    false
}
pub fn evaluate(nodes: &[[u32;NODE_WIDTH]], edges: &[[u32;EDGE_WIDTH]], now: u64) -> Option<(Nodes,Edges)> {
    let n=nodes.len();
    if n>10_000 || edges.len()>20_000 || now>CALENDAR_END { return None; }
    let mut children=vec![Vec::new();n]; let mut stack=Vec::new();
    let mut done=Vec::with_capacity(n); let mut own=Vec::with_capacity(n);
    for (i,r) in nodes.iter().enumerate() {
        if r[1]>2 || r[2]>3 || r[3]>1 { return None; }
        done.push(stamp(r[4],r[5],r[6])?); own.push(stamp(r[7],r[8],r[9])?);
        if r[0]==NONE { stack.push(i); } else { let p=r[0] as usize; if p>=n || p==i { return None; } children[p].push(i); }
    }
    let mut order=Vec::with_capacity(n);
    while let Some(i)=stack.pop() { order.push(i); stack.extend(children[i].iter().copied()); }
    if order.len()!=n { return None; } // Each node has one parent, hence no repeats.
    for e in edges { let lag=wide(e[3],e[4]) as i64; if e[2]>4 || e[5]>1 || e[8]!=0 || wide(e[6],e[7])>CALENDAR_END || !(-3_155_760_000..=3_155_760_000).contains(&lag) { return None; } }
    let mut folds=vec![Fold::default();n]; let mut evidence=vec![None;n];
    let mut started=vec![Event::default();n]; let mut finished=started.clone();
    for &i in order.iter().rev() {
        let mut f=Fold::default(); let mut ev=own[i];
        if nodes[i][1]==1 { ev=earlier(ev,done[i]); }
        for &c in &children[i] {
            if nodes[c][3]==1 { continue; }
            ev=earlier(ev,evidence[c]);
            if nodes[c][2]==3 { f.count+=1; if nodes[c][1]==0 { f.open+=1; } if nodes[c][1]==1 && done[c].is_some() { f.latest=later(f.latest,done[c]); } else { f.stamped=false; } }
            f.count+=folds[c].count; f.open+=folds[c].open; f.stamped &= folds[c].stamped; f.latest=later(f.latest,folds[c].latest);
        }
        folds[i]=f; evidence[i]=ev;
        started[i]=if nodes[i][1]==2 { Event{happened:true,at:None} } else if ev.is_some() { Event{happened:true,at:ev} } else { Event{happened:nodes[i][1]==1,at:if nodes[i][1]==1{done[i]}else{None}} };
        finished[i]=match nodes[i][1] { 1=>Event{happened:true,at:done[i]}, 2=>Event{happened:true,at:None}, _ if f.count>0 && f.open==0=>Event{happened:true,at:if f.stamped{f.latest}else{None}}, _=>Event::default() };
    }
    let mut adj=vec![Vec::new();n*2];
    for i in 0..n { adj[2*i].push(2*i+1); for &c in &children[i] { adj[2*i].push(2*c); if nodes[c][3]==0 && (nodes[c][2]==3 || folds[c].count>0) { adj[2*c+1].push(2*i+1); } } }
    let mut result=vec![[0u32;EDGE_OUT];edges.len()]; let mut admission=Vec::new();
    for (i,e) in edges.iter().enumerate() {
        if e[2]==4 { continue; }
        let flags=u32::from(e[0]==e[1]) | (u32::from(e[0] as usize>=n)<<1) | (u32::from(e[1] as usize>=n)<<2); result[i][5]=flags;
        if flags==0 && e[5]==1 { admission.push(i); }
    }
    admission.sort_unstable_by_key(|&i|(wide(edges[i][6],edges[i][7]),i));
    let mut seen=vec![0u32;n*2];
    for (generation,&i) in admission.iter().rev().enumerate() {
        let e=edges[i]; let from=2*e[0] as usize+usize::from(matches!(e[2],0|2)); let to=2*e[1] as usize+usize::from(matches!(e[2],2|3));
        if reaches(&adj,to,from,&mut seen,generation as u32+1) { result[i][5]|=8; } else { adj[from].push(to); result[i][0]=1; }
    }
    let mut direct_start=vec![false;n]; let mut direct_finish=vec![false;n];
    for (i,e) in edges.iter().enumerate() {
        let r=&mut result[i]; if e[2]==4 || r[5]&7!=0 { continue; }
        let p=e[0] as usize; if nodes[p][1]==2 { r[5]|=16; }
        let gate=if matches!(e[2],0|2) { finished[p] } else { started[p] };
        r[1]=if !gate.happened { 1 } else if let Some(at)=gate.at {
            let adjusted=(i128::from(at)+i128::from(wide(e[3],e[4]) as i64)*1000).clamp(0,i128::from(CALENDAR_END)) as u64;
            if adjusted<=now { 2 } else { r[2]=1; r[3]=adjusted as u32; r[4]=(adjusted>>32) as u32; r[5]|=32; 1 }
        } else { 2 };
        if r[0]==1 && r[1]==1 && nodes[e[1] as usize][1]==0 { let to=e[1] as usize; if matches!(e[2],0|1) { direct_start[to]=true; r[6]=1; } else { direct_finish[to]=true; r[6]=2; } }
    }
    let mut out=vec![[0u32;NODE_OUT];n]; let mut nearest=vec![NONE;n];
    for &i in &order {
        nearest[i]=if nodes[i][0]==NONE { NONE } else { let p=nodes[i][0] as usize; if direct_start[p] { p as u32 } else { nearest[p] } };
        let inherited=if nodes[i][1]==0 { nearest[i] } else { NONE };
        // A closed ancestor can have no direct start block, but a more remote
        // open ancestor can: inheritance must traverse closed intermediates.
        let s=started[i]; let f=finished[i]; let a=s.at.unwrap_or(0); let b=f.at.unwrap_or(0);
        out[i]=[u32::from(s.happened),u32::from(s.at.is_some()),a as u32,(a>>32) as u32,u32::from(f.happened),u32::from(f.at.is_some()),b as u32,(b>>32) as u32,inherited,u32::from(direct_start[i]||inherited!=NONE),u32::from(direct_finish[i])];
    }
    Some((out,result))
}
#[no_mangle]
pub unsafe extern "C" fn evaluate_typed_dependencies(nodes:*const u32,n:u32,edges:*const u32,m:u32,now_lo:u32,now_hi:u32,node_out:*mut u32,edge_out:*mut u32)->u32 {
    if n>10_000 || m>20_000 || n>0&&(nodes.is_null()||node_out.is_null()) || m>0&&(edges.is_null()||edge_out.is_null()) { return NONE; }
    let ns=if n==0 { &[][..] } else { std::slice::from_raw_parts(nodes.cast::<[u32;NODE_WIDTH]>(),n as usize) };
    let es=if m==0 { &[][..] } else { std::slice::from_raw_parts(edges.cast::<[u32;EDGE_WIDTH]>(),m as usize) };
    match evaluate(ns,es,wide(now_lo,now_hi)) { Some((a,b))=>{ if n>0 { std::ptr::copy_nonoverlapping(a.as_ptr().cast::<u32>(),node_out,a.len()*NODE_OUT); } if m>0 { std::ptr::copy_nonoverlapping(b.as_ptr().cast::<u32>(),edge_out,b.len()*EDGE_OUT); } 0 }, None=>NONE }
}

#[cfg(test)] mod tests {
    use super::*;
    fn node(parent:u32,status:u32,caps:u32,excluded:u32,done:Option<u64>,start:Option<u64>)->[u32;10]{let d=done.unwrap_or(0);let s=start.unwrap_or(0);[parent,status,caps,excluded,u32::from(done.is_some()),d as u32,(d>>32)as u32,u32::from(start.is_some()),s as u32,(s>>32)as u32]}
    fn edge(from:u32,to:u32,kind:u32,lag:i64,created:u64)->[u32;9]{[from,to,kind,lag as u32,((lag as u64)>>32)as u32,1,created as u32,(created>>32)as u32,0]}
    #[test] fn event_cycle_order_and_structural_deadlock(){
        let ns=[node(NONE,0,3,0,None,None),node(0,0,3,0,None,None)];
        let (_,es)=evaluate(&ns,&[edge(1,0,0,0,100)],100).unwrap();assert_eq!(es[0][5],8);assert_eq!(es[0][0],0);
        let ns=[node(NONE,0,3,0,None,None);2];let (_,es)=evaluate(&ns,&[edge(0,1,0,0,100),edge(1,0,0,0,100)],100).unwrap();assert_eq!((es[0][0],es[1][0]),(0,1));
        // Opposite node direction is safe when both edges target FINISH.
        let (_,es)=evaluate(&ns,&[edge(0,1,3,0,100),edge(1,0,3,0,100)],100).unwrap();assert_eq!((es[0][0],es[1][0]),(1,1));
    }
    #[test] fn proper_members_evidence_and_exclusion(){
        let mut ns=[node(NONE,0,3,0,None,None),node(0,0,0,0,None,None),node(1,1,3,0,Some(700),Some(500))];
        let (out,_)=evaluate(&ns,&[],1000).unwrap();assert_eq!(&out[0][0..8],&[1,1,500,0,1,1,700,0]);assert_eq!(ns[0][1],0);
        ns[1][3]=1;let(out,_)=evaluate(&ns,&[],1000).unwrap();assert_eq!(out[0][0],0);assert_eq!(out[0][4],0);assert_eq!(out[1][4],1);
        ns[1][3]=0;ns[2][2]=0;let(out,_)=evaluate(&ns,&[],1000).unwrap();assert_eq!(out[0][0],1);assert_eq!(out[0][4],0);
    }
    #[test] fn inheritance_crosses_closed_and_finish_does_not_inherit(){
        let ns=[node(NONE,0,3,0,None,None),node(0,1,3,0,None,None),node(1,0,3,0,None,None),node(NONE,0,3,0,None,None)];
        let(out,es)=evaluate(&ns,&[edge(3,0,0,0,0),edge(3,0,2,0,0)],0).unwrap();assert_eq!(out[0][9],1);assert_eq!(out[1][9],0);assert_eq!(out[2][8],0);assert_eq!(out[2][9],1);assert_eq!(out[0][10],1);assert_eq!(out[2][10],0);assert_eq!((es[0][6],es[1][6]),(1,2));
    }
    #[test] fn missing_stamps_drop_and_signed_calendar_clamp(){
        let mut ns=[node(NONE,1,3,0,Some(CALENDAR_END),None),node(NONE,0,3,0,None,None)];let(mut out,mut es)=evaluate(&ns,&[edge(0,1,0,3_155_760_000,0)],CALENDAR_END-1).unwrap();assert_eq!(out[1][9],1);assert_eq!(wide(es[0][3],es[0][4]),CALENDAR_END);
        ns[0]=node(NONE,2,3,0,Some(100),Some(200));(out,es)=evaluate(&ns,&[edge(0,1,0,3_155_760_000,0)],0).unwrap();assert_eq!(out[1][9],0);assert_eq!(es[0][1],2);assert_eq!(es[0][5],16);
        ns[0]=node(NONE,1,3,0,None,None);assert_eq!(evaluate(&ns,&[edge(0,1,0,1,0)],0).unwrap().1[0][1],2);
        ns[0]=node(NONE,1,3,0,Some(0),None);assert_eq!(evaluate(&ns,&[edge(0,1,0,-3_155_760_000,0)],0).unwrap().1[0][1],2);
    }
    #[test] fn ten_thousand_deep_forest_is_iterative(){
        let ns:Vec<_>=(0..10_000).map(|i|node(if i==0{NONE}else{i-1},if i==9_999{1}else{0},if i==9_999{3}else{0},0,if i==9_999{Some(100)}else{None},None)).collect();let(out,_)=evaluate(&ns,&[],200).unwrap();assert_eq!((out[0][4],out[0][6]),(1,100));
    }
    #[test] fn atomic_abi_refusal_and_empty_tables(){
        let ns=[node(NONE,0,3,0,None,None)];let mut no=[77;11];let mut eo=[88;7];let bad=[edge(0,0,0,3_155_760_001,0)];assert_eq!(unsafe{evaluate_typed_dependencies(ns.as_ptr().cast(),1,bad.as_ptr().cast(),1,0,0,no.as_mut_ptr(),eo.as_mut_ptr())},NONE);assert_eq!(no,[77;11]);assert_eq!(eo,[88;7]);
        assert_eq!(unsafe{evaluate_typed_dependencies(std::ptr::null(),0,std::ptr::null(),0,0,0,std::ptr::null_mut(),std::ptr::null_mut())},0);
        assert!(evaluate(&[node(0,0,3,0,None,None)],&[],0).is_none());assert!(evaluate(&[node(1,0,3,0,None,None),node(0,0,3,0,None,None)],&[],0).is_none());
        let mut bad=ns;bad[0][5]=1;assert!(evaluate(&bad,&[],0).is_none());assert!(evaluate(&ns,&[],CALENDAR_END+1).is_none());
    }
}
