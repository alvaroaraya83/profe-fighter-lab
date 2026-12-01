(()=>{"use strict";let pack;const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),isFX=k=>k.startsWith("FX");
function img(url){return new Promise((res,rej)=>{const im=new Image;im.onload=()=>res(im);im.onerror=()=>rej(Error("No se pudo cargar "+url));im.src=url})}
function pixels(im){const t=document.createElement("canvas");t.width=im.naturalWidth;t.height=im.naturalHeight;const x=t.getContext("2d",{willReadFrequently:true});x.drawImage(im,0,0);return x.getImageData(0,0,t.width,t.height)}
// Isolate each connected silhouette rather than cutting through adjacent poses.
function components(p,w,h,threshold=150){
 const n=w*h, labels=new Int32Array(n), q=new Int32Array(n), groups=[];
 let id=0;
 for(let i=0;i<n;i++){
  if(labels[i]||p[i*4+3]<=threshold)continue;
  id++;let a=0,b=1,l=w,r=0,t=h,bt=0;labels[i]=id;q[0]=i;
  while(a<b){const j=q[a++],x=j%w,y=(j-x)/w;
   if(x<l)l=x;if(x+1>r)r=x+1;if(y<t)t=y;if(y+1>bt)bt=y+1;
   if(x>0){const z=j-1;if(!labels[z]&&p[z*4+3]>threshold){labels[z]=id;q[b++]=z}}
   if(x+1<w){const z=j+1;if(!labels[z]&&p[z*4+3]>threshold){labels[z]=id;q[b++]=z}}
   if(y>0){const z=j-w;if(!labels[z]&&p[z*4+3]>threshold){labels[z]=id;q[b++]=z}}
   if(y+1<h){const z=j+w;if(!labels[z]&&p[z*4+3]>threshold){labels[z]=id;q[b++]=z}}
  }
  if(b>=Math.max(300,n*.001))groups.push({id,l,r,t,b:bt,area:b});
 }
 return {labels,groups};
}
function frameCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
function isolate(p,w,h,labels,b,k){
 const sw=b.r-b.l,sh=b.b-b.t,c=frameCanvas(sw,sh),ctx=c.getContext("2d"),out=ctx.createImageData(sw,sh),d=out.data,mark=new Uint8Array(sw*sh);
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){let j=(y+b.t)*w+x+b.l,i=y*sw+x;if(labels[j]!==b.id)continue;mark[i]=1;d.set(p.subarray(j*4,j*4+4),i*4)}
 // Strip neutral white matte on exterior only, not interior highlights or shoe soles.
 for(let pass=0;pass<2;pass++){const drop=[];for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=y*sw+x,j=i*4;if(!mark[i])continue;const lo=Math.min(d[j],d[j+1],d[j+2]),hi=Math.max(d[j],d[j+1],d[j+2]);if(lo<218||hi-lo>25)continue;
 if(x===0||y===0||x===sw-1||y===sh-1||!mark[i-1]||!mark[i+1]||!mark[i-sw]||!mark[i+sw])drop.push(i)}
 for(const i of drop){mark[i]=0;d[i*4+3]=0}}
 // Hip anchor: top of blue jeans, independent of arm or kick extension.
 let ax=sw/2;const blues=[];let first=-1;
 for(let y=0;y<sh;y++){const xs=[];for(let x=0;x<sw;x++){const i=y*sw+x,j=i*4;if(mark[i]&&d[j+2]>65&&d[j+2]>1.30*d[j]&&d[j+2]>1.12*d[j+1])xs.push(x)}
 if(xs.length>Math.max(5,sw*.045)){if(first<0)first=y;if(y-first<=Math.max(4,sh*.065))blues.push(...xs);else break}}
 if(blues.length&&sh>sw*.65&&!/^(DWN|REC|HIT05)/.test(k)){blues.sort((a,b)=>a-b);ax=blues[Math.floor(blues.length/2)]}
 ctx.putImageData(out,0,0);return {canvas:c,sx:b.l,sy:b.t,sw,sh,ax,ay:0};
}
function clearExteriorMatte(d,w,h,limit=175,spread=32){
 const n=w*h,seen=new Uint8Array(n),q=new Int32Array(n);let a=0,b=0;
 function add(i){if(seen[i])return;let j=i*4,r=d[j],g=d[j+1],bl=d[j+2],lo=Math.min(r,g,bl),hi=Math.max(r,g,bl);
  if(d[j+3]<=16||(lo>=limit&&hi-lo<=spread)){seen[i]=1;q[b++]=i}}
 for(let x=0;x<w;x++){add(x);add((h-1)*w+x)}
 for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}
 // Include transparent interior gaps between the caps.
 for(let i=0;i<n;i++)if(d[i*4+3]<=16)add(i);
 while(a<b){let i=q[a++],x=i%w,y=(i-x)/w;d[i*4+3]=0;
 if(x>0)add(i-1);if(x<w-1)add(i+1);if(y>0)add(i-w);if(y<h-1)add(i+w)}
 return b;
}
function analyze(im,k,entry,cfg){
 const {width:w,height:h,data:p}=pixels(im);let cols=cfg.cols||entry.grid[0],rows=cfg.rows||entry.grid[1];const frames=[],warnings=[],slices=[];
 if(k==="FX01")clearExteriorMatte(p,w,h,175,35);
 if(k==="FX07")clearExteriorMatte(p,w,h,150,30);
 if(k==="FX01"&&!cfg.cols&&!cfg.rows){
   // Determine row layout from alpha-free horizontal lanes; caps belong together as groups.
   let bands=[],start=-1;for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)if(p[(y*w+x)*4+3]>100)n++;if(n>Math.max(3,w*.002)){if(start<0)start=y}else if(start>=0){if(y-start>h*.07)bands.push([start,y]);start=-1}}
   if(start>=0&&h-start>h*.07)bands.push([start,h]);
   if(bands.length===2&&bands[1][0]-bands[0][1]>h*.035){rows=2;cols=4;}else if(w/h<2.2){rows=2;cols=4;}else{rows=1;cols=8;}
 }

 const scale0=pack.standingHeight/(entry.referenceHeight||1); // one scale for the entire sheet
 if(!isFX(k)){
  const {labels,groups}=components(p,w,h);
  if(groups.length!==cols*rows)throw Error("CUA-"+k+": "+groups.length+" siluetas detectadas; esperadas "+(cols*rows)+". Revisa filas/columnas.");
  groups.sort((a,b)=>(a.t+a.b)-(b.t+b.b));
  for(let r=0;r<rows;r++){const row=groups.slice(r*cols,(r+1)*cols).sort((a,b)=>a.l-b.l),floor=Math.max(...row.map(x=>x.b));
   for(const b of row){const f=isolate(p,w,h,labels,b,k);f.ay=floor-b.t;
    if(entry.anchorMode==="feet"){
      // Use both planted shoes, never the full silhouette width or the crouched height.
      let left=b.r,right=b.l,bottom=b.t;
      const start=Math.max(b.t,b.b-Math.max(12,Math.round(entry.referenceHeight*.075)));
      for(let y=start;y<b.b;y++)for(let x=b.l;x<b.r;x++)if(labels[y*w+x]===b.id){
        left=Math.min(left,x);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1);
      }
      if(right>left){f.ax=(left+right)/2-b.l;f.ay=bottom-b.t;}
    }
    // Maintain full silhouette inside the nominal 480 px cell whenever possible.
    const half=238/scale0;if(entry.anchorMode!=="feet"&&f.sw<=2*half)f.ax=clamp(f.ax,Math.max(0,f.sw-half),Math.min(f.sw,half));
    if(/^(MOV06|ATK09|ATK10|ATK11|ATK12|HIT05)$/.test(k))f.ay=f.sh; frames.push(f)}
  }
  if(k==="MOV06")warnings.push("9 poses reales en la hoja; se conservan todas.");
  if(groups.some(b=>b.l===0||b.r===w||b.t===0||b.b===h))warnings.push("Alguna pose llega al borde de la imagen original; verificar si el dibujo fuente ya estaba cortado.");
  return {im,frames,slices,scale:scale0,warnings,cols,rows,w,h};
 }
 // Effects with multiple detached particles need cell-based crops and stable origin.
 let cw=w/cols,ch=h/rows;
 for(let r=0;r<rows;r++){const y0=Math.round(r*ch),y1=Math.round((r+1)*ch);const cuts=[];
  let edges=Array.from({length:cols+1},(_,i)=>Math.round(i*cw));
  if(k==="FX01"){const hist=new Uint32Array(w);for(let y=y0;y<y1;y++)for(let x=0;x<w;x++)if(p[(y*w+x)*4+3]>80)hist[x]++;
    for(let i=1;i<cols;i++){let best=Infinity,at=edges[i];for(let x=Math.max(edges[i-1]+Math.round(cw*.5),Math.round(i*cw-cw*.24));x<=Math.min(w-1,Math.round(i*cw+cw*.24));x++){let score=hist[x]+Math.abs(x-i*cw)*.12;if(score<best){best=score;at=x}}edges[i]=at;}}
  for(let i=0;i<cols;i++){const x0=edges[i],x1=edges[i+1];cuts.push(x0);
   const sw=x1-x0,sh=y1-y0,can=frameCanvas(sw,sh),cx=can.getContext("2d"),d=cx.createImageData(sw,sh);let any=false;
   for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const j=((y+y0)*w+x+x0)*4,i=(y*sw+x)*4;d.data.set(p.subarray(j,j+4),i);if(d.data[i+3]<8)d.data[i+3]=0;if(d.data[i+3]>25)any=true}
   if(k==="FX01"||k==="FX07")clearExteriorMatte(d.data,sw,sh,k==="FX01"?175:150,35);
   cx.putImageData(d,0,0);if(!any)warnings.push("F"+(frames.length+1)+" vacío");
   frames.push({canvas:can,sx:x0,sy:y0,sw,sh,ax:sw/2,ay:sh/2});
  }cuts.push(w);slices.push({y0,y1,cuts})
 }
 if(entry.unverifiedGrid&&!cfg.cols&&!cfg.rows)warnings.push("FX01: disposición pendiente de confirmación visual.");
 return {im,frames,slices,scale:Math.min(1,420/Math.ceil(cw),320/Math.ceil(ch)),warnings,cols,rows,w,h};
}

const map={idle:"IDLE01",forward:"MOV01",back:"MOV02",run:"MOV03",dash:"MOV04",crouch:"MOV05",jump:"MOV06",block:"BLK01",lowblock:"BLK02",jab:"ATK01",punch:"ATK02",kick:"ATK03",heavykick:"ATK04",lowjab:"ATK05",uppercut:"ATK06",lowkick:"ATK07",sweep:"ATK08",airjab:"ATK09",airpunch:"ATK10",airkick:"ATK11",airheavykick:"ATK12",grab:"GRB01",grab2:"GRB02",hitLight:"HIT01",hitStrong:"HIT02",hitLow:"HIT03",hitGrab:"HIT05",fallBack:"DWN01",fallFront:"DWN02",recoverBack:"REC01",recoverFront:"REC02",dizzy:"DIZ01",entrance:"ENT01",victory:"VIC01",defeat:"LOS01",csp1:"SPC01",csp2:"SPC02",csp3:"SPC03",cUltimate:"ULT01"};
function compactEffects(frames){let boxes=frames.map(f=>{let p=f.canvas.getContext("2d").getImageData(0,0,f.sw,f.sh).data,l=f.sw,r=0,t=f.sh,b=0;for(let y=0;y<f.sh;y++)for(let x=0;x<f.sw;x++)if(p[(y*f.sw+x)*4+3]>24){l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1)}return r>l&&b>t?{l:Math.max(0,l-2),t:Math.max(0,t-2),r:Math.min(f.sw,r+2),b:Math.min(f.sh,b+2)}:null});let w=Math.max(1,...boxes.map(b=>b?b.r-b.l:0)),h=Math.max(1,...boxes.map(b=>b?b.b-b.t:0));return frames.map((f,i)=>{let c=frameCanvas(w,h),b=boxes[i];if(b){let bw=b.r-b.l,bh=b.b-b.t;c.getContext("2d").drawImage(f.canvas,b.l,b.t,bw,bh,(w-bw)/2,(h-bh)/2,bw,bh)}return {...f,canvas:c,sw:w,sh:h,ax:w/2,ay:h/2}})}
// MOV05 source artwork progressively shortens its upper body. Fixed, measured per-pose
// compensation (not height-normalization). Keep both feet on the existing floor anchor.
const crouchScale091=[0.640,0.651,0.668,0.671,0.689,0.699,0.714,0.717];
function calibrateCrouch091(a){
 if(a?.frames.length!==crouchScale091.length)throw Error("MOV05: expected eight poses");
 a.frames.forEach((f,i)=>{f.scaleOverride=crouchScale091[i];});
 return a;
}
function calibrateLow091(all){
 const crouch=all.MOV05.frames.at(-1),block=all.BLK02,sweep=all.ATK08;
 if(block.frames.length!==4||sweep.frames.length!==8)throw Error("BLK02/ATK08: recuento de poses inesperado");
 const bs=[.480,.450,.430,.440],ba=[208,190,197,190];
 block.frames.forEach((f,i)=>{f.scaleOverride=bs[i];f.ax=f.sw*ba[i]/[420,389,394,379][i];f.ay=f.sh});
 // The original first/last sweep poses stand upright; reuse the already calibrated crouch.
 sweep.frames[0]={...crouch};sweep.frames[7]={...crouch};
 const cal=[
  null,{w:290,h:283,s:.80,ax:128},
  {w:344,h:230,s:.78,ax:110,hit:[175,137,344,230]},
  {w:348,h:223,s:.73,ax:105,hit:[145,141,348,223]},
  {w:370,h:246,s:.74,ax:244,hit:[0,164,200,239]},
  {w:391,h:246,s:.80,ax:244,hit:[0,139,217,229]},
  {w:348,h:223,s:.73,ax:105,hit:[145,141,348,223]}
 ];
 for(let i=1;i<=6;i++){
   const f=sweep.frames[i],c=cal[i];f.scaleOverride=c.s;f.ax=f.sw*c.ax/c.w;f.ay=f.sh;
   if(c.hit){const [x0,y0,x1,y1]=c.hit;f.strike=[x0*f.sw/c.w,y0*f.sh/c.h,x1*f.sw/c.w,y1*f.sh/c.h]}
 }
}
async function load(progress=()=>{}){let r=await fetch("PF091-CUANTICO.json?rev=3");if(!r.ok)throw Error("Manifiesto CUA HTTP "+r.status);pack=await r.json();const all={},warnings=[],entries=Object.entries(pack.animations);let done=0;
for(let j=0;j<entries.length;j+=4){await Promise.all(entries.slice(j,j+4).map(async([k,e])=>{let im=await img(pack.base+e.file+"?combat=4");let a=analyze(im,k,e,{});if(a.warnings.length)warnings.push(k+": "+a.warnings.join("; "));all[k]={frames:k==="FX01"||k==="FX05"?compactEffects(a.frames):a.frames,scale:a.scale};progress(++done,entries.length)}))}
calibrateCrouch091(all.MOV05);
calibrateLow091(all);
const out={};for(const [k,v] of Object.entries(map))out[k]=all[v];out.blow=out.punch;out.hitAir=out.hitStrong;for(const k of ["FX01","FX02","FX03","FX04","FX05","FX06","FX07","BASE"])out[k]=all[k];
// Reuse matching terminal frames at recovery joins; no re-scaling each pose.
for(const [r,f] of [["recoverBack","fallBack"],["recoverFront","fallFront"]]){let z=out[f],dest=out[r];let last=z.frames.at(-1);dest.frames[0]={...last,scaleOverride:z.scale};dest.frames[dest.frames.length-1]={...out.idle.frames[0],scaleOverride:out.idle.scale}}
return {animations:out,warnings,count:entries.length}}
window.PFCuantico={load};
})();