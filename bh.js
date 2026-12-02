(function(){
'use strict';
var canvas=document.getElementById('bh');
if(!canvas||!canvas.getContext)return;
var ctx=canvas.getContext('2d');
if(!ctx)return;
var TAU=Math.PI*2,scene=null,visible=true,frameId=null,buildId=null,buildIsIdle=false;
var ship=createEnduranceSprite(384),material=null,atlas=null,readyAt=0;
var TW=1024,TH=256,gas=new Uint8Array(TW*TH),gasRow=0,atlasRow=0;
// Baked Schwarzschild rays; regenerate with tools/generate_bh_lensing.py.
var INNER_RADIUS=3.05,OUTER_RADIUS=10.5,RADIUS_SPAN=OUTER_RADIUS-INNER_RADIUS;
var noiseGrid=new Float32Array(64*256),seed=771;
var littleEndian=new Uint8Array(new Uint32Array([0x11223344]).buffer)[0]===0x44;
var palette=new Uint32Array(4096),mapURL=new URL('bh-lensing.png?v=gargantua-2',document.currentScript.src).href;
for(var n=0;n<noiseGrid.length;n++){seed=(seed*16807)%2147483647;noiseGrid[n]=seed/2147483647;}
for(var p=0;p<palette.length;p++){
  var energy=p/640;
  palette[p]=pack(255*(1-Math.exp(-energy*2.25)),255*(1-Math.exp(-energy*1.55)),255*(1-Math.exp(-energy*.87)),255);
}
function pack(r,g,b,a){return littleEndian?((a<<24)|((b|0)<<16)|((g|0)<<8)|(r|0)):(((r|0)<<24)|((g|0)<<16)|((b|0)<<8)|a);}
function makeCanvas(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function smooth(a,b,x){x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x);}
function noise(x,y,period){
  var ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  var x0=((ix%period)+period)%period,x1=(x0+1)%period,y0=(iy&255)*64,y1=((iy+1)&255)*64;
  var a=noiseGrid[y0+x0],b=noiseGrid[y0+x1],c=noiseGrid[y1+x0],d=noiseGrid[y1+x1];
  return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy;
}
function cancelBuild(){
  if(buildId===null)return;
  if(buildIsIdle)cancelIdleCallback(buildId);else clearTimeout(buildId);
  buildId=null;
}
function scheduleBuild(){
  if(!atlas||material||buildId!==null||!visible||document.hidden)return;
  buildIsIdle=typeof window.requestIdleCallback==='function';
  buildId=buildIsIdle?requestIdleCallback(buildMaterial,{timeout:160}):setTimeout(buildMaterial,16);
}
function gasTextureRow(row){
  var r=row/(TH-1),offset=row*TW;
  for(var u=0;u<TW;u++){
    var a=u/TW;
    // Periodic, sheared turbulence: irregular gas lanes, with no angular seam.
    var warp=noise(a*6+r*4,r*8,6);
    var coarse=noise(a*4+r*3,r*21+warp*1.8,4),medium=noise(a*12+r*9,r*65+warp*4,12);
    var fine=noise(a*32+r*19,r*160+warp*9,32);
    var value=.52*coarse+.32*medium+.16*fine;
    gas[offset+u]=Math.round(255*Math.min(1,.045+Math.pow(value,2.4)*1.8));
  }
}
function decodeAtlasRow(row){
  var out=atlas.output32,data=atlas.data,start=row*atlas.width,end=start+atlas.width;
  for(var pixel=start;pixel<end;pixel++){
    var k=pixel*4,state=data[k+3];
    if(state===1){out[pixel]=pack(0,0,0,255);continue;}
    if(state!==255)continue;
    var radius=INNER_RADIUS+(data[k]*256+data[k+1])/65535*RADIUS_SPAN;
    var outer=1-smooth(8,10.5,radius),inner=smooth(3.05,3.46,radius);
    if(outer<.002)continue;
    var angle=(data[k+2]+.5)/256*TAU;
    var heat=2.6*Math.pow(4/radius,1.65)*inner*outer*(1+.35*Math.cos(angle));
    // The secondary underside image stays subordinate to the broad upper arch.
    heat*=1-.62*smooth(.56,.77,row/atlas.height);
    var i=atlas.count++,radialRow=Math.min(TH-1,Math.round((radius-INNER_RADIUS)/RADIUS_SPAN*(TH-1)));
    atlas.index[i]=pixel;atlas.radial[i]=radialRow;
    atlas.phase[i]=data[k+2]*4+2;atlas.weight[i]=heat*640/255;
    var alpha=Math.round(255*Math.min(1,outer*1.8));
    atlas.alpha[i]=littleEndian?(alpha<<24):alpha;
  }
}
function buildMaterial(deadline){
  buildId=null;
  if(!visible||document.hidden||!atlas||material)return;
  var until=performance.now()+3.5;
  do{
    if(gasRow<TH)gasTextureRow(gasRow++);
    else if(atlasRow<atlas.height)decodeAtlasRow(atlasRow++);
    else{
      material=atlas;atlas=null;material.data=null;
      material.shifts=new Uint16Array(TH);material.blends=new Float32Array(TH);material.speeds=new Float32Array(TH);
      for(var row=0;row<TH;row++)material.speeds[row]=.035*Math.pow(INNER_RADIUS/(INNER_RADIUS+row/(TH-1)*RADIUS_SPAN),1.5);
      renderMaterial(performance.now());
      material.glow=makeCanvas(material.width,material.height);
      var glow=material.glow.getContext('2d');
      glow.filter='blur(5px)';glow.globalAlpha=.55;glow.drawImage(material.canvas,0,0);
      glow.filter='blur(15px)';glow.globalAlpha=.30;glow.drawImage(material.canvas,0,0);
      readyAt=performance.now();break;
    }
  }while(performance.now()<until&&(!deadline||deadline.didTimeout||deadline.timeRemaining()>1));
  scheduleBuild();
}
function renderMaterial(time){
  var m=material;if(!m)return;
  for(var row=0;row<TH;row++){
    var shift=time*m.speeds[row];m.shifts[row]=Math.floor(shift)&1023;m.blends[row]=shift-Math.floor(shift);
  }
  var rgbMask=littleEndian?0x00ffffff:0xffffff00;
  for(var i=0;i<m.count;i++){
    var radial=m.radial[i],base=radial*TW,pos=(m.phase[i]+m.shifts[radial])&1023;
    var a=gas[base+pos],b=gas[base+((pos+1)&1023)];
    var color=Math.min(4095,Math.max(0,((a+(b-a)*m.blends[radial])*m.weight[i])|0));
    m.output32[m.index[i]]=(palette[color]&rgbMask)|m.alpha[i];
  }
  m.context.putImageData(m.output,0,0);
}
var mapImage=new Image();
mapImage.onload=function(){
  var w=mapImage.naturalWidth,h=mapImage.naturalHeight,c=makeCanvas(w,h),t=c.getContext('2d',{willReadFrequently:true});
  t.drawImage(mapImage,0,0);
  var data=t.getImageData(0,0,w,h).data,output=t.createImageData(w,h),length=w*h;
  atlas={width:w,height:h,data:data,canvas:c,context:t,output:output,output32:new Uint32Array(output.data.buffer),count:0,
    index:new Uint32Array(length),radial:new Uint16Array(length),phase:new Uint16Array(length),weight:new Float32Array(length),alpha:new Uint32Array(length)};
  scheduleBuild();
};
mapImage.src=mapURL;

function resizeScene(){
  var bounds=canvas.getBoundingClientRect();if(!bounds.width||!bounds.height)return;
  var density=Math.min(window.devicePixelRatio||1,1.5,900/bounds.width);
  var W=Math.max(1,Math.round(bounds.width*density)),H=Math.max(1,Math.round(bounds.height*density));
  if(scene&&scene.W===W&&scene.H===H)return;
  canvas.width=W;canvas.height=H;
  var s={W:W,H:H,cx:W*.66,cy:H*.52,R:H*.237,seed:7,sparkles:[]};
  s.random=function(){s.seed=(s.seed*16807)%2147483647;return s.seed/2147483647;};
  s.background=makeCanvas(W,H);var b=s.background.getContext('2d');
  var sky=b.createLinearGradient(0,0,W,H);sky.addColorStop(0,'#010309');sky.addColorStop(.6,'#03050a');sky.addColorStop(1,'#070508');
  b.fillStyle=sky;b.fillRect(0,0,W,H);
  // A faint, broken galactic haze gives the empty space depth without a bright halo.
  for(var cloud=0;cloud<16;cloud++){
    var px=W*(cloud/15),py=H*(.82-cloud/30)+Math.sin(cloud*2.1)*H*.12,radius=H*(.25+s.random()*.35);
    var haze=b.createRadialGradient(px,py,0,px,py,radius);
    haze.addColorStop(0,'rgba(77,83,108,'+(.012+s.random()*.02)+')');haze.addColorStop(1,'rgba(0,0,0,0)');
    b.fillStyle=haze;b.fillRect(px-radius,py-radius,radius*2,radius*2);
  }
  for(var star=0;star<400;star++){
    var x=s.random()*W,y=s.random()*H,dx=x-s.cx,dy=y-s.cy,d=Math.hypot(dx,dy);
    if(d<s.R*1.04)continue;
    var lens=1+s.R*s.R*.65/(d*d);x=s.cx+dx*lens;y=s.cy+dy*lens;
    var r=(.16+s.random()*.63)*(W/600),alpha=.10+s.random()*.50,phase=s.random()*TAU;
    b.fillStyle='rgba(201,213,233,'+alpha+')';b.beginPath();b.arc(x,y,r,0,TAU);b.fill();
    if(star%20===0)s.sparkles.push([x,y,r,phase,alpha]);
  }
  s.fallback=makeCanvas(W,H);drawFallback(s.fallback.getContext('2d'),s);
  scene=s;paint(performance.now());syncAnimation();
}
function drawFallback(t,s){
  // Immediate lightweight first frame. The traced, textured image fades in when ready.
  var R=s.R,cx=s.cx,cy=s.cy;
  t.fillStyle='#000';t.beginPath();t.arc(cx,cy,R,0,TAU);t.fill();
  for(var band=17;band>=0;band--){
    var f=band/17,r=R*(1.02+f*.64),alpha=(1-f)*.18;
    t.strokeStyle='rgba(255,'+Math.round(224-f*94)+','+Math.round(173-f*120)+','+alpha+')';
    t.lineWidth=R*.065;t.beginPath();
    t.moveTo(cx-R*3.8,cy+R*.12);
    t.bezierCurveTo(cx-r*1.4,cy+R*.07,cx-r*1.22,cy-r,cx,cy-r);
    t.bezierCurveTo(cx+r*1.22,cy-r,cx+r*1.4,cy+R*.07,cx+R*3.8,cy+R*.12);t.stroke();
    t.globalAlpha=.55;t.beginPath();t.ellipse(cx,cy,R*(1.02+f*.16),R*(1.02+f*.20),0,.08,Math.PI-.08);t.stroke();t.globalAlpha=1;
  }
  var bandGlow=t.createLinearGradient(0,cy-R*.08,0,cy+R*.38);
  bandGlow.addColorStop(0,'rgba(255,231,180,0)');bandGlow.addColorStop(.35,'rgba(255,237,195,.75)');bandGlow.addColorStop(.55,'rgba(227,168,94,.45)');bandGlow.addColorStop(1,'rgba(103,56,28,0)');
  t.fillStyle=bandGlow;t.beginPath();t.ellipse(cx,cy+R*.14,R*3.7,R*.24,0,0,TAU);t.fill();
}
function drawShip(time,s){
  var diameter=s.H*.49,drift=Math.sin(time*.00010);
  ctx.save();ctx.translate(s.W*.22+drift*s.W*.007,s.H*.32+Math.cos(time*.00013)*s.H*.012);
  ctx.rotate(-.32+Math.sin(time*.00008)*.035);ctx.scale(1,.76);ctx.rotate(time*.000055);
  ctx.drawImage(ship,-diameter/2,-diameter/2,diameter,diameter);ctx.restore();
}
function paint(time){
  var s=scene;if(!s)return;
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.drawImage(s.background,0,0);
  s.sparkles.forEach(function(star){
    ctx.fillStyle='rgba(216,227,245,'+((.1+.38*Math.abs(Math.sin(time/2400+star[3])))*star[4])+')';
    ctx.beginPath();ctx.arc(star[0],star[1],star[2],0,TAU);ctx.fill();
  });
  var fade=material?Math.min(1,Math.max(0,(time-readyAt)/320)):0;
  if(fade<1){ctx.globalAlpha=1-fade;ctx.drawImage(s.fallback,0,0);ctx.globalAlpha=1;}
  if(material){
    renderMaterial(time);
    var h=s.H,w=h*material.width/material.height,x=s.cx-w/2,y=s.cy-h/2;
    ctx.globalAlpha=fade;ctx.globalCompositeOperation='lighter';ctx.drawImage(material.glow,x,y,w,h);
    ctx.globalCompositeOperation='source-over';ctx.drawImage(material.canvas,x,y,w,h);ctx.globalAlpha=1;
  }
  drawShip(time,s);
}
function syncAnimation(){
  if(visible&&!document.hidden){if(frameId===null)frameId=requestAnimationFrame(frame);scheduleBuild();}
  else{if(frameId!==null){cancelAnimationFrame(frameId);frameId=null;}cancelBuild();}
}
function frame(time){frameId=null;if(!visible||document.hidden)return;paint(time);syncAnimation();}
if('IntersectionObserver' in window)new IntersectionObserver(function(entries){
  var latest=null;entries.forEach(function(entry){if(entry.target===canvas&&(!latest||entry.time>=latest.time))latest=entry;});
  if(latest){visible=latest.isIntersecting;syncAnimation();}
}).observe(canvas);
document.addEventListener('visibilitychange',syncAnimation);
if('ResizeObserver' in window)new ResizeObserver(resizeScene).observe(canvas);
else window.addEventListener('resize',resizeScene);
resizeScene();

// A small, self-contained Endurance-inspired miniature. Paint once, animate the sprite.
function createEnduranceSprite(size){
  size=size||384;
  var ship=document.createElement('canvas');ship.width=ship.height=size;
  var t=ship.getContext('2d');
  t.translate(size/2,size/2);t.scale(size/384,size/384);
  var TAU=Math.PI*2,ring=126;
  function path(points,fill,stroke,width){
    t.beginPath();t.moveTo(points[0][0],points[0][1]);
    for(var n=1;n<points.length;n++)t.lineTo(points[n][0],points[n][1]);
    t.closePath();if(fill){t.fillStyle=fill;t.fill();}
    if(stroke){t.strokeStyle=stroke;t.lineWidth=width||1;t.stroke();}
  }
  function line(x1,y1,x2,y2,color,width){
    t.beginPath();t.moveTo(x1,y1);t.lineTo(x2,y2);t.strokeStyle=color;t.lineWidth=width;t.stroke();
  }
  function circle(x,y,r,fill,stroke,width){
    t.beginPath();t.arc(x,y,r,0,TAU);t.fillStyle=fill;t.fill();
    if(stroke){t.strokeStyle=stroke;t.lineWidth=width||1;t.stroke();}
  }
  function tube(x1,y1,x2,y2,width){
    line(x1+3,y1+4,x2+3,y2+4,'#111824',width+4);
    line(x1,y1,x2,y2,'#737c83',width);
    line(x1-1,y1-1,x2-1,y2-1,'#d1d2c8',Math.max(1,width*.35));
  }

  // Narrow pressure tunnels keep the open, twelve-pod silhouette readable.
  for(var i=0;i<12;i++){
    var a=i*TAU/12,b=(i+1)*TAU/12;
    tube(Math.sin(a)*ring,-Math.cos(a)*ring,Math.sin(b)*ring,-Math.cos(b)*ring,10);
  }
  // The docking assembly is carried by one articulated boom, not a solid wheel.
  tube(-105,63,-55,33,13);tube(-55,33,-12,9,10);
  t.save();t.translate(-55,33);t.rotate(-.52);
  t.fillStyle='#a4aba8';t.fillRect(-11,-9,22,18);
  line(-6,-9,-6,9,'#e4e0d2',1.5);line(6,-9,6,9,'#343d49',2);t.restore();

  for(var pod=0;pod<12;pod++){
    var angle=pod*TAU/12;
    t.save();t.rotate(angle);t.translate(0,-ring);
    // Squared-off NASA-like modules, with chamfered corners and a dark sidewall.
    path([[-24,-31],[19,-31],[27,-23],[27,32],[-17,32],[-24,25]],'#131b27');
    path([[-24,-30],[18,-30],[24,-24],[24,25],[18,30],[-18,30],[-24,24]],'#6e777d','#0d1421',2);
    var hull=t.createLinearGradient(-24,27,24,-30);
    hull.addColorStop(0,'#777e83');hull.addColorStop(.30,'#b6b9b1');hull.addColorStop(.72,'#e1dfd2');hull.addColorStop(1,'#f4edda');
    path([[-21,-27],[16,-27],[21,-22],[21,22],[16,27],[-16,27],[-21,22]],hull);
    line(-20,-26,15,-26,'#fff5dc',1.7);line(21,-20,21,21,'#e8e3d0',1.2);
    line(-23,-20,-23,22,'#434d59',3);
    // Panel seams, access hatches and instrumentation create scale without a texture request.
    t.strokeStyle='rgba(54,62,69,.55)';t.lineWidth=.8;
    t.strokeRect(-17,-22,32,18);t.strokeRect(-17,0,32,23);
    line(-1,1,-1,22,'rgba(75,81,85,.55)',.8);
    line(-16,12,14,12,'rgba(83,91,94,.6)',.7);
    t.fillStyle='#59656d';t.fillRect(-15,-19,11,12);
    t.fillStyle='#c8cabf';t.fillRect(-13,-17,7,8);
    t.fillStyle='#303d4b';t.fillRect(1,-20,5,4);t.fillRect(9,-20,5,4);
    t.fillStyle='#78858b';t.fillRect(1,-14,5,4);t.fillRect(9,-14,5,4);
    t.fillStyle='#f7edd6';t.fillRect(14,16,2,2);
    if(pod%3===0){
      // Four propulsion/service modules show their characteristic three engine bells.
      t.fillStyle='#18212c';t.fillRect(-17,-23,33,24);
      [[-9,-16],[8,-16],[0,-4]].forEach(function(p){
        var bell=t.createRadialGradient(p[0]-1,p[1]-1,.5,p[0],p[1],6.4);
        bell.addColorStop(0,'#101722');bell.addColorStop(.63,'#333f49');bell.addColorStop(.80,'#d3cbb5');bell.addColorStop(1,'#6b7479');
        circle(p[0],p[1],6.4,bell,'#c7c6b8',.65);
      });
    }else if(pod%3===1){
      t.fillStyle='#35424e';t.fillRect(-17,-22,32,11);
      for(var v=0;v<6;v++)line(-15+v*5,-20,-15+v*5,-13,'#8d9697',.8);
      t.fillStyle='#d8d8cb';t.fillRect(-5,-6,12,8);t.strokeRect(-5,-6,12,8);
    }
    // Recessed side ports and small exterior service boxes.
    t.fillStyle='#222d3b';t.fillRect(-26,2,4,12);t.fillRect(22,-16,5,14);
    t.fillStyle='#adb3ae';t.fillRect(-28,4,3,8);t.fillRect(25,-13,3,8);
    t.restore();
  }

  // Central docking spine and a pair of compact, angular landing craft.
  t.save();t.rotate(-.22);
  path([[-10,-26],[8,-26],[12,25],[5,32],[-9,25]],'#5e6973','#111b28',2);
  t.fillStyle='#c1c8c4';t.fillRect(-7,-23,11,45);
  circle(0,5,13,'#8c969b','#222d3c',3);circle(0,5,8,'#26323f','#d5d4c6',2);
  t.restore();

  function ranger(x,y,angle,scale){
    t.save();t.translate(x,y);t.rotate(angle);t.scale(scale,scale);
    path([[1,-43],[10,-29],[16,-8],[31,18],[25,23],[10,17],[7,28],[-8,28],[-11,17],[-26,23],[-31,18],[-16,-8],[-9,-29]],'#172230');
    path([[0,-43],[8,-27],[12,-7],[27,15],[23,18],[8,13],[5,24],[-6,24],[-9,13],[-24,18],[-27,15],[-13,-7],[-7,-27]],'#c5c9c2','#69767e',1);
    path([[0,-40],[6,-24],[7,11],[0,16],[-7,9],[-6,-24]],'#e9e5d8');
    path([[-5,-24],[5,-24],[7,-14],[-7,-14]],'#1d2b39');
    line(0,-24,0,-14,'#8b9799',1);
    path([[-13,-5],[-25,14],[-11,10]],'#65737e');
    path([[13,-5],[25,14],[11,10]],'#a2adae');
    line(-9,0,9,0,'#75818a',1);line(-7,8,7,8,'#75818a',1);
    t.fillStyle='#283542';t.fillRect(-5,19,4,6);t.fillRect(2,19,4,6);
    t.restore();
  }
  ranger(-8,-19,-.34,.89);
  ranger(26,27,2.70,.67);
  return ship;
}

})();
