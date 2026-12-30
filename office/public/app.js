import {addressParts,fullServiceAddress} from './address.js';
import {makePDF} from './pdf.js';
import {nextAction,appointmentWhen,confirmationLink} from './workflow.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)],form=$('#docform');
const nameOf={estimate:'Estimate',invoice:'Invoice',report:'Arborist report'},statuses={estimate:['Draft','Pending','Accepted','Declined','Completed'],invoice:['Draft','Unpaid','Partial','Paid'],report:['Draft','Final']};
const cash=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format((c||0)/100),cents=v=>v===''?null:Math.round(Number(v)*100),today=()=>new Date().toLocaleDateString('en-CA');
function estimateToday(now=new Date()){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const get=type=>parts.find(p=>p.type===type).value;return get('year')+'-'+get('month')+'-'+get('day');}
let current=null,versions=[],photos=[],dirty=false,filter='',records=[],searchToken=0,historical=false;
const note=s=>$('#notice').textContent=s;
const preview=document.createElement('button');preview.type='button';preview.id='preview';preview.className='secondary';preview.textContent='Open PDF';$('#download').before(preview);
const textCustomer=$('#share');textCustomer.textContent='Text customer';textCustomer.classList.remove('secondary');preview.before(textCustomer);
const emailCustomer=document.createElement('button');emailCustomer.type='button';emailCustomer.id='emailCustomer';emailCustomer.textContent='Email customer';textCustomer.after(emailCustomer);
const copyMessage=document.createElement('button');copyMessage.type='button';copyMessage.id='copyMessage';copyMessage.className='secondary';copyMessage.textContent='Copy message';$('#download').after(copyMessage);
const copySubject=document.createElement('button');copySubject.type='button';copySubject.id='copySubject';copySubject.className='secondary';copySubject.textContent='Copy email subject';copyMessage.after(copySubject);
let messageMode='text',busy=false,showCopyOptions=false;
// One-page estimate layout; invoices and reports retain their existing form order.
const customerCard=form.querySelector('.card'),customerHeading=customerCard.querySelector('h2');
const customerFields=$('#customerFields'),customerSummary=$('#customerSummary'),editCustomer=$('#editCustomer');
const customerKeys=['name','address','city','zip','phone','email'];
let editingCustomer=false;
function renderCustomerDetails(){
 const locked=current?.kind==='estimate'&&Boolean(current.id)&&!editingCustomer;
 customerFields.hidden=locked;
 customerSummary.hidden=!locked;
 editCustomer.hidden=current?.kind!=='estimate'||!current?.id||historical;
 editCustomer.textContent=editingCustomer?'Done':'Edit';
 editCustomer.setAttribute('aria-label',editingCustomer?'Done editing customer information':'Edit customer information');
 editCustomer.setAttribute('aria-expanded',String(!locked));
 for(const k of customerKeys)field(k).disabled=historical||locked;
 if(locked){
  $('#customerName').textContent=val('name');
  $('#customerAddress').textContent=fullServiceAddress({streetAddress:val('address'),city:val('city'),zip:val('zip')});
  $('#customerPhone').textContent=val('phone')?'Phone: '+val('phone'):'Phone: Not provided';
  $('#customerEmail').textContent=val('email')?'Email: '+val('email'):'Email: Not provided';
 }
}
editCustomer.onclick=()=>{
 if(busy||historical||current?.kind!=='estimate'||!current.id)return;
 if(editingCustomer){
  for(const k of customerKeys)if(!field(k).reportValidity())return;
  editingCustomer=false;renderCustomerDetails();
  if(dirty)note('Save estimate to keep your changes.');
 }else{
  editingCustomer=true;renderCustomerDetails();field('name').focus();
 }
};
const notesCard=field('notes').closest('.card');
const actionRow=$('#save').parentElement;
const statusLine=document.createElement('div');statusLine.className='estimate-status-line';form.prepend(statusLine);
const statusSlot=document.createElement('div');statusSlot.className='estimate-status-slot';statusLine.append(statusSlot);
const estimateLayoutSections=[];
// Quarter-hour start-time choices, preserving legacy appointments at other times.
const timeMenus={};
for(const key of ['visitTime','time']){
 const previous=field(key),select=document.createElement('select');select.name=key;
 const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Select start time';select.append(placeholder);
 for(let minutes=0;minutes<1440;minutes+=15){
  const h=Math.floor(minutes/60),m=minutes%60,o=document.createElement('option');
  o.value=String(h).padStart(2,'0')+':'+String(m).padStart(2,'0');
  o.textContent=(h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');select.append(o);
 }
 previous.replaceWith(select);timeMenus[key]=select;
}
function prepareTimeMenus(d){
 for(const [key,select] of Object.entries(timeMenus)){
  select.querySelector('option[data-legacy]')?.remove();
  const value=d[key];
  if(value&&!Array.from(select.options).some(o=>o.value===value)){
   const o=document.createElement('option');o.value=value;o.textContent=value+' (existing time)';o.dataset.legacy='yes';select.append(o);
  }
 }
}

function section(title,card=false){
 const d=document.createElement('details');d.className=card?'card estimate-fold':'estimate-fold';
 const sum=document.createElement('summary');sum.textContent=title;d.append(sum);
 estimateLayoutSections.push(d);return d;
}
const visitCard=$('#calendarFields'),visitHeading=visitCard.querySelector('h2');
const visitFold=section('Schedule estimate visit');visitCard.append(visitFold);
const visitSummary=visitFold.querySelector('summary');
let visitState={state:'not_scheduled'},workState={state:'not_scheduled'},visitEpoch=0,workEpoch=0,linkedInvoiceId=null;
let visitRescheduled=false,workRescheduled=false;
const visitContent=[...visitCard.children].filter(e=>e!==visitHeading&&e!==visitFold);
visitFold.append(...visitContent);
const workFold=section('Schedule work & job completion',true);form.append(workFold);
// Estimate creation date is automatic; invoices/reports retain their date control.
const automaticDate=document.createElement('div');automaticDate.hidden=true;customerCard.append(automaticDate);
const priceFold=section('Price adjustment');$('#estimateFields').append(priceFold);
// Keep less-used export/duplication controls off the estimate screen only.
const hiddenTools=document.createElement('div');hiddenTools.hidden=true;actionRow.append(hiddenTools);
const notesFold=section('Customer request & internal notes');notesCard.append(notesFold);
const moves=[];
function relocate(el,dest,before=null){
 const marker=document.createComment('original field position');el.before(marker);moves.push({el,marker,dest,before});
}
relocate(field('visitDate').closest('label'),visitFold,visitFold.children[1]);
relocate(field('date').closest('label'),automaticDate);
relocate($('#revision'),statusLine,statusSlot);
relocate(field('status').closest('label'),statusSlot);
relocate(field('schedule').closest('.two'),workFold);
relocate($('#scheduleWork'),workFold);
relocate($('#workNotice'),workFold);
relocate(field('completed').closest('label'),workFold);
relocate(field('actual').closest('label'),workFold);
relocate($('#adjust').closest('label'),priceFold);
relocate(field('notes').closest('label'),notesFold);
for(const el of [$('#export'),$('#duplicate')])relocate(el,hiddenTools);
const visitText=document.createElement('a'),workText=document.createElement('a');
for(const [link,host] of [[visitText,visitFold],[workText,workFold]]){
 link.className='appointment-text secondary';link.hidden=true;link.textContent='Text customer confirmation (optional)';host.append(link);
}
const markSent=document.createElement('button');markSent.type='button';markSent.className='secondary';markSent.hidden=true;actionRow.append(markSent);
const notesMarker=document.createComment('original notes position');notesCard.before(notesMarker);
function layoutFor(d,preserve=false){
 const estimate=d.kind==='estimate';
 form.classList.toggle('estimate-layout',estimate);
 statusLine.hidden=!estimate;statusSlot.hidden=!estimate||!d.id;
 for(const {el,marker,dest,before} of moves){
  if(estimate)dest.insertBefore(el,before&&before.parentNode===dest?before:null);
  else marker.after(el);
 }
 if(estimate){customerCard.after(notesCard);$('#visitNotice').after(visitText);$('#workNotice').after(workText);}else notesMarker.after(notesCard);
 customerHeading.textContent=estimate?'Customer details':'Customer and visit';
 visitHeading.hidden=true;
 for(const fold of estimateLayoutSections)fold.hidden=!estimate;
 // The calendar card is already hidden for non-estimates.
 if(!preserve){
  visitFold.open=Boolean(d.visitDate&&!d.items?.length);
  notesFold.open=Boolean(d.notes);
  for(const fold of [workFold,priceFold])fold.open=false;
 }
 $('#visitDateLabel').textContent=estimate?'Estimate visit date':'Site visit / inspection';
 $('#visitNotice').textContent=estimate?'Choose a visit date, start time and duration.':'Choose the estimate visit date above and a start time.';
 $('#save').textContent=estimate?'Save estimate':d.kind==='invoice'?'Save invoice':'Save document';
 $('#convert').textContent='Prepare invoice from estimate';
}
// A required input inside a collapsed section must be revealed before browser validation focuses it.
form.addEventListener('invalid',e=>{for(let n=e.target.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;},true);

for(let minutes=15;minutes<=720;minutes+=15){const o=document.createElement('option');o.value=minutes;o.textContent=minutes<60?minutes+' minutes':Math.floor(minutes/60)+' hr'+(minutes%60?' '+minutes%60+' min':'');form.elements.namedItem('workDuration').append(o);}
const api=async(path,opts={})=>{const r=await fetch(path,{cache:'no-store',...opts});let data;try{data=await r.json();}catch{throw Error('Session expired or service unavailable. Refresh to sign in.');}if(!r.ok)throw Error(data.error||'Request failed');return data;};
const make=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
// Device-only recovery snapshots are deliberately separate from official documents.
const draftPrefix='excel-office:unfinished:v1:',draftLifetime=7*24*60*60*1000;
let draftKey=null;
const draftPanel=make('section','','card'),draftStatus=make('p');
draftPanel.hidden=true;$('#home .actions').after(draftPanel);
draftStatus.setAttribute('role','status');draftStatus.hidden=true;$('#heading').after(draftStatus);
function readDrafts(){
 const drafts=[];
 try{
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith(draftPrefix))continue;
   let d;try{d=JSON.parse(localStorage.getItem(key));}catch{continue;}
   if(!d||!['estimate','invoice'].includes(d.kind)||!Number.isFinite(d.savedAt)||!d.fields||!Array.isArray(d.items))continue;
   if(Date.now()-d.savedAt>draftLifetime){localStorage.removeItem(key);continue;}
   drafts.push({...d,key});
  }
 }catch{}
 return drafts.sort((a,b)=>b.savedAt-a.savedAt);
}
function removeDraft(key){try{if(key)localStorage.removeItem(key);return true;}catch{return false;}}
function captureDraft(){
 if(!dirty||busy||historical||$('#editor').hidden||!['estimate','invoice'].includes(current?.kind))return;
 try{
  if(!draftKey)draftKey=draftPrefix+crypto.randomUUID();
  const fields={};
  for(const el of form.elements)if(el.name&&['INPUT','TEXTAREA','SELECT'].includes(el.tagName)&&el.type!=='file')fields[el.name]=el.type==='checkbox'?el.checked:el.value;
  const items=$$('.item').map(x=>({description:x.querySelector('.desc').value,price:x.querySelector('.price').value}));
  localStorage.setItem(draftKey,JSON.stringify({kind:current.kind,id:current.id||null,revision:current.revision||null,savedAt:Date.now(),fields,items}));
  draftStatus.textContent='Unfinished changes saved on this device.';draftStatus.hidden=false;return true;
 }catch{draftStatus.textContent='Autosave unavailable. Use Save to keep your changes.';draftStatus.hidden=false;return false;}
}
function restoreDraft(d){
 draftKey=d.key;
 for(const [key,value] of Object.entries(d.fields)){
  const el=field(key);if(!el)continue;
  if(el.type==='checkbox')el.checked=value===true;
  else if(typeof value==='string'){
   if(timeMenus[key]&&value&&!Array.from(el.options).some(o=>o.value===value)){const option=make('option',value+' (existing time)');option.value=value;option.dataset.legacy='yes';el.append(option);}
   el.value=value;
  }
 }
 $('#items').replaceChildren();
 for(const i of d.items){addItem({description:i.description,cents:null});$('#items').lastElementChild.querySelector('.price').value=i.price;}
 if(!d.items.length)addItem();
 if(current.kind==='estimate'&&current.id){
  // Show changed customer details, but keep the familiar locked summary.
  editingCustomer=false;renderCustomerDetails();
 }
 dirty=true;update();note('Unfinished changes recovered. Review them and press Save when ready.');
}
async function resumeDraft(d){
 if(busy)return;
 if(d.id){await open(d.id,'open',d);return;}
 versions=[];edit({kind:d.kind,date:today(),status:'Draft'});restoreDraft(d);
}
function renderDrafts(){
 const drafts=readDrafts();draftPanel.replaceChildren();draftPanel.hidden=!drafts.length;
 if(!drafts.length)return;
 draftPanel.append(make('h2','Unfinished work'),make('p','Recovered on this device. Not yet saved to the office.'));
 for(const d of drafts){
  const row=make('div','','actions'),resume=make('button','Continue '+d.kind),discard=make('button','Discard','secondary');
  resume.type=discard.type='button';resume.onclick=()=>resumeDraft(d);
  discard.onclick=()=>{if(confirm('Discard these unfinished changes? Saved office records will not be affected.')){if(removeDraft(d.key))renderDrafts();else alert('Could not remove this unfinished draft.');}};
  draftPanel.append(make('p',(d.fields.name||'New '+d.kind)+' · '+new Date(d.savedAt).toLocaleString()),row);row.append(resume,discard);
 }
}
window.addEventListener('pagehide',captureDraft);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')captureDraft();});
window.addEventListener('storage',e=>{if(e.key?.startsWith(draftPrefix)&&!$('#home').hidden)renderDrafts();});

function renderRecords(){
 const root=$('#records');root.replaceChildren();const shown=records.filter(r=>!filter||r.kind===filter);
 if(!shown.length){root.append(make('p','No matching records.'));return;}
 for(const r of shown){
  const card=make('article','','record-card'),b=make('button','','record record-main'),top=make('span','','top'),next=nextAction(r);
  top.append(make('span',r.number+' · Rev '+r.revision),make('span',next?.stage||r.status||''));
  b.append(top,make('strong',r.name),make('span',r.address),make('span',[nameOf[r.kind],r.work_state==='scheduled'?'Work: '+appointmentWhen(r.work_start):r.visit_state==='scheduled'?'Visit: '+appointmentWhen(r.visit_start):r.date,r.total!==null?cash(r.total):'',r.actual!==null?'Charged '+cash(r.actual):''].filter(Boolean).join(' · ')));
  b.onclick=()=>open(r.id);card.append(b);
  if(next&&next.action!=='open'){const action=make('button',next.label,'record-action');action.type='button';action.onclick=()=>open(next.id||r.id,next.action==='invoice'?'open':next.action);card.append(action);}
  root.append(card);
 }
}
async function list(){const t=++searchToken;try{const d=await api('/api/documents?q='+encodeURIComponent($('#search').value));if(t!==searchToken)return;records=d.documents;renderRecords();}catch(e){if(t===searchToken)$('#records').textContent=e.message;}}
function renderVisitState(){
 const button=$('#scheduleVisit'),booked=visitState.state==='scheduled';
 const when=booked?new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(visitState.start)):'';
 visitSummary.textContent=booked?'Visit scheduled: '+when:visitState.state==='cancelled'?'Estimate visit removed':visitState.state==='checking'?'Checking estimate visit…':'Schedule estimate visit';
 button.textContent=booked?'Change estimate date':visitState.state==='cancelled'?'Reschedule estimate visit':visitState.state==='unknown'?'Schedule or change estimate visit':'Schedule estimate visit';
}
async function checkVisit(id){
 const epoch=++visitEpoch;
 visitState={state:'checking'};renderVisitState();update();
 try{
  const result=await api('/api/documents/'+id+'/calendar');
  if(epoch!==visitEpoch||current?.id!==id)return;
  visitState=result;
 }catch{
  if(epoch!==visitEpoch||current?.id!==id)return;
  visitState={state:'unknown'};
 }
 if(epoch!==visitEpoch||current?.id!==id)return;
 if(visitState.state==='cancelled'){$('#visitNotice').textContent='This visit was removed from Google Calendar. Choose a date and time to reschedule it.';visitFold.open=true;}
 else if(visitState.state==='unknown')$('#visitNotice').textContent='Could not check the calendar. You can retry by reopening this estimate.';
 else if(visitState.state==='scheduled')$('#visitNotice').textContent='Booked in Google Calendar. Change the date or time only if you need to reschedule.';
 renderVisitState();update();
}
async function checkWork(id){
 const epoch=++workEpoch;workState={state:'checking'};update();
 try{const result=await api('/api/documents/'+id+'/calendar?kind=work');if(epoch!==workEpoch||current?.id!==id)return;workState=result;}catch{if(epoch!==workEpoch||current?.id!==id)return;workState={state:'unknown'};}
 if(epoch!==workEpoch||current?.id!==id)return;
 $('#workNotice').textContent=workState.state==='scheduled'?'Booked in Google Calendar. Change the date or time only if needed.':workState.state==='cancelled'?'This appointment was removed from Google Calendar. Choose a date and time to reschedule it.':workState.state==='unknown'?'Could not verify the existing work appointment.':'Choose the work date, start time and duration.';
 update();
}
async function open(id,action='open',recovery=null){
 try{
  const d=await api('/api/documents/'+id);if(recovery&&(d.versions[0]?.revision!==recovery.revision||d.versions[0]?.kind!==recovery.kind)){alert('This record was updated elsewhere. Your unfinished changes are kept on this device, but cannot replace the newer saved revision.');return;}versions=d.versions;linkedInvoiceId=d.invoiceId||null;visitState={state:'checking'};workState={state:'not_scheduled'};visitRescheduled=workRescheduled=false;edit(versions[0]);if(recovery)restoreDraft(recovery);
  if(current.kind==='estimate'){
   void checkVisit(id);
   if(action!=='prepareInvoice'&&(current.schedule||action==='work'))void checkWork(id);
  }
  if(action==='visit'){visitFold.open=true;visitCard.scrollIntoView({block:'start'});}
  else if(action==='work'){workFold.open=true;workFold.scrollIntoView({block:'start'});}
  else if(action==='pricing')$('#pricing').scrollIntoView({block:'start'});
  else if(action==='share')actionRow.scrollIntoView({block:'start'});
  else if(action==='payment')$('#invoiceFields').scrollIntoView({block:'start'});
  else if(action==='prepareInvoice'){
   if(linkedInvoiceId){await open(linkedInvoiceId);return;}
   if(current.status!=='Completed'){await checkWork(id);if(current?.id!==id)return;if(workState.state!=='scheduled'){workFold.open=true;workFold.scrollIntoView({block:'start'});note('Check the work appointment before preparing an invoice.');return;}}
   copy(true);
  }
 }catch(e){if(!$('#dashboard').hidden)$('#agendaError').textContent=e.message;else $('#records').textContent=e.message;}
}

function field(k){return form.elements.namedItem(k)}
function set(k,v){if(field(k))field(k).value=v??'';}
function val(k){return field(k)?.value??'';}
function addItem(item={description:'',cents:null}){const box=make('div','','item'),left=make('label','Service description'),right=make('label','Price ($)'),area=make('textarea'),price=make('input'),del=make('button','×');area.rows=2;area.required=current?.kind!=='estimate';area.value=item.description;area.className='desc';price.type='number';price.step='.01';price.min='0';price.required=current?.kind!=='estimate';price.inputMode='decimal';price.value=item.cents===null?'':(item.cents/100).toFixed(2);price.className='price';del.type='button';del.setAttribute('aria-label','Remove service');del.onclick=()=>{box.remove();dirty=true;update();};left.append(area);right.append(price);box.append(left,right,del);$('#items').append(box);}
function update(){let sum=$$('.price').reduce((a,p)=>a+(cents(p.value)||0),0);$('#total').textContent=cash(sum);$('#balance').textContent=cash(sum-(cents(val('paid'))||0));const blocked=busy||dirty||!current?.id||(current.kind==='estimate'&&!current.items?.length);preview.disabled=$('#download').disabled=blocked;textCustomer.disabled=emailCustomer.disabled=copyMessage.disabled=copySubject.disabled=blocked;copyMessage.hidden=current?.kind==='estimate'&&!showCopyOptions;copySubject.hidden=current?.kind==='estimate'&&(!showCopyOptions||messageMode!=='email');$('#convert').hidden=current?.kind!=='estimate'||!current.id||!current.items?.length;$('#convert').disabled=blocked||historical;$('#scheduleWork').disabled=busy||historical||workState.state==='checking';$('#scheduleWork').textContent=workState.state==='scheduled'?'Change work date':workState.state==='cancelled'?'Reschedule work':'Schedule work';$('#scheduleVisit').disabled=busy||historical||visitState.state==='checking';$('#save').disabled=busy||historical;$('#back').disabled=busy;editCustomer.disabled=busy||historical;
 for(const [link,kind,state,changed] of [[visitText,'visit',visitState,visitRescheduled],[workText,'work',workState,workRescheduled]]){
  const href=!busy&&!dirty&&!historical&&current?.kind==='estimate'?confirmationLink(current,kind,state,changed):'';
  link.hidden=!href;if(href)link.href=href;else link.removeAttribute('href');
 }
 markSent.hidden=historical||!current?.id||!current.items?.length||current.status!=='Draft'||!['estimate','invoice'].includes(current.kind);
 markSent.disabled=busy||dirty;markSent.textContent=current?.kind==='invoice'?'Mark invoice sent':'Mark estimate sent';
 $('#convert').textContent=linkedInvoiceId?'Open existing invoice':'Prepare invoice from estimate';
 captureDraft();
}
function edit(d,preserveView=false){draftKey=null;draftStatus.hidden=true;const scroll=window.scrollY;if((!preserveView&&!d.id)||d.kind!=='estimate'){visitEpoch++;workEpoch++;visitState={state:'not_scheduled'};workState={state:'not_scheduled'};visitRescheduled=workRescheduled=false;linkedInvoiceId=null;}else if(preserveView&&d.id!==current?.id){visitEpoch++;workEpoch++;visitState={state:'not_scheduled'};workState={state:'not_scheduled'};visitRescheduled=workRescheduled=false;linkedInvoiceId=null;}messageMode='text';showCopyOptions=false;current=structuredClone(d);historical=Boolean(d.id&&versions[0]?.revision!==d.revision);$('#home').hidden=true;$('#dashboard').hidden=true;$('#officeNav').hidden=true;$('#editor').hidden=false;form.reset();prepareTimeMenus(d);$('#heading').textContent=nameOf[d.kind];$('#revision').textContent=d.number?d.number+' · Revision '+d.revision+(historical?' (previous version)':''):'New document';
 field('status').replaceChildren(...statuses[d.kind].map(s=>{const o=make('option',s);o.value=s;return o;}));for(const k of ['name','address','phone','email','date','visitDate','visitTime','visitDuration','completed','schedule','time','workDuration','permission','utility','notes','status','related','paymentDate','project','species','treeId','dbh','height','canopy','health','recommendations','conclusion'])set(k,d[k]);const location=addressParts(d);set('address',location.streetAddress);set('city',location.city);set('zip',location.zip);field('city').required=d.kind==='estimate'&&(!d.id||Boolean(location.city));set('date',d.date||today());set('visitDuration',d.visitDuration||30);set('workDuration',d.workDuration||120);set('status',d.kind==='estimate'&&!d.id?'Draft':d.status||'Draft');set('actual',d.actual==null?'':d.actual/100);set('paid',d.paid==null?'':d.paid/100);field('haulBrush').checked=d.kind==='estimate'&&d.haulBrush===true;
 $('#visitDateLabel').textContent=d.kind==='estimate'?'Estimate visit':'Site visit / inspection';$('#calendarFields').hidden=d.kind!=='estimate';$('#visitNotice').textContent='Choose the estimate visit date above and a start time.';$('#workNotice').textContent='Choose the work date, start time and duration.';$('#pricing').hidden=d.kind==='report';$('#reportFields').hidden=d.kind!=='report';$('#estimateFields').hidden=d.kind!=='estimate';$('#invoiceFields').hidden=d.kind!=='invoice';$('#convert').hidden=d.kind!=='estimate'||!d.id;$('#duplicate').hidden=!d.id;$('#export').hidden=!d.id;
 $('#items').replaceChildren();if(d.kind!=='report')for(const i of d.items?.length?d.items:[{description:'',cents:null}])addItem(i);
 photos=structuredClone(d.photos||[]);renderPhotos();
 $('#history').replaceChildren();for(const v of versions){const b=make('button','Rev '+v.revision+' · '+v.date,'secondary');b.type='button';b.onclick=()=>{if(!busy&&(!dirty||confirm('Leave these unfinished changes?'))) {captureDraft();edit(v);}};$('#history').append(b);}
 editingCustomer=false;layoutFor(d,preserveView);
 for(const el of form.querySelectorAll('input,textarea,select'))el.disabled=historical||Boolean(el.closest('[hidden]'));for(const el of ['addItem','apply','photoInput','save'])$('#'+el).disabled=historical;for(const b of $$('.item button,.photo button'))b.disabled=historical;
 renderCustomerDetails();dirty=false;note('');renderVisitState();if(visitState.state==='scheduled')$('#visitNotice').textContent='Booked in Google Calendar. Change the date or time only if you need to reschedule.';else if(visitState.state==='cancelled')$('#visitNotice').textContent='This visit was removed from Google Calendar. Choose a date and time to reschedule it.';if(workState.state==='cancelled')$('#workNotice').textContent='This appointment was removed from Google Calendar. Choose a date and time to reschedule it.';update();window.scrollTo(0,preserveView?scroll:0);}
function collect(){const d={kind:current.kind,id:current.id,revision:current.revision};for(const k of ['name','address','phone','email','date','visitDate','visitTime','visitDuration','completed','schedule','time','workDuration','permission','utility','notes','status','related','paymentDate','project','species','treeId','dbh','height','canopy','health','recommendations','conclusion'])d[k]=val(k);d.streetAddress=val('address').trim();d.city=val('city').trim();d.zip=val('zip').trim();d.address=fullServiceAddress(d);if(d.kind==='estimate')d.date=current.id&&current.date?current.date:estimateToday();d.actual=cents(val('actual'));if(d.kind==='estimate')d.haulBrush=field('haulBrush').checked;if(d.kind==='report')d.photos=photos;else{d.items=$$('.item').map(x=>({description:x.querySelector('.desc').value,cents:cents(x.querySelector('.price').value)}));if(d.kind==='estimate'&&d.status==='Draft')d.items=d.items.filter(i=>i.description.trim()||i.cents!==null);d.paid=cents(val('paid'))||0;}return d;}
function renderPhotos(){const root=$('#photos');root.replaceChildren();photos.forEach((p,i)=>{const box=make('div','','photo'),img=make('img');img.src=p.data;img.alt='Site photo '+(i+1);const l=make('label','Caption'),input=make('input');input.value=p.caption||'';input.oninput=()=>{p.caption=input.value;dirty=true;update();};l.append(input);const b=make('button','Remove photo','secondary');b.type='button';b.onclick=()=>{photos.splice(i,1);dirty=true;renderPhotos();update();};box.append(img,l,b);root.append(box);});}
async function compress(file){const image=new Image(),url=URL.createObjectURL(file);try{image.src=url;await image.decode();const scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));let c=document.createElement('canvas');c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));let ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);let data;for(let quality=.8;quality>=.2;quality-=.1){data=c.toDataURL('image/jpeg',quality);if(data.length<=240000)break;}if(!data||data.length>240000)throw Error('Photo too complex; select a smaller one.');return {data,width:c.width,height:c.height,caption:''};}finally{URL.revokeObjectURL(url);}}
$('#photoInput').onchange=async e=>{try{for(const f of [...e.target.files].slice(0,4-photos.length)){photos.push(await compress(f));dirty=true;renderPhotos();update();}note('');}catch(e){note(e.message);}e.target.value='';};
form.addEventListener('input',()=>{if(!historical){dirty=true;update();}});
form.addEventListener('change',()=>{if(!historical&&!busy){dirty=true;update();}});
$('#addItem').onclick=()=>{addItem();dirty=true;update();};
$('#apply').onclick=()=>{const pct=Number($('#adjust').value);if(!$('#adjust').value||!Number.isFinite(pct)||pct<-100||pct>1000){note('Enter an adjustment between -100% and 1000%.');return;}for(const p of $$('.price'))if(p.value!=='')p.value=(Math.round(cents(p.value)*(1+pct/100))/100).toFixed(2);dirty=true;update();};
async function saveDocument(){const payload=collect();const controls=[...form.querySelectorAll('input,textarea,select,button')],previous=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);try{const data=await api('/api/documents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});removeDraft(draftKey);draftKey=null;dirty=false;let d;try{d=await api('/api/documents/'+data.document.id);}catch{d={versions:[data.document,...versions.filter(v=>v.id===data.document.id&&v.revision!==data.document.revision)],invoiceId:linkedInvoiceId};}controls.forEach((el,i)=>el.disabled=previous[i]);versions=d.versions;linkedInvoiceId=d.invoiceId||null;edit(versions[0],true);return data.unchanged===true;}catch(e){controls.forEach((el,i)=>el.disabled=previous[i]);throw e;}}
form.onsubmit=async e=>{e.preventDefault();if(historical||busy)return;busy=true;$('#save').disabled=true;update();try{const unchanged=await saveDocument();note(unchanged?'No changes to save.':current.kind==='estimate'&&!current.items?.length?'Draft saved. Add services before sharing a PDF.':'Saved successfully. PDF is ready to share.');}catch(e){note(e.message);}finally{busy=false;$('#save').disabled=historical;update();}};
async function scheduleAppointment(kind){
 if(busy||historical||!form.reportValidity())return;
 const visit=kind==='visit',status=$('#'+(visit?'visitNotice':'workNotice')),date=val(visit?'visitDate':'schedule'),time=val(visit?'visitTime':'time'),duration=val(visit?'visitDuration':'workDuration');
 if(!date||!time||!duration){status.textContent='Choose a date, start time and duration.';return;}
 if(!confirm((['scheduled','cancelled'].includes((visit?visitState:workState).state)?'Reschedule ':'Save ')+(visit?'estimate visit':'work appointment')+' on '+date+' at '+time+' Pacific Time for '+duration+' minutes?'))return;
 busy=true;$('#save').disabled=true;update();status.textContent='Saving appointment…';
 try{
  if(dirty||!current.id)await saveDocument();
  const controls=[...form.querySelectorAll('input,textarea,select,button')],previous=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
  try{const confirmation=await api('/api/documents/'+current.id+'/calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:current.revision,kind})});if(visit){visitEpoch++;visitState={state:'scheduled',start:confirmation.start,end:confirmation.end};visitRescheduled=confirmation.rescheduled===true;renderVisitState();}else{workEpoch++;workState={state:'scheduled',start:confirmation.start,end:confirmation.end};workRescheduled=confirmation.rescheduled===true;}}finally{controls.forEach((el,i)=>el.disabled=previous[i]);}
  status.textContent=visit?'Booked in Google Calendar. Change the date or time only if you need to reschedule.':'Saved to Google Calendar. To reschedule, change the date or time and use this button again.';note('Appointment saved to Google Calendar.');
 }catch(e){status.textContent=e.message+' No calendar confirmation received.';note(e.message);}
 finally{busy=false;$('#save').disabled=historical;update();status.scrollIntoView({block:'nearest'});}
}
$('#scheduleVisit').onclick=()=>scheduleAppointment('visit');
$('#scheduleWork').onclick=()=>scheduleAppointment('work');
function pdfURL(download=false){if(!current?.id||dirty)throw Error('Save the document first.');if(current.kind==='estimate'&&!current.items?.length)throw Error('Add services before sharing a PDF.');return '/api/documents/'+encodeURIComponent(current.id)+'/revisions/'+encodeURIComponent(current.revision)+'/pdf'+(download?'?download=1':'');}
function openPDF(download=false){try{const url=pdfURL(download),link=make('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';document.body.append(link);link.click();link.remove();note(download?'Download requested. If it fails, use Open PDF and save from the PDF viewer.':'PDF opened in a new tab. Use the viewer to save or share it.');}catch(e){note(e.message);}}
preview.onclick=()=>openPDF();
function file(){if(!current?.id||dirty)throw Error('Save the document first.');if(current.kind==='estimate'&&!current.items?.length)throw Error('Add services before sharing a PDF.');return new File([makePDF(current)],current.number+'-rev'+current.revision+'.pdf',{type:'application/pdf'});}
$('#download').onclick=()=>openPDF(true);
function customerMessage(doc,mode='text'){
 const label={estimate:'estimate',invoice:'invoice',report:'arborist report'}[doc.kind];
 const greeting='Hi '+doc.name+',';
 const address=String(doc.address||'').replace(/\s+/g,' ').trim();
 const subject='Excel Tree Service | '+nameOf[doc.kind]+' – '+doc.number;
 const intro='Attached is your '+label+(address?' for the property at '+address:'')+'.';
 const closing=doc.kind==='estimate'?'Please let us know if you have any questions or would like to schedule the work.':'Please let us know if you have any questions.';
 const body=[greeting,intro,closing,'Thank you,\nExcel Tree Service'].join(mode==='email'?'\n\n':' ');
 return {subject,body};
}
async function sendCustomer(mode){
 messageMode=mode;showCopyOptions=true;update();
 try{
  const f=file(),m=customerMessage(current,mode),app=mode==='email'?'Mail':'Messages';
  const recipient=mode==='email'?current.email:current.phone;
  if(!navigator.canShare?.({files:[f]})){note('File sharing is unavailable here. Use Copy message and Download PDF to attach it in '+app+'.');return;}
  const data={files:[f],text:m.body};
  if(mode==='email')data.title=m.subject;
  if(!navigator.canShare(data)){note('Choose '+app+'. If the message is missing, use Copy message and paste it.');await navigator.share({files:[f]});}
  else{note('Choose '+app+(recipient?' and verify '+recipient:'')+'.');await navigator.share(data);}
  note('Check your '+app+' draft before sending. If the message is missing, use Copy message and paste it.');
 }catch(e){if(e.name!=='AbortError')note('Sharing is not available in this browser. Use Copy message and Download PDF, then attach the file in Mail or Messages.');}
}
textCustomer.onclick=()=>sendCustomer('text');
emailCustomer.onclick=()=>sendCustomer('email');
copyMessage.onclick=async()=>{if(dirty||!current?.id)return;const m=customerMessage(current,messageMode);try{await navigator.clipboard.writeText(m.body);note('Message copied. Paste it into your text or email draft.');}catch{window.prompt('Copy this message for your customer:',m.body);}};

copySubject.onclick=async()=>{if(dirty||!current?.id)return;const subject=customerMessage(current,'email').subject;try{await navigator.clipboard.writeText(subject);note('Email subject copied. Tap Email customer, choose Mail, and paste into Subject.');}catch{window.prompt('Copy this email subject:',subject);}};
function copy(asInvoice=false){if(busy)return;if(asInvoice&&linkedInvoiceId){void open(linkedInvoiceId);return;}if(dirty){note('Save changes first.');return;}if(asInvoice&&(!current.id||historical||!current.items?.length)){note('Open the latest saved estimate with services and prices first.');return;}const d=structuredClone(current);delete d.id;delete d.number;delete d.revision;delete d.createdAt;d.date=today();d.status='Draft';if(asInvoice){d.kind='invoice';d.related=current.number;d.paid=0;d.paymentDate='';d.actual=null;}else{d.completed='';d.actual=null;d.paid=0;d.paymentDate='';d.schedule='';d.time='';d.visitDate='';d.visitTime='';}versions=[];edit(d);if(['estimate','invoice'].includes(d.kind)){dirty=true;update();}if(asInvoice)note('Invoice prepared from '+d.related+'. Review the details, then save as a separate invoice.');}
$('#export').onclick=()=>{const blob=new Blob([JSON.stringify(versions,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download=current.number+'-private-history.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);note('Private record history downloaded. Keep it secure.');};
markSent.onclick=()=>{if(busy||dirty||historical||current?.status!=='Draft')return;if(!confirm('Confirm that you already sent this '+current.kind+' to the customer?'))return;set('status',current.kind==='invoice'?'Unpaid':'Pending');dirty=true;form.requestSubmit();};
$('#duplicate').onclick=()=>copy();$('#convert').onclick=()=>copy(true);
$('#back').onclick=()=>{
 if(busy)return;
 if(dirty){
  const recovered=captureDraft();
  if(['estimate','invoice'].includes(current.kind)){
   if(!recovered){if(!confirm('Autosave is unavailable. Leave without saving?'))return;}
  }else if(!confirm('Discard unsaved changes?'))return;
 }
 visitEpoch++;workEpoch++;$('#editor').hidden=true;showPage(activePage);
};
for(const b of $$('[data-new]'))b.onclick=()=>{versions=[];edit({kind:b.dataset.new,date:today(),status:'Draft'});};
for(const b of $$('[data-kind]'))b.onclick=()=>{filter=b.dataset.kind;for(const x of $$('[data-kind]'))x.classList.toggle('active',x===b);renderRecords();};

let activePage='today',agendaDay=estimateToday(),agendaEpoch=0,openingAgenda=false;
const dateShift=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const dayLabel=day=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'long',month:'long',day:'numeric'}).format(new Date(day+'T12:00:00Z'));
const agendaTime=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',hour:'numeric',minute:'2-digit'}).format(new Date(t));
const eventDay=e=>e.allDay?e.start:estimateToday(new Date(e.start));
function actionButton(text,fn,cls='secondary'){const b=make('button',text,cls);b.type='button';b.onclick=fn;return b;}
async function agendaOpen(id,action='open'){if(openingAgenda)return;openingAgenda=true;try{await open(id,action);}finally{openingAgenda=false;}}
function agendaLink(text,href,target=false){const a=make('a',text);a.href=href;if(target){a.target='_blank';a.rel='noopener noreferrer';}return a;}
function showPage(page){
 if(!$('#editor').hidden)return;
 activePage=page;agendaEpoch++;$('#officeNav').hidden=false;
 for(const b of $$('[data-page]')){if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
 $('#dashboard').hidden=page==='office';$('#home').hidden=page!=='office';
 $('#back').textContent=page==='office'?'← All records':page==='calendar'?'← Calendar':'← Today';
 if(page==='office'){renderDrafts();list();}
 else{if(page==='today')agendaDay=estimateToday();void loadAgenda();}
 window.scrollTo(0,0);
}
function renderAgenda(events,first,days,officeRecords){
 const root=$('#agendaEvents');root.replaceChildren();
 const byId=new Map(officeRecords.map(r=>[r.id,r]));
 if(!events.length){root.append(make('p',days===1?'No appointments scheduled for today.':'No appointments in this date range.','agenda-empty'));return;}
 let previous='';
 for(const e of events){
  const day=eventDay(e)<first?first:eventDay(e);
  if(days>1&&day!==previous){root.append(make('p',dayLabel(day),'agenda-day'));previous=day;}
  const card=make('article','','agenda-card'),kind=e.kind==='visit'?'Estimate visit':e.kind==='work'?'Tree work':'Calendar event';
  const time=e.allDay?'All day':(eventDay(e)<first?'In progress from earlier':agendaTime(e.start));
  card.append(make('span',kind,'agenda-kind'),make('p',time,'agenda-time'),make('strong',e.contact?.name||e.title));
  const address=e.location||e.contact?.address;if(address)card.append(make('p',address));
  const actions=make('div','','agenda-buttons');
  if(address)actions.append(agendaLink('Directions','https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address),true));
  const raw=String(e.contact?.phone||'').trim(),digits=raw.replace(/\D/g,'');
  if(/^[+\d().\s-]+$/.test(raw)&&digits.length>=7&&digits.length<=15){const phone=(raw.startsWith('+')?'+':'')+digits;actions.append(agendaLink('Call','tel:'+phone),agendaLink('Text','sms:'+phone));}
  if(e.docId){
   actions.append(actionButton('Open estimate',()=>agendaOpen(e.docId)));
   const r=byId.get(e.docId);
   // Actual calendar appointment takes priority over cached booking state.
   if(r){const actual={...r,[e.kind+'_state']:'scheduled'},next=nextAction(actual);
    if(next&&next.action!=='open')actions.append(actionButton(next.label,()=>agendaOpen(next.id||r.id,next.action==='invoice'?'open':next.action),''));
   }
  }
  if(actions.childNodes.length)card.append(actions);root.append(card);
 }
}
function renderAttention(rows){
 const root=$('#agendaAttention');root.replaceChildren();
 const recovered=readDrafts();
 if(recovered.length){const card=make('article','','agenda-card');card.append(make('strong',recovered.length+' unfinished '+(recovered.length===1?'draft':'drafts')+' on this device'),make('p','Continue your unsaved work from Office.'),actionButton('Open Office',()=>showPage('office')));root.append(card);}
 const relevant=rows.filter(r=>{
  if(r.kind==='invoice')return r.status!=='Paid';
  if(r.kind!=='estimate'||r.status==='Declined'||r.invoice_id)return false;
  if(r.work_state==='scheduled')return r.status==='Completed'||(r.work_start&&Date.parse(r.work_start)<Date.now());
  if(r.status==='Draft'&&r.visit_state==='scheduled'&&r.visit_start&&Date.parse(r.visit_start)>Date.now())return false;
  return true;
 });
 if(!relevant.length&&!recovered.length){root.append(make('p','Nothing needs attention right now.','agenda-empty'));return;}
 for(const r of relevant.slice(0,8)){
  const next=nextAction(r);if(!next)continue;
  const card=make('article','','agenda-card'),actions=make('div','','agenda-buttons');
  card.append(make('span',next.stage,'agenda-kind'),make('strong',r.name),make('p',r.address));
  actions.append(actionButton('Open record',()=>agendaOpen(r.id)));
  if(next.action!=='open')actions.append(actionButton(next.label,()=>agendaOpen(next.id||r.id,next.action==='invoice'?'open':next.action),''));
  card.append(actions);root.append(card);
 }
 if(relevant.length>8)root.append(actionButton('See all records in Office',()=>showPage('office')));
}
async function loadAgenda(){
 const epoch=++agendaEpoch,first=agendaDay,days=activePage==='today'?1:7;
 $('#agendaTitle').textContent=days===1?'Today':'Calendar';
 $('#agendaDate').textContent=days===1?dayLabel(first):dayLabel(first)+' – '+dayLabel(dateShift(first,6));
 $('#appointmentsTitle').textContent=days===1?"Today's agenda":'Upcoming appointments';
 $('#agendaControls').hidden=days===1;$('#attention').hidden=days!==1;$('#agendaError').textContent='';
 $('#agendaEvents').replaceChildren(make('p','Loading Google Calendar…'));
 if(days===1)$('#agendaAttention').replaceChildren(make('p','Loading office records…'));
 const recordsPromise=api('/api/documents').then(d=>d.documents);
 const eventsPromise=api('/api/agenda?date='+encodeURIComponent(first)+'&days='+days);
 // Independent errors: a calendar problem must not hide the Office records.
 const [events,office]=await Promise.allSettled([eventsPromise,recordsPromise]);
 if(epoch!==agendaEpoch||$('#dashboard').hidden)return;
 if(events.status==='fulfilled')renderAgenda(events.value.events,first,days,office.status==='fulfilled'?office.value:[]);
 else $('#agendaEvents').replaceChildren(make('p',events.reason.message,'agenda-error'));
 if(days===1){if(office.status==='fulfilled')renderAttention(office.value);else $('#agendaAttention').replaceChildren(make('p',office.reason.message,'agenda-error'));}
}
for(const b of $$('[data-page]'))b.onclick=()=>{if(b.dataset.page==='calendar')agendaDay=estimateToday();showPage(b.dataset.page);};
$('#refreshAgenda').onclick=()=>{if(activePage==='today')agendaDay=estimateToday();void loadAgenda();};
$('#previousWeek').onclick=()=>{agendaDay=dateShift(agendaDay,-7);void loadAgenda();};
$('#nextWeek').onclick=()=>{agendaDay=dateShift(agendaDay,7);void loadAgenda();};
$('#currentWeek').onclick=()=>{agendaDay=estimateToday();void loadAgenda();};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!$('#dashboard').hidden){if(activePage==='today')agendaDay=estimateToday();void loadAgenda();}});
let timer;$('#search').oninput=()=>{clearTimeout(timer);timer=setTimeout(list,250);};showPage('today');

