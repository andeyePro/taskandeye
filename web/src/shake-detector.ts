type Motion={x:number;y:number;z:number;at:number};
export class ShakeDetector{
 private reversals:number[]=[];private axis:'x'|'y'|'z'|null=null;private sign=0;private quietUntil=0;
 constructor(private threshold=12,private needed=4,private window=1000,private coolDown=3000){}
 // True for the sample that completes a shake.
 sample(m:Motion):boolean{
  if(m.at<this.quietUntil)return false;
  const axis=(['x','y','z']as const).reduce((a,b)=>Math.abs(m[b])>Math.abs(m[a])?b:a);
  if(Math.abs(m[axis])<this.threshold)return false;
  const sign=Math.sign(m[axis]);
  if(axis!==this.axis){this.axis=axis;this.sign=sign;this.reversals=[];return false;}
  if(sign===this.sign)return false;
  this.sign=sign;this.reversals=[...this.reversals.filter(at=>m.at-at<=this.window),m.at];
  if(this.reversals.length<this.needed)return false;
  this.reversals=[];this.axis=null;this.quietUntil=m.at+this.coolDown;return true;
 }
}
