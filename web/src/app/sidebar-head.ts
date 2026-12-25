import type{Workspace}from'../model';
import{escapeHtml as esc}from'../plain-links';
import{SEARCH_SCOPES}from'../search-policy';
import{option}from'../ui';
import{applePlatform}from'../keyboard-shortcuts';
import{orderGlyph}from'./bar-glyphs';
import{FLAT_ORDERS,type Order}from'../orders';
import{completedWindow,followSelection,outlineMode,outlineOrder,prioritySums,searchFilters,searchQuery,showArchivedBranches}from'./state';
import{completedLabel}from'../completed-window';
import{completedViewTitle,completedWhen}from'./completed-when';
import{modeIcon,outlineMenu}from'./outline-menu';
import{TIME_MENU_ITEM}from'./time-view';
import{DIARY_MENU_ITEM}from'./diary-mark';
import{searchPlaceholder,searchStatus,withinChip}from'./outline';
import{available}from'./task-panel';
import{quickFirstRow}from'./quick-first';
import{reviewCount}from'./agent-review';
import{reviewCountText}from'../agent-review';
import{peopleFiltering,peopleMenu,peopleTitle}from'./outline-people';

const STATUS_LABELS={'not-completed':'Open',all:'All',completed:'Completed',review:'Review'} as const;
const SCOPE_LABELS={all:'All',titles:'Titles',notes:'Notes',conversations:'Conversations',action:'Next action',metadata:'Task metadata'} as const;
const check='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3L15 6.5"/></svg>';
// Collapse all: a clean slate, every branch shut and the tree back at its top; its keys, ⌥⇧←, show beside it.
function collapseAllItem():string {
  const caps=applePlatform()?'⌥⇧←':'Alt+Shift+←';
  return `<button type="button" role="menuitem" tabindex="-1" id="collapse-all" data-outline-all="collapse" aria-keyshortcuts="Alt+Shift+ArrowLeft" title="Shut every branch and go back to the top (${caps})"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 9 5-5 5 5M5 16l5-5 5 5"/></svg>Collapse all${`<span class="command-keys" aria-hidden="true">${(applePlatform()?['⌥','⇧','←']:['Alt','Shift','←']).map(k=>`<kbd>${k}</kbd>`).join('')}</span>`}</button>`;
}
const sumsItem=():string=>`<button type="button" role="menuitemcheckbox" aria-checked="${prioritySums}" tabindex="-1" id="show-sums" title="Show how each Priority is worked out" ${outlineOrder()==='priority'?'':'hidden'}>${check}Show sums</button>`;
// The panel's orders, always in view above the list: the Tree, whose picture means only that, and the open tasks by Priority,
// Importance or Urgency, or the blocked ones (../orders.ts), where importances are numbers. Too narrow for all the words, only the chosen one has its.
const ORDER_NAMES:Record<Order,[string,string]>={tree:['Tree','each task under the one it belongs to'],priority:['Priority','open tasks, importance × urgency, highest first'],importance:['Importance','open tasks, most important first'],urgency:['Urgency','open tasks, most urgent first, then longest overdue'],blocked:['Blocked','tasks that can’t be done yet and why, highest Priority first']};
function orderSwitch(w:Workspace):string {
  if(w.priorityPolicy!=='decimal-v1')return '';
  const now=outlineMode()==='review'?null:outlineOrder();
  return `<fieldset id="outline-order" class="outline-order"><legend class="visually-hidden">View</legend>${(['tree',...FLAT_ORDERS]as const).map(o=>`<label><input type="radio" name="outline-order" value="${o}" aria-label="${ORDER_NAMES[o][0]}" title="${ORDER_NAMES[o].join(': ')}" ${o===now?'checked':''}>${orderGlyph(o)}<span>${ORDER_NAMES[o][0]}</span></label>`).join('')}</fieldset>`;
}
const searchIcon='<svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="m12 12 5 5"/></svg>';
function betaSidebarHead(w:Workspace):string {
  followSelection();
  const review=reviewCount();
  const status=`<fieldset id="outline-status" class="outline-filter"><legend class="visually-hidden">Show tasks</legend>${(['not-completed','all','completed','completed-today',...review!==null?['review'] as const:[]] as const).map(value=>`<label><input type="radio" role="menuitemradio" tabindex="-1" name="outline-status" value="${value}" ${value===(outlineOrder()==='tree'?outlineMode():'not-completed')?'checked':''}>${modeIcon(value)}${value==='completed-today'?completedLabel(completedWindow):STATUS_LABELS[value]}${value==='review'&&review?`<span class="review-count" aria-label="${review} to review">${reviewCountText(review)}</span>`:''}</label>`).join('')}</fieldset><div role="separator"></div>${peopleMenu()}`;
  return `<div id="sidebar-search"><label class="search-label"><span class="visually-hidden">Search your tasks</span><span id="search-within-slot" class="search-within-slot">${withinChip()}</span>${searchIcon}<input id="search" type="search" value="${esc(searchQuery)}" placeholder="${esc(searchPlaceholder())}" autocomplete="off"></label><button id="clear-search" type="button" aria-label="Clear search" title="Clear search"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8"/></svg></button></div><div class="outline-head">${orderSwitch(w)}${outlineMenu(`${sumsItem()}${collapseAllItem()}<button type="button" role="menuitemcheckbox" aria-checked="${showArchivedBranches}" tabindex="-1" id="show-archived-branches" ${showArchivedBranches||w.tasks.some(t=>t.archivedAt!==undefined)?'title="Show archived branches"':'disabled title="Nothing is archived"'}>${check}Archived</button><div role="separator"></div>${TIME_MENU_ITEM}${DIARY_MENU_ITEM}`,status,outlineMode(),completedWhen(),peopleTitle()??completedViewTitle(),peopleFiltering())}${review?`<button type="button" class="review-badge"${reviewCountText(review).length>2?' data-long=""':''} data-review-open title="${review} to review" aria-label="Review: ${review} waiting">${reviewCountText(review)}</button>`:''}</div><div class="search-filters" ${searchQuery.length?'':'hidden'}><label class="search-scope ${searchFilters.scope==='all'?'':'scoped'}" title="Search in"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 4.5h13l-5 6v5l-3-1.5v-3.5z"/></svg><select id="search-scope" aria-label="Search in">${SEARCH_SCOPES.map(scope=>option(scope,SCOPE_LABELS[scope],scope===searchFilters.scope)).join('')}</select></label></div><div class="search-tools"><p id="search-status" role="status">${esc(searchStatus())}</p></div>`;
}
// Above the outline: search, the Open/All/Completed filter, search filters and the outline menu.
export function sidebarHead(w:Workspace):string {
  return betaSidebarHead(w);
  
}
export function sidebarStatus(w:Workspace):string {
  return `<div class="sidebar-status"><fieldset id="available" class="time-segments" aria-label="Time available">${[0,5,15,30,60].map(n=>`<label><input type="radio" name="available" value="${n}" aria-label="${n?`${n} min`:'Any'}" ${available===n?'checked':''}><span>${n||'Any'}</span></label>`).join('')}</fieldset>${quickFirstRow()}</div>`;
  
}
