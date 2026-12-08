/* Mock tests for Raju Driving School students. The questions come from hazardperceptiontest.co.in,
   which checks the school's access code before it sends them. */
(() => {
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}},del(k){try{localStorage.removeItem(k)}catch{}}};
const HPT='https://www.hazardperceptiontest.co.in/';
const API=location.hostname==='localhost'?'http://localhost:8792/api/raju-mock':HPT+'api/raju-mock';

/* menu */
const burger=$('.burger'),menu=$('#menu'),setMenu=o=>{menu.classList.toggle('open',o);burger.setAttribute('aria-expanded',o)};
burger.onclick=()=>setMenu(!menu.classList.contains('open'));menu.onclick=e=>e.target.closest('a')&&setMenu(false);addEventListener('keydown',e=>e.key==='Escape'&&setMenu(false));

/* words */
const SAY={en:{learner:'Learner’s test',badge:'Badge test',conductor:'Conductor test',quit:'Leave test',sure:'Leave this test? Your answers will be lost.',next:'Next',finish:'Finish',pass:'You passed',fail:'Not this time',need:n=>`You needed ${n} to pass.`,again:'Try again',close:'All tests',review:'Questions to look at again',right:'Correct answer',yours:'Your answer',none:'Not answered',all:'Every answer was correct.',saved:'Saved to your student app.',notsaved:'This score could not be saved to your student app.',load:'Preparing…'},
ml:{learner:'ലേണേഴ്സ് ടെസ്റ്റ്',badge:'ബാഡ്ജ് ടെസ്റ്റ്',conductor:'കണ്ടക്ടർ ടെസ്റ്റ്',quit:'പുറത്തുകടക്കുക',sure:'ടെസ്റ്റ് അവസാനിപ്പിക്കണോ? ഉത്തരങ്ങൾ നഷ്ടപ്പെടും.',next:'അടുത്ത ചോദ്യം',finish:'അവസാനിപ്പിക്കുക',pass:'നിങ്ങൾ ജയിച്ചു',fail:'ഇത്തവണ ജയിച്ചില്ല',need:n=>`ജയിക്കാൻ ${n} ശരിയുത്തരം വേണം.`,again:'വീണ്ടും എഴുതുക',close:'എല്ലാ ടെസ്റ്റുകളും',review:'വീണ്ടും നോക്കേണ്ട ചോദ്യങ്ങൾ',right:'ശരിയുത്തരം',yours:'നിങ്ങളുടെ ഉത്തരം',none:'ഉത്തരം നൽകിയില്ല',all:'എല്ലാ ഉത്തരങ്ങളും ശരിയാണ്.',saved:'സ്റ്റുഡന്റ് ആപ്പിൽ സൂക്ഷിച്ചു.',notsaved:'മാർക്ക് സൂക്ഷിക്കാൻ കഴിഞ്ഞില്ല.',load:'തയ്യാറാക്കുന്നു…'}};
let lang=store.get('rds_mock_test_lang')==='ml'?'ml':'en';
const say=()=>SAY[lang],L=()=>lang==='ml'?1:0;

/* code */
let code=store.get('rds_mock_code')||'';
async function ask(test,c=code){
 let r;try{r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:c,test})})}catch{throw Object.assign(new Error('Could not connect. Check your internet and try again.'),{net:1})}
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(d.error||'Something went wrong. Please try again.'),{code:d.code});return d;
}
const gate=$('#gate'),input=$('#code'),msg=$('#gateMsg');
function paint(){
 gate.hidden=!!code;$('#opened').hidden=!code;$$('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lang===lang));
 const done=store.get('rds_mock_best')||{};$$('[data-row]').forEach(a=>{const b=$('[data-best]',a),s=done[a.dataset.row];b.hidden=!s;if(s)b.textContent=`Your best: ${s}`});
}
input.oninput=()=>{input.value=input.value.replace(/\D/g,'');msg.textContent='';if(input.value.length===4)gate.requestSubmit()};
let busy=false,pending='';
gate.onsubmit=async e=>{e.preventDefault();if(busy)return;const c=input.value.trim();if(c.length!==4){msg.textContent='The code has 4 numbers.';input.focus();return}
 busy=true;msg.textContent='Checking…';
 try{await ask('check',c);code=c;store.set('rds_mock_code',c);msg.textContent='';paint();const p=pending;pending='';if(p)begin(p);else $('#tests').scrollIntoView()}
 catch(x){msg.textContent=x.code==='code'?'That code isn’t right. Check it and try again.':x.message;if(x.code==='code')input.select()}
 finally{busy=false}};
const lock=m=>{code='';store.del('rds_mock_code');input.value='';paint();msg.textContent=m||'';gate.scrollIntoView({block:'center'});input.focus({preventScroll:true})};
$('#forget').onclick=()=>lock();
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.lang){lang=b.dataset.lang;store.set('rds_mock_test_lang',lang);paint();if(x)question(true);else if(last)result()}
 else if(b.dataset.start){if(code)begin(b.dataset.start,b);else{pending=b.dataset.start;lock('Enter the code to start this test.')}}});

/* questions */
const TESTS={learner:{n:30,pass:18,total:900,each:30},badge:{n:20,pass:12,total:600,each:30},conductor:{n:20,pass:12,total:600,each:30}};
let bankP=null;
const bank=()=>window.HPT_PRACTICE_BANK?Promise.resolve(window.HPT_PRACTICE_BANK):bankP=bankP||new Promise((y,n)=>{const s=document.createElement('script');s.src=HPT+'learner-question-bank.js?v=302';const bad=()=>{bankP=null;n(new Error('Could not load the questions. Please try again.'))};s.onload=()=>window.HPT_PRACTICE_BANK?y(window.HPT_PRACTICE_BANK):bad();s.onerror=bad;document.head.append(s)});
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const pic=p=>p?(/^https?:/.test(p)?p:HPT+p):'';
async function load(test){
 const d=await ask(test),t={...TESTS[test]};
 if(test!=='learner')return{t:{...t,n:d.questions.length},qs:d.questions.map(q=>({id:q.id,q:q.q,o:[q.en,q.ml],a:q.correct}))};
 if(d.rules?.question_count>0)Object.assign(t,{n:d.rules.question_count,pass:d.rules.pass_mark,total:d.rules.total_seconds,each:d.rules.question_seconds});
 const b=await bank();
 return{t,qs:shuffle(b.en.map((_,i)=>i)).slice(0,t.n).map(i=>({id:b.en[i].id,q:[b.en[i].question,b.ml[i].question],o:[b.en[i].options,b.ml[i].options],pics:b.en[i].optionImages?.map(pic)||null,img:pic(b.en[i].image),a:b.en[i].correct}))};
}

/* the test */
const ex=$('#exam');let x=null,last=null,timer=0,loading=false,from=null;
async function begin(test,btn){
 if(loading)return;loading=true;from=btn||from;const old=btn?.textContent;if(btn){btn.textContent=say().load;btn.disabled=true}
 try{const d=await load(test);show();for(const n of [3,2,1]){ex.innerHTML=`<div class="cnt">${n}</div>`;await new Promise(r=>setTimeout(r,700))}
  const now=Date.now();last=null;x={test,...d,i:0,ans:[],began:now,at:now};frame();question();clearInterval(timer);timer=setInterval(clock,200)}
 catch(e){hide();if(e.code==='code')lock('The code has changed. Please enter the new one.');else alert(e.message)}
 finally{loading=false;if(btn){btn.textContent=old;btn.disabled=false}}
}
const rest=$$('body>*:not(#exam):not(script)');
const show=()=>{ex.hidden=false;document.documentElement.style.overflow='hidden';rest.forEach(e=>e.inert=true);if(!history.state?.exam)history.pushState({exam:1},'')};
const hide=()=>{clearInterval(timer);x=last=null;ex.hidden=true;ex.innerHTML='';document.documentElement.style.overflow='';rest.forEach(e=>e.inert=false);paint();from?.focus({preventScroll:true})};
const leave=()=>{if(history.state?.exam)history.back();else hide()};
addEventListener('popstate',()=>{if(ex.hidden)return;if(x&&!confirm(say().sure)){history.pushState({exam:1},'');return}hide()});
if(history.state?.exam)history.replaceState(null,'');
addEventListener('beforeunload',e=>{if(x)e.preventDefault()});
const langs=()=>`<span class="lang"><button data-lang="en" aria-pressed="${lang==='en'}">EN</button><button data-lang="ml" lang="ml" aria-pressed="${lang==='ml'}">മല</button></span>`;
function frame(){
 ex.innerHTML=`<div class="et"><button type="button" data-quit><i aria-hidden="true">✕</i><span></span></button><span class="sec" aria-hidden="true"></span><span class="r"><span data-pos></span>${langs()}</span></div><div class="prog"><i></i></div><div class="eb"></div><div class="ef"><button type="button" class="cta" data-next></button></div>`;
 $('[data-quit]',ex).onclick=leave;$('[data-next]',ex).onclick=next;
}
function question(same){
 const q=x.qs[x.i],n=x.qs.length,a=x.ans[x.i];
 $('[data-quit] span',ex).textContent=say().quit;$('[data-quit]',ex).setAttribute('aria-label',say().quit);$('[data-next]',ex).lang=lang;$('[data-pos]',ex).textContent=`${x.i+1} / ${n}`;$('.prog i',ex).style.width=(x.i+1)/n*100+'%';
 $$('.lang button',ex).forEach(b=>b.setAttribute('aria-pressed',b.dataset.lang===lang));
 $('.eb',ex).innerHTML=`${q.img?`<img src="${esc(q.img)}" alt="Picture for this question">`:''}<h2 tabindex="-1" lang="${lang}">${esc(q.q[L()])}</h2><div class="opts${q.pics?' pics':''}" role="radiogroup" lang="${lang}">${(q.pics||q.o[L()]).map((o,i)=>`<button type="button" role="radio" data-o="${i}" aria-checked="${a===i}">${q.pics?`<img src="${esc(o)}" alt="Option ${i+1}">`:esc(o)}</button>`).join('')}</div>`;
 $$('[data-o]',ex).forEach(b=>b.onclick=()=>pick(+b.dataset.o));
 const nb=$('[data-next]',ex);nb.disabled=a===undefined;nb.textContent=x.i===n-1?say().finish:say().next;
 if(!same){ex.scrollTop=0;$('h2',ex).focus({preventScroll:true});const f=x.qs[x.i+1];if(f)[f.img,...(f.pics||[])].filter(Boolean).forEach(s=>new Image().src=s)}
}
function pick(i){x.ans[x.i]=i;$$('[data-o]',ex).forEach(b=>b.setAttribute('aria-checked',+b.dataset.o===i));$('[data-next]',ex).disabled=false}
function next(){if(!x)return;if(x.i>=x.qs.length-1){finish();return}x.i++;x.at=Date.now();question();clock()}
function clock(){if(!x)return;const n=Date.now(),tot=x.t.total-(n-x.began)/1e3,l=Math.min(tot,x.t.each-(n-x.at)/1e3),s=Math.max(0,Math.ceil(l)),c=$('.sec',ex);if(c){c.textContent=s;c.classList.toggle('low',s<=10)}if(tot<=0)finish();else if(l<=0)next()}
addEventListener('keydown',e=>{if(!x||e.altKey||e.ctrlKey||e.metaKey)return;if(/^[1-5]$/.test(e.key)){const b=$(`[data-o="${e.key-1}"]`,ex);if(b){e.preventDefault();b.click()}}else if(e.key==='Enter'&&!e.target.closest?.('button')&&!$('[data-next]',ex)?.disabled){e.preventDefault();next()}});
function finish(){
 clearInterval(timer);const score=x.qs.filter((q,i)=>x.ans[i]===q.a).length;last={...x,score,saved:''};x=null;
 const best=store.get('rds_mock_best')||{},old=parseInt(best[last.test])||0;if(score>=old){best[last.test]=`${score} / ${last.qs.length}`;store.set('rds_mock_best',best)}
 result();save(last);
}
function result(){
 const r=last,ok=r.score>=r.t.pass,wrong=r.qs.map((q,i)=>({q,a:r.ans[i]})).filter(w=>w.a!==w.q.a);
 const opt=(q,i)=>q.pics?`<img src="${esc(q.pics[i])}" alt="Option ${i+1}">`:esc(q.o[L()][i]);
 ex.innerHTML=`<div class="et"><button type="button" data-x>${say().close}</button><span></span><span class="r">${langs()}</span></div><div class="eb res"><h2 tabindex="-1" lang="${lang}">${say()[r.test]}: ${ok?say().pass:say().fail}</h2><p class="score">${r.score}<small> / ${r.qs.length}</small></p>${ok?'':`<p lang="${lang}">${say().need(r.t.pass)}</p>`}<p data-saved lang="${lang}">${r.saved?say()[r.saved]:''}</p><div class="go"><button class="cta" lang="${lang}" data-again>${say().again}</button><button class="cta" lang="${lang}" data-x>${say().close}</button></div><div class="rvw" lang="${lang}"><h2>${wrong.length?say().review:say().all}</h2>${wrong.map(({q,a})=>`<div>${q.img?`<img src="${esc(q.img)}" alt="">`:''}<b>${esc(q.q[L()])}</b><p class="ok">${say().right}: ${opt(q,q.a)}</p><p class="no">${a===undefined?say().none:say().yours+': '+opt(q,a)}</p></div>`).join('')}</div></div>`;
 ex.scrollTop=0;$('h2',ex).focus({preventScroll:true});$$('[data-x]',ex).forEach(b=>b.onclick=leave);$('[data-again]',ex).onclick=e=>begin(r.test,e.currentTarget);
}
/* a student who is logged in keeps their learner's scores in the student app, as before */
async function save(r){
 if(r.test!=='learner'||!store.get('sb-laobedcdrwgaxlbnswze-auth-token'))return;
 try{
  const add=u=>new Promise((y,n)=>{const s=document.createElement('script');s.src=u;s.onload=y;s.onerror=n;document.head.append(s)});
  if(!window.supabase)await add('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js');if(!window.RAJU_SUPABASE_URL)await add('/student-config.js');
  const c=window.supabase.createClient(window.RAJU_SUPABASE_URL,window.RAJU_SUPABASE_ANON_KEY),uid=(await c.auth.getSession()).data.session?.user?.id;if(!uid)return;
  const{error}=await c.from('student_mock_test_attempts').insert({student_id:uid,language:lang==='ml'?'malayalam':'english',score:r.score,total_questions:r.qs.length,pass_mark:r.t.pass,passed:r.score>=r.t.pass,answers:r.qs.map((q,k)=>({question_id:q.id,answer:r.ans[k]??null,correct:q.a}))});
  r.saved=error?'notsaved':'saved';
 }catch{r.saved='notsaved'}
 const el=$('[data-saved]',ex);if(last===r&&el)el.textContent=say()[r.saved];
}
paint();
})();
