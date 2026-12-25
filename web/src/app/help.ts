import{on}from'./dom';
import{showAbout}from'./about';

// The beta has no Help page: Help and ⌘? open About at its keyboard shortcuts.
export function showHelp(invoker:Element|null=document.activeElement):void{
 showAbout(invoker,'shortcuts');
return;
 
}
// In the beta Help sits in the closing Settings menu, so focus returns to Settings, or to the overflow button holding it.
export function bindHelp():void{on('show-help','click',()=>{const help=document.getElementById('show-help'),at=help?.closest('#native-settings-menu')?document.getElementById('native-settings'):help;showHelp(at?.closest('#native-toolbar-overflow')?document.getElementById('native-toolbar-more'):at);});}
