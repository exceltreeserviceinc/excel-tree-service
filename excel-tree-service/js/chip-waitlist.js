(() => {
const form = document.querySelector('#chip-waitlist'), fields = document.querySelector('#chip-fields'), status = document.querySelector('#chip-status'), submit = document.querySelector('#chip-submit'), confirmation = document.querySelector('#chip-confirmation'), intro = document.querySelector('#chip-form-intro');
let spanish = false, widget, ready = false, submitting = false, completed = false, message = ['Loading waiting list…','Cargando lista…'];
function say(en, es) { message = [en,es]; status.textContent = message[+spanish]; }
function syncSubmit(){submit.disabled=!ready||submitting||completed;}
syncSubmit();
document.querySelector('#chip-language').onclick=()=>{ spanish=!spanish; form.lang=spanish?'es':'en'; form.querySelectorAll('[data-en]').forEach(el=>el.textContent=el.dataset[spanish?'es':'en']); document.querySelector('#chip-language').textContent=spanish?'English':'Español'; status.textContent=message[+spanish]; };
(async()=>{
 try {
  const r=await fetch('/api/chips/config',{cache:'no-store'}); if(!r.ok) throw Error(); const config=await r.json();
  if(typeof config.siteKey!=='string'||!config.siteKey)throw Error();
  const script=document.createElement('script'); script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async=true;
  script.onload=()=>{try{widget=turnstile.render('#chip-challenge',{sitekey:config.siteKey,action:'chip_waitlist',callback:()=>{ready=true;syncSubmit();},'expired-callback':()=>{ready=false;syncSubmit();},'error-callback':()=>{ready=false;syncSubmit();if(!submitting&&!completed)say('Verification failed. Reload or call Rafael.','Error de verificación. Recargue o llame a Rafael.');}});fields.disabled=false;syncSubmit();say('Complete the form to join.','Complete el formulario para unirse.');}catch{say('Verification unavailable. Please call Rafael.','Verificación no disponible. Llame a Rafael.');}};
  script.onerror=()=>say('Verification unavailable. Please call Rafael.','Verificación no disponible. Llame a Rafael.'); document.head.append(script);
 } catch { say('Online waiting list is not yet available. Please call Rafael.','La lista en línea aún no está disponible. Llame a Rafael.'); }
})();
form.addEventListener('submit',async e=>{
 e.preventDefault(); if(!ready||submitting||completed||!form.reportValidity())return;
 submitting=true;syncSubmit();say('Submitting your request…','Enviando su solicitud…');
 try {
  const data=Object.fromEntries(new FormData(form)); data.consent=data.consent==='on'; data.token=turnstile.getResponse(widget);
  const r=await fetch('/api/chips/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok||(await r.json()).ok!==true)throw Error();
  completed=true;ready=false;form.reset();fields.disabled=true;fields.hidden=true;intro.hidden=true;status.hidden=true;confirmation.hidden=false;
  confirmation.focus({preventScroll:true});confirmation.scrollIntoView({behavior:'auto',block:'start'});
 }catch{ready=false;say('Could not save the request. Please try again or call Rafael.','No se pudo guardar. Intente otra vez o llame a Rafael.');try{turnstile.reset(widget);}catch{}}
 finally{submitting=false;syncSubmit();}
});
})();
