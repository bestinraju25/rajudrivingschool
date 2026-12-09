/* Mock test portal for Raju Driving School students. The questions come from hazardperceptiontest.co.in,
   which checks the school's access code before it sends them. */
(() => {
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const box=t=>({get(k){try{return JSON.parse(t().getItem(k))}catch{return null}},set(k,v){try{t().setItem(k,JSON.stringify(v))}catch{}},del(k){try{t().removeItem(k)}catch{}}});
const store=box(()=>localStorage),visit=box(()=>sessionStorage);
const HPT='https://www.hazardperceptiontest.co.in/';
const API=location.hostname==='localhost'?'http://localhost:8792/api/raju-mock':HPT+'api/raju-mock';

/* menu */
const burger=$('.burger'),menu=$('#menu'),setMenu=o=>{menu.classList.toggle('open',o);burger.setAttribute('aria-expanded',o)};
burger.onclick=()=>setMenu(!menu.classList.contains('open'));menu.onclick=e=>e.target.closest('a')&&setMenu(false);addEventListener('keydown',e=>e.key==='Escape'&&setMenu(false));

/* words */
const SAY={en:{portal:'Mock Test Portal',end:'End session',learner:'Learner’s test',badge:'Badge test',conductor:'Conductor test',dlearner:'Road signs, traffic rules and safe driving.',dbadge:'For taxi, autorickshaw, bus and lorry drivers.',dconductor:'For your bus conductor licence.',choose:'Choose your test',sub:'Take a timed mock test, or practise every question at your own pace.',qs:'Questions',time:'Time',pm:'Pass mark',best:'Best score',begin:'Start mock test',learn:'Learn yourself · Practice session',pnote:'Every question, in order. No time limit.',pcont:n=>`Practice: carry on from question ${n}`,practice:'Practice session',check:'Check answer',nextq:'Next question',prev:'Previous',goto:'Go to',go:'Go',yes:'Correct!',nope:'Not correct',why1:'Well done. The right answer is',why0:'The right answer is',chose:'You chose',see:'See the question',picn:'Picture',sofar:(r,n)=>`Right so far: ${r} of ${n}`,pdone:n=>`You have gone through all ${n} questions.`,restart:'Start again from question 1',min:n=>`${n} min`,
log:'Your results on this device',date:'Date',test:'Test',score:'Score',res:'Result',P:'Pass',F:'Fail',
ins:'Instructions',rules:t=>[`${t.n} questions, one mark each.`,`${t.each} seconds for each question. Then the next one opens by itself.`,'You can’t go back to an earlier question.',`You need ${t.pass} correct answers to pass.`],name:'Your name',lang:'Test language',agree:'I have read the instructions',start:'Start the test',back:'Back',tick:'Tick the box to show you have read the instructions.',load:'Preparing…',
q:(i,n)=>`Question ${i} of ${n}`,cand:'Candidate',left:'Time left',forq:'seconds left',answered:'Answered',missed:'Missed',now:'Current',todo:'To come',next:'Save and next',finish:'Finish test',quit:'Leave test',more:'More answers below',sure:'Leave this test? Your answers will be lost.',
card:'Marksheet',pass:'Passed',fail:'Not passed',need:n=>`You needed ${n} to pass.`,good:'Well done. Keep this up until test day.',right:'Correct',wrong:'Wrong',none:'Not answered',took:'Time taken',again:'Take it again',all:'All tests',review:'Look at these again',perfect:'Every answer was correct.',ra:'Correct answer',ya:'Your answer',saved:'Saved to your student app.',notsaved:'This score could not be saved to your student app.'},
ml:{portal:'മോക്ക് ടെസ്റ്റ് പോർട്ടൽ',end:'പുറത്ത്',learner:'ലേണേഴ്സ് ടെസ്റ്റ്',badge:'ബാഡ്ജ് ടെസ്റ്റ്',conductor:'കണ്ടക്ടർ ടെസ്റ്റ്',dlearner:'റോഡ് അടയാളങ്ങൾ, ട്രാഫിക് നിയമങ്ങൾ, സുരക്ഷിത ഡ്രൈവിംഗ്.',dbadge:'ടാക്സി, ഓട്ടോറിക്ഷ, ബസ്, ലോറി ഡ്രൈവർമാർക്ക്.',dconductor:'ബസ് കണ്ടക്ടർ ലൈസൻസിന്.',choose:'ടെസ്റ്റ് തിരഞ്ഞെടുക്കുക',sub:'സമയബന്ധിതമായ മോക്ക് ടെസ്റ്റ് എഴുതാം, അല്ലെങ്കിൽ എല്ലാ ചോദ്യങ്ങളും സാവധാനം പഠിക്കാം.',qs:'ചോദ്യങ്ങൾ',time:'സമയം',pm:'ജയിക്കാൻ',best:'മികച്ച മാർക്ക്',begin:'മോക്ക് ടെസ്റ്റ് തുടങ്ങുക',learn:'സ്വയം പഠിക്കാം · പ്രാക്ടീസ്',pnote:'എല്ലാ ചോദ്യങ്ങളും ക്രമത്തിൽ. സമയപരിധിയില്ല.',pcont:n=>`പ്രാക്ടീസ്: ചോദ്യം ${n} മുതൽ തുടരാം`,practice:'പ്രാക്ടീസ്',check:'ഉത്തരം നോക്കുക',nextq:'അടുത്ത ചോദ്യം',prev:'മുമ്പത്തെ',goto:'ചോദ്യം',go:'പോകൂ',yes:'ശരിയാണ്!',nope:'തെറ്റാണ്',why1:'നന്നായി. ശരിയുത്തരം',why0:'ശരിയുത്തരം',chose:'നിങ്ങൾ തിരഞ്ഞെടുത്തത്',see:'ചോദ്യം കാണുക',picn:'ചിത്രം',sofar:(r,n)=>`ഇതുവരെ ശരി: ${r} / ${n}`,pdone:n=>`എല്ലാ ${n} ചോദ്യങ്ങളും കഴിഞ്ഞു.`,restart:'ചോദ്യം 1 മുതൽ വീണ്ടും',min:n=>`${n} മിനിറ്റ്`,
log:'ഈ ഉപകരണത്തിലെ ഫലങ്ങൾ',date:'തീയതി',test:'ടെസ്റ്റ്',score:'മാർക്ക്',res:'ഫലം',P:'ജയം',F:'പരാജയം',
ins:'നിർദ്ദേശങ്ങൾ',rules:t=>[`${t.n} ചോദ്യങ്ങൾ, ഓരോന്നിനും ഒരു മാർക്ക്.`,`ഓരോ ചോദ്യത്തിനും ${t.each} സെക്കൻഡ്. അതുകഴിഞ്ഞാൽ അടുത്ത ചോദ്യം വരും.`,'മുമ്പത്തെ ചോദ്യത്തിലേക്ക് മടങ്ങാൻ കഴിയില്ല.',`ജയിക്കാൻ ${t.pass} ശരിയുത്തരം വേണം.`],name:'നിങ്ങളുടെ പേര്',lang:'ടെസ്റ്റിന്റെ ഭാഷ',agree:'നിർദ്ദേശങ്ങൾ ഞാൻ വായിച്ചു',start:'ടെസ്റ്റ് തുടങ്ങുക',back:'തിരികെ',tick:'നിർദ്ദേശങ്ങൾ വായിച്ചു എന്ന് ടിക്ക് ചെയ്യുക.',load:'തയ്യാറാക്കുന്നു…',
q:(i,n)=>`ചോദ്യം ${i} / ${n}`,cand:'പേര്',left:'ബാക്കി സമയം',forq:'സെക്കൻഡ്',answered:'ഉത്തരം നൽകി',missed:'വിട്ടുപോയി',now:'ഇപ്പോൾ',todo:'ബാക്കി',next:'അടുത്ത ചോദ്യം',finish:'അവസാനിപ്പിക്കുക',quit:'പുറത്ത്',more:'താഴെ ഇനിയും ഉത്തരങ്ങളുണ്ട്',sure:'ടെസ്റ്റ് അവസാനിപ്പിക്കണോ? ഉത്തരങ്ങൾ നഷ്ടപ്പെടും.',
card:'ഫലം',pass:'നിങ്ങൾ ജയിച്ചു',fail:'ഇത്തവണ ജയിച്ചില്ല',need:n=>`ജയിക്കാൻ ${n} ശരിയുത്തരം വേണം.`,good:'അഭിനന്ദനങ്ങൾ.',right:'ശരി',wrong:'തെറ്റ്',none:'ഉത്തരം നൽകിയില്ല',took:'എടുത്ത സമയം',again:'വീണ്ടും എഴുതുക',all:'എല്ലാ ടെസ്റ്റുകളും',review:'വീണ്ടും നോക്കേണ്ട ചോദ്യങ്ങൾ',perfect:'എല്ലാ ഉത്തരങ്ങളും ശരിയാണ്.',ra:'ശരിയുത്തരം',ya:'നിങ്ങളുടെ ഉത്തരം',saved:'സ്റ്റുഡന്റ് ആപ്പിൽ സൂക്ഷിച്ചു.',notsaved:'മാർക്ക് സൂക്ഷിക്കാൻ കഴിഞ്ഞില്ല.'}};
let lang=store.get('rds_mock_test_lang')==='ml'?'ml':'en';
const say=()=>SAY[lang],L=()=>lang==='ml'?1:0;

/* access code: asked each visit */
let code=visit.get('rds_mock_code')||'',wanted='',busy=false;
store.del('rds_mock_code');
async function ask(test,c=code,mode){
 let r;try{r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(mode?{code:c,test,mode}:{code:c,test})})}catch{throw Object.assign(new Error('Could not connect. Check your internet and try again.'),{net:1})}
 const d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(d.error||'Something went wrong. Please try again.'),{code:d.code});return d;
}
const gate=$('#gate'),input=$('#code'),msg=$('#gateMsg');
const askCode=m=>{msg.textContent=m||'';input.value='';if(!gate.open)gate.showModal();input.focus()};
input.oninput=()=>{input.value=input.value.replace(/\D/g,'');msg.textContent='';if(input.value.length===4)$('form',gate).requestSubmit()};
$('form',gate).onsubmit=async e=>{e.preventDefault();if(busy)return;const c=input.value.trim();if(c.length!==4){msg.textContent='The code has 4 numbers.';input.focus();return}
 busy=true;msg.textContent='Checking…';
 try{await ask('check',c);code=c;visit.set('rds_mock_code',c);gate.close();enter();const w=wanted;wanted='';if(w)instructions(w)}
 catch(x){msg.textContent=x.code==='code'?'That code isn’t right. Check it and try again.':x.message;if(x.code==='code')input.select()}
 finally{busy=false}};
$('[data-shut]',gate).onclick=()=>gate.close();
$$('[data-portal]').forEach(b=>b.onclick=()=>{wanted=b.dataset.portal||'';if(code){enter();if(wanted)instructions(wanted);wanted=''}else askCode()});

/* questions */
const TESTS={learner:{n:30,pass:18,total:900,each:30},badge:{n:20,pass:12,total:600,each:30},conductor:{n:20,pass:12,total:600,each:30}};
let bankP=null;
const bank=()=>window.HPT_PRACTICE_BANK?Promise.resolve(window.HPT_PRACTICE_BANK):bankP=bankP||new Promise((y,n)=>{const s=document.createElement('script');s.src=HPT+'learner-question-bank.js?v=302';const bad=()=>{bankP=null;n(new Error('Could not load the questions. Please try again.'))};s.onload=()=>window.HPT_PRACTICE_BANK?y(window.HPT_PRACTICE_BANK):bad();s.onerror=bad;document.head.append(s)});
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const pic=p=>p?(/^https?:/.test(p)?p:HPT+p):'';
const one=(b,i)=>({id:b.en[i].id,q:[b.en[i].question,b.ml[i].question],o:[b.en[i].options,b.ml[i].options],pics:b.en[i].optionImages?.map(pic)||null,img:pic(b.en[i].image),a:b.en[i].correct});
async function load(test){
 const d=await ask(test),t=TESTS[test];
 if(test!=='learner')return{t:{...t,n:d.questions.length},qs:d.questions.map(q=>({id:q.id,q:q.q,o:[q.en,q.ml],a:q.correct}))};
 if(d.rules?.question_count>0)Object.assign(t,{n:d.rules.question_count,pass:d.rules.pass_mark,total:d.rules.total_seconds,each:d.rules.question_seconds});
 const b=await bank();
 const all=shuffle(b.en.map((_,i)=>i)),hasPic=i=>!!(b.en[i].image||b.en[i].optionImages?.length),k=Math.round(t.n*.4);
 return{t:{...t},qs:shuffle([...all.filter(hasPic).slice(0,k),...all.filter(i=>!hasPic(i)).slice(0,t.n-k)]).map(i=>one(b,i))};
}

/* portal */
const pt=$('#portal'),rest=$$('body>*:not(#portal):not(script)');
let pr=null,view=null,x=null,last=null,timer=0,loading=false;
const mmss=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
function enter(){pt.hidden=false;document.documentElement.style.overflow='hidden';rest.forEach(e=>e.inert=true);home()}
function leave(){clearInterval(timer);x=last=pr=null;pt.hidden=true;pt.innerHTML='';document.documentElement.style.overflow='';rest.forEach(e=>e.inert=false)}
const endSession=()=>{code='';visit.del('rds_mock_code');leave();scrollTo(0,0)};
const langs=()=>`<span class="plang" role="group" aria-label="Language"><button type="button" data-l="en" aria-pressed="${lang==='en'}">English</button><button type="button" data-l="ml" lang="ml" aria-pressed="${lang==='ml'}">മലയാളം</button></span>`;
function page(v,body,right){
 view=v;pt.lang=lang;const keep=pt.scrollTop;
 pt.innerHTML=`<header class="pbar"><img src="/assets/home/logo.webp?v=5" width="240" height="184" alt="Raju Driving School"><div><b>Raju Driving School</b><span>${say().portal}</span></div>${langs()}${right||''}</header><div class="pmain">${body}</div>`;
 pt.scrollTop=v.still?keep:0;
 $$('[data-l]',pt).forEach(b=>b.onclick=()=>{if(b.dataset.l===lang)return;lang=b.dataset.l;store.set('rds_mock_test_lang',lang);view.redraw(true)});
 if(!v.still){$('h1',pt)?.focus({preventScroll:true});pt.scrollTop=0}
}
function home(still){
 pt.classList.remove('testing');const pos=store.get('rds_practice')||{},best=store.get('rds_mock_best')||{},log=store.get('rds_mock_log')||[],s=say();
 page({redraw:()=>home(true),still},`<h1 tabindex="-1">${s.choose}</h1><p class="plead">${s.sub}</p><div class="ptests">${Object.entries(TESTS).map(([k,t])=>`<article><h2>${s[k]}</h2><p>${s['d'+k]}</p><dl><div><dt>${s.qs}</dt><dd>${t.n}</dd></div><div><dt>${s.time}</dt><dd>${s.min(Math.round(t.total/60))}</dd></div><div><dt>${s.pm}</dt><dd>${t.pass}</dd></div><div><dt>${s.best}</dt><dd>${esc(best[k]||'–')}</dd></div></dl><button type="button" class="pbtn" data-open="${k}">${s.begin}</button><button type="button" class="pbtn sec plearn" data-practice="${k}">${s.learn}</button><p class="pnote">${pos[k]?s.pcont(pos[k]+1):s.pnote}</p><p class="perr" role="status"></p></article>`).join('')}</div>${log.length?`<h2 class="ph">${s.log}</h2><div class="pscroll"><table class="plog"><thead><tr><th>${s.date}</th><th>${s.test}</th><th>${s.score}</th><th>${s.res}</th></tr></thead><tbody>${log.slice(0,8).map(r=>`<tr><td>${new Date(r.d).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</td><td>${esc(s[r.t]||'')}</td><td>${+r.s} / ${+r.n}</td><td><span class="${r.p?'tp':'tf'}">${r.p?s.P:s.F}</span></td></tr>`).join('')}</tbody></table></div>`:''}`,`<button type="button" class="pout" data-end>${s.end}</button>`);
 $('[data-end]',pt).onclick=endSession;$$('[data-open]',pt).forEach(b=>b.onclick=()=>instructions(b.dataset.open));$$('[data-practice]',pt).forEach(b=>b.onclick=()=>practice(b.dataset.practice,b));
}
function instructions(test,still){
 const s=say(),t=TESTS[test],old=still?{n:$('#pname',pt)?.value,c:$('#pok',pt)?.checked}:{n:store.get('rds_mock_name')||'',c:false};
 page({redraw:()=>instructions(test,true),still},`<div class="pcard narrow"><p class="pkick">${s[test]}</p><h1 tabindex="-1">${s.ins}</h1><ol>${s.rules(t).map(r=>`<li>${r}</li>`).join('')}</ol><label class="pfield">${s.name}<input id="pname" autocomplete="name" maxlength="40" value="${esc(old.n||'')}"></label><label class="pcheck"><input type="checkbox" id="pok"${old.c?' checked':''}><span>${s.agree}</span></label><p class="perr" role="status"></p><div class="pacts"><button type="button" class="pbtn sec" data-back>${s.back}</button><button type="button" class="pbtn" data-go>${s.start}</button></div></div>`);
 $('[data-back]',pt).onclick=()=>home();
 const go=$('[data-go]',pt);go.onclick=async()=>{
  const err=$('.perr',pt);if(!$('#pok',pt).checked){err.textContent=s.tick;$('#pok',pt).focus();return}
  if(loading)return;loading=true;store.set('rds_mock_name',$('#pname',pt).value.trim());go.textContent=s.load;go.disabled=true;err.textContent='';
  try{const d=await load(test);begin(test,d)}
  catch(e){if(e.code==='code'){endSession();wanted=test;askCode('The code has changed. Please enter the new one.')}else{err.textContent=e.message;go.textContent=s.start;go.disabled=false}}
  finally{loading=false}};
}
async function begin(test,d){
 if(!history.state?.exam)history.pushState({exam:1},'');
 view={redraw(){}};for(const n of [3,2,1]){pt.innerHTML=`<div class="pcount">${n}</div>`;await new Promise(r=>setTimeout(r,700));if(pt.hidden)return}
 const now=Date.now();last=null;x={test,...d,i:0,ans:[],began:now,at:now};draw();clearInterval(timer);timer=setInterval(clock,200);
}
const goBack=()=>{if(history.state?.exam)history.back();else{x=last=pr=null;clearInterval(timer);home()}};
addEventListener('popstate',()=>{if(pt.hidden||!(x||last||pr))return;if(pr&&!x){pr=null;home();return}if(x&&!confirm(say().sure)){history.pushState({exam:1},'');return}clearInterval(timer);x=last=null;home()});
if(history.state?.exam)history.replaceState(null,'');
addEventListener('beforeunload',e=>{if(x)e.preventDefault()});
function draw(still){
 const s=say(),q=x.qs[x.i],n=x.qs.length,a=x.ans[x.i],who=store.get('rds_mock_name');
 const pal=x.qs.map((_,i)=>`<li class="${i===x.i?'c':i<x.i?(x.ans[i]===undefined?'m':'a'):''}"${i===x.i?' aria-current="step"':''}>${i+1}</li>`).join('');
 page({redraw:()=>draw(true),still},`<div class="pexam"><section class="pcard pq"><div class="pqh"><h1 tabindex="-1">${s.q(x.i+1,n)}</h1><p class="pclock"><b></b><span>${s.forq}</span></p></div><div class="ptrack"><i></i></div><div class="pqb">${q.img?`<img src="${esc(q.img)}" alt="Picture for this question">`:''}<p class="pqt" id="pqt">${esc(q.q[L()])}</p></div><div class="popts${q.pics?' pix':''}" role="radiogroup" aria-labelledby="pqt">${(q.pics||q.o[L()]).map((o,i)=>`<button type="button" role="radio" data-o="${i}" aria-checked="${a===i}"><i>${'ABCDE'[i]}</i>${q.pics?`<img src="${esc(o)}" alt="Option ${'ABCDE'[i]}">`:`<span>${esc(o)}</span>`}</button>`).join('')}</div><div class="pacts"><button type="button" class="pmore" data-more hidden>${s.more} ↓</button><button type="button" class="pbtn sec" data-quit>${s.quit}</button><button type="button" class="pbtn" data-next${a===undefined?' disabled':''}>${x.i===n-1?s.finish:s.next}</button></div></section><aside class="pside"><div class="pcard pinfo">${who?`<p><span>${s.cand}</span><b>${esc(who)}</b></p>`:''}<p><span>${s.test}</span><b>${s[x.test]}</b></p><p><span>${s.left}</span><b class="ptot"></b></p></div><div class="pcard"><ol class="ppal">${pal}</ol><ul class="pkey"><li class="a">${s.answered}</li><li class="m">${s.missed}</li><li class="c">${s.now}</li><li>${s.todo}</li></ul></div></aside></div>`);
 pt.classList.add('testing');
 fit();$$('.pqb img,.popts img',pt).forEach(i=>i.complete||i.addEventListener('load',fit,{once:true}));$$('[data-o]',pt).forEach(b=>b.onclick=()=>pick(+b.dataset.o));$('[data-next]',pt).onclick=next;$('[data-quit]',pt).onclick=goBack;$('[data-more]',pt).onclick=()=>pt.scrollTo({top:pt.scrollHeight,behavior:'smooth'});clock();
 const f=x.qs[x.i+1];if(f)[f.img,...(f.pics||[])].filter(Boolean).forEach(u=>new Image().src=u);
}
/* phones: the whole question should be on screen. Tighten the spacing, then the text a little, until it is. */
function fit(){let f=1;pt.style.setProperty('--f',1);if(innerWidth>900)return;while(f>.42&&pt.scrollHeight>pt.clientHeight+1){f-=.04;pt.style.setProperty('--f',f.toFixed(2))}more()}
/* the few very long questions still scroll: say so */
function more(){const m=$('.pmore',pt);if(m)m.hidden=innerWidth>900||pt.scrollHeight-pt.clientHeight-pt.scrollTop<12}
pt.addEventListener('scroll',more,{passive:true});
addEventListener('resize',()=>(x||pr)&&fit());
function pick(i){x.ans[x.i]=i;$$('[data-o]',pt).forEach(b=>b.setAttribute('aria-checked',+b.dataset.o===i));$('[data-next]',pt).disabled=false}
function next(){if(!x)return;if(x.i>=x.qs.length-1){finish();return}x.i++;x.at=Date.now();draw()}
function clock(){if(!x)return;const n=Date.now(),tot=x.t.total-(n-x.began)/1e3,l=Math.min(tot,x.t.each-(n-x.at)/1e3),sec=Math.max(0,Math.ceil(l)),c=$('.pclock',pt);
 if(c){c.firstChild.textContent=sec;c.classList.toggle('low',sec<=10);$('.ptrack i',pt).style.width=Math.max(0,l/x.t.each*100)+'%';$('.ptrack',pt).classList.toggle('low',sec<=10);$('.ptot',pt).textContent=mmss(Math.max(0,Math.ceil(tot)))}
 if(tot<=0)finish();else if(l<=0)next()}
addEventListener('keydown',e=>{if(!x||e.altKey||e.ctrlKey||e.metaKey)return;const k=/^[1-5]$/.test(e.key)?e.key-1:'abcde'.indexOf(e.key.toLowerCase());if(e.key.length===1&&k>=0){const b=$(`[data-o="${k}"]`,pt);if(b){e.preventDefault();b.click()}}else if(e.key==='Enter'&&!e.target.closest?.('button')&&!$('[data-next]',pt)?.disabled){e.preventDefault();next()}});
function finish(){
 clearInterval(timer);const score=x.qs.filter((q,i)=>x.ans[i]===q.a).length,n=x.qs.length,ok=score>=x.t.pass;
 last={...x,score,ok,secs:Math.round(Math.min(x.t.total,(Date.now()-x.began)/1e3)),saved:''};x=null;pt.classList.remove('testing');
 const best=store.get('rds_mock_best')||{};if(score>=(parseInt(best[last.test])||0)){best[last.test]=`${score} / ${n}`;store.set('rds_mock_best',best)}
 store.set('rds_mock_log',[{t:last.test,s:score,n,p:ok,d:Date.now()},...(store.get('rds_mock_log')||[])].slice(0,20));
 result();save(last);
}
function result(still){
 const s=say(),r=last,n=r.qs.length,miss=r.qs.filter((_,i)=>r.ans[i]===undefined).length,wrong=r.qs.map((q,i)=>({q,a:r.ans[i],i})).filter(w=>w.a!==w.q.a),who=store.get('rds_mock_name');
 const opt=(q,i)=>q.pics?`<img src="${esc(q.pics[i])}" alt="Option ${'ABCDE'[i]}">`:esc(q.o[L()][i]);
 page({redraw:()=>result(true),still},`<div class="pcard psheet ${r.ok?'ok':'no'}"><div class="pst"><div><p class="pkick">${s.card}: ${s[r.test]}</p><h1 tabindex="-1">${r.ok?s.pass:s.fail}</h1>${who?`<p><b>${esc(who)}</b></p>`:''}<p>${r.ok?s.good:s.need(r.t.pass)}</p><p data-saved>${r.saved?s[r.saved]:''}</p></div><p class="pmark"><b>${r.score}</b><span>/ ${n}</span></p></div><dl class="pstat"><div><dt>${s.right}</dt><dd>${r.score}</dd></div><div><dt>${s.wrong}</dt><dd>${n-r.score-miss}</dd></div><div><dt>${s.none}</dt><dd>${miss}</dd></div><div><dt>${s.took}</dt><dd>${mmss(r.secs)}</dd></div></dl><div class="pacts"><button type="button" class="pbtn sec" data-all>${s.all}</button><button type="button" class="pbtn" data-again>${s.again}</button></div></div><h2 class="ph">${wrong.length?s.review:s.perfect}</h2>${wrong.map(({q,a,i})=>`<div class="pcard prev"><p class="pkick">${i+1}</p>${q.img?`<img src="${esc(q.img)}" alt="">`:''}<p><b>${esc(q.q[L()])}</b></p><p class="tok">${s.ra}: ${opt(q,q.a)}</p><p class="tno">${a===undefined?s.none:s.ya+': '+opt(q,a)}</p></div>`).join('')}`);
 $('[data-all]',pt).onclick=goBack;$('[data-again]',pt).onclick=()=>{const t=r.test;instructions(t)};
}
/* practice: every question in the bank's order, no clock. Check each answer before moving on. */
async function practice(test,btn){
 if(loading)return;loading=true;const s=say(),err=btn.parentNode.querySelector('.perr'),was=btn.textContent;btn.textContent=s.load;btn.disabled=true;err.textContent='';
 try{
  const d=await ask(test,code,'practice'),b=test==='learner'?await bank():null;
  const qs=b?b.en.map((_,i)=>one(b,i)):d.questions.map(q=>({id:q.id,q:q.q,o:[q.en,q.ml],a:q.correct}));
  if(!qs.length)throw new Error('Could not load the questions. Please try again.');
  pr={test,qs,i:Math.min((store.get('rds_practice')||{})[test]||0,qs.length-1),right:0,seen:0};if(!history.state?.exam)history.pushState({exam:1},'');pdraw();
 }catch(e){if(e.code==='code'){endSession();askCode('The code has changed. Please enter the new one.')}else{err.textContent=e.message;btn.textContent=was;btn.disabled=false}}
 finally{loading=false}
}
const keep=i=>{const p=store.get('rds_practice')||{};p[pr.test]=i;store.set('rds_practice',p)};
function feed(){
 const s=say(),q=pr.qs[pr.i],ok=pr.pick===q.a,o=k=>q.pics?`${s.picn} ${'ABCDE'[k]}`:`${'ABCDE'[k]}. ${q.o[L()][k]}`;
 return`<div class="pfeed"><div class="pcard ${ok?'ok':'no'}" role="alertdialog" aria-modal="true" aria-labelledby="pfh" aria-describedby="pfd"><p class="pfi" aria-hidden="true">${ok?'✓':'✗'}</p><h2 id="pfh">${ok?s.yes:s.nope}</h2><div id="pfd"><p>${ok?s.why1:s.why0}:</p><p class="pfa">${esc(o(q.a))}</p>${q.pics?`<img src="${esc(q.pics[q.a])}" alt="">`:''}${ok?'':`<p class="pfy">${s.chose}: ${esc(o(pr.pick))}</p>`}</div><p class="pfs">${s.sofar(pr.right,pr.seen)}</p><div class="pacts"><button type="button" class="pbtn sec" data-see>${s.see}</button><button type="button" class="pbtn" data-nq>${pr.i===pr.qs.length-1?s.finish:s.nextq}</button></div></div></div>`;
}
function pdraw(still){
 const s=say(),q=pr.qs[pr.i],n=pr.qs.length,a=pr.pick,c=pr.checked,mark=i=>c?(i===q.a?' class="ok"':i===a?' class="no"':''):'';
 page({redraw:()=>pdraw(true),still},`<div class="pexam prac"><section class="pcard pq"><div class="pqh"><div><p class="pkick">${s.practice} · ${s[pr.test]}</p><h1 tabindex="-1">${s.q(pr.i+1,n)}</h1></div><form class="pjump"><label><span>${s.goto}</span><input type="number" inputmode="numeric" min="1" max="${n}" placeholder="1–${n}" aria-label="${s.goto}"></label><button class="pbtn sec">${s.go}</button></form></div><div class="ptrack"><i style="width:${(pr.i+1)/n*100}%"></i></div><div class="pqb">${q.img?`<img src="${esc(q.img)}" alt="Picture for this question">`:''}<p class="pqt" id="pqt">${esc(q.q[L()])}</p></div><div class="popts${q.pics?' pix':''}" role="radiogroup" aria-labelledby="pqt">${(q.pics||q.o[L()]).map((o,i)=>`<button type="button" role="radio" data-o="${i}" aria-checked="${a===i}"${mark(i)}${c?' aria-disabled="true"':''}><i>${'ABCDE'[i]}</i>${q.pics?`<img src="${esc(o)}" alt="Option ${'ABCDE'[i]}">`:`<span>${esc(o)}</span>`}</button>`).join('')}</div><div class="pacts"><button type="button" class="pmore" data-more hidden>${s.more} ↓</button><button type="button" class="pbtn sec" data-prev${pr.i?'':' disabled'}>← ${s.prev}</button><button type="button" class="pbtn" data-chk${!c&&a===undefined?' disabled':''}>${c?(pr.i===n-1?s.finish:s.nextq)+' →':s.check}</button></div></section></div>${c&&pr.pop?feed():''}`,`<button type="button" class="pout" data-tests>${s.all}</button>`);
 pt.classList.add('testing');
 fit();$$('.pqb img,.popts img',pt).forEach(i=>i.complete||i.addEventListener('load',fit,{once:true}));
 $('[data-tests]',pt).onclick=goBack;$('[data-more]',pt).onclick=()=>pt.scrollTo({top:pt.scrollHeight,behavior:'smooth'});
 $$('[data-o]',pt).forEach(b=>b.onclick=()=>{if(pr.checked)return;pr.pick=+b.dataset.o;$$('[data-o]',pt).forEach(o=>o.setAttribute('aria-checked',o===b));$('[data-chk]',pt).disabled=false});
 $('[data-chk]',pt).onclick=()=>{if(!pr.checked){if(pr.pick===undefined)return;pr.checked=pr.pop=true;pr.seen++;if(pr.pick===q.a)pr.right++;pdraw(true);$('[data-nq]',pt)?.focus()}else pgo(pr.i+1)};
 $('[data-prev]',pt).onclick=()=>pgo(pr.i-1);
 $('.pjump',pt).onsubmit=e=>{e.preventDefault();const v=parseInt($('.pjump input',pt).value);if(v>=1&&v<=n)pgo(v-1);else $('.pjump input',pt).select()};
 if($('.pfeed',pt)){$('[data-nq]',pt).onclick=()=>pgo(pr.i+1);$('[data-see]',pt).onclick=()=>{pr.pop=false;$('.pfeed',pt).remove();$('[data-chk]',pt).focus()}}
 const f=pr.qs[pr.i+1];if(f)[f.img,...(f.pics||[])].filter(Boolean).forEach(u=>new Image().src=u);
}
function pgo(i){
 if(i>=pr.qs.length){keep(0);pend();return}
 pr.i=Math.max(0,i);pr.pick=undefined;pr.checked=pr.pop=false;keep(pr.i);pdraw();
}
function pend(still){
 const s=say(),n=pr.qs.length;
 page({redraw:()=>pend(true),still},`<div class="pcard narrow"><p class="pkick">${s.practice} · ${s[pr.test]}</p><h1 tabindex="-1">${s.pdone(n)}</h1><p>${s.sofar(pr.right,pr.seen)}</p><div class="pacts"><button type="button" class="pbtn sec" data-all>${s.all}</button><button type="button" class="pbtn" data-again>${s.restart}</button></div></div>`);
 pt.classList.remove('testing');$('[data-all]',pt).onclick=goBack;$('[data-again]',pt).onclick=()=>{pr.right=pr.seen=0;pgo(0)};
}
addEventListener('keydown',e=>{if(!pr||x||pt.hidden||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input'))return;
 if($('.pfeed',pt)){if(e.key==='Escape'){e.preventDefault();$('[data-see]',pt).click()}return}
 const k=/^[1-5]$/.test(e.key)?e.key-1:'abcde'.indexOf(e.key.toLowerCase());if(e.key.length===1&&k>=0){const b=$(`[data-o="${k}"]`,pt);if(b){e.preventDefault();b.click()}}
 else if(e.key==='Enter'&&!e.target.closest?.('button')&&!$('[data-chk]',pt)?.disabled){e.preventDefault();$('[data-chk]',pt).click()}});
/* a student who is logged in keeps their learner's scores in the student app, as before */
async function save(r){
 if(r.test!=='learner'||!store.get('sb-laobedcdrwgaxlbnswze-auth-token'))return;
 try{
  const add=u=>new Promise((y,n)=>{const s=document.createElement('script');s.src=u;s.onload=y;s.onerror=n;document.head.append(s)});
  if(!window.supabase)await add('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js');if(!window.RAJU_SUPABASE_URL)await add('/student-config.js');
  const c=window.supabase.createClient(window.RAJU_SUPABASE_URL,window.RAJU_SUPABASE_ANON_KEY),uid=(await c.auth.getSession()).data.session?.user?.id;if(!uid)return;
  const{error}=await c.from('student_mock_test_attempts').insert({student_id:uid,language:lang==='ml'?'malayalam':'english',score:r.score,total_questions:r.qs.length,pass_mark:r.t.pass,passed:r.ok,answers:r.qs.map((q,k)=>({question_id:q.id,answer:r.ans[k]??null,correct:q.a}))});
  r.saved=error?'notsaved':'saved';
 }catch{r.saved='notsaved'}
 const el=$('[data-saved]',pt);if(last===r&&el)el.textContent=say()[r.saved];
}
if(code)enter();else askCode();
})();
