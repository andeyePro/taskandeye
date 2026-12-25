export const FOLD_ORDER=['.command-pins','#share-task-link','.task-avatars','#jump-notes','#jump-messages']as const;
// The rule: a title on one line is read whole. Otherwise the icons may take up to a third of the width it has beside ⋯ alone, and may
// not be why it runs past two lines.
export type TitleFit={whole:boolean;width:number;lines:number};
export const titleReadable=(now:TitleFit,alone:Omit<TitleFit,'whole'>):boolean=>now.whole||now.width*3>=alone.width*2&&now.lines<=Math.max(2,alone.lines);
// A title over two lines steps down from its own size, so a long one gives the room back and still reads as the title; it is never cut. The
// names are the two smaller sizes of tokens.css, '' its own.
export const TITLE_SIZES=['','24','21']as const;
export const titleSize=(sizes:readonly string[],linesAt:(size:string)=>number):string=>sizes.find(s=>linesAt(s)<=2)??sizes.at(-1)!;
