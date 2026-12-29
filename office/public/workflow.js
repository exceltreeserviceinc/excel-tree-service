const zone='America/Los_Angeles';
export function appointmentWhen(start){
 const date=new Date(start);
 if(!start||!Number.isFinite(date.getTime()))return '';
 return new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'long',month:'long',day:'numeric',year:'numeric'}).format(date)+' around '+new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'}).format(date);
}
export function appointmentMessage(doc,kind,start,rescheduled=false){
 const when=appointmentWhen(start);if(!when||!['visit','work'].includes(kind))return '';
 const name=String(doc.name||'').trim().split(/\s+/)[0],greeting=name?'Hi '+name+'!':'Hello!';
 const detail=kind==='visit'?'estimate appointment':'tree service';
 const introduction=rescheduled?'Just confirming that your '+detail+' with Excel Tree Service has been rescheduled to '+when+'.':kind==='visit'?'Just confirming your estimate appointment with Excel Tree Service for '+when+'.':'Your tree service with Excel Tree Service is confirmed for '+when+'.';
 const closing=rescheduled?'Thank you for your flexibility. Please feel free to reach out if anything changes.':kind==='visit'?'If you need to make any changes, please feel free to reach out. We appreciate the opportunity to assist you!':'Please feel free to reach out if you have any questions before your scheduled service. As always, we appreciate your trust and support!';
 // Intentionally never include the end time, work duration, visit duration, or calendar link.
 return [greeting,introduction,closing,'Thank you,\nRafael | Excel Tree Service'].join('\n\n');
}
export function confirmationLink(doc,kind,booking,rescheduled=false){
 if(booking?.state!=='scheduled')return '';
 const number=String(doc.phone||'').trim(),digits=number.replace(/\D/g,'');
 if(!/^[+\d().\s-]+$/.test(number)||digits.length<7||digits.length>15)return '';
 const recipient=(number.startsWith('+')?'+':'')+digits;
 const message=appointmentMessage(doc,kind,booking.start,rescheduled);
 return message?'sms:'+recipient+'?&body='+encodeURIComponent(message):'';
}
export function nextAction(r){
 if(r.kind==='report')return null;
 if(r.kind==='invoice'){
  if(r.status==='Paid')return {label:'View paid invoice',stage:'Paid',action:'open'};
  if(r.status==='Draft')return {label:'Send invoice',stage:'Invoice prepared',action:'share'};
  return {label:'Record payment',stage:r.status==='Partial'?'Partially paid':'Awaiting payment',action:'payment'};
 }
 if(r.status==='Declined')return {label:'View estimate',stage:'Declined',action:'open'};
 if(r.invoice_id)return {label:'Open invoice',stage:'Invoice created',action:'invoice',id:r.invoice_id};
 if((r.work_state==='scheduled'||r.status==='Completed')&&!(r.item_count>0))return {label:'Prepare estimate',stage:'Services and prices needed',action:'pricing'};
 if(r.work_state==='scheduled'||r.status==='Completed')return {label:'Prepare invoice',stage:r.status==='Completed'?'Work completed':'Work scheduled',action:'prepareInvoice'};
 if(r.work_state==='cancelled')return {label:'Reschedule work',stage:'Work appointment removed',action:'work'};
 if(r.schedule&&!r.work_state)return {label:'Check work schedule',stage:'Work date saved',action:'work'};
 if(['Pending','Accepted'].includes(r.status)){
  return {label:'Schedule work',stage:r.status==='Accepted'?'Estimate accepted':'Estimate sent / pending',action:'work'};
 }
 if(r.visit_state==='cancelled')return {label:'Reschedule estimate',stage:'Visit removed',action:'visit'};
 if(r.item_count>0)return {label:'Send estimate',stage:'Estimate prepared',action:'share'};
 if(r.visit_state==='scheduled')return {label:'Prepare estimate',stage:'Visit scheduled',action:'pricing'};
 if(r.visit_date&&!r.visit_state)return {label:'Check estimate visit',stage:'Visit date saved',action:'visit'};
 return {label:'Schedule estimate',stage:'New / draft request',action:'visit'};
}
