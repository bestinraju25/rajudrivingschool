/* Online service requests: details, documents, send. Files go to private storage that only the office can open. */
(() => {
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const URL0=window.RAJU_SUPABASE_URL,KEY=window.RAJU_SUPABASE_ANON_KEY,TRY=location.hostname==='localhost';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function rpc(fn,body){
 if(TRY){await wait(500);if(fn==='service_request_start')return{id:'00000000-0000-4000-8000-000000000000',ref:'RDS-2612-0001'};if(fn==='service_request_track')return body.p_ref==='RDS-2612-0001'?{service:'licence-renewal',status:'need_info',note:'Please send a clearer photo of the back of your licence.',submitted_at:new Date().toISOString()}:null;return true}
 let r;try{r=await fetch(`${URL0}/rest/v1/rpc/${fn}`,{method:'POST',headers:{apikey:KEY,'content-type':'application/json'},body:JSON.stringify(body)})}catch{throw new Error('Could not connect. Check your internet and try again.')}
 const d=await r.json().catch(()=>null);if(!r.ok)throw new Error(/^[A-Z][^{}]{5,140}\.$/.test(d?.message||'')?d.message:'Something went wrong. Please try again, or WhatsApp us on 92077 72801.');return d;
}
async function put(path,blob){
 if(TRY){await wait(350);return}
 for(let i=0;;i++){
  try{const r=await fetch(`${URL0}/storage/v1/object/service-docs/${path}`,{method:'POST',headers:{apikey:KEY,'content-type':blob.type},body:blob});if(r.ok)return;const d=await r.json().catch(()=>({}));if(/exists|Duplicate/i.test(d.error+d.message))return;if(i>1||r.status===413)throw new Error('x')}
  catch(e){if(i>1)throw new Error('A document could not be sent. Check your internet and press Send again.')}
  await wait(1200*(i+1));
 }
}
const digits=v=>String(v||'').replace(/\D/g,'');
const KINDS={};

/* ---- check status (on /apply/) ---- */
const tf=$('#track-form');
if(tf)tf.onsubmit=async e=>{e.preventDefault();const err=$('.err',tf),out=$('.tres',tf),b=$('button',tf),ref=tf.ref.value.trim().toUpperCase(),ph=digits(tf.phone.value);err.textContent=out.textContent='';
 if(!ref||ph.length<8){err.textContent='Enter your reference number and WhatsApp number.';return}
 b.disabled=true;try{const d=await rpc('service_request_track',{p_ref:ref,p_phone:ph});
  if(!d){err.textContent='We couldn’t find that. Check both numbers.';return}
  const T={new:'We have your request',checking:'We’re checking your documents',need_info:'We need something from you',in_progress:'Your application is in progress',done:'All done',cancelled:'Cancelled',uploading:'Not finished yet'};
  const t=document.createElement('b');t.textContent=T[d.status]||d.status;out.append(t);if(d.note){const p=document.createElement('p');p.textContent=d.note;out.append(p)}
 }catch(x){err.textContent=x.message}finally{b.disabled=false}};

const form=$('#apply');if(!form)return;
/* phone: the long information opens on tap */
const info=$('.info');if(info){const b=document.createElement('button');b.className='more';b.textContent='Fees and what to bring';b.setAttribute('aria-expanded','false');b.onclick=()=>b.setAttribute('aria-expanded',info.classList.toggle('all'));$('.ld',info).after(b)}

const steps=$$('.stepx',form),dots=$$('.dots li',form),err=$('.err',form),nextB=$('[data-next]',form),backB=$('[data-back]',form);let at=0,busy=false,started=null;
const files={};
const today=new Date().toISOString().slice(0,10);$$('[name=dob],[name=since]',form).forEach(i=>i.max=today);
const value=f=>f.dataset.t==='radio'||f.dataset.t==='check'?$$('input:checked',f).map(i=>i.value).join(', '):($('input,select,textarea',f)?.value||'').trim();
const good=f=>{if(f.hidden)return true;const v=value(f);if(!v)return!('req'in f.dataset);if(f.dataset.k==='phone'){const d=digits(v);return d.length>=10&&d.length<=15}if(f.dataset.k==='name')return v.length>1;return true};
function checkDetails(){let first=null;$$('.af',steps[0]).forEach(f=>{const ok=good(f);f.classList.toggle('bad',!ok);if(!ok&&!first)first=f});
 if(first){err.textContent=first.dataset.k==='phone'&&value(first)?'Enter a full mobile number. Outside India, include the country code.':`Please fill in: ${first.dataset.l}`;$('input,select,textarea',first).focus();return false}return true}
/* questions and documents that only some people need */
const cond=()=>$$('[data-if]',form).forEach(e=>{const[k,v]=e.dataset.if.split('='),f=$(`.af[data-k="${k}"]`,form);e.hidden=!(f&&!f.hidden&&value(f).startsWith(v))});
form.addEventListener('input',cond);form.addEventListener('change',cond);cond();
const ups=()=>$$('.up',form).filter(u=>!u.hidden);
function checkFiles(){const miss=ups().filter(u=>'req'in u.dataset).find(u=>!files[u.dataset.f]);if(miss){err.textContent=`Please add: ${miss.dataset.l}`;$('input',miss).focus();return false}return true}
form.addEventListener('input',e=>{const f=e.target.closest('.af.bad');if(f&&good(f)){f.classList.remove('bad');err.textContent=''}});
function show(n){at=n;steps.forEach((s,i)=>s.hidden=i!==n);dots.forEach((d,i)=>d.classList.toggle('on',i<=n));backB.hidden=n===0;err.textContent='';nextB.textContent=n===steps.length-1?'Send':'Continue';if(n===steps.length-1)summary();form.scrollIntoView({block:'start'});scrollBy(0,-90);const h=$('h2',steps[n]);h.tabIndex=-1;h.focus({preventScroll:true})}
function rows(){return $$('.af',steps[0]).filter(f=>!f.hidden).map(f=>({k:f.dataset.k,l:f.dataset.l,v:f.dataset.t==='date'&&value(f)?value(f).split('-').reverse().join('/'):value(f)})).filter(r=>r.v)}
function summary(){const dl=$('.sum',form);dl.textContent='';const add=(a,b)=>{const d=document.createElement('div'),t=document.createElement('dt'),v=document.createElement('dd');t.textContent=a;v.textContent=b;d.append(t,v);dl.append(d)};rows().forEach(r=>add(r.l,r.v));ups().forEach(u=>files[u.dataset.f]&&add(u.dataset.l,'Added'))}

/* ---- documents: photos are shrunk to the size the office needs ---- */
const load=f=>new Promise((y,n)=>{const i=new Image(),u=URL.createObjectURL(f);i.onload=()=>y(i);i.onerror=()=>{URL.revokeObjectURL(u);n(new Error('This picture can’t be opened. Please try a JPG, PNG or PDF.'))};i.src=u});
async function shrink(file,kb){
 const im=await load(file);let side=kb<=20?520:kb<=300?1500:1900,q=.86,out;
 for(let i=0;i<14;i++){const s=Math.min(1,side/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,im.naturalWidth*s);c.height=Math.max(1,im.naturalHeight*s);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);out=await new Promise(r=>c.toBlob(r,'image/jpeg',q));if(out.size<=kb*1024)break;if(q>.55)q-=.08;else side*=.82}
 URL.revokeObjectURL(im.src);return out;
}
$$('.up',form).forEach(u=>{const inp=$('input',u);inp.onchange=async()=>{
 const f=inp.files[0];inp.value='';if(!f)return;$$('.got,.bad',u).forEach(e=>e.remove());const note=(c,t)=>{const p=document.createElement('p');p.className=c;p.textContent=t;u.append(p);return p};
 const kb=+u.dataset.kb,n=note('got','Getting it ready…');
 try{let blob;
  if(f.type==='application/pdf'){const max=kb<=20?0:kb<=300?300:5000;if(!max)throw new Error('Please add a photo here, not a PDF.');if(f.size>max*1024)throw new Error(`This PDF is too big (${max<1000?max+' KB':'5 MB'} at most). Take a photo of it instead.`);blob=f}
  else if(/^image\//.test(f.type)||/\.(jpe?g|png|webp)$/i.test(f.name))blob=await shrink(f,kb);
  else throw new Error('Please choose a JPG, PNG or PDF.');
  files[u.dataset.f]=blob;started=null;u.classList.add('has');$('.pick span',u).textContent='Change';n.textContent='';
  if(blob.type==='application/pdf')n.textContent=`Added: ${f.name}`;else{const i=new Image();i.src=URL.createObjectURL(blob);i.alt='';n.append(i,`Added (${Math.max(1,Math.round(blob.size/1024))} KB)`)}err.textContent='';
 }catch(x){n.remove();delete files[u.dataset.f];u.classList.remove('has');$('.pick span',u).textContent='Choose';note('bad',x.message)}
}});

/* ---- send ---- */
async function send(){
 if(busy)return;if(!$('#agree').checked){err.textContent='Please tick the box so we can handle your request.';$('#agree').focus();return}
 if(form.website.value){return}
 busy=true;nextB.disabled=backB.disabled=true;err.textContent='';const r=rows(),get=k=>r.find(x=>x.k===k)?.v||'';
 try{
  nextB.textContent='Sending…';
  if(!started)started={...await rpc('service_request_start',{p_service:form.dataset.service,p_name:get('name'),p_phone:digits(get('phone')),p_details:r.filter(x=>!['name','phone'].includes(x.k)).map(x=>({label:x.l,value:x.v})),p_consent:true}),sent:{}};
  const all=ups().filter(u=>files[u.dataset.f]);let n=0;
  for(const u of all){n++;nextB.textContent=`Sending document ${n} of ${all.length}…`;const k=u.dataset.f,b=files[k];if(started.sent[k])continue;const path=`${started.id}/${k}.${b.type==='application/pdf'?'pdf':'jpg'}`;await put(path,b);started.sent[k]={label:u.dataset.l,path}}
  await rpc('service_request_finish',{p_id:started.id,p_files:Object.values(started.sent)});finished(started.ref,get('name'));
 }catch(x){err.textContent=x.message;nextB.textContent='Send'}
 finally{busy=false;nextB.disabled=backB.disabled=false}
}
function finished(ref,name){
 removeEventListener('beforeunload',warn);form.innerHTML=`<div class="done"><h2 tabindex="-1">We have your request</h2><p>Your reference number is</p><p class="ref"></p><p>Keep it safe. We’ll check everything and contact you on WhatsApp.</p><div class="acts2"><a class="pbtn" target="_blank" rel="noopener">Tell us on WhatsApp</a><a class="pbtn sec" href="/apply/#track">Check status later</a></div></div>`;
 $('.ref',form).textContent=ref;$('.done a',form).href='https://wa.me/919207772801?text='+encodeURIComponent(`Hello Raju Driving School, I have applied online.\n\nService: ${form.dataset.name}\nReference: ${ref}\nName: ${name}`);form.scrollIntoView({block:'center'});$('h2',form).focus({preventScroll:true});
}
const warn=e=>{if(Object.keys(files).length)e.preventDefault()};addEventListener('beforeunload',warn);
nextB.onclick=()=>{const s=steps[at].dataset.step;if(s==='details'&&!checkDetails())return;if(s==='files'&&!checkFiles())return;if(s==='check')send();else show(at+1)};
backB.onclick=()=>show(at-1);form.onsubmit=e=>{e.preventDefault();nextB.click()};
})();
