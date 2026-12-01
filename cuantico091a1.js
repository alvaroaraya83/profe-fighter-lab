(()=>{"use strict";
const $=id=>document.getElementById(id), c=$("view"), g=c.getContext("2d"), sheet=$("sheet"), sg=sheet.getContext("2d"), cache=new Map(), configs={}, keys=new Set();
let pack, code="IDLE01", data, index=0, playing=true, loop=true, last=0, elapsed=0, serial=0, face=1, pos=240, auditBusy=false;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), isFX=k=>k.startsWith("FX"), defaults={scale:100,x:0,y:0,fps:10,cols:0,rows:0};
function settings(k){return configs[k]||(configs[k]={...defaults})}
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
function analyze(im,k,entry,cfg){
 const {width:w,height:h,data:p}=pixels(im),cols=cfg.cols||entry.grid[0],rows=cfg.rows||entry.grid[1],frames=[],warnings=[],slices=[];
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
    frames.push(f)}
  }
  if(k==="MOV06")warnings.push("9 poses reales en la hoja; se conservan todas.");
  if(groups.some(b=>b.l===0||b.r===w||b.t===0||b.b===h))warnings.push("Alguna pose llega al borde de la imagen original; verificar si el dibujo fuente ya estaba cortado.");
  return {im,frames,slices,scale:scale0,warnings,cols,rows,w,h};
 }
 // Effects with multiple detached particles need cell-based crops and stable origin.
 let cw=w/cols,ch=h/rows;
 for(let r=0;r<rows;r++){const y0=Math.round(r*ch),y1=Math.round((r+1)*ch);const cuts=[];
  for(let i=0;i<cols;i++){const x0=Math.round(i*cw),x1=Math.round((i+1)*cw);cuts.push(x0);
   const sw=x1-x0,sh=y1-y0,can=frameCanvas(sw,sh),cx=can.getContext("2d"),d=cx.createImageData(sw,sh);let any=false;
   for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const j=((y+y0)*w+x+x0)*4,i=(y*sw+x)*4;d.data.set(p.subarray(j,j+4),i);if(d.data[i+3]<8)d.data[i+3]=0;if(d.data[i+3]>25)any=true}
   cx.putImageData(d,0,0);if(!any)warnings.push("F"+(frames.length+1)+" vacío");
   frames.push({canvas:can,sx:x0,sy:y0,sw,sh,ax:sw/2,ay:sh/2});
  }cuts.push(w);slices.push({y0,y1,cuts})
 }
 if(entry.unverifiedGrid&&!cfg.cols&&!cfg.rows)warnings.push("FX01: disposición pendiente de confirmación visual.");
 return {im,frames,slices,scale:Math.min(1,420/Math.ceil(cw),320/Math.ceil(ch)),warnings,cols,rows,w,h};
}
async function load(k){if(cache.has(k))return cache.get(k);const a=pack.animations[k],im=await img(pack.base+a.file+"?rev=3");const o=analyze(im,k,a,settings(k));cache.set(k,o);return o}
function controls(){const s=settings(code);for(const k of ["scale","x","y","fps","cols","rows"])$(k).value=s[k];$("loop").checked=loop&&pack.animations[code].playback!=="hold";$("loop").disabled=pack.animations[code].playback==="hold"}
async function choose(k,force=false){if(!pack||!pack.animations[k])return;const token=++serial;code=k;$("animation").value=k;controls();$("status").textContent="Cargando CUA-"+k+"…";if(force)cache.delete(k);data=null;index=0;elapsed=0;try{const next=await load(k);if(token!==serial)return;data=next;$("status").textContent=next.frames.length+" fotogramas · "+next.w+" × "+next.h+" px · "+(next.warnings.length?"revisión de cortes":"sin avisos automáticos");$("warnings").textContent=next.warnings.join(" · ")||"Sin alertas automáticas. Comprueba visualmente cada pose.";$("frame").max=next.frames.length-1;$("frame").value=0;drawSheet();draw()}catch(e){if(token===serial)$("status").textContent=e.message}}
function drawSheet(){if(!data)return;const d=data,ratio=Math.min(1,1000/d.w);sheet.width=Math.round(d.w*ratio);sheet.height=Math.round(d.h*ratio);sg.clearRect(0,0,sheet.width,sheet.height);sg.drawImage(d.im,0,0,sheet.width,sheet.height);sg.strokeStyle="#60e9bc";sg.lineWidth=1;d.slices.forEach(r=>{r.cuts.forEach(x=>{sg.beginPath();sg.moveTo(x*ratio,r.y0*ratio);sg.lineTo(x*ratio,r.y1*ratio);sg.stroke()})});d.frames.forEach((f,i)=>{sg.strokeStyle=i===index?"#ffcc66":"#8d9bb3";sg.strokeRect(f.sx*ratio,f.sy*ratio,f.sw*ratio,f.sh*ratio);sg.fillStyle="#ffdc82";sg.font="12px sans-serif";sg.fillText(String(i+1),f.sx*ratio+2,Math.max(12,f.sy*ratio-2))})}
function draw(){g.clearRect(0,0,480,440);if($("guides").checked){g.strokeStyle="#53758a";g.setLineDash([5,5]);g.beginPath();g.moveTo(0,380);g.lineTo(480,380);g.moveTo(pos,0);g.lineTo(pos,440);g.stroke();g.setLineDash([]);g.strokeStyle="#33495c";g.strokeRect(1,1,478,438)}if(!data)return;const f=data.frames[index],s=settings(code),scale=data.scale*s.scale/100;if(!f)return;const ax=isFX(code)?f.sw/2:f.ax,ay=isFX(code)?f.sh/2:f.ay,baseY=isFX(code)?220:380;g.save();g.translate(pos+s.x,baseY+s.y);g.scale(face,1);g.imageSmoothingEnabled=true;g.imageSmoothingQuality="high";g.drawImage(f.canvas,-ax*scale,-ay*scale,f.sw*scale,f.sh*scale);g.restore();$("frame").value=index;$("frameLabel").textContent=(index+1)+" / "+data.frames.length;$("metrics").textContent="Escala de hoja: "+scale.toFixed(3)+" · recorte "+f.sw+" × "+f.sh+" · ancla "+Math.round(ax)+","+Math.round(ay)}
function step(t){const dt=Math.min(100,t-(last||t));last=t;if(data&&playing){elapsed+=dt;const ms=1000/clamp(settings(code).fps||10,2,24);if(elapsed>=ms){const n=Math.floor(elapsed/ms);elapsed%=ms;const end=data.frames.length-1;if(index+n>end){if(loop&&pack.animations[code].playback!=="hold")index=(index+n)%data.frames.length;else{index=end;playing=false}}else index+=n;/* update original sheet only on changed frame */ drawSheet()}}if(keys.has("ArrowRight")||keys.has("ArrowLeft"))pos=clamp(pos+(keys.has("ArrowRight")?1:-1)*dt*.16,100,380);draw();requestAnimationFrame(step)}
function jump(n){if(!data)return;index=clamp(n,0,data.frames.length-1);playing=false;elapsed=0;drawSheet();draw()}
async function audit(){if(auditBusy)return;auditBusy=true;$("audit").disabled=true;const out=$("auditResult");out.textContent="";let ok=0,flag=0,fail=0;for(const k of Object.keys(pack.animations)){let li=document.createElement("button");li.className="auditItem";li.onclick=()=>choose(k);try{let d=await load(k);ok++;if(d.warnings.length)flag++;li.textContent=k+" · "+d.frames.length+" f · "+(d.warnings.length?"Revisar":"OK técnico");li.dataset.state=d.warnings.length?"warn":"ok"}catch(e){fail++;li.textContent=k+" · Error de carga";li.dataset.state="error"}out.append(li);$("auditStatus").textContent=ok+" cargados · "+flag+" con avisos · "+fail+" errores"}auditBusy=false;$("audit").disabled=false}
function exportConfig(){const o={schema:"pf-cuantico-v091a1-calibration",settings:configs};const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)],{type:"application/json"}));a.download="CUA-calibracion-091a1.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function init(){try{const r=await fetch("PF091-CUANTICO.json?rev=3",{cache:"no-cache"});if(!r.ok)throw Error("HTTP "+r.status+" al cargar el manifiesto");pack=await r.json();if(pack.schema!=="pf-cuantico-v091a1")throw Error("Manifiesto inválido");for(const k of Object.keys(pack.animations)){$("animation").add(new Option("CUA-"+k,k))}$("count").textContent=Object.keys(pack.animations).length+" recursos registrados";$("animation").onchange=e=>{playing=true;choose(e.target.value)};$("play").onclick=()=>{if(!playing&&data&&index===data.frames.length-1&&(!loop||pack.animations[code].playback==="hold")){index=0;elapsed=0;}playing=true};$("pause").onclick=()=>playing=false;$("prev").onclick=()=>jump(index-1);$("next").onclick=()=>jump(index+1);$("frame").oninput=e=>jump(+e.target.value);$("loop").onchange=e=>loop=e.target.checked;$("flip").onclick=()=>face*=-1;$("center").onclick=()=>{pos=240;face=1};for(const k of ["scale","x","y","fps"])$(k).oninput=e=>{settings(code)[k]=+e.target.value};for(const k of ["cols","rows"])$(k).onchange=e=>{settings(code)[k]=clamp(Math.floor(+e.target.value||0),0,16);choose(code,true)};$("reset").onclick=()=>{delete configs[code];choose(code,true)};$("audit").onclick=audit;$("export").onclick=exportConfig;$("import").onchange=async e=>{try{const v=JSON.parse(await e.target.files[0].text());if(v.schema!=="pf-cuantico-v091a1-calibration")throw Error("Formato no válido");for(const [k,s] of Object.entries(v.settings||{})){if(!pack.animations[k])continue;configs[k]={scale:clamp(+s.scale||100,40,160),x:clamp(+s.x||0,-120,120),y:clamp(+s.y||0,-100,100),fps:clamp(+s.fps||10,2,24),cols:clamp(Math.floor(+s.cols||0),0,16),rows:clamp(Math.floor(+s.rows||0),0,16)}}cache.clear();choose(code)}catch(err){$("status").textContent=err.message}};document.addEventListener("keydown",e=>{if(/INPUT|SELECT|BUTTON/.test(e.target.tagName))return;if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Space"].includes(e.code))e.preventDefault();if(e.repeat)return;keys.add(e.code);const m={ArrowRight:"MOV01",ArrowLeft:"MOV02",ArrowDown:"MOV05",ArrowUp:"MOV06",Space:"BLK01",KeyJ:"ATK01",KeyU:"ATK02",KeyK:"ATK03",KeyI:"ATK04"};if(m[e.code]){playing=true;choose(m[e.code])}});document.addEventListener("keyup",e=>{keys.delete(e.code);if(["ArrowLeft","ArrowRight","ArrowDown","ArrowUp","Space"].includes(e.code)){playing=true;choose("IDLE01")}});window.addEventListener("blur",()=>keys.clear());await choose("IDLE01");requestAnimationFrame(step)}catch(e){$("status").textContent=e.message}}
init();
})();