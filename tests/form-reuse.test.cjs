const assert=require('node:assert/strict'),test=require('node:test');
const D=require('../scripts/load-core.cjs');
const number=(key,label)=>D.field(key,label,'Integer');

function expenseFixture(){
 const w=D.createWorkspace('精算様式','様式の作成者'),def=w.definition;
 const object=(name,fields)=>D.createType(def,name,D.field('value',name,'Object',{fields}));
 const goods=object('物品',[number('quantity','数量'),number('price','単価'),number('subtotal','小計')]);
 const travel=object('旅費',[number('fare','運賃')]);
 const union=D.createType(def,'明細の種類',D.field('value','明細の種類','Union',{fields:[]}));
 for(const t of [goods,travel])D.addArrayVariant(def,union.schema,t.id,union.id);
 const details=D.field('details','明細','Array',{itemType:'Object',fields:[]});
 D.setArrayItemType(def,details,'@'+union.id);
 const amounts=['goods','travel','total','count'].map((key,i)=>number(key,['物品合計','旅費合計','総額','物品件数'][i]));
 def.fields=[details,...amounts];const [g,t]=D.collectionVariantField(details).fields,[q,p,sub]=g.fields;
 const [goodsSum,travelSum,total,count]=amounts;
 def.calculations={
  [total.id]:{op:'add',inputs:[goodsSum.id,travelSum.id]},
  [goodsSum.id]:{op:'sum',collection:details.id,variant:g.id,source:sub.id},
  [travelSum.id]:{op:'sum',collection:details.id,variant:t.id,source:t.fields[0].id},
  [count.id]:{op:'count',collection:details.id,variant:g.id},
  [sub.id]:{op:'multiply',inputs:[q.id,p.id]}
 };
 const row=(branch,values)=>{const r=D.newRow(details,'入力者',undefined,branch.key);Object.assign(r.value[branch.key],values);return r;};
 w.data.values={details:[row(g,{quantity:2,price:300,subtotal:888}),row(t,{fare:1200})],total:999};
 return {w,g,t,sub,row,total,goodsSum,travelSum};
}

test('quantity, variant counts and totals share one projection, including zero, blank, and row deletion',()=>{
 const {w,g,t,row,sub}=expenseFixture(),def=w.definition,raw=w.data.values;
 assert.deepEqual(D.validateDefinition(def,w.render).errors,[]);
 const result=()=>D.inputState(def,raw).values();
 assert.equal(result().total,1800);assert.equal(result().count,1);assert.equal(result().details[0].value[g.key].subtotal,600);
 assert.equal(raw.details[0].value[g.key].subtotal,888);assert.equal(raw.total,999);
 raw.details[0].value[g.key].quantity=3;assert.equal(D.envelope(w,'DocumentData').values.total,2100);
 raw.details.push(row(t,{fare:0}));assert.equal(result().travel,1200);
 raw.details[0].value[g.key].quantity='';assert.equal(result().total,'');assert.equal(result().count,1);
 raw.details.splice(0,1);assert.equal(result().goods,0);assert.equal(result().total,1200);assert.equal(result().count,0);
 sub.key='lineTotal';raw.details.push(row(g,{quantity:2,price:150}));assert.equal(result().goods,300);
 assert.equal(result().details[2].value[g.key].lineTotal,300);
});

test('missing sources and circular formulas cannot be published or loaded as a template',()=>{
 const {w,total,goodsSum,travelSum}=expenseFixture(),def=w.definition;
 def.calculations[goodsSum.id]={op:'add',inputs:[total.id,travelSum.id]};
 assert(D.calculationErrors(def).some(e=>e.message.includes('循環')));
 assert.throws(()=>D.envelope(w,'FormTemplate'),/循環/);
 def.calculations[goodsSum.id].inputs=['invalid',travelSum.id];assert(D.calculationErrors(def).length);
});

test('one distributed template starts two independent cases without current or historical input',()=>{
 const {w}=expenseFixture();w.render.documents.push(D.createOutputDocument('別紙','xlsx'));
 const file=D.field('attachment','領収書','File');w.definition.fields.push(file);
 w.data.values.attachment={name:'old-secret.png',content:'data:image/png;base64,c2VjcmV0'};
 D.snapshot(w,'private-comment');w.data.values.attachment={name:'new-secret.pdf',content:'data:application/pdf;base64,YQ=='};
 w.definition.history={nodes:[{comment:'private-draft'}]};w.render.history=w.definition.history;
 const template=D.assertImport(JSON.parse(JSON.stringify(D.envelope(w,'FormTemplate')))),json=JSON.stringify(template);
 for(const marker of ['old-secret','new-secret','private-comment','private-draft','base64,','"history"','"data"'])assert(!json.includes(marker),marker);
 const first=D.startCase(template,'11月精算','入力者'),second=D.startCase(template,'12月精算','入力者');
 assert.deepEqual(first.definition,second.definition);assert.equal(second.render.documents.length,2);
 assert.notEqual(first.id,second.id);assert.notEqual(first.data.id,second.data.id);assert.notEqual(first.history[0].id,second.history[0].id);
 first.data.values.details.push({});assert.deepEqual(second.data.values.details,[]);assert.equal(second.data.values.attachment,null);
 assert.equal(D.inputState(second.definition,second.data.values).values().total,0);
});
