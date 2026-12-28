import {logo} from './logo.js';
const cash=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format((c||0)/100);
const titles={estimate:'ESTIMATE',invoice:'INVOICE',report:'ARBORIST REPORT'};
const esc=s=>String(s??'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/…/g,'...').replace(/[^\x20-\x7E\xA0-\xFF]/g,'?').replace(/[\\()]/g,'\\$&');
function wrap(text,max=78){let out=[];for(const paragraph of String(text??'').split(/\r?\n/)){let l='';for(let part of paragraph.split(/\s+/)){while(part.length>max){if(l){out.push(l);l='';}out.push(part.slice(0,max));part=part.slice(max);}if(l.length+part.length+1>max){out.push(l);l=part;}else l+=(l?' ':'')+part;}out.push(l);}return out;}
export function makePDF(doc){
 const objs=[null,null],add=s=>{objs.push(s);return objs.length;},pages=[],green='0.141 0.294 0.216',ink='0.12 0.18 0.14';let cmds=[],y=0;
 const font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),bold=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
 const images=[];
 function image(p){const bytes=atob(p.data.split(',')[1]);const id=add('<< /Type /XObject /Subtype /Image /Width '+p.width+' /Height '+p.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n'+bytes+'\nendstream');images.push({id,name:'Im'+images.length});return images.at(-1).name;}
 const logoName=image(logo);
 function txt(x,top,s,sz=10,b=false,c=ink){cmds.push('BT /'+(b?'F2':'F1')+' '+sz+' Tf '+c+' rg 1 0 0 1 '+x+' '+(792-top)+' Tm ('+esc(s)+') Tj ET');}
 function block(x,t,w,h,color){cmds.push(color+' rg '+x+' '+(792-t-h)+' '+w+' '+h+' re f');}
 function rule(t){block(42,t,528,.6,'0.81 0.85 0.81');}
 function drawImage(name,x,t,w,h){cmds.push('q '+w+' 0 0 '+h+' '+x+' '+(792-t-h)+' cm /'+name+' Do Q');}
 function ichthys(){cmds.push('q '+green+' RG 1.35 w 1 J 352 29 m 364 42 373 42 383 29 c 393 21 l S 352 29 m 364 16 373 16 383 29 c 393 37 l S Q');}
 function finish(){rule(749);ichthys();txt(42,764,'Licensed Contractor #1096565  |  Certified Arborist WE-8505AT',8);txt(506,764,'Page '+(pages.length+1),8);const data=cmds.join('\n');pages.push(add('<< /Length '+data.length+' >>\nstream\n'+data+'\nendstream'));cmds=[];}
 function start(title=titles[doc.kind]){block(0,0,612,8,green);drawImage(logoName,42,21,186,63.5);txt(355,46,title,19,true,green);txt(355,66,doc.number+' / Rev '+doc.revision,10);txt(42,100,'1780 Belmont Road, Concord, CA 94520 | (925) 766-2265',9);txt(42,113,'exceltreeserviceinc@gmail.com | exceltreeservice.com',9);rule(122);y=143;}
 function ensure(n){if(y+n>727){finish();start();}}
 function heading(s){ensure(33);block(42,y,528,24,'0.93 0.96 0.93');txt(52,y+16,s,10,true,green);y+=33;}
 function field(label,value){if(!value)return;ensure(30);txt(42,y,label.toUpperCase(),8,true,green);y+=15;for(const l of wrap(value,54)){ensure(15);txt(42,y,l,10);y+=14;}y+=9;}
 function para(s){for(const l of wrap(s,54)){ensure(16);txt(42,y,l,10);y+=14;}y+=8;}
 start();field('Customer / prepared for',doc.name);field('Service / site address',doc.address);field('Contact',[doc.phone,doc.email].filter(Boolean).join(' | '));field('Document date',doc.date);field('Site visit / inspection date',doc.visitDate);field('Job completion date',doc.completed);
 if(doc.kind!=='report'){
  ensure(40);block(42,y,528,24,green);txt(52,y+16,'ITEM',9,true,'1 1 1');txt(85,y+16,'DESCRIPTION OF SERVICES',9,true,'1 1 1');txt(475,y+16,'AMOUNT',9,true,'1 1 1');y+=39;
  for(const [i,item] of doc.items.entries()){
   const lines=wrap(item.description,40);ensure(25);txt(43,y,String(i+1),10,true);txt(475,y,cash(item.cents),10,true);
   for(const l of lines){ensure(15);txt(85,y,l,10);y+=15;}y+=6;rule(y);y+=10;
  }
  if(doc.kind==='estimate'&&doc.haulBrush===true){ensure(89);block(42,y,528,28,'0.93 0.96 0.93');txt(52,y+18,'Haul away all brush.',10,true,green);y+=40;}
  ensure(48);block(350,y,220,32,green);txt(360,y+20,'TOTAL',11,true,'1 1 1');txt(466,y+20,cash(doc.total),12,true,'1 1 1');y+=49;
  if(doc.kind==='estimate'){
   field('Scheduled date / time',[doc.schedule,doc.time].filter(Boolean).join(' '));field('811 / permission',[doc.utility,doc.permission].filter(Boolean).join(' / '));
   heading('Estimate terms');para('Prices are valid for 90 days. Payment is due upon completion.');para('Stump grindings will be backfilled and mounded in the hole. Hauling excess grindings can double the cost of stump removal.');para('We are not responsible for damage to any underground irrigation or utility lines.');para('I have read and understood the disclaimer above.');ensure(40);txt(42,y+14,'Customer signature ____________________   Date ___________',10);y+=30;txt(42,y,'Company representative ____________________',10);
  }else{
   field('Related estimate',doc.related);field('Payment received',cash(doc.paid)+(doc.paymentDate?' on '+doc.paymentDate:''));field('Balance due',cash(doc.total-doc.paid));heading('Payment information');para('Please make checks payable to Excel Tree Service. 1780 Belmont Road, Concord, CA 94520.');para('Thank you for your business.');
  }
 }else{
  field('Project name',doc.project);heading('Tree identification');field('Species',doc.species);field('Tree ID / location',doc.treeId);field('Measurements',[doc.dbh&&'DBH: '+doc.dbh+' in',doc.height&&'Height: '+doc.height+' ft',doc.canopy&&'Canopy: '+doc.canopy+' ft'].filter(Boolean).join(' | '));heading('Tree health and observations');para(doc.health);heading('Recommendations');para(doc.recommendations);heading('Arborist conclusion');para(doc.conclusion);para('Prepared by Rafael Ceja. Questions? Call (925) 766-2265.');
  for(const [i,p] of (doc.photos||[]).entries()){finish();start('PHOTO RECORD');const n=image(p),scale=Math.min(528/p.width,490/p.height),w=p.width*scale,h=p.height*scale;drawImage(n,42+(528-w)/2,y,w,h);y+=h+20;field('Photo '+(i+1),p.caption);}
 }
 finish();
 const ids=pages.map(content=>add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 '+font+' 0 R /F2 '+bold+' 0 R >> /XObject << '+images.map(i=>'/'+i.name+' '+i.id+' 0 R').join(' ')+' >> >> /Contents '+content+' 0 R >>'));
 objs[0]='<< /Type /Catalog /Pages 2 0 R >>';objs[1]='<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] >>';
 let pdf='%PDF-1.4\n%\xE2\xE3\xCF\xD3\n',off=[0];objs.forEach((o,i)=>{off.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});let startX=pdf.length;pdf+='xref\n0 '+off.length+'\n0000000000 65535 f \n'+off.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+off.length+' /Root 1 0 R >>\nstartxref\n'+startX+'\n%%EOF';
 return Uint8Array.from(pdf,s=>s.charCodeAt(0)&255);
}
