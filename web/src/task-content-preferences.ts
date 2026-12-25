// Presentation choices stay outside canonical tasks and device editing drafts.
const sections = {
  details: '#task-details',
  options: '#additional-task-options',
  more: '#more-details',
  estimate: '.estimate-editor',
  dates: '.basic-date-editor',
  metadata: '.metadata-editor',
  planning: '.manual-planning > details:not(.native-source-history)',
  relations: '.relation-editor',
  time: '.manual-time',
  step: '#detail-step',
  plan: '#detail-plan',
  status: '#detail-status',
  timing: '#detail-time',
  links: '#detail-links',
  setup: '#detail-setup',
  history: '#detail-history',
} as const;
const closedGroups = new Set<string>(['plan', 'status', 'timing', 'links', 'setup', 'history']);
type Section = keyof typeof sections;
type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>;
// Beta: the open chip popover or menu, and the control focused in it, carried across a re-render of the same task.
type PopoverState = { popover?: string; focus?: { id: string; value: string; start: number | null; end: number | null } };
type TaskContentState = Partial<Record<Section, boolean>> & PopoverState;

export class TaskContentPreferences {
  private readonly memory = new Map<string, boolean>();
  constructor(private readonly storage: StorageAccess = () => localStorage) {}
  private key(scope: string, section: Section): string {
    return JSON.stringify(['taskandeye-task-content-v1', scope, section]);
  }
  open(scope: string, section: Section): boolean {
    const key = this.key(scope, section);
    if (this.memory.has(key)) return this.memory.get(key)!;
    try {
      const value = this.storage().getItem(key);
      if (value === 'open' || value === 'closed') {
        const open = value === 'open';
        this.memory.set(key, open);
        return open;
      }
    } catch { /* A blocked browser store must not hide new content. */ }
    return this.memory.get(key) ?? (section !== 'details' && section !== 'more' && !closedGroups.has(section) && !(section === 'time'));
  }
  choose(scope: string, section: Section, open: boolean): void {
    const key = this.key(scope, section);
    this.memory.set(key, open);
    try { this.storage().setItem(key, open ? 'open' : 'closed'); }
    catch { /* Keep deliberate choices for this page when persistence fails. */ }
  }
}

export function taskContentState(panel: Element | null): TaskContentState {
  const state: TaskContentState = {};
  for (const [section, selector] of Object.entries(sections)) {
    const details = panel?.querySelector<HTMLDetailsElement>(selector);
    if (details) state[section as Section] = details.open;
  }
  const open = panel?.querySelector<HTMLElement>('.property-popover:not([hidden])'), active = panel?.ownerDocument?.activeElement;
  if (open) state.popover = open.id;
  if (active?.id && active.closest('.task-properties') && panel?.contains(active)) {
    const field = active as HTMLInputElement, typed = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement && !['checkbox', 'radio', 'submit', 'button'].includes(active.type);
    let start: number | null = null, end: number | null = null;
    try { start = field.selectionStart; end = field.selectionEnd; } catch { /* Date and number inputs have no selection. */ }
    state.focus = { id: active.id, value: typed ? field.value : '', start, end };
  }
  return state;
}

// The task card's popovers hang from the chip row, which scrolls away while the attributes and Assign buttons stay stuck to the
// top of the task. So on a wide screen the open one is fixed where its trigger is now, inside the viewport (a rule of a constructed
// style sheet, which a strict Content-Security-Policy allows where an element's own style is not). A phone's sheet needs no place.
const cardPlacement = typeof CSSStyleSheet === 'undefined' || typeof document === 'undefined' ? null : new CSSStyleSheet();
if (cardPlacement) document.adoptedStyleSheets = [...document.adoptedStyleSheets, cardPlacement];

function placeCardPopover(): void {
  const card = document.getElementById('task-properties'), popover = card?.querySelector<HTMLElement>('.property-popover:not([hidden])');
  if (!cardPlacement) return;
  // Measured at its full height below, a scrolled one would lose its place.
  const scrolled = popover?.scrollTop ?? 0;
  cardPlacement.replaceSync('');
  if (!card || !popover || matchMedia('(max-width:759px)').matches) return;
  const opener = anchor ? document.getElementById(anchor) : null;
  const trigger = (opener?.getClientRects().length ? opener : null) ?? [...document.querySelectorAll<HTMLElement>(`[aria-controls="${CSS.escape(popover.id)}"]`)].find(e => e.getClientRects().length) ?? document.getElementById('task-more');
  const box = trigger?.getBoundingClientRect();
  if (!box) return;
  const width = popover.offsetWidth, height = popover.offsetHeight + (popover.scrollHeight - popover.clientHeight), margin = 8;
  // Unscrolled it hangs below the chip row, as before; scrolled, the row has gone and the button's own edge is what is left.
  // The flag's panel, and what is opened from it, hang from the flag itself, over the chips.
  const edge = trigger?.id === 'heading-priority' ? box.bottom : Math.max(box.bottom, card.getBoundingClientRect().bottom), below = innerHeight - edge - 4 - margin, above = box.top - 4 - margin;
  const down = height <= below || below >= above, room = Math.max(120, Math.floor(down ? below : above));
  const shown = Math.min(height, room), top = down ? edge + 4 : box.top - 4 - shown;
  const right = popover.classList.contains('property-menu') || popover.id === 'property-overflow' || trigger?.id === 'heading-priority', left = right ? box.right - width : box.left;
  cardPlacement.replaceSync(`#task-properties>.property-popover:not([hidden]){position:fixed;right:auto;left:${Math.round(Math.max(margin, Math.min(left, innerWidth - width - margin)))}px;top:${Math.round(Math.max(margin, top))}px;max-height:${Math.round(room)}px}`);
  if (popover.scrollTop !== scrolled) popover.scrollTop = scrolled;
}
if (typeof document !== 'undefined') {
  document.addEventListener('scroll', e => { if (!(e.target as Element).closest?.('.property-popover')) placeCardPopover(); }, { capture: true, passive: true });
  addEventListener('resize', placeCardPopover);
}

// The title bar button the open popover was opened from through its menu, by id so a re-render keeps it; null for a chip.
let anchor: string | null = null;
export const popoverAnchor = (): string | null => anchor;
// from: given when a popover is opened, left out when a re-render opens it again (restorePopover).
export function openTaskPopover(panel: ParentNode, id: string | null, from?: string | null): void {
  if (id === null) anchor = null; else if (from !== undefined) anchor = from;
  for (const popover of panel.querySelectorAll<HTMLElement>('.property-popover')) { popover.hidden = popover.id !== id; popover.toggleAttribute('data-from-flag', anchor === 'heading-priority'); }
  for (const trigger of panel.querySelectorAll<HTMLElement>('[aria-controls][aria-expanded]')) trigger.setAttribute('aria-expanded', String(trigger.getAttribute('aria-controls') === id));
  placeCardPopover();
}

function restorePopover(panel: Element, { popover, focus }: PopoverState): void {
  if (popover && panel.querySelector(`#${CSS.escape(popover)}`)) openTaskPopover(panel, popover);
  const document = panel.ownerDocument, field = focus && document.getElementById(focus.id) as HTMLInputElement | null;
  if (!focus || !field || !panel.contains(field) || !field.getClientRects().length || (document.activeElement && document.activeElement !== document.body)) return;
  if (focus.value && field.value !== focus.value) field.value = focus.value;
  field.focus({ preventScroll: true });
  try { if (focus.start !== null && focus.end !== null) field.setSelectionRange(focus.start, focus.end); } catch { /* Not every input has a caret. */ }
}

export function bindTaskContentPreferences(panel: Element, scope: string, preferences: TaskContentPreferences, isCurrent: () => boolean, previous: TaskContentState = {}): void {
  for (const [name, selector] of Object.entries(sections)) {
    const section = name as Section, details = panel.querySelector<HTMLDetailsElement>(selector);
    if (!details) continue;
    details.open = previous[section] ?? preferences.open(scope, section);
    const summary = details.querySelector(':scope > summary');
    summary?.addEventListener('click', event => {
      // Native toggle events also fire for search/focus reveals and initial markup.
      // Only a summary activation records a deliberate preference.
      if (!event.isTrusted || event.defaultPrevented || !isCurrent()) return;
      event.preventDefault();
      details.open = !details.open;
      preferences.choose(scope, section, details.open);
    });
  }
  if (previous.popover || previous.focus) restorePopover(panel, previous);
}
