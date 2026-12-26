(() => {
const form = document.querySelector('#chip-waitlist'), fields = document.querySelector('#chip-fields'), status = document.querySelector('#chip-status'), submit = document.querySelector('#chip-submit');
let spanish = false, widget, ready = false, message = ['Loading waiting list…','Cargando lista…'];
function say(en, es) { message = [en,es]; status.textContent = message[+spanish]; }
document.querySelector('#chip-language').onclick=()=>{ spanish=!spanish; form.lang=spanish?'es':'en'; form.querySelectorAll('[data-en]').forEach(el=>el.textContent=el.dataset[spanish?'es':'en']); document.querySelector('#chip-language').textContent=spanish?'English':'Español'; status.textContent=message[+spanish]; };
(async()=>{
 try {
  const r=await fetch('/api/chips/config',{cache:'no-store'}); if(!r.ok) throw Error(); const config=await r.json();
  const script=document.createElement('script'); script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async=true;
  script.onload=()=>{ widget=turnstile.render('#chip-challenge',{sitekey:config.siteKey,action:'chip_waitlist',callback:()=>{ready=true;submit.disabled=false;},'expired-callback':()=>{ready=false;submit.disabled=true;},'error-callback':()=>{ready=false;submit.disabled=true;say('Verification failed. Reload or call Rafael.','Error de verificación. Recargue o llame a Rafael.');}}); fields.disabled=false;submit.disabled=true;say('Complete the form to join.','Complete el formulario para unirse.'); };
  script.onerror=()=>say('Verification unavailable. Please call Rafael.','Verificación no disponible. Llame a Rafael.'); document.head.append(script);
 } catch { say('Online waiting list is not yet available. Please call Rafael.','La lista en línea aún no está disponible. Llame a Rafael.'); }
})();
form.addEventListener('submit',async e=>{
 e.preventDefault(); if(!ready||!form.reportValidity())return; submit.disabled=true; ready=false;
 try {
  const data=Object.fromEntries(new FormData(form)); data.consent=data.consent==='on'; data.token=turnstile.getResponse(widget);
  const r=await fetch('/api/chips/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok)throw Error();
  form.reset(); fields.disabled=true; say('Thank you! You are on the waiting list. We will contact you when a delivery may be available.','¡Gracias! Está en la lista de espera. Le contactaremos cuando haya una posible entrega.');
 }catch{say('Could not save the request. Please try again or call Rafael.','No se pudo guardar. Intente otra vez o llame a Rafael.'); turnstile.reset(widget);}
});
})();