declare global {
 var TASKANDEYE_BETA:boolean|undefined;
 var TASKANDEYE_HOSTED:boolean|undefined;
 var TASKANDEYE_FEEDBACK:boolean|undefined;
 var TASKANDEYE_SOURCE_PUBLIC:boolean|undefined;
 var TASKANDEYE_SOURCE_COMMIT:string|undefined;
 // ../VERSION, as people see it: 27.1, 27.1.1 or 27.2 beta 3.
 var TASKANDEYE_VERSION:string|undefined;
 var TASKANDEYE_PUBLIC_REPO_URL:string|undefined;
}
export const SOURCE_COMMIT=globalThis.TASKANDEYE_SOURCE_COMMIT??'';
export const VERSION=globalThis.TASKANDEYE_VERSION??'';
export const SYNC_LEVEL=2;
// TASKANDEYE_PUBLIC_REPO_URL at build time; the default matches scripts/build-beta.mjs.
export const PUBLIC_REPO_URL=globalThis.TASKANDEYE_PUBLIC_REPO_URL??'https://github.com/andeyePro/taskandeye';
// A release links to its own commit, which stays valid; other builds link to main.
const ref=/^[0-9a-f]{40}$/.test(SOURCE_COMMIT)?SOURCE_COMMIT:'main';
export const ISSUES_URL=`${PUBLIC_REPO_URL}/issues`;
export const SELF_HOST_URL=`${PUBLIC_REPO_URL}/blob/${ref}/web/README.md#static-public-beta`;
export const LICENSE_URL=`${PUBLIC_REPO_URL}/blob/${ref}/LICENSE`;
