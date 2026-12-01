(()=>{"use strict";
const $=id=>document.getElementById(id), c=$("view"), g=c.getContext("2d"), sheet=$("sheet"), sg=sheet.getContext("2d"), cache=new Map(), configs={}, keys=new Set();
let pack, code="IDLE01", data, index=0, playing=true, loop=true, last=0, elapsed=0, serial=0, face=1, pos=240, auditBusy=false;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), isFX=k=>k.startsWith("FX"), defaults={scale:100,x:0,y:0,fps:10,cols:0,rows:0};
function settings(k){return configs[k]||(configs[k]={...defaults})}
function img(url){return new Promise((res,rej)=>{const im=new Image;im.onload=()=>res(im);im.onerror=()=>rej(Error("No se pudo cargar "+url));im.src=url})}
function pixels(im){const t=document.createElement("canvas");t.width=im.naturalWidth;t.height=im.naturalHeight;const x=t.getContext("2d",{willReadFrequently:true});x.drawImage(im,0,0);return x.getImageData(0,0,t.width,t.height)}
function analyze(im,k,entry,cfg){
 const {width:w,height:h,data:p}=pixels(im), cols=cfg.cols||entry.grid[0],rows=cfg.rows||entry.grid[1],frames=[],warnings=[],slices=[];
 const opaque=(x,y)=>p[(y*w+x)*4+3]>150;
 for(let r=0;r<rows;r++){
  const y0=Math.round(r*h/rows),y1=Math.round((r+1)*h/rows),v=new Uint32Array(w);
  for(let y=y0;y<y1;y++)for(let x=0;x<w;x++)if(opaque(x,y))v[x]++;
  let cuts=[0];
  for(let j=1;j<cols;j++){
   let target=j*w/cols,lo=Math.max(cuts[j-1]+Math.floor(w/cols*.45),Math.floor(target-w/cols*.30)),hi=Math.min(w-1,Math.floor(target+w/cols*.30)),best=Infinity,bx=Math.round(target);
   for(let x=lo;x<=hi;x++){let score=v[x]+.06*Math.abs(x-target);if(score<best){best=score;bx=x}}
   cuts.push(bx);
  }cuts.push(w);
  if(!cfg.cols&&!cfg.rows&&entry.cuts?.[r]?.at(-1)===w)cuts=entry.cuts[r].slice();
  if(k==="FX06"&&w===4352&&cols===8&&rows===1)cuts=Array.from({length:9},(_,i)=>i*544);
  const row=[];
  for(let i=0;i<cols;i++){
   const x0=cuts[i],x1=cuts[i+1];let l=x1,t=y1,rr=x0,b=y0;
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(opaque(x,y)){l=Math.min(l,x);rr=Math.max(rr,x+1);t=Math.min(t,y);b=Math.max(b,y+1)}
   const n=r*cols+i+1;
   if(i&&v[x0]>15)warnings.push("Separación estrecha antes de F"+n);
   if(rr<=l||b<=t){warnings.push("F"+n+" vacío");row.push({sx:x0,sy:y0,sw:x1-x0,sh:y1-y0,ax:(x1-x0)/2,ay:y1-y0,empty:true});continue}
   l=Math.max(x0,l-2);rr=Math.min(x1,rr+2);t=Math.max(y0,t-2);b=Math.min(y1,b+2);
   row.push({sx:l,sy:t,sw:rr-l,sh:b-t,ax:(rr-l)/2,ay:0});
  }
  const floor=Math.max(...row.filter(f=>!f.empty).map(f=>f.sy+f.sh),y0+1);
  row.forEach(f=>{f.ay=floor-f.sy;frames.push(f)});
  slices.push({y0,y1,cuts});
 }
 if(entry.unverifiedGrid&&!cfg.cols&&!cfg.rows)warnings.push("FX01: cuadrícula inicial de 8×1 pendiente de confirmación visual.");
 const scale=isFX(k)?Math.min(1,390/Math.max(...frames.map(f=>f.sw)),300/Math.max(...frames.map(f=>f.sh))):pack.standingHeight/(entry.referenceHeight||frames[0].sh);
 return {im,frames,slices,scale,warnings,cols,rows,w,h};
}
async function load(k){if(cache.has(k))return cache.get(k);const a=pack.animations[k],im=await img(pack.base+a.file);const o=analyze(im,k,a,settings(k));cache.set(k,o);return o}
function controls(){const s=settings(code);for(const k of ["scale","x","y","fps","cols","rows"])$(k).value=s[k];$("loop").checked=loop}
async function choose(k,force=false){if(!pack||!pack.animations[k])return;const token=++serial;code=k;$("animation").value=k;controls();$("status").textContent="Cargando CUA-"+k+"…";if(force)cache.delete(k);data=null;index=0;elapsed=0;try{const next=await load(k);if(token!==serial)return;data=next;$("status").textContent=next.frames.length+" fotogramas · "+next.w+" × "+next.h+" px · "+(next.warnings.length?"revisión de cortes":"sin avisos automáticos");$("warnings").textContent=next.warnings.join(" · ")||"Sin alertas automáticas. Comprueba visualmente cada pose.";$("frame").max=next.frames.length-1;$("frame").value=0;drawSheet();draw()}catch(e){if(token===serial)$("status").textContent=e.message}}
function drawSheet(){if(!data)return;const d=data,ratio=Math.min(1,1000/d.w);sheet.width=Math.round(d.w*ratio);sheet.height=Math.round(d.h*ratio);sg.clearRect(0,0,sheet.width,sheet.height);sg.drawImage(d.im,0,0,sheet.width,sheet.height);sg.strokeStyle="#60e9bc";sg.lineWidth=1;d.slices.forEach(r=>{r.cuts.forEach(x=>{sg.beginPath();sg.moveTo(x*ratio,r.y0*ratio);sg.lineTo(x*ratio,r.y1*ratio);sg.stroke()})});d.frames.forEach((f,i)=>{sg.strokeStyle=i===index?"#ffcc66":"#8d9bb3";sg.strokeRect(f.sx*ratio,f.sy*ratio,f.sw*ratio,f.sh*ratio);sg.fillStyle="#ffdc82";sg.font="12px sans-serif";sg.fillText(String(i+1),f.sx*ratio+2,Math.max(12,f.sy*ratio-2))})}
function draw(){g.clearRect(0,0,480,440);if($("guides").checked){g.strokeStyle="#53758a";g.setLineDash([5,5]);g.beginPath();g.moveTo(0,380);g.lineTo(480,380);g.moveTo(pos,0);g.lineTo(pos,440);g.stroke();g.setLineDash([]);g.strokeStyle="#33495c";g.strokeRect(1,1,478,438)}if(!data)return;const f=data.frames[index],s=settings(code),scale=data.scale*s.scale/100;if(!f)return;const ax=isFX(code)?f.sw/2:f.ax,ay=isFX(code)?f.sh/2:f.ay,baseY=isFX(code)?220:380;g.save();g.translate(pos+s.x,baseY+s.y);g.scale(face,1);g.imageSmoothingEnabled=false;g.drawImage(data.im,f.sx,f.sy,f.sw,f.sh,-ax*scale,-ay*scale,f.sw*scale,f.sh*scale);g.restore();$("frame").value=index;$("frameLabel").textContent=(index+1)+" / "+data.frames.length;$("metrics").textContent="Escala de hoja: "+scale.toFixed(3)+" · recorte "+f.sw+" × "+f.sh+" · ancla "+Math.round(ax)+","+Math.round(ay)}
function step(t){const dt=Math.min(100,t-(last||t));last=t;if(data&&playing){elapsed+=dt;const ms=1000/settings(code).fps;if(elapsed>=ms){const n=Math.floor(elapsed/ms);elapsed%=ms;const end=data.frames.length-1;if(index+n>end){if(loop)index=(index+n)%data.frames.length;else{index=end;playing=false}}else index+=n;drawSheet()}}if(keys.has("ArrowRight")||keys.has("ArrowLeft"))pos=clamp(pos+(keys.has("ArrowRight")?1:-1)*dt*.16,100,380);draw();requestAnimationFrame(step)}
function jump(n){if(!data)return;index=clamp(n,0,data.frames.length-1);playing=false;elapsed=0;drawSheet();draw()}
async function audit(){if(auditBusy)return;auditBusy=true;$("audit").disabled=true;const out=$("auditResult");out.textContent="";let ok=0,flag=0,fail=0;for(const k of Object.keys(pack.animations)){let li=document.createElement("button");li.className="auditItem";li.onclick=()=>choose(k);try{let d=await load(k);ok++;if(d.warnings.length)flag++;li.textContent=k+" · "+d.frames.length+" f · "+(d.warnings.length?"Revisar":"OK técnico");li.dataset.state=d.warnings.length?"warn":"ok"}catch(e){fail++;li.textContent=k+" · Error de carga";li.dataset.state="error"}out.append(li);$("auditStatus").textContent=ok+" cargados · "+flag+" con avisos · "+fail+" errores"}auditBusy=false;$("audit").disabled=false}
function exportConfig(){const o={schema:"pf-cuantico-v091a1-calibration",settings:configs};const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)],{type:"application/json"}));a.download="CUA-calibracion-091a1.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function init(){try{const r=await fetch("PF091-CUANTICO.json",{cache:"no-cache"});if(!r.ok)throw Error("HTTP "+r.status+" al cargar el manifiesto");pack=await r.json();if(pack.schema!=="pf-cuantico-v091a1")throw Error("Manifiesto inválido");for(const k of Object.keys(pack.animations)){$("animation").add(new Option("CUA-"+k,k))}$("count").textContent=Object.keys(pack.animations).length+" recursos registrados";$("animation").onchange=e=>choose(e.target.value);$("play").onclick=()=>{if(!playing&&data&&index===data.frames.length-1&&!loop)index=0;playing=true};$("pause").onclick=()=>playing=false;$("prev").onclick=()=>jump(index-1);$("next").onclick=()=>jump(index+1);$("frame").oninput=e=>jump(+e.target.value);$("loop").onchange=e=>loop=e.target.checked;$("flip").onclick=()=>face*=-1;$("center").onclick=()=>{pos=240;face=1};for(const k of ["scale","x","y","fps"])$(k).oninput=e=>{settings(code)[k]=+e.target.value};for(const k of ["cols","rows"])$(k).onchange=e=>{settings(code)[k]=clamp(Math.floor(+e.target.value||0),0,16);choose(code,true)};$("reset").onclick=()=>{delete configs[code];choose(code,true)};$("audit").onclick=audit;$("export").onclick=exportConfig;$("import").onchange=async e=>{try{const v=JSON.parse(await e.target.files[0].text());if(v.schema!=="pf-cuantico-v091a1-calibration")throw Error("Formato no válido");for(const [k,s] of Object.entries(v.settings||{})){if(!pack.animations[k])continue;configs[k]={scale:clamp(+s.scale||100,40,160),x:clamp(+s.x||0,-120,120),y:clamp(+s.y||0,-100,100),fps:clamp(+s.fps||10,2,24),cols:clamp(Math.floor(+s.cols||0),0,16),rows:clamp(Math.floor(+s.rows||0),0,16)}}cache.clear();choose(code)}catch(err){$("status").textContent=err.message}};document.addEventListener("keydown",e=>{if(/INPUT|SELECT|BUTTON/.test(e.target.tagName))return;if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Space"].includes(e.code))e.preventDefault();if(e.repeat)return;keys.add(e.code);const m={ArrowRight:"MOV01",ArrowLeft:"MOV02",ArrowDown:"MOV05",ArrowUp:"MOV06",Space:"BLK01",KeyJ:"ATK01",KeyU:"ATK02",KeyK:"ATK03",KeyI:"ATK04"};if(m[e.code]){playing=true;choose(m[e.code])}});document.addEventListener("keyup",e=>{keys.delete(e.code);if(["ArrowLeft","ArrowRight","ArrowDown","ArrowUp","Space"].includes(e.code)){playing=true;choose("IDLE01")}});window.addEventListener("blur",()=>keys.clear());await choose("IDLE01");requestAnimationFrame(step)}catch(e){$("status").textContent=e.message}}
init();
})();