export const listStays=(naming:{saved:string|null;asked:boolean}|null,to:string|null):boolean=>!!naming&&(to!==null&&to===naming.saved||!naming.asked);
