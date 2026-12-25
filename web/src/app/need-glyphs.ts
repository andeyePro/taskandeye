// What a task can wait for, the same pictures wherever they show: the chips and the flag's panel (task-properties.ts) and the list.
const icon=(paths:string)=>`<svg viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
export const NEED_GLYPHS={
 needs:icon('<path d="M5.5 3h9M5.5 17h9M6.5 3v2.5L10 10l-3.5 4.5V17M13.5 3v2.5L10 10l3.5 4.5V17"/>'),
 place:icon('<path d="M10 17.5s5.5-5 5.5-9a5.5 5.5 0 0 0-11 0c0 4 5.5 9 5.5 9z"/><circle cx="10" cy="8.5" r="2"/>'),
 device:icon('<rect x="2.5" y="4" width="11" height="8" rx="1"/><path d="M6 15.5h4"/><rect x="13" y="8" width="4.5" height="8.5" rx="1"/>'),
 blocked:icon('<circle cx="10" cy="10" r="7"/><path d="M5 15 15 5"/>'),
 aside:icon('<path d="M15.5 12.5A6.5 6.5 0 0 1 7.5 4.5a6.5 6.5 0 1 0 8 8z"/>'),
 agent:icon('<circle cx="10" cy="6.5" r="3"/><path d="M4 17c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/>'),
 message:icon('<path d="M3 4.5h14v9H9l-3.5 3v-3H3z"/>'),
};
