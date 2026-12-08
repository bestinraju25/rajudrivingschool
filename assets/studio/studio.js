(() => {
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)), mix=(a,b,t)=>a+(b-a)*t, ease=t=>t*t*(3-2*t);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

document.documentElement.classList.add('js');
/* menu */
const burger=$('.burger'),menu=$('#menu');
const setMenu=o=>{menu.classList.toggle('open',o);burger.setAttribute('aria-expanded',o);document.body.style.overflow=o?'hidden':''};
burger.onclick=()=>setMenu(!menu.classList.contains('open'));menu.onclick=e=>e.target.closest('a')&&setMenu(false);addEventListener('keydown',e=>e.key==='Escape'&&setMenu(false));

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

/* headlines come into focus, word by word */
const split=el=>{let i=0;const walk=n=>{[...n.childNodes].forEach(c=>{if(c.nodeType===3){const f=document.createDocumentFragment();c.textContent.split(/(\s+)/).forEach(w=>{if(!w.trim()){f.append(w?' ':'');return}const s=document.createElement('span');s.textContent=w;s.style.setProperty('--i',i++);f.append(s)});c.replaceWith(f)}else if(c.tagName!=='A'&&c.tagName!=='BR')walk(c)})};walk(el);return $$('span',el)};
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}}),{rootMargin:'0px 0px -12% 0px'});
$$('h2.reveal,h3.reveal').forEach(e=>{split(e);io.observe(e)});

/* progress line, growing frame, drifting year */
const line=$('.line'),frame=$('.frame'),year=$('.year');let fq=0;
const flow=()=>{fq=0;const a=frame.getBoundingClientRect(),b=year.parentElement.getBoundingClientRect();
 line.style.setProperty('--s',(scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)).toFixed(4));
 if(!reduce){frame.style.setProperty('--g',ease(clamp((innerHeight-a.top)/innerHeight)).toFixed(3));year.style.setProperty('--pop',(b.top*.14).toFixed(0)+'px')}};
addEventListener('scroll',()=>fq||(fq=requestAnimationFrame(flow)),{passive:true});addEventListener('resize',flow);flow();

/* ============ studio -> through the rear window -> driving ============ */
const drive=$('#drive'),canvas=$('#road');
const gl=(()=>{try{return !!document.createElement('canvas').getContext('webgl2')}catch{return false}})();
if(reduce||!gl||navigator.connection?.saveData)return;
drive.classList.add('live');
const car=$('.chase'),cabin=$('.cabin'),sides=$$('.side'),floor=$('.floor'),shade=$('.shade'),w1=$('.w1'),w2=$('.w2'),sub=$('.sub'),words=split($('.hero h1'));
const target=()=>clamp(-drive.getBoundingClientRect().top/Math.max(1,drive.offsetHeight-innerHeight));
const st=(p,a,b)=>ease(clamp((p-a)/(b-a)));
const fadeWord=(el,p,a,b)=>{const o=Math.min(st(p,a,a+.05),1-st(p,b-.05,b));el.style.opacity=o;el.style.visibility=o>.01?'visible':'hidden';el.style.transform=`translateY(${((1-st(p,a,a+.05))*30).toFixed(0)}px)`};
/* everything except the road itself */
function stage(p,sway){
 const W=innerWidth,H=drive.firstElementChild.offsetHeight,ph=W<900;
 words.forEach((w,i)=>{const o=1-st(p,.03+i*.014,.1+i*.014);w.style.opacity=o;w.style.transform=`translateY(${((o-1)*40).toFixed(1)}px)`});
 const so=1-st(p,.02,.08);sub.style.opacity=so;sub.style.visibility=so>.01?'visible':'hidden';
 /* zoom so the rear window (49%,35% of the picture) ends up mid-screen */
 const z=st(p,.04,.42),w0=ph?Math.min(W*.72,H*.36):Math.min(W*.27,H*.405),wide=Math.max(W,H*1.2)*3.4,cw=w0*Math.pow(wide/w0,Math.pow(z,1.35));
 const base=H*(ph?.69:.765),fx=W/2-cw*.5,fy=base-cw*.962,k=clamp((cw/w0-1)/6),t=ease(k);
 const x=mix(fx,W/2-cw*.495,t),y=mix(fy,H*.44-cw*.35,t);
 const co=1-st(p,.39,.43);car.style.opacity=co;car.style.visibility=co>0?'visible':'hidden';car.style.transform=`translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${(cw/1000).toFixed(4)})`;
 sides.forEach((s,i)=>{const o=1-st(p,.1,.26);s.style.opacity=o;s.style.visibility=o>0?'visible':'hidden';s.style.transform=`translate3d(${(i?1:-1)*z*z*140}%,0,0) scale(${1+z*2.2})`});
 floor.style.transform=`scale(${1+z*1.6})`;floor.style.transformOrigin='50% 62%';
 const ins=st(p,.4,.46),out=st(p,.95,1);
 canvas.style.opacity=st(p,.3,.37)*(1-out);cabin.style.opacity=ins*(1-out);cabin.style.visibility=ins>0&&out<1?'visible':'hidden';
 cabin.style.transform=`translate3d(${(Math.sin(p*46)*3).toFixed(1)}px,${sway.toFixed(1)}px,0) scale(${mix(1.5,1.03,ins).toFixed(4)})`;
 shade.style.opacity=ins;fadeWord(w1,p,.48,.7);fadeWord(w2,p,.77,.97);
 if(p>.45){floor.style.visibility='hidden'}else floor.style.visibility='visible';
}
addEventListener('scroll',()=>raf||start?.(),{passive:true});
let raf=0,start=null,cur=target();stage(cur,0);
const pre=()=>{if(!start){stage(target(),0)}};addEventListener('scroll',pre,{passive:true});addEventListener('resize',pre);
const imgs=['town','paddy','bridge','test'].map((n,k)=>{const i=new Image();if(k===1)i.fetchPriority='high';if(k)i.src=`/assets/home/road-${n}.webp?v=1`;return i});
const ready=i=>i.complete&&i.naturalWidth?Promise.resolve():new Promise((y,n)=>{i.onload=y;i.onerror=n});
ready(imgs[1]).then(()=>scene(canvas.getContext('webgl2',{antialias:false,alpha:false})));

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
   float y=dot(c,vec3(.3,.59,.11));c=mix(vec3(y),c,.86);c=pow(c,vec3(1.16))*vec3(.96,.93,.88);vec2 e=px/R-.5;c*=1.08-dot(e,e)*.9;o=vec4(c,1);}`));
 g.linkProgram(P);if(!g.getProgramParameter(P,g.LINK_STATUS))throw g.getProgramInfoLog(P);g.useProgram(P);g.bindVertexArray(g.createVertexArray());
 /* the first road starts the drive; the others join as they arrive */
 const have=[0,0,0,0];
 const load=(im,k)=>{g.activeTexture(g.TEXTURE0+k);g.bindTexture(g.TEXTURE_2D,g.createTexture());g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);g.generateMipmap(g.TEXTURE_2D);
  g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.MIRRORED_REPEAT);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.MIRRORED_REPEAT);have[k]=1};
 imgs.forEach((im,k)=>k===1?load(im,1):k&&ready(im).then(()=>load(im,k)).catch(()=>{}));
 const U=n=>g.getUniformLocation(P,n),u={R:U('R'),vp:U('vp'),S:U('S'),t:U('t'),w:U('w'),far:U('far')};['A','B','C','E'].forEach((n,k)=>g.uniform1i(U(n),k));
 let W,H,dpr;
 const size=()=>{W=canvas.clientWidth;H=canvas.clientHeight;dpr=Math.min(devicePixelRatio||1,W<900?1.5:1.6);canvas.width=W*dpr;canvas.height=H*dpr;g.viewport(0,0,canvas.width,canvas.height)};
 let idle=0;
 function draw(p){
  stage(p,Math.sin(idle*9+p*60)*1.5);
  if(p<.28)return;
  const fade=a=>st(p,a,a+.04),s2=fade(.62)*have[2],s3=fade(.76)*have[3],w=[0,1-Math.max(s2,s3),Math.max(0,s2-s3),s3],sum=w[1]+w[2]+w[3];
  const ins=st(p,.4,.46),S=Math.max(H,W*.675)*.86,vy=mix(H*.44,H/2-168*Math.max(W/1672,H/941),ins);
  g.uniform2f(u.R,canvas.width,canvas.height);g.uniform2f(u.vp,W/2*dpr,vy*dpr);g.uniform1f(u.S,S*dpr);g.uniform1f(u.t,p*12+idle);g.uniform4f(u.w,...w.map(v=>v/sum));g.uniform1f(u.far,2.6);
  g.drawArrays(g.TRIANGLES,0,3);
 }
 let seen=true,last=0;
 const loop=n=>{raf=0;if(!seen||document.hidden)return;const dt=Math.min(50,n-last);last=n;idle+=dt*.00016;const t=target(),d=t-cur;cur=Math.abs(d)<.0002?t:cur+d*(1-Math.pow(.001,dt/480));draw(cur);raf=requestAnimationFrame(loop)};
 start=()=>{if(!raf&&seen){last=performance.now();raf=requestAnimationFrame(loop)}};
 size();addEventListener('resize',size);document.addEventListener('visibilitychange',start);
 new IntersectionObserver(e=>{seen=e[0].isIntersecting;start()}).observe(drive);start();
}
})();
