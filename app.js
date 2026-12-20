/* Browser-side playback of original CSV results. No model/solver is executed here. */
'use strict';
const $=id=>document.getElementById(id);
// Paper-chart palette shared with ferhannb.github.io: ink = what the vessel did,
// magenta = what was commanded, grey = reference and context lines.
const C={ink:'#1f2a30',ink2:'#4a565d',grid:'#e4ddcc',axis:'#d2c9b5',paper:'#f8f5ec',water:'#fbf9f3',mag:'#a8296f',ref:'#8b8f86'};
const SERIF='"Source Serif 4", Georgia, "Times New Roman", serif';
const font=(px,style='')=>`${style} ${px}px ${SERIF}`.trim();
const configs={
 preview:{file:'tracking_250m_preview.csv',title:'Curvature-Based Path Following',info:'Recorded curvature-preview guidance (250 m preview) with vessel-model response. Original experiment parameters are fixed.',progress:'travelled_m',sigma:'sigma_m',ref:'kappa_ref',cmd:'kappa_cmd',actual:'kappa_actual'},
 ship:{file:'ship_model_closed_loop_tracking.csv',title:'Ship-model curvature tracking',info:'Recorded closed-loop ship-model response with curvature governor and rudder actuation. This is not a LOS run.',progress:'travelled_m',sigma:'sigma_projection_m',ref:'kappa_reference_1pm',cmd:'kappa_command_1pm',actual:'kappa_actual_1pm'},
 waypoint:{file:'closed_loop_tracking.csv',title:'Waypoint curvature tracking',info:'Recorded curvature-based waypoint-tracking path from the reference-generation and tracking study.',progress:'travelled_m',sigma:'sigma_projection_m',ref:'kappa_reference_1pm',cmd:'kappa_command_1pm',actual:null}
};
let experiments={},current='preview',cursor=0,playing=false,frame=0,lastFrame=0,fitBounds=null;
// Nominal route points are defined identically in the three supplied Python examples.
// They are not necessarily points on the curvature-smoothed reference itself.
const waypoints=[{x_m:0,y_m:0},{x_m:2200,y_m:0},{x_m:2200,y_m:1200},{x_m:0,y_m:2200}];
const finite=v=>Number.isFinite(v),num=v=>{const n=Number(v);return v===''?NaN:n;};
function parseCSV(raw){const lines=raw.trim().split(/\r?\n/),keys=lines.shift().split(',');return lines.map(line=>{const cells=line.split(','),row={};keys.forEach((key,i)=>row[key]=key==='saturated'?cells[i]==='True':num(cells[i]));return row;}).filter(r=>finite(r.x_m)&&finite(r.y_m));}
const fmt=(v,n=2)=>finite(v)?v.toFixed(n):'—';
function getCanvas(id){const canvas=$(id),box=canvas.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);canvas.width=Math.max(1,Math.round(box.width*dpr));canvas.height=Math.max(1,Math.round(box.height*dpr));const c=canvas.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);return {c,w:box.width,h:box.height};}
function boundsOf(rows){let minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;for(const r of rows){minx=Math.min(minx,r.x_m);maxx=Math.max(maxx,r.x_m);miny=Math.min(miny,r.y_m);maxy=Math.max(maxy,r.y_m);}const span=Math.max(maxx-minx,maxy-miny,100);return {cx:(maxx+minx)/2,cy:(maxy+miny)/2,span:span*1.18};}
function line(c,points,col,width=2,dash=[]){if(points.length<2)return;c.save();c.setLineDash(dash);c.strokeStyle=col;c.lineWidth=width;c.lineJoin='round';c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();c.restore();}
function drawMap(){const {c,w,h}=getCanvas('map'),data=experiments[current]||[];c.fillStyle=C.water;c.fillRect(0,0,w,h);if(!data.length)return;const pad=28,b=fitBounds||boundsOf([...data,...waypoints]),scale=Math.min((w-2*pad)/b.span,(h-2*pad)/b.span),center=$('follow').checked?data[Math.min(cursor,data.length-1)]:{x_m:b.cx,y_m:b.cy};const xy=r=>[w/2+(r.x_m-center.x_m)*scale,h/2-(r.y_m-center.y_m)*scale];
 // Graticule over the whole view, anchored to world metres, at least ~60 px apart (1-2-5 steps).
 const target=60/scale,p10=Math.pow(10,Math.floor(Math.log10(target))),step=[1,2,5,10].map(m=>m*p10).find(s=>s>=target);
 const wx0=center.x_m-w/2/scale,wx1=center.x_m+w/2/scale,wy0=center.y_m-h/2/scale,wy1=center.y_m+h/2/scale;
 c.strokeStyle=C.grid;c.lineWidth=.7;c.beginPath();
 for(let gx=Math.ceil(wx0/step)*step;gx<=wx1;gx+=step){const px=xy({x_m:gx,y_m:center.y_m})[0];c.moveTo(px,0);c.lineTo(px,h);}
 for(let gy=Math.ceil(wy0/step)*step;gy<=wy1;gy+=step){const py=xy({x_m:center.x_m,y_m:gy})[1];c.moveTo(0,py);c.lineTo(w,py);}
 c.stroke();
 if($('compare').checked)for(const [key,other] of Object.entries(experiments)){
   if(key!==current&&other.length){
     const end=Math.floor(cursor/Math.max(1,data.length-1)*(other.length-1));
     line(c,other.slice(0,end+1).filter((_,i)=>i%Math.max(1,Math.floor(other.length/1500))===0).map(xy),C.ref,1.1);
   }
 }
 if($('waypoints').checked)line(c,waypoints.map(xy),C.mag,1,[6,5]);
 if($('trace').checked)line(c,data.slice(0,cursor+1).map(xy),C.ink,2);
 if($('waypoints').checked){
   c.font=font(12,'italic');c.textAlign='left';c.lineJoin='round';
   for(const [i,wp] of waypoints.entries()){
     const [px,py]=xy(wp);if(px<0||px>w||py<0||py>h)continue;
     c.fillStyle=C.water;c.strokeStyle=C.mag;c.lineWidth=1.4;
     c.beginPath();c.arc(px,py,5,0,Math.PI*2);c.fill();c.stroke();
     c.beginPath();c.arc(px,py,1.5,0,Math.PI*2);c.fillStyle=C.mag;c.fill();
     const ly=Math.max(14,py-9);
     c.lineWidth=3.5;c.strokeStyle=C.water;c.strokeText(`WP${i+1}`,px+9,ly);
     c.fillStyle=C.ink;c.fillText(`WP${i+1}`,px+9,ly);
   }
 }
 const r=data[Math.min(cursor,data.length-1)],[x,y]=xy(r),a=r.chi_rad||0;
 // The bow follows chi: +X = sin(chi), +Y = cos(chi); canvas Y is inverted.
 const fx=Math.sin(a),fy=-Math.cos(a),sx=Math.cos(a),sy=Math.sin(a);
 const hull=[[15,0],[5,7],[-13,7],[-16,4],[-16,-4],[-13,-7],[5,-7]];
 c.beginPath();hull.forEach(([along,across],i)=>{
   const px=x+fx*along+sx*across,py=y+fy*along+sy*across;
   if(i===0)c.moveTo(px,py);else c.lineTo(px,py);
 });c.closePath();c.fillStyle=C.ink;c.strokeStyle=C.water;c.lineWidth=1.5;c.fill();c.stroke();
 c.strokeStyle=C.water;c.lineWidth=1;c.beginPath();c.moveTo(x-fx*6,y-fy*6);c.lineTo(x+fx*10,y+fy*10);c.stroke();
 $('mapBounds').textContent=`X ${fmt(r.x_m,1)} m · Y ${fmt(r.y_m,1)} m · Heading ${fmt(a*180/Math.PI,1)}°`;
}
function chart(id,series){const {c,w,h}=getCanvas(id),data=experiments[current]||[];c.fillStyle=C.paper;c.fillRect(0,0,w,h);if(!data.length)return;
 // A legend only when there is more than one series; it sits above the plot so it never meets the axis label.
 const shown=series.filter(s=>data.some(r=>finite(s.f(r)))),legend=shown.length>1;
 const pad={l:52,r:12,t:legend?28:12,b:24},pw=w-pad.l-pad.r,ph=h-pad.t-pad.b;let min=Infinity,max=-Infinity;for(const s of series)for(const r of data){const v=s.f(r);if(finite(v)){min=Math.min(min,v);max=Math.max(max,v);}}if(!finite(min))return;const range=Math.max(max-min,Math.abs(max)*.04,1e-7),lo=min-range*.10,hi=max+range*.10;
 const yy=v=>pad.t+ph-(v-lo)/(hi-lo)*ph;c.lineWidth=1;c.strokeStyle=C.grid;c.fillStyle=C.ink2;c.font=font(11.5);c.textAlign='right';
 for(let i=0;i<=4;i++){const y=pad.t+i*ph/4;c.beginPath();c.moveTo(pad.l,y);c.lineTo(w-pad.r,y);c.stroke();const value=hi-i*(hi-lo)/4;c.fillText(Math.abs(value)<.01&&value!==0?value.toExponential(1):fmt(value,1),pad.l-6,y+4);}
 if(lo<0&&hi>0){c.strokeStyle=C.axis;c.beginPath();c.moveTo(pad.l,yy(0));c.lineTo(w-pad.r,yy(0));c.stroke();}
 c.textAlign='center';c.font=font(11.5,'italic');c.fillText('progress',pad.l+pw/2,h-6);
 const stride=Math.max(1,Math.floor(data.length/1000));for(const s of series){const pts=[];for(let i=0;i<=cursor;i+=stride){const v=s.f(data[i]);if(finite(v))pts.push([pad.l+pw*i/(data.length-1||1),yy(v)]);}if(cursor%stride!==0){const v=s.f(data[cursor]);if(finite(v))pts.push([pad.l+pw*cursor/(data.length-1||1),yy(v)]);}line(c,pts,s.color,s.width||1.8,s.dash||[]);}
 const x=pad.l+pw*cursor/(data.length-1||1);c.strokeStyle=C.ink;c.lineWidth=1;c.setLineDash([3,3]);c.beginPath();c.moveTo(x,pad.t);c.lineTo(x,pad.t+ph);c.stroke();c.setLineDash([]);
 if(legend){let dx=pad.l;c.font=font(12);c.textAlign='left';for(const s of shown){line(c,[[dx,13],[dx+18,13]],s.color,s.width||1.8,s.dash||[]);dx+=24;c.fillStyle=C.ink2;c.fillText(s.label,dx,17);dx+=c.measureText(s.label).width+16;}}
}
function render(){const data=experiments[current]||[],cfg=configs[current];if(!data.length)return;cursor=Math.max(0,Math.min(data.length-1,Math.round(cursor)));const r=data[cursor];$('seek').max=String(data.length-1);$('seek').value=String(cursor);$('progressLabel').textContent=`${fmt(100*cursor/Math.max(1,data.length-1),1)}%`;$('distance').textContent=`${fmt(r[cfg.progress]/1000,2)} km`;$('error').textContent=`${fmt(r.e_y_m,2)} m`;$('heading').textContent=`${fmt(r.e_chi_rad*180/Math.PI,2)}°`;$('vesselSpeed').textContent=finite(r.speed_mps)?`${fmt(r.speed_mps,2)} m/s`:'—';$('status').textContent=playing?'Replaying':'Recorded data';
 drawMap();chart('errorChart',[{label:'Cross-track',color:C.ink,f:r=>r.e_y_m}]);chart('headingChart',[{label:'Heading error',color:C.ink,f:r=>r.e_chi_rad*180/Math.PI}]);chart('curvatureChart',[{label:'Reference',color:C.ref,dash:[5,4],width:1.4,f:r=>r[cfg.ref]},{label:'Command',color:C.mag,f:r=>r[cfg.cmd]},{label:'Actual',color:C.ink,f:r=>cfg.actual?r[cfg.actual]:NaN}]);chart('rudderChart',[{label:'Rudder',color:C.mag,f:r=>r.rudder_deg}]);}
function setStudy(key){current=key;cursor=0;playing=false;$('play').textContent='▶ Play';fitBounds=null;$('studyTitle').textContent='/ '+configs[key].title;$('studyInfo').textContent=configs[key].info;render();}
function tick(now){if(playing){const data=experiments[current]||[];if(data.length){const step=(now-lastFrame)/1000*Number($('speed').value)*8;frame+=step;const next=Math.floor(frame);if(next>cursor){cursor=Math.min(data.length-1,next);render();}if(cursor>=data.length-1){playing=false;$('play').textContent='▶ Play';render();}}}lastFrame=now;requestAnimationFrame(tick);}
$('study').addEventListener('change',e=>setStudy(e.target.value));$('speed').addEventListener('input',()=>{$('speedValue').textContent=$('speed').value+'×';});$('play').addEventListener('click',()=>{playing=!playing;frame=cursor;$('play').textContent=playing?'Ⅱ Pause':'▶ Play';render();});$('reset').addEventListener('click',()=>{playing=false;cursor=frame=0;$('play').textContent='▶ Play';render();});$('seek').addEventListener('input',()=>{cursor=frame=Number($('seek').value);render();});for(const id of ['trace','waypoints','compare','follow'])$(id).addEventListener('change',render);$('fit').addEventListener('click',()=>{$('follow').checked=false;fitBounds=null;render();});addEventListener('resize',render);
try{
  experiments=window.__recordedExperiments||{};
  for(const key of Object.keys(configs)){
    if(!Array.isArray(experiments[key])||experiments[key].length===0)
      throw new Error(`Missing bundled data for ${key}. Check recorded-data.js.`);
  }
  setStudy('preview');
  requestAnimationFrame(tick);
  // Canvas text uses the web font: redraw once it has loaded.
  document.fonts?.ready.then(render);
}catch(err){
  $('status').textContent='Data loading error';
  $('studyInfo').textContent=err.message;
  console.error(err);
}
