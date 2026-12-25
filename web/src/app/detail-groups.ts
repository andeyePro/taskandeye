import{escapeHtml as esc}from'../plain-links';
export function infoTip(id:string,text:string,glyph='ⓘ',kind='info-tip'):string{return `<button type="button" class="${kind}" popovertarget="${id}" aria-label="${esc(text)}" title="${esc(text)}">${glyph}</button><span id="${id}" class="info-tip-text" popover>${esc(text)}</span>`;}
