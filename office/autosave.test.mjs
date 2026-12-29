import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
function fixture(){
 const fields={name:{name:'name',tagName:'INPUT',type:'text',value:'Test Customer'},address:{name:'address',tagName:'TEXTAREA',value:'Example street'},city:{name:'city',tagName:'INPUT',value:'Concord'},haulBrush:{name:'haulBrush',tagName:'INPUT',type:'checkbox',checked:true}};
 const items=[{description:'Tree trimming',price:'125.55'}];
 const dom={};
 function make(){return {hidden:false,children:[],append(...args){this.children.push(...args);},after(){},setAttribute(){},replaceChildren(){this.children=[];}};}
 const $=k=>dom[k]??=make();
 const storage={};Object.defineProperties(storage,{setItem:{value(k,v){storage[k]=v;},configurable:true},getItem:{value(k){return storage[k]??null;}},removeItem:{value(k){delete storage[k];}}});
 const ctx=vm.createContext({make,$,$$:()=>items.map(x=>({querySelector:s=>({value:s==='.desc'?x.description:x.price})})),localStorage:storage,crypto:{randomUUID:()=>'draft-key'},window:{addEventListener(){}},document:{addEventListener(){}},current:{kind:'estimate',id:'record',revision:2},dirty:true,busy:false,historical:false,form:{elements:Object.values(fields)},Date,field:k=>fields[k],timeMenus:{},update(){},note(){},renderCustomerDetails(){},editingCustomer:false});
 vm.runInContext(source.slice(source.indexOf('const draftPrefix='),source.indexOf('function renderRecords()')),ctx);
 const run=expr=>vm.runInContext(expr,ctx);return {run,ctx,fields,storage,dom};
}
test('unfinished edits are saved locally with raw field values, prices and base revision',()=>{
 const {run,fields,storage,dom}=fixture();assert.equal(run('captureDraft()'),true);const drafts=run('readDrafts()');assert.equal(drafts.length,1);const d=drafts[0];assert.equal(d.fields.name,'Test Customer');assert.equal(d.fields.haulBrush,true);assert.equal(d.items[0].price,'125.55');assert.equal(d.revision,2);
 fields.name.value='Changed';run('captureDraft()');assert.equal(run('readDrafts()').length,1);assert.equal(run('readDrafts()[0].fields.name'),'Changed');assert.match(run('draftStatus.textContent'),/saved on this device/);assert.equal(Object.keys(storage).length,1);
});
test('a report, historical revision, hidden editor or busy save cannot autosave',()=>{
 const {run,ctx,storage,dom}=fixture();
 ctx.historical=true;run('captureDraft()');ctx.historical=false;ctx.current.kind='report';run('captureDraft()');ctx.current.kind='invoice';ctx.busy=true;run('captureDraft()');ctx.busy=false;dom['#editor']={hidden:true};run('captureDraft()');assert.equal(Object.keys(storage).length,0);
});
test('expired drafts are removed and storage failure is reported',()=>{
 const {run,storage}=fixture();run('captureDraft()');const key=Object.keys(storage)[0];const d=JSON.parse(storage[key]);d.savedAt=Date.now()-8*86400000;storage[key]=JSON.stringify(d);assert.equal(run('readDrafts()').length,0);assert.equal(Object.keys(storage).length,0);
 Object.defineProperty(storage,'setItem',{value(){throw Error('blocked');}});assert.equal(run('captureDraft()'),false);assert.match(run('draftStatus.textContent'),/unavailable/);
});
test('successful save clears recovery, stale recovery checks revision, and autosave has no network calls',()=>{
 const section=source.slice(source.indexOf('const draftPrefix='),source.indexOf('function renderRecords()'));
 assert.doesNotMatch(section,/\b(?:fetch|api)\(/);
 assert.match(source,/if\(recovery&&\(d\.versions\[0\]\?\.revision!==recovery\.revision/);
 assert.match(source,/await api\('\/api\/documents',\{method:'POST'[^\n]+removeDraft\(draftKey\)/);
});
