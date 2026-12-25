import type{Entry,Workspace}from'./model';
export function recordedTimeEntries(w:Workspace):Entry[]{return[...w.entries,...(w.nativeHistoricalTime??[])];}
