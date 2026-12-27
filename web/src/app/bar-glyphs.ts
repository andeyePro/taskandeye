let drawn=0;
const glyph=(body:string):string=>`<svg class="bar-glyph" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const figure=(x:number,y:number,size:number,text:string|number,fill:string):string=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="800" text-anchor="middle" stroke="none" fill="${fill}" font-family="-apple-system,system-ui,sans-serif">${text}</text>`;

const filling=(d:string,nine:number,foot:number,x:number,y:number,rest:string)=>(level:number|null):string=>{
 if(level===null||level>9)return glyph(`<path d="${d}" fill="currentColor"/>${rest}`);
 const id=`level-${drawn++}`,line=+(foot-(foot-nine)*level/9).toFixed(2),number=(fill:string)=>figure(x,y,10.5,level,fill);
 return glyph(`<defs><clipPath id="${id}-full"><rect y="${line}" width="24" height="24"/></clipPath><clipPath id="${id}-empty"><rect width="24" height="${line}"/></clipPath><mask id="${id}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>${number('#000')}</mask></defs><g clip-path="url(#${id}-full)"><path d="${d}" fill="currentColor" stroke="none" mask="url(#${id}-cut)"/></g><g clip-path="url(#${id}-empty)">${number('currentColor')}</g><path d="${d}"/>${rest}`);
};
// Strength is a kettlebell, ideas a light bulb.
export const bodyGlyph=filling('M7.3 10.2a7.4 7.4 0 1 0 9.4 0z',12,22,12,19.6,'<path d="M7.6 10 6.7 5.4A2.6 2.6 0 0 1 9.3 2.3h5.4a2.6 2.6 0 0 1 2.6 3.1L16.4 10"/>');
export const mindGlyph=filling('M8.7 16.8v-1.3A7 7 0 1 1 15.3 15.5v1.3z',5.4,16.8,12,13.2,'<path d="M9.5 19.6h5M10.8 22.3h2.4"/>');

export function flagGlyph(text:string):string{
 const id=`flag-${drawn++}`,long=text.length>2,wide=/M/.test(text);
 return glyph(`<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>${figure(12.1,long?11.4:12.2,long?wide?7:7.4:9.5,text,'#000')}</mask></defs><path d="M3 22V2.5"/><path d="M3 2.5h20.6l-1.6 6.2 1.6 6.3H3z" fill="currentColor" stroke="none" mask="url(#${id})"/>`);
}

// The side panel's orders, the same picture wherever one is named: the switch, commands, the flag's panel, a row's figure. An
// outline, which its style sheet fills where it is the one chosen; the tree's arrows are the rows' own, never filled, and nor is the blocked ones' sign. The ! is the message box's Urgent too.
const ORDER_PATHS={
 tree:'<path d="m1.8 3.2 3.4 3.4 3.4-3.4M6.8 9.4l3.4 3.4-3.4 3.4M6.8 16.8l3.4 3.4-3.4 3.4" fill="none"/><path d="M12.4 4.9H22M14.6 12.8H22M14.6 20.2H22"/>',
 priority:'<path d="M5 21.5V3h14.5l-2.7 5 2.7 5H5"/>',
 importance:'<path d="M12.0 2.7L14.5 9.4L21.7 9.7L16.1 14.2L18.0 21.2L12.0 17.2L6.0 21.2L7.9 14.2L2.3 9.7L9.5 9.4z"/>',
 urgency:'<path d="M9.7 2.8h4.6l-.9 11.5h-2.8z"/><circle cx="12" cy="19.3" r="2"/>',
 blocked:'<circle cx="12" cy="12" r="9" fill="none"/><path d="m5.7 5.7 12.6 12.6" fill="none"/>',
};
export const orderGlyph=(order:keyof typeof ORDER_PATHS):string=>`<svg class="order-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ORDER_PATHS[order]}</svg>`;

export const treeGlyph=():string=>glyph('<g fill="currentColor" stroke="none"><path d="M2 3.2h7.4L5.7 8.2z"/><path d="M6 10l5 3-5 3zM6 16.8l5 3-5 3z"/></g><path d="M12 5.5h9M14 13h7M14 19.8h7"/>');

export const SCHEDULE_GLYPH='<svg class="schedule-glyph" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>';

export type PanelName='side'|'notes'|'messages';
const INSIDE:Record<PanelName,string>={side:'M4 5h.01M4 10h.01M4 15h.01M7.5 5h9M7.5 10h9M7.5 15h9',notes:'M5 2.5h10v15H5zM8 6.5h4M8 9.5h4M8 12.5h2.5',messages:'M4 3.5h12a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 4 3.5z'};
export const panelGlyph=(panel:PanelName):string=>`<svg class="panel-glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="${INSIDE[panel]}"/></svg>`;
// Next, wherever it is drawn, and what posts a message.
export const NEXT_GLYPH='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7 3 7 7-7 7"/></svg>',POST_GLYPH='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>';

// What is done to a row where it stands (row-bar.ts), as the tree draws it: a row is its circle and its line, and the new one a heavy +, under
// the first at its level, or in from it and joined to it. With a light + and a line of its own, two of four readers new to it saw a list.
const NEW=(at:string):string=>`<path d="${at}" stroke-width="2.6"/>`;
export const taskPageGlyph=():string=>glyph('<rect x="3" y="2.5" width="18" height="19" rx="3"/><circle cx="7.8" cy="7.8" r="1.7"/><path d="M12 7.8h5M7 13h10M7 17h6"/>');
export const newBelowGlyph=():string=>glyph('<circle cx="4.8" cy="4.6" r="2.8"/><path d="M11 4.6H22"/>'+NEW('M6.2 11.2v10.8M.8 16.6h10.8'));
export const newChildGlyph=():string=>glyph('<circle cx="4.2" cy="4.6" r="2.8"/><path d="M10.4 4.6H22M4.2 10.6v4a2 2 0 0 0 2 2h1.2"/>'+NEW('M15.8 11.2v10.8M10.4 16.6h10.8'));
export const moveGlyph=():string=>glyph('<path d="M12 2.6v18.8M2.6 12h18.8M8.8 5.8 12 2.6l3.2 3.2M8.8 18.2l3.2 3.2 3.2-3.2M5.8 8.8 2.6 12l3.2 3.2M18.2 8.8l3.2 3.2-3.2 3.2"/>');
export const moreGlyph=():string=>glyph('<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></g>');
const ARROW={up:'M12 20V4M5.5 10.5 12 4l6.5 6.5',down:'M12 4v16M5.5 13.5 12 20l6.5-6.5',out:'M20 12H4M10.5 5.5 4 12l6.5 6.5',in:'M4 12h16M13.5 5.5 20 12l-6.5 6.5'};
export const arrowGlyph=(way:keyof typeof ARROW):string=>glyph(`<path d="${ARROW[way]}"/>`);
