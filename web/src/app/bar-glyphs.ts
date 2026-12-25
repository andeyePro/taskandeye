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

export const SCHEDULE_GLYPH='<svg class="schedule-glyph" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>';

export type PanelName='side'|'notes'|'messages';
const INSIDE:Record<PanelName,string>={side:'M4 5h.01M4 10h.01M4 15h.01M7.5 5h9M7.5 10h9M7.5 15h9',notes:'M5 2.5h10v15H5zM8 6.5h4M8 9.5h4M8 12.5h2.5',messages:'M4 3.5h12a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 4 3.5z'};
export const panelGlyph=(panel:PanelName):string=>`<svg class="panel-glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="${INSIDE[panel]}"/></svg>`;
