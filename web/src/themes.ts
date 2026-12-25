import{SWATCH_HEX,isHex,type Hex}from'./colour';
export const COLOURS=[
 ['accent','Buttons'],['page','Page'],['side','Side panel'],['ink','Words'],['wash','Highlight'],['icon','Task&I icon'],
] as const;
const GRADIENTS=[['page2','Page fades to'],['side2','Side panel fades to'],['accent2','Buttons fade to']] as const;
const MORE_COLOURS=[
 ['soft','Quiet words'],['raised','Menus and sheets'],['field','Boxes'],['line','Lines'],['edge','Box edges'],
 ['danger','Late and delete'],['warn','Warnings'],['ok','Done'],['mark','Search matches'],['mode','Next’s mode'],
] as const;
type ColourName=(typeof COLOURS)[number][0]|(typeof GRADIENTS)[number][0]|(typeof MORE_COLOURS)[number][0];
export const COLOUR_NAMES:readonly ColourName[]=[...COLOURS,...GRADIENTS,...MORE_COLOURS].map(c=>c[0]);
const FONTS={
 system:['System','-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'],
 rounded:['Rounded','ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN",Quicksand,Nunito,system-ui,sans-serif'],
 humanist:['Humanist','Optima,Candara,"Gill Sans","Noto Sans",sans-serif'],
 geometric:['Geometric','"Avenir Next",Avenir,Futura,"Century Gothic",Montserrat,sans-serif'],
 serif:['Serif','ui-serif,"New York",Charter,Georgia,"Times New Roman",serif'],
 mono:['Typewriter','ui-monospace,SFMono-Regular,Menlo,Consolas,monospace'],
} as const;
const SIZES={small:['Small',.9],normal:['Normal',1],large:['Large',1.125],larger:['Larger',1.25]} as const;
const LINES={thin:['Thin',.5],normal:['Normal',1],thick:['Thick',2]} as const;
const CORNERS={square:['Square',0],normal:['Normal',1],round:['Round',1.75]} as const;
const CHOICES={font:FONTS,size:SIZES,line:LINES,corner:CORNERS} as const;
export type Colours=Partial<Record<ColourName,Hex>>;
export type Theme={name:string;by?:string;from?:string;light:Colours;dark:Colours;font?:keyof typeof FONTS;size?:keyof typeof SIZES;line?:keyof typeof LINES;corner?:keyof typeof CORNERS;tasks?:Hex[]};
const PALETTE_SIZE=8,NAME_LENGTH=40;
export const TASK_PALETTE:readonly Hex[]=(['blue','teal','green','orange','red','pink','purple','graphite'] as const).map(c=>SWATCH_HEX[c]);

// A name as shown: no control, direction or invisible characters, so one person's name cannot be drawn as another's.
const cleanName=(x:unknown,most=NAME_LENGTH):string=>typeof x==='string'?[...x.slice(0,400).replace(/[\p{C}\p{Zl}\p{Zp}]/gu,'').replace(/\s+/g,' ').trim()].slice(0,most).join('').trim():'';
const plain=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
function readColours(x:unknown):Colours|null{
 if(x===undefined)return{};if(!plain(x))return null;
 const out:Colours={};
 for(const name of COLOUR_NAMES)if(Object.hasOwn(x,name)){const v=x[name];if(!isHex(v))return null;out[name]=v;}
 return out;
}
export function readTheme(x:unknown):Theme|null{
 if(!plain(x))return null;
 const name=cleanName(x.name),light=readColours(x.light),dark=readColours(x.dark);if(!name||!light||!dark)return null;
 const out:Record<string,unknown>={name};
 for(const[key,most]of[['by',NAME_LENGTH],['from',90]] as const)if(x[key]!==undefined){if(typeof x[key]!=='string')return null;const v=cleanName(x[key],most);if(v)out[key]=v;}
 out.light=light;out.dark=dark;
 for(const key of ['font','size','line','corner'] as const)if(x[key]!==undefined){if(typeof x[key]!=='string'||!Object.hasOwn(CHOICES[key],x[key]))return null;out[key]=x[key];}
 if(x.tasks!==undefined){if(!Array.isArray(x.tasks)||x.tasks.length!==PALETTE_SIZE||!x.tasks.every(isHex))return null;out.tasks=[...x.tasks];}
 return out as Theme;
}

type Base=Record<Exclude<ColourName,'page2'|'side2'|'accent2'>|'accentInk'|'blue'|'accentDeep'|'dangerFill',Hex>;
const parts=(c:Hex)=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
export const mix=(a:Hex,b:Hex,k:number):Hex=>{const y=parts(b);return `#${parts(a).map((x,i)=>Math.round(x+(y[i]!-x)*k).toString(16).padStart(2,'0')).join('')}` as Hex;};
// c moved towards `to` by the least that makes it do; `to` itself where nothing before it does.
// c made lighter or darker by the least that makes it do, and by how much.
// A fade as it is drawn, sampled: between two colours it can be darker than both.
// Words read at 4.5:1 or better and what a box or button is known by at 3:1 (WCAG 2.2, 1.4.3 and 1.4.11), as design-tokens.test.mjs
// asks of the app's own colours.
export const WORDS=4.5,SHAPES=3;
export type Resolved=Base&{onAccent:Hex;page2?:Hex;side2?:Hex;accent2?:Hex;dark:boolean;grounds:readonly Hex[];moved:ReadonlySet<ColourName>};

export const BUILT_IN:readonly(Theme&{id:string})[]=[
 {id:'task-and-i',name:'Task&I',by:'andeye',light:{},dark:{}},
 {id:'paper',name:'Paper',by:'andeye',font:'serif',light:{page:'#fbf6ea',side:'#f3ebd9',ink:'#2b2416',accent:'#8a4b1f',icon:'#b0692f'},dark:{page:'#1f1a13',side:'#272118',ink:'#f1e7d3',accent:'#a85f2a',icon:'#d99a5b'},tasks:['#3d6b8c','#4f7a5b','#7d7a2e','#b0692f','#a8402f','#9c4a6b','#6b5a94','#6b6255']},
 {id:'harbour',name:'Harbour',by:'andeye',light:{page:'#f7fafc',side:'#e6eef4',ink:'#10222f',accent:'#0b6394',icon:'#1c86bf'},dark:{page:'#0d1820',side:'#13222d',ink:'#e6f0f6',accent:'#1878ad',icon:'#5bb8e6'}},
 {id:'moss',name:'Moss',by:'andeye',corner:'round',font:'rounded',light:{page:'#fafbf5',side:'#edf1e2',ink:'#1b2415',accent:'#3f6b2a',icon:'#6a9a4c'},dark:{page:'#131810',side:'#1b2216',ink:'#ecf2e4',accent:'#4a7a33',icon:'#96c878'}},
 {id:'dusk',name:'Dusk',by:'andeye',font:'geometric',light:{page:'#fff8f6',page2:'#f1e6fb',side:'#fbe7e3',side2:'#e6dcf7',ink:'#2c1a33',accent:'#b0305f',accent2:'#7a3fb0',icon:'#d1497f'},dark:{page:'#1c1224',page2:'#0f1026',side:'#291833',side2:'#171536',ink:'#f6ebf5',accent:'#b9396d',accent2:'#7a45b8',icon:'#f07aa8'}},
 {id:'terminal',name:'Terminal',by:'andeye',font:'mono',corner:'square',light:{page:'#f4f7f2',side:'#e8eee4',ink:'#0c1f10',accent:'#1b6b2f',icon:'#1b6b2f'},dark:{page:'#070b08',side:'#0d140f',ink:'#c9f2cf',accent:'#4cd964',icon:'#4cd964'}},
 {id:'bold',name:'Bold',by:'andeye',line:'thick',size:'large',light:{page:'#ffffff',side:'#ffffff',ink:'#000000',soft:'#2b2b2b',line:'#000000',edge:'#000000',accent:'#1a1aa8',icon:'#1a1aa8'},dark:{page:'#000000',side:'#000000',ink:'#ffffff',soft:'#dddddd',line:'#ffffff',edge:'#ffffff',accent:'#ffd400',icon:'#ffd400'}},
];
