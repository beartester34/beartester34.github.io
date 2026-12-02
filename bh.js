(function(){
var c=document.getElementById('bh');if(!c||!c.getContext)return;
var x=c.getContext('2d'),W=c.width,H=c.height;
var cx=W*0.64,cy=H*0.5,R=H*0.19,tilt=0.17,DR=R*4.4;
function mk(w,h){var o=document.createElement('canvas');o.width=w;o.height=h;return o}
var seed=7;function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}

var bg=mk(W,H),b=bg.getContext('2d');
var g=b.createLinearGradient(0,0,W,H);g.addColorStop(0,'#01020a');g.addColorStop(.6,'#040820');g.addColorStop(1,'#07051c');b.fillStyle=g;b.fillRect(0,0,W,H);
[[W*.15,H*.3,H*.9,'rgba(40,70,190,.18)'],[W*.35,H*.85,H*.7,'rgba(120,40,170,.12)'],[W*.9,H*.15,H*.6,'rgba(30,110,200,.10)']].forEach(function(n){var r=b.createRadialGradient(n[0],n[1],0,n[0],n[1],n[2]);r.addColorStop(0,n[3]);r.addColorStop(1,'rgba(0,0,0,0)');b.fillStyle=r;b.fillRect(0,0,W,H)});
var stars=[];for(var i=0;i<420;i++){var sx=rnd()*W,sy=rnd()*H,dx=sx-cx,dy=sy-cy,d=Math.hypot(dx,dy);if(d<R*1.3)continue;var k=1+R*R*1.4/(d*d);stars.push([cx+dx*k,cy+dy*k,rnd()*1.6+.3,rnd()*6.28,rnd()])}

function diskTex(r0,r1){
  var S=1200,o=mk(S,S),t=o.getContext('2d'),m=S/2,sc=m/DR;t.translate(m,m);t.lineCap='round';
  for(var i=0;i<260;i++){
    var f=i/259,r=(r0+(r1-r0)*f)*sc;
    var heat=Math.pow(1-f,1.3);
    var cr=Math.round(120+135*heat),cg=Math.round(120+125*heat*heat+20*(1-f)),cb=255;
    if(f>.55){cr=Math.round(150-40*(f-.55)/.45);cg=Math.round(95+40*(1-f));}
    var base=(0.08+0.55*heat)*(f<.04?f/.04:1)*(1-Math.pow(f,3));
    var segs=120,ph=rnd()*6.28,ph2=rnd()*6.28,n1=2+Math.floor(rnd()*5),n2=7+Math.floor(rnd()*9);
    for(var s=0;s<segs;s++){
      var a0=s/segs*6.283,a1=a0+6.283/segs*1.05;
      var nz=.25+.55*Math.pow(.5+.5*Math.sin(n1*a0+ph),3)+.35*Math.pow(.5+.5*Math.sin(n2*a0+ph2),4);
      t.strokeStyle='rgba('+cr+','+cg+','+cb+','+Math.max(0,base*nz)+')';
      t.lineWidth=(r1-r0)*sc/260*2.4;t.beginPath();t.arc(0,0,r,a0,a1);t.stroke();
    }
  }
  var o2=mk(S,S),t2=o2.getContext('2d');t2.filter='blur(3px)';t2.drawImage(o,0,0);return o2;
}
var layers=[{tex:diskTex(R*1.35,R*2.2),sp:.0042},{tex:diskTex(R*1.9,R*3.2),sp:.0024},{tex:diskTex(R*2.8,DR),sp:.0012}];
var scratch=mk(W,H),sx=scratch.getContext('2d');

function drawDisk(ctx,ts,yScale,alpha){
  layers.forEach(function(L){
    ctx.save();ctx.translate(cx,cy);ctx.scale(1,yScale);ctx.rotate(ts*L.sp*0.22);
    ctx.globalAlpha=alpha;ctx.drawImage(L.tex,-DR,-DR,DR*2,DR*2);ctx.restore();
  });
}
function beaming(ctx){
  ctx.globalCompositeOperation='destination-in';
  var gr=ctx.createLinearGradient(cx-DR,0,cx+DR,0);gr.addColorStop(0,'rgba(0,0,0,1)');gr.addColorStop(.45,'rgba(0,0,0,.95)');gr.addColorStop(1,'rgba(0,0,0,.45)');
  ctx.fillStyle=gr;ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over';
}
function half(ctx,top){ctx.beginPath();if(top)ctx.rect(0,0,W,cy);else ctx.rect(0,cy,W,H-cy);ctx.clip()}

var visible=true,frameId=null;
function syncAnimation(){
  if(visible&&!document.hidden){
    if(frameId===null)frameId=requestAnimationFrame(frame);
  }else if(frameId!==null){
    cancelAnimationFrame(frameId);frameId=null;
  }
}
if('IntersectionObserver' in window){
  new IntersectionObserver(function(entries){
    // A callback can contain several observations; use the newest for this canvas.
    var latest=null;
    entries.forEach(function(entry){
      if(entry.target===c&&(!latest||entry.time>=latest.time))latest=entry;
    });
    if(latest){visible=latest.isIntersecting;syncAnimation();}
  }).observe(c);
}
document.addEventListener('visibilitychange',syncAnimation);

function frame(ts){
  frameId=null;
  if(!visible||document.hidden)return;
  x.globalCompositeOperation='source-over';x.globalAlpha=1;x.drawImage(bg,0,0);
  for(var i=0;i<stars.length;i++){var s=stars[i],tw=.35+.65*Math.abs(Math.sin(ts/1400+s[3]));x.fillStyle='rgba(205,220,255,'+tw*(.4+.6*s[4])+')';x.beginPath();x.arc(s[0],s[1],s[2],0,6.283);x.fill()}
  x.globalCompositeOperation='lighter';
  var hg=x.createRadialGradient(cx,cy,R,cx,cy,R*5);hg.addColorStop(0,'rgba(110,140,255,.35)');hg.addColorStop(.3,'rgba(90,80,230,.12)');hg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=hg;x.fillRect(0,0,W,H);

  sx.clearRect(0,0,W,H);sx.save();half(sx,true);sx.globalCompositeOperation='lighter';drawDisk(sx,ts,tilt,1);sx.restore();beaming(sx);
  x.drawImage(scratch,0,0);
  sx.clearRect(0,0,W,H);sx.save();sx.globalCompositeOperation='lighter';
  layers.forEach(function(L,i){sx.save();sx.translate(cx,cy);sx.rotate(ts*L.sp*0.22);var s=(R*1.02+i*R*.16)/(R*1.35);s=Math.max(s,.62);sx.globalAlpha=[.85,.45,.18][i];sx.drawImage(L.tex,-DR*s*.55,-DR*s*.55,DR*s*1.1,DR*s*1.1);sx.restore()});
  sx.restore();beaming(sx);
  sx.globalCompositeOperation='destination-in';var rg=sx.createRadialGradient(cx,cy,R*1.0,cx,cy,R*1.9);rg.addColorStop(0,'rgba(0,0,0,1)');rg.addColorStop(.5,'rgba(0,0,0,.6)');rg.addColorStop(1,'rgba(0,0,0,0)');sx.fillStyle=rg;sx.fillRect(0,0,W,H);sx.globalCompositeOperation='source-over';
  x.drawImage(scratch,0,0);

  x.globalCompositeOperation='source-over';
  x.fillStyle='#000';x.beginPath();x.arc(cx,cy,R*.985,0,6.283);x.fill();
  x.globalCompositeOperation='lighter';
  var pr=x.createRadialGradient(cx,cy,R*.97,cx,cy,R*1.12);pr.addColorStop(0,'rgba(255,255,255,0)');pr.addColorStop(.2,'rgba(235,242,255,.95)');pr.addColorStop(.45,'rgba(140,170,255,.35)');pr.addColorStop(1,'rgba(0,0,0,0)');
  x.fillStyle=pr;x.beginPath();x.arc(cx,cy,R*1.12,0,6.283);x.fill();

  sx.clearRect(0,0,W,H);sx.save();half(sx,false);sx.globalCompositeOperation='lighter';drawDisk(sx,ts,tilt,1.15);sx.restore();beaming(sx);
  x.globalCompositeOperation='lighter';x.drawImage(scratch,0,0);
  x.globalCompositeOperation='source-over';
  syncAnimation();
}
syncAnimation();
})();
