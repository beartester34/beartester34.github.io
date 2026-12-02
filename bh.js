(function(){
'use strict';
var canvas=document.getElementById('bh');
if(!canvas||!canvas.getContext)return;
var ctx=canvas.getContext('2d');
if(!ctx)return;
var TAU=Math.PI*2,scene=null,visible=true,frameId=null,buildId=null,buildIsIdle=false;
var ship=createEnduranceSprite(384);

function makeCanvas(w,h){var c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function cancelBuild(){
  if(buildId===null)return;
  if(buildIsIdle)cancelIdleCallback(buildId);else clearTimeout(buildId);
  buildId=null;
}
function half(context,top,s){context.beginPath();context.rect(0,top?0:s.cy,s.W,top?s.cy:s.H-s.cy);context.clip();}
function mask(context,image){context.globalCompositeOperation='destination-in';context.drawImage(image,0,0);context.globalCompositeOperation='source-over';}

function resizeScene(){
  var bounds=canvas.getBoundingClientRect();
  if(!bounds.width||!bounds.height)return;
  // The banner is decorative: cap oversampling instead of painting 1200px on every phone.
  var density=Math.min(window.devicePixelRatio||1,1.5,900/bounds.width);
  var W=Math.max(1,Math.round(bounds.width*density)),H=Math.max(1,Math.round(bounds.height*density));
  if(scene&&scene.W===W&&scene.H===H)return;
  cancelBuild();canvas.width=W;canvas.height=H;
  var s={W:W,H:H,cx:W*.64,cy:H*.5,R:H*.19,tilt:.17,layers:[],job:null,seed:7};
  s.DR=s.R*4.4;s.scale=W/600;
  s.random=function(){s.seed=(s.seed*16807)%2147483647;return s.seed/2147483647;};
  s.background=makeCanvas(W,H);var b=s.background.getContext('2d');
  var g=b.createLinearGradient(0,0,W,H);g.addColorStop(0,'#01030b');g.addColorStop(.6,'#050a1a');g.addColorStop(1,'#0d0812');
  b.fillStyle=g;b.fillRect(0,0,W,H);
  [[W*.15,H*.3,H*.9,'rgba(34,63,135,.17)'],[W*.35,H*.85,H*.7,'rgba(83,49,108,.10)'],[W*.9,H*.15,H*.6,'rgba(91,64,36,.12)']].forEach(function(n){
    var glow=b.createRadialGradient(n[0],n[1],0,n[0],n[1],n[2]);glow.addColorStop(0,n[3]);glow.addColorStop(1,'rgba(0,0,0,0)');b.fillStyle=glow;b.fillRect(0,0,W,H);
  });
  // Most stars are fixed artwork. Only a few highlights need repainting each frame.
  s.sparkles=[];
  for(var i=0;i<300;i++){
    var px=s.random()*W,py=s.random()*H,dx=px-s.cx,dy=py-s.cy,d=Math.hypot(dx,dy);
    if(d<s.R*1.3)continue;
    var lens=1+s.R*s.R*1.4/(d*d),radius=(.25+s.random()*.75)*s.scale,phase=s.random()*TAU,alpha=.17+s.random()*.5;
    px=s.cx+dx*lens;py=s.cy+dy*lens;
    b.fillStyle='rgba(207,219,239,'+alpha+')';b.beginPath();b.arc(px,py,radius,0,TAU);b.fill();
    if(i%12===0)s.sparkles.push([px,py,radius,phase,alpha]);
  }
  var halo=b.createRadialGradient(s.cx,s.cy,s.R,s.cx,s.cy,s.R*5);
  halo.addColorStop(0,'rgba(245,179,95,.24)');halo.addColorStop(.3,'rgba(178,100,47,.07)');halo.addColorStop(1,'rgba(0,0,0,0)');
  b.fillStyle=halo;b.fillRect(0,0,W,H);

  // A complete inexpensive disk is visible immediately, while detailed textures refine it.
  s.baseDisk=makeCanvas(W,H);var base=s.baseDisk.getContext('2d');
  base.translate(s.cx,s.cy);base.scale(1,s.tilt);
  var disk=base.createRadialGradient(0,0,s.R*1.05,0,0,s.DR);
  disk.addColorStop(0,'rgba(255,249,224,0)');disk.addColorStop(.045,'rgba(255,240,201,.7)');
  disk.addColorStop(.20,'rgba(235,172,90,.38)');disk.addColorStop(.62,'rgba(158,80,38,.15)');disk.addColorStop(1,'rgba(0,0,0,0)');
  base.fillStyle=disk;base.fillRect(-s.DR,-s.DR,s.DR*2,s.DR*2);

  s.beamMask=makeCanvas(W,H);var beam=s.beamMask.getContext('2d');
  var light=beam.createLinearGradient(s.cx-s.DR,0,s.cx+s.DR,0);
  light.addColorStop(0,'rgba(0,0,0,1)');light.addColorStop(.45,'rgba(0,0,0,.95)');light.addColorStop(1,'rgba(0,0,0,.45)');
  beam.fillStyle=light;beam.fillRect(0,0,W,H);
  s.lensMask=makeCanvas(W,H);var lm=s.lensMask.getContext('2d');
  var lensGlow=lm.createRadialGradient(s.cx,s.cy,s.R,s.cx,s.cy,s.R*1.9);
  lensGlow.addColorStop(0,'rgba(0,0,0,1)');lensGlow.addColorStop(.5,'rgba(0,0,0,.6)');lensGlow.addColorStop(1,'rgba(0,0,0,0)');
  lm.fillStyle=lensGlow;lm.fillRect(0,0,W,H);
  var P=Math.ceil(s.R*2.4);s.horizon=makeCanvas(P,P);var h=s.horizon.getContext('2d'),center=P/2;
  h.fillStyle='#000';h.beginPath();h.arc(center,center,s.R*.985,0,TAU);h.fill();
  h.globalCompositeOperation='lighter';var rim=h.createRadialGradient(center,center,s.R*.97,center,center,s.R*1.12);
  rim.addColorStop(0,'rgba(255,255,255,0)');rim.addColorStop(.2,'rgba(255,246,222,.95)');rim.addColorStop(.45,'rgba(246,180,104,.32)');rim.addColorStop(1,'rgba(0,0,0,0)');
  h.fillStyle=rim;h.beginPath();h.arc(center,center,s.R*1.12,0,TAU);h.fill();
  s.scratch=makeCanvas(W,H);s.scratchContext=s.scratch.getContext('2d');
  s.specs=[{r0:s.R*1.35,r1:s.R*2.2,speed:.0042},{r0:s.R*1.9,r1:s.R*3.2,speed:.0024},{r0:s.R*2.8,r1:s.DR,speed:.0012}];
  scene=s;paint(0);syncAnimation();
}

function beginTexture(s){
  var size=Math.max(320,Math.min(512,Math.ceil(s.DR*2/64)*64));
  var job={canvas:makeCanvas(size,size),row:0,rows:96,segments:64,spec:s.specs[s.layers.length],size:size};
  job.context=job.canvas.getContext('2d');job.context.translate(size/2,size/2);job.context.lineCap='round';job.scale=(size/2)/s.DR;
  return job;
}
function textureRow(s,job){
  var f=job.row/(job.rows-1),r=(job.spec.r0+(job.spec.r1-job.spec.r0)*f)*job.scale,heat=Math.pow(1-f,1.3);
  var red=Math.round(161+94*heat),green=Math.round(84+162*heat),blue=Math.round(37+192*heat*heat);
  var opacity=(.08+.55*heat)*(f<.04?f/.04:1)*(1-Math.pow(f,3));
  var phase=s.random()*TAU,phase2=s.random()*TAU,n1=2+Math.floor(s.random()*5),n2=7+Math.floor(s.random()*9),t=job.context;
  t.lineWidth=(job.spec.r1-job.spec.r0)*job.scale/job.rows*2.4;
  for(var part=0;part<job.segments;part++){
    var a=part/job.segments*TAU,noise=.25+.55*Math.pow(.5+.5*Math.sin(n1*a+phase),3)+.35*Math.pow(.5+.5*Math.sin(n2*a+phase2),4);
    t.strokeStyle='rgba('+red+','+green+','+blue+','+(opacity*noise)+')';t.beginPath();t.arc(0,0,r,a,a+TAU/job.segments*1.05);t.stroke();
  }
  job.row++;
}
function scheduleBuild(){
  if(!scene||scene.layers.length===3||buildId!==null||!visible||document.hidden)return;
  buildIsIdle=typeof window.requestIdleCallback==='function';
  buildId=buildIsIdle?requestIdleCallback(buildTextures,{timeout:200}):setTimeout(buildTextures,24);
}
function buildTextures(deadline){
  buildId=null;
  if(!scene||!visible||document.hidden)return;
  var s=scene,until=performance.now()+3.5;
  do{
    if(!s.job)s.job=beginTexture(s);
    textureRow(s,s.job);
    if(s.job.row===s.job.rows){
      var texture=makeCanvas(s.job.size,s.job.size),t=texture.getContext('2d');
      t.filter='blur(1px)';t.drawImage(s.job.canvas,0,0);
      s.layers.push({texture:texture,speed:s.job.spec.speed,readyAt:performance.now()});s.job=null;
    }
  }while(s.layers.length<3&&performance.now()<until&&(!deadline||deadline.didTimeout||deadline.timeRemaining()>1));
  scheduleBuild();
}
function drawDisk(context,time,s,scaleY,alpha){
  s.layers.forEach(function(layer){
    var fade=Math.min(1,Math.max(0,(time-layer.readyAt)/450));
    context.save();context.translate(s.cx,s.cy);context.scale(1,scaleY);context.rotate(time*layer.speed*.22);
    context.globalAlpha=alpha*fade;context.drawImage(layer.texture,-s.DR,-s.DR,s.DR*2,s.DR*2);context.restore();
  });
}
function drawShip(time,s){
  var diameter=s.H*.53,drift=Math.sin(time*.00013);
  ctx.save();ctx.translate(s.W*.245+drift*s.W*.009,s.H*.345+Math.cos(time*.00016)*s.H*.014);
  ctx.rotate(-.32+Math.sin(time*.00009)*.035);ctx.scale(1,.76);ctx.rotate(time*.000055);
  ctx.drawImage(ship,-diameter/2,-diameter/2,diameter,diameter);ctx.restore();
}
function paint(time){
  var s=scene;if(!s)return;
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;ctx.drawImage(s.background,0,0);
  s.sparkles.forEach(function(star){
    var alpha=(.15+.6*Math.abs(Math.sin(time/1700+star[3])))*star[4];
    ctx.fillStyle='rgba(218,229,248,'+alpha+')';ctx.beginPath();ctx.arc(star[0],star[1],star[2],0,TAU);ctx.fill();
  });
  ctx.save();half(ctx,true,s);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.75;ctx.drawImage(s.baseDisk,0,0);ctx.restore();
  var scratch=s.scratchContext;
  scratch.clearRect(0,0,s.W,s.H);scratch.save();half(scratch,true,s);scratch.globalCompositeOperation='lighter';drawDisk(scratch,time,s,s.tilt,1);scratch.restore();mask(scratch,s.beamMask);
  ctx.globalCompositeOperation='lighter';ctx.drawImage(s.scratch,0,0);
  scratch.clearRect(0,0,s.W,s.H);scratch.save();scratch.globalCompositeOperation='lighter';
  s.layers.forEach(function(layer,i){
    scratch.save();scratch.translate(s.cx,s.cy);scratch.rotate(time*layer.speed*.22);
    var size=Math.max((s.R*1.02+i*s.R*.16)/(s.R*1.35),.62),fade=Math.min(1,Math.max(0,(time-layer.readyAt)/450));
    scratch.globalAlpha=[.85,.45,.18][i]*fade;scratch.drawImage(layer.texture,-s.DR*size*.55,-s.DR*size*.55,s.DR*size*1.1,s.DR*size*1.1);scratch.restore();
  });
  scratch.restore();mask(scratch,s.beamMask);mask(scratch,s.lensMask);ctx.drawImage(s.scratch,0,0);
  ctx.globalCompositeOperation='source-over';ctx.drawImage(s.horizon,s.cx-s.horizon.width/2,s.cy-s.horizon.height/2);
  ctx.save();half(ctx,false,s);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.75;ctx.drawImage(s.baseDisk,0,0);ctx.restore();
  scratch.clearRect(0,0,s.W,s.H);scratch.save();half(scratch,false,s);scratch.globalCompositeOperation='lighter';drawDisk(scratch,time,s,s.tilt,1.15);scratch.restore();mask(scratch,s.beamMask);
  ctx.globalCompositeOperation='lighter';ctx.drawImage(s.scratch,0,0);ctx.globalCompositeOperation='source-over';drawShip(time,s);
}
function syncAnimation(){
  if(visible&&!document.hidden){
    if(frameId===null)frameId=requestAnimationFrame(frame);
    scheduleBuild();
  }else{
    if(frameId!==null){cancelAnimationFrame(frameId);frameId=null;}
    cancelBuild();
  }
}
function frame(time){frameId=null;if(!visible||document.hidden)return;paint(time);syncAnimation();}
if('IntersectionObserver' in window){
  new IntersectionObserver(function(entries){
    var latest=null;entries.forEach(function(entry){if(entry.target===canvas&&(!latest||entry.time>=latest.time))latest=entry;});
    if(latest){visible=latest.isIntersecting;syncAnimation();}
  }).observe(canvas);
}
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
