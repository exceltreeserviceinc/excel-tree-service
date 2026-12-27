const $=id=>document.getElementById(id), map=$('map'), list=$('list');
let es=false, all=[], history=false, gps=null, zoom=11, center=[38.0,-121.95], busy=false, selected=null;
const t=(en,sp)=>es?sp:en, say=(en,sp)=>{$('status').textContent=t(en,sp);};
const dist=(a,b)=>{let r=Math.PI/180,dlat=(b[0]-a[0])*r,dlon=(b[1]-a[1])*r;let h=Math.sin(dlat/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlon/2)**2;return 3958.8*2*Math.asin(Math.sqrt(Math.min(1,h)));};
const coords=r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude)?[r.latitude,r.longitude]:null;
const entries=()=>all.filter(r=>history?r.status!=='active':r.status==='active').sort((a,b)=>gps?((coords(a)?dist(gps,coords(a)):Infinity)-(coords(b)?dist(gps,coords(b)):Infinity)||0):a.created_at.localeCompare(b.created_at));
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(label,fn,cls)=>{let b=el('button',label,cls);b.onclick=fn;b.disabled=busy;return b;};
const link=(label,href)=>{let a=el('a',label,'action');a.href=href;if(href.startsWith('https:')){a.rel='noopener noreferrer';if(!href.startsWith('https://maps.apple.com/'))a.target='_blank';}return a;};
const appleDevice=/iPhone|iPad|iPod|Macintosh|MacIntel|MacPPC/i.test(navigator.userAgent+' '+navigator.platform);
const appleDirections=address=>'https://maps.apple.com/?daddr='+encodeURIComponent(address)+'&dirflg=d';
const googleDirections=address=>'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(address);
function renderList(){
 const rows=entries(); list.replaceChildren();$('list-title').textContent=(history?t('Delivery history','Historial'):t('Available locations','Lugares disponibles'))+' · '+rows.length;
 if(!rows.length)list.append(el('p',t('No locations here. New requests appear automatically.','No hay lugares. Las nuevas solicitudes aparecen automáticamente.')));
 for(const r of rows){
  const card=el('article',undefined,'entry');card.id='entry-'+r.id;card.tabIndex=-1;
  const top=el('div',undefined,'entry-top');top.append(el('h3',r.name),el('span',gps&&coords(r)?dist(gps,coords(r)).toFixed(1)+' mi':!coords(r)?t('No pin','Sin marcador'):'','distance'));card.append(top);
  const address=r.street+', '+r.city+', CA '+r.zip;card.append(el('p',address),el('p',r.phone));
  if(r.notes)card.append(el('p',r.notes));
  card.append(el('p',r.permanent?t('Regular recipient','Receptor habitual'):'','regular-label'));
  if(r.deliveries)card.append(el('p',t('Deliveries: ','Entregas: ')+r.deliveries));
  const actions=el('div',undefined,'actions');actions.append(link(t('Call','Llamar'),'tel:'+r.phone),link(t('Text','Mensaje'),'sms:'+r.phone),link(appleDevice?t('Directions · Apple Maps','Ruta · Apple Maps'):t('Directions · Google Maps','Ruta · Google Maps'),appleDevice?appleDirections(address):googleDirections(address)));
  if(r.status==='active')actions.append(button(t('Delivered','Entregado'),()=>{if(confirm(t('Mark this delivery complete?','¿Marcar entrega completa?')))update(r,'delivered');},'primary'));else actions.append(button(t('Reactivate','Reactivar'),()=>update(r,'reactivate'),'primary'));card.append(actions);
  const sub=el('div',undefined,'subactions');sub.append(link(appleDevice?'Google Maps':'Apple Maps',appleDevice?googleDirections(address):appleDirections(address)));sub.append(button(r.permanent?t('Remove regular status','Quitar estado habitual'):t('Make regular','Hacer habitual'),()=>update(r,'permanent')));
  if(r.status==='active')sub.append(button(t('Archive','Archivar'),()=>{if(confirm(t('Remove from active map?','¿Quitar del mapa activo?')))update(r,'archive');}));
  if(!coords(r))sub.append(button(t('Retry address','Reintentar dirección'),()=>update(r,'geocode')));
  sub.append(button(t('Set pin','Ajustar marcador'),()=>{const v=prompt(t('Enter latitude, longitude from verified map location','Ingrese latitud, longitud de ubicación verificada'));if(!v)return;const vals=v.split(',').map(x=>Number(x.trim()));if(vals.length===2&&vals.every(Number.isFinite))update(r,'pin',{latitude:vals[0],longitude:vals[1]});else say('Invalid coordinates.','Coordenadas no válidas.');}));
  sub.append(button(t('Delete record','Eliminar registro'),()=>{if(confirm(t('Permanently delete this customer record?','¿Eliminar este registro permanentemente?')))update(r,'delete');},'danger'));card.append(sub);list.append(card);
 }
}
const projection=(lat,lon,z)=>{const s=256*2**z,phi=Math.max(-85,Math.min(85,lat))*Math.PI/180;return [(lon+180)/360*s,(1-Math.asinh(Math.tan(phi))/Math.PI)/2*s];};
const unproject=(x,y,z)=>{const s=256*2**z;return [Math.atan(Math.sinh(Math.PI*(1-2*y/s)))*180/Math.PI,x/s*360-180];};
let tileLayer=el('div'),pinLayer=el('div');map.append(tileLayer,pinLayer);
const tiles=new Map();
function renderMap(){
 const w=map.clientWidth,h=map.clientHeight;if(!w||!h)return;
 const [cx,cy]=projection(...center,zoom),left=cx-w/2,top=cy-h/2,limit=2**zoom;let visible=new Set();
 for(let x=Math.floor(left/256);x<=Math.floor((left+w)/256);x++)for(let y=Math.floor(top/256);y<=Math.floor((top+h)/256);y++){if(y<0||y>=limit)continue;const index=(x%limit+limit)%limit,key=zoom+'/'+x+'/'+y;visible.add(key);let img=tiles.get(key);if(!img){img=el('img');img.alt='';img.draggable=false;img.src='https://tile.openstreetmap.org/'+zoom+'/'+index+'/'+y+'.png';tileLayer.append(img);tiles.set(key,img);}img.style.left=(x*256-left)+'px';img.style.top=(y*256-top)+'px';}
 for(const [key,img] of tiles)if(!visible.has(key)){img.remove();tiles.delete(key);}
 pinLayer.replaceChildren();function pin(c,label,cls,fn){let [x,y]=projection(...c,zoom);if(x-left< -30||x-left>w+30||y-top< -30||y-top>h+30)return;let b=button(label,fn,'pin '+cls);b.style.left=x-left+'px';b.style.top=y-top+'px';if(cls==='gps')b.setAttribute('aria-label',t('Your location','Su ubicación'));pinLayer.append(b);}
 if(!history)entries().forEach((r,i)=>{if(coords(r))pin(coords(r),String(i+1),r.permanent?'regular':'',()=>{selected=r.id;let target=$('entry-'+r.id);target?.scrollIntoView({behavior:'smooth',block:'center'});target?.focus({preventScroll:true});});});if(gps)pin(gps,'','gps',()=>{});
}
function fit(){const points=[...entries().map(coords).filter(Boolean),...(gps?[gps]:[])]; if(!points.length){center=[38,-121.95];zoom=11;}else{const lat=points.map(c=>c[0]),lon=points.map(c=>c[1]);center=[(Math.min(...lat)+Math.max(...lat))/2,(Math.min(...lon)+Math.max(...lon))/2];zoom=13;while(zoom>3){const a=projection(Math.min(...lat),Math.min(...lon),zoom),b=projection(Math.max(...lat),Math.max(...lon),zoom);if(Math.abs(a[0]-b[0])<map.clientWidth*.72&&Math.abs(a[1]-b[1])<map.clientHeight*.72)break;zoom--;}}renderMap();}
let drag;map.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;drag=[e.clientX,e.clientY,...projection(...center,zoom)];map.setPointerCapture(e.pointerId);});map.addEventListener('pointermove',e=>{if(!drag)return;center=unproject(drag[2]-(e.clientX-drag[0]),drag[3]-(e.clientY-drag[1]),zoom);center[0]=Math.max(-80,Math.min(80,center[0]));center[1]=Math.max(-179,Math.min(179,center[1]));renderMap();});for(const type of ['pointerup','pointercancel'])map.addEventListener(type,()=>drag=null);
function changeZoom(n){zoom=Math.max(3,Math.min(18,zoom+n));renderMap();}
$('zoom-in').onclick=()=>changeZoom(1);$('zoom-out').onclick=()=>changeZoom(-1);$('fit').onclick=fit;window.addEventListener('resize',renderMap);
map.addEventListener('keydown',e=>{if(e.key==='+'||e.key==='=')changeZoom(1);if(e.key==='-')changeZoom(-1);});
$('locate').onclick=()=>{if(!navigator.geolocation)return say('Location unavailable.','Ubicación no disponible.');say('Finding your location…','Buscando su ubicación…');navigator.geolocation.getCurrentPosition(({coords:c})=>{gps=[c.latitude,c.longitude];renderList();fit();say('Sorted by approximate distance.','Ordenado por distancia aproximada.');},()=>say('Location denied or unavailable. You can still view requests.','Ubicación no disponible. Puede ver solicitudes.'),{enableHighAccuracy:false,timeout:10000,maximumAge:60000});};
async function load(refit=false){try{const res=await fetch('/api/chips/admin/list',{cache:'no-store'});if(!res.ok)throw Error();all=(await res.json()).requests;renderList();if(refit)fit();else renderMap();say('Up to date.','Actualizado.');}catch{all=[];renderList();renderMap();say('Could not load. Check login and database setup.','No se pudo cargar. Revise el acceso y la base de datos.');}}
async function update(r,action,extra={}){if(busy)return;busy=true;renderList();try{const res=await fetch('/api/chips/admin/update',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,action,...extra})});if(!res.ok)throw Error();await load();}catch{say('Update failed. Try again.','No se pudo actualizar. Intente otra vez.');}finally{busy=false;renderList();}}
$('refresh').onclick=()=>load(true);$('history').onclick=()=>{history=!history;$('history').textContent=history?t('Active map','Mapa activo'):t('History','Historial');renderList();fit();};
$('lang').onclick=()=>{es=!es;document.documentElement.lang=es?'es':'en';$('lang').textContent=es?'English':'Español';document.querySelectorAll('[data-en]').forEach(e=>e.textContent=e.dataset[es?'es':'en']);$('history').textContent=history?t('Active map','Mapa activo'):t('History','Historial');renderList();renderMap();say('Ready.','Listo.');};
load(true);setInterval(()=>{if(!document.hidden&&!busy)load();},60000);
