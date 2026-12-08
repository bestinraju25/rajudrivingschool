(() => {
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), mix=(a,b,t)=>a+(b-a)*t, ease=t=>t*t*(3-2*t);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* menu */
const burger=$('.burger'), menu=$('#menu');
burger.onclick=()=>burger.setAttribute('aria-expanded',menu.classList.toggle('open'));
menu.onclick=e=>{if(e.target.closest('a')){menu.classList.remove('open');burger.setAttribute('aria-expanded',false)}};

/* WhatsApp enquiry (same message as the current site) */
$('[data-form]').addEventListener('submit',e=>{
  e.preventDefault();
  const v=(n,d)=>e.target.querySelector(`[name=${n}]`).value.trim()||d;
  const t=`Hello Raju Driving School!\n\nI would like to make an enquiry.\n\nName: ${v('name','Not provided')}\nPhone: ${v('phone','Not provided')}\nTraining: ${v('course','General enquiry')}\nMessage: ${v('message','No additional message')}\n\nPlease let me know the next steps.`;
  window.open(`https://wa.me/919207772801?text=${encodeURIComponent(t)}`,'_blank','noopener,noreferrer');
});

/* fleet showroom: native scroll, 3D turn by distance from the centre */
const rail=$('.rail'), figs=$$('figure',rail);
figs.forEach(f=>{const d=document.createElement('div');d.append(...f.childNodes);f.append(d)});
let rq=0;
const cover=()=>{
  rq=0;
  const c=innerWidth/2, ps=figs.map(f=>{const r=f.getBoundingClientRect();return clamp((r.left+r.width/2-c)/r.width,-2,2)});
  figs.forEach((f,i)=>{const p=ps[i],a=Math.min(1,Math.abs(p)),d=f.firstChild;
    d.style.transform=reduce?'':`perspective(1400px) translateX(${-p*12}%) translateZ(${-a*230}px) rotateY(${-p*32}deg)`;d.style.opacity=1-a*.5});
};
rail.addEventListener('scroll',()=>rq||(rq=requestAnimationFrame(cover)),{passive:true});addEventListener('resize',cover);cover();
$$('.arrows button').forEach(b=>b.onclick=()=>rail.scrollBy({left:b.dataset.dir*figs[0].offsetWidth,behavior:reduce?'auto':'smooth'}));

/* gentle depth on pop-out pictures */
const pops=$$('.course img:not(.mul),.plate,.year');let pq=0;
const pop=()=>{
  pq=0;const o=pops.map(e=>e.parentElement.getBoundingClientRect());
  pops.forEach((e,i)=>{const r=o[i];if(r.bottom>-200&&r.top<innerHeight+200)e.style.setProperty('--pop',((r.top+r.height/2-innerHeight/2)*(e.className==='year'?.16:.06)).toFixed(1)+'px')});
};
if(!reduce){addEventListener('scroll',()=>pq||(pq=requestAnimationFrame(pop)),{passive:true});pop()}

/* ============ the drive ============ */
const drive=$('#drive'), canvas=$('#road'), stops=$$('.stop');
const gl=(()=>{try{const c=document.createElement('canvas');return !!c.getContext('webgl2')}catch{return false}})();
if(reduce||!gl||navigator.connection?.saveData) return;
drive.classList.add('live');
const WIN=[[-1,.14],[.17,.32],[.35,.5],[.64,.78],[.85,2]];
function showStops(p){
  stops.forEach((s,i)=>{
    const[a,b]=WIN[i],o=ease(Math.min(clamp((p-a)/.04),clamp((b-p)/.04)));
    s.style.opacity=o;s.style.visibility=o>.01?'visible':'hidden';
    s.style.setProperty('--z',(p<(a+b)/2?-(1-o)*260:(1-o)*160)+'px');s.style.setProperty('--ry',(i?(1-o)*18:0)+'deg');
  });
  drive.style.setProperty('--scrim',1-clamp((p-.1)/.06));$('.hint').style.opacity=1-clamp(p/.05);
}
const target=()=>clamp(-drive.getBoundingClientRect().top/Math.max(1,drive.offsetHeight-innerHeight));
let onScroll=()=>showStops(target());
addEventListener('scroll',()=>onScroll(),{passive:true});onScroll();

/* Photos become a drivable road: a shader reads each photo as a 3D corridor
   (road below, houses either side, trees above) and moves through it, so near
   things rush past and far things barely move. */
const imgs=['town','paddy','bridge','test'].map(n=>{const i=new Image();if(n==='town')i.fetchPriority='high';i.src=`/assets/home/road-${n}.webp?v=1`;return i});
const car=$('.chase'), cabin=$('.cabin');
const ready=i=>i.complete&&i.naturalWidth?Promise.resolve():new Promise((y,n)=>{i.onload=y;i.onerror=n});
ready(imgs[0]).then(()=>{scene(canvas.getContext('webgl2',{antialias:false,alpha:false}))});

function scene(g){
 const sh=(t,src)=>{const s=g.createShader(t);g.shaderSource(s,src);g.compileShader(s);if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw g.getShaderInfoLog(s);return s};
 const P=g.createProgram();
 g.attachShader(P,sh(g.VERTEX_SHADER,`#version 300 es
 void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}`));
 g.attachShader(P,sh(g.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 uniform sampler2D A,B,C,E;uniform vec2 R,vp;uniform float S,t,far;uniform vec4 w;out vec4 o;
 vec3 at(sampler2D T,vec2 V,vec4 hwc,vec2 g,float d){
   vec3 k=vec3(max(g.y,0.)/hwc.x,abs(g.x)/hwc.y,max(-g.y,0.)/hwc.z);k.y*=mix(1.,smoothstep(.0,.1,g.y/(abs(g.x)+.02)),max(hwc.w,0.));k*=k;float n;if(hwc.w<0.){k*=k*k;n=pow(k.x+k.y+k.z,1./6.);}else n=sqrt(k.x+k.y+k.z);float z=1./(n+.012);float f=z/(z+d);vec2 q=g*f;
   vec2 uv=V+vec2(q.x*9./16.,q.y);
   return textureGrad(T,uv,dFdx(g)*f*.6,dFdy(g)*f).rgb;}
 vec3 drive(sampler2D T,vec2 V,vec4 hwc,vec2 g,float D){
   float a=fract(t),b=fract(t+.5),m=smoothstep(.15,.85,1.-abs(2.*a-1.));D*=far;
   return mix(at(T,V,hwc,g,.12+b*D),at(T,V,hwc,g,.12+a*D),m);}
 void main(){vec2 px=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);vec2 g=(px-vp)/S;vec3 c=vec3(0);
   if(w.x>0.)c+=w.x*drive(A,vec2(.498,.48),vec4(.52,1.5,1.6,0),g,1.42);
   if(w.y>0.)c+=w.y*drive(B,vec2(.498,.557),vec4(.52,2.2,40.,-1),g,1.42);
   if(w.z>0.)c+=w.z*drive(C,vec2(.5,.551),vec4(.52,1.5,60.,1),g,1.42);
   if(w.w>0.)c+=w.w*drive(E,vec2(.49,.387),vec4(.61,9.,60.,0),g,1.6);
   o=vec4(c,1);}`));
 g.linkProgram(P);if(!g.getProgramParameter(P,g.LINK_STATUS))throw g.getProgramInfoLog(P);g.useProgram(P);g.bindVertexArray(g.createVertexArray());
 /* the first road starts the drive; the others join as they arrive */
 const have=[0,0,0,0];
 const load=(im,k)=>{g.activeTexture(g.TEXTURE0+k);g.bindTexture(g.TEXTURE_2D,g.createTexture());g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);g.generateMipmap(g.TEXTURE_2D);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.MIRRORED_REPEAT);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.MIRRORED_REPEAT);have[k]=1};
 imgs.forEach((im,k)=>k?ready(im).then(()=>load(im,k)).catch(()=>{}):load(im,0));
 const U=n=>g.getUniformLocation(P,n),u={R:U('R'),vp:U('vp'),S:U('S'),t:U('t'),w:U('w'),far:U('far')};['A','B','C','E'].forEach((n,k)=>g.uniform1i(U(n),k));
 let W,H,dpr;
 const size=()=>{W=canvas.clientWidth;H=canvas.clientHeight;dpr=Math.min(devicePixelRatio||1,W<900?1.5:1.6);canvas.width=W*dpr;canvas.height=H*dpr;g.viewport(0,0,canvas.width,canvas.height)};
 const key=(p,...k)=>{let i=1;while(i<k.length-1&&p>k[i][0])i++;const[a,x]=k[i-1],[b,y]=k[i];return mix(x,y,ease(clamp((p-a)/(b-a))))};
 let idle=0;
 function draw(p){
  const ph=W<900,sh=ph&&H<760,inside=ease(clamp((p-.61)/.03)),fade=a=>ease(clamp((p-a)/.04)),s=[0,fade(.33),fade(.69),fade(.81)].map((v,k)=>v*(k?have[k]:0));
  const w=[1-s[1],s[1]-s[2],s[2]-s[3],s[3]];for(let k=1;k<3;k++)if(w[k]<0){w[k-1]+=w[k];w[k]=0}if(w[0]<0)w[0]=0;const sum=w[0]+w[1]+w[2]+w[3];
  const S=Math.max(H,W*.675)*mix(1,.86,inside),z=key(p,[0,sh?3.5:ph?2.7:1.9],[.16,sh?3.2:ph?2.6:2.1],[.34,2.5],[.5,1.6],[.56,.95],[.618,.15]);
  /* car keeps to the left lane (India); it lines up with us just before the dive */
  const cx=W*(ph?.5:key(p,[0,.7],[.12,.7],[.2,.64],[.46,.64],[.55,.5],[1,.5])),lane=(1-ease(clamp((p-.44)/.09)))*.98*.52*S/z,vx=cx+lane;
  const vy=H*key(p,[0,sh?.71:ph?.64:.46],[.5,ph?.58:.46],[.6,.42],[.64,.42])*(1-inside)+inside*(H/2-168*Math.max(W/1672,H/941));
  g.uniform2f(u.R,canvas.width,canvas.height);g.uniform2f(u.vp,vx*dpr,vy*dpr);g.uniform1f(u.S,S*dpr);g.uniform1f(u.t,p*11+idle);g.uniform4f(u.w,...w.map(v=>v/sum));g.uniform1f(u.far,1+1.6*inside);
  g.drawArrays(g.TRIANGLES,0,3);
  /* the car ahead: placed on the road at its true perspective size */
  const cw=1.5*.52*S/z,sway=Math.sin(p*38)*.03*clamp((.44-p)*6)*S/z;
  const y=vy+.52*S/z-.962*cw;car.style.width='1000px';car.style.transform=`translate3d(${(cx-cw/2+sway).toFixed(1)}px,${y.toFixed(1)}px,0) scale(${(cw/1000).toFixed(4)}) rotate(${(Math.sin(p*38+1)*.25*clamp((.5-p)*6)).toFixed(2)}deg)`;
  const o=1-clamp((p-.604)/.014);car.style.opacity=o;car.style.visibility=o>0?'visible':'hidden';
  cabin.style.opacity=inside;cabin.style.visibility=inside>0?'visible':'hidden';cabin.style.transform=`translate3d(${(Math.sin(p*46)*3).toFixed(1)}px,${(Math.sin(idle*9+p*60)*1.5).toFixed(1)}px,0) scale(${(mix(1.5,1.03,inside)).toFixed(4)})`;
 }
 let cur=target(),seen=true,raf=0,last=0;
 const loop=n=>{raf=0;if(!seen||document.hidden)return;const dt=Math.min(50,n-last);last=n;idle+=dt*.00016;const t=target(),d=t-cur;cur=Math.abs(d)<.0002?t:cur+d*(1-Math.pow(.001,dt/480));showStops(cur);draw(cur);raf=requestAnimationFrame(loop)};
 const start=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(loop)}};
 size();addEventListener('resize',size);onScroll=()=>{};document.addEventListener('visibilitychange',start);
 new IntersectionObserver(e=>{seen=e[0].isIntersecting;if(seen)start()}).observe(drive);
 draw(cur);drive.classList.add('ready');start();
}
})();
