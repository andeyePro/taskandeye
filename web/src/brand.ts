import './brand/andeye-eye.js';

declare global {
  interface Window {
    andeyeEye(svg:SVGSVGElement,options:{colour:string;iris:'fill';glyph:'tick';background:string;drawOn:boolean;tickDrawOn:boolean;blink:boolean}):unknown;
  }
}
let logo:SVGSVGElement|null=null;
let unavailable=false,colour='#9b8cff';
export function brandColour(to:string):void{if(to===colour)return;colour=to;if(!logo)return;logo=null;mountBrand(false);}
// Once the animated mark is mounted a redraw moves it back, so the toolbar needs no static image to fetch again.
export const brandMounted=():boolean=>logo!==null;
export function mountBrand(animated=true):void {
  const slot=document.getElementById('brand-logo');if(!slot)return;
  if(logo){slot.replaceChildren(logo);return;}
  if(unavailable)return;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.id='taskandeye-mark';svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
  slot.append(svg);
  try {
    // The beta keeps the mark for the page heading alone, out of sight: nothing of it moves.
    const moves=animated&&false;
    window.andeyeEye(svg,{colour,iris:'fill',glyph:'tick',background:'#f5f5f5',drawOn:moves,tickDrawOn:moves,blink:false});
    logo=svg;slot.replaceChildren(svg);
  } catch {
    // A decorative enhancement must leave the static mark and workspace usable.
    svg.remove();unavailable=true;
  }
}
