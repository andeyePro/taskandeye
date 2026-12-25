export const COLOURS=['blue','teal','green','purple','pink','orange','red','graphite'] as const;
export type Swatch=typeof COLOURS[number];
export type Hex=`#${string}`;
export const isHex=(x:unknown):x is Hex=>typeof x==='string'&&/^#[0-9a-f]{6}$/.test(x);
export const SWATCH_HEX:Readonly<Record<Swatch,Hex>>={blue:'#2f6eed',teal:'#0f766e',green:'#2e7d32',purple:'#7e3fc1',pink:'#be2a74',orange:'#b45309',red:'#c62828',graphite:'#52525b'};
export const linear=(c:Hex)=>[1,3,5].map(i=>{const x=parseInt(c.slice(i,i+2),16)/255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;}) as [number,number,number];
export const luminance=(c:Hex):number=>{const [r,g,b]=linear(c);return 0.2126*r+0.7152*g+0.0722*b;};
export const contrast=(a:Hex,b:Hex):number=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);};
