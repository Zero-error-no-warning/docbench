const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const JSZip=require('../scripts/qa/node_modules/jszip');
const {publishDefinition,reveal}=require('./ui-helpers.cjs');

async function importedForm(){
 const zip=new JSZip(),cell=s=>'<w:tc><w:p><w:r><w:t>'+s+'</w:t></w:r></w:p></w:tc>';
 zip.file('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl><w:tr>'+cell('申請者')+cell('')+'</w:tr><w:tr>'+cell('旅費合計')+cell('')+'</w:tr></w:tbl></w:body></w:document>');
 return {name:'旅費.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await zip.generateAsync({type:'nodebuffer'})};
}

async function wordFields(page){
 await page.evaluate(()=>DocBenchApp.setWorkspace(DocBench.createWorkspace('様式の作成')));
 await page.locator('[data-view=render]').click();
 const file=await importedForm();
 async function addDocument(){
  await reveal(page,'#word-import-open');await page.locator('#word-import-open').click();await page.locator('#word-import-file').setInputFiles(file);
  await page.locator('#word-import-apply').click();await page.locator('#modal').waitFor({state:'hidden'});
  await page.locator('#document-preview tr').first().locator('td').nth(1).locator('p').click();
  await page.locator('#word-tab-insert').click();
 }
 await addDocument();
 await page.locator('#canvas-insert-field-picker').click();await page.locator('#word-field-search').fill('申請者');
 await page.getByText('新しい入力項目を作る',{exact:true}).click();
 await page.locator('.new-field-insert').click();
 const fields=()=>page.evaluate(()=>DocBenchApp.getWorkspace().definition.fields);
 assert.equal((await fields()).length,1);const f=(await fields())[0];assert.equal(f.label,'申請者');assert.equal(await page.locator('#document-preview .field-token').getAttribute('title'),'入力値：申請者');
 assert.equal(await page.locator('#document-preview tr').first().locator('td').nth(1).locator('.field-token').count(),1);
 await reveal(page,'#undo');await page.locator('#undo').click();assert.equal((await fields()).length,0);assert.equal(await page.locator('#document-preview .field-token').count(),0);
 await reveal(page,'#redo');await page.locator('#redo').click();
 await addDocument();
 await page.locator('#canvas-insert-field-picker').click();await page.locator('#word-field-search').fill('申請者');
 await page.locator('[data-field-choice="'+f.key+'"]').click();assert.equal(await page.locator('#document-preview .field-token').count(),0);
 await page.locator('#canvas-insert').click();assert.equal(await page.locator('#document-preview tr').first().locator('td').nth(1).locator('.field-token').count(),1);
 assert.deepEqual((await fields()).map(f=>f.id),[f.id]);
}

function expenses(){
 const D=DocBench,w=D.createWorkspace('精算様式'),def=w.definition;
 const n=(key,label)=>D.field(key,label,'Integer');
 const type=(name,fields)=>D.createType(def,name,D.field('value',name,'Object',{fields}));
 const g=type('物品',[n('quantity','数量'),n('price','単価'),n('subtotal','小計')]),t=type('旅費',[n('fare','運賃')]);
 const union=D.createType(def,'支出の種類',D.field('value','支出の種類','Union',{fields:[]}));
 for(const branch of [g,t])D.addArrayVariant(def,union.schema,branch.id,union.id);
 const list=D.field('details','明細','Array',{fields:[],rowLabel:'明細'});D.setArrayItemType(def,list,'@'+union.id);
 const goods=n('goods','物品合計'),travel=n('travel','旅費合計'),count=n('count','物品件数'),total=n('total','総額');
 def.fields=[list,goods,travel,count,total,D.field('applicant','申請者'),D.field('receipt','領収書','File')];
 const [gb,tb]=D.collectionVariantField(list).fields,[q,p,sub]=gb.fields;
 const reports=w.render.documents=[D.createOutputDocument('表紙','docx'),D.createOutputDocument('精算表','xlsx')];
 w.render.defaultDocumentId=reports[0].id;
 for(const doc of reports)D.ensureDesign(doc).blocks=[goods,travel,count,total].map(f=>({id:D.uid(),type:'field',field:f.key}));
 w.data.values=Object.fromEntries(def.fields.map(f=>[f.key,D.defaultValue(f,w.actor)]));
 w.data.values.applicant='過去の氏名';D.snapshot(w,'履歴内のメモ');
 w.data.values.applicant='今回の氏名';w.data.values.receipt={id:D.uid(),name:'個人の領収書',type:'text/plain',size:2,content:'data:text/plain;base64,VFM='};
 DocBenchApp.setWorkspace(w);
 return {list:list.id,goods:goods.id,travel:travel.id,count:count.id,total:total.id,gb:gb.id,tb:tb.id,goodsKey:gb.key,travelKey:tb.key,q:q.id,p:p.id,sub:sub.id,fare:tb.fields[0].id,reports:reports.map(d=>d.id)};
}

async function run({page,url,root},portable){
 const startURL=portable?'file://'+path.join(root,'portable/docbench.html'):url+'/';
 const browser=page.context().browser(),designer=await browser.newContext({viewport:{width:1440,height:900}}),recipient=await browser.newContext({viewport:{width:1440,height:900}});
 const author=await designer.newPage(),user=await recipient.newPage();const errors=[];
 for(const p of [author,user]){p.setDefaultTimeout(6000);p.on('pageerror',err=>errors.push(err.message));}
 try{
  await author.goto(startURL+'#editor');await author.waitForFunction(()=>window.DocBenchApp);
  await wordFields(author);await author.locator('[data-view=definition]').click();
  const f=await author.evaluate(expenses);
  async function formula(target,op,fields){
   await author.locator('#calculations-open').click();
   await author.locator('#calc-target').selectOption(target);await author.locator('#calc-op').selectOption(op);
   for(const [key,value] of Object.entries(fields))await author.locator('#calc-'+key).selectOption(value);
   await author.locator('#calc-save').click();await author.locator('#modal').waitFor({state:'hidden'});
  }
  await formula(f.sub,'multiply',{left:f.q,right:f.p});
  await formula(f.goods,'sum',{collection:f.list,variant:f.gb,source:f.sub});
  await formula(f.travel,'sum',{collection:f.list,variant:f.tb,source:f.fare});
  await formula(f.count,'count',{collection:f.list,variant:f.gb});
  await formula(f.total,'add',{left:f.goods,right:f.travel});await publishDefinition(author);
  await author.locator('#files-open').click();const downloaded=author.waitForEvent('download');await author.locator('#template-download').click();
  const bytes=fs.readFileSync(await (await downloaded).path()),template=bytes.toString();
  for(const s of ['過去の氏名','今回の氏名','個人の領収書','履歴内のメモ','base64,'])assert(!template.includes(s));
  await user.goto(startURL);await user.waitForFunction(()=>window.DocBenchApp);
  async function create(name){
   const home=await user.locator('#start').isVisible();
   if(!home)await user.locator('#files-open').click();
   await user.locator(home?'#start-upload':'#file-load').setInputFiles({name:'精算.template.json',mimeType:'application/json',buffer:bytes});
   await user.locator('#case-name').fill(name);await user.locator('#case-start').click();await user.locator('#modal').waitFor({state:'hidden'});
  }
  await create('11月精算');
  const add=async key=>{const selector='[data-row=add][data-variant="'+key+'"]';await reveal(user,selector);await user.locator(selector).click();};
  async function fill(input,value){const el=user.locator('[data-input="'+input+'"]');await el.fill(String(value));await el.press('Tab');}
  const goodsPath='details.0.value.'+f.goodsKey+'.',travelPath='details.1.value.'+f.travelKey+'.';
  await add(f.goodsKey);await fill(goodsPath+'quantity',2);await fill(goodsPath+'price',300);await add(f.travelKey);await fill(travelPath+'fare',1200);
  const result=key=>user.locator('[data-calculated="'+key+'"]').innerText();
  assert.equal(await result('total'),'1,800');await fill(goodsPath+'quantity',3);
  assert.equal(await result(goodsPath+'subtotal'),'900');assert.equal(await result('count'),'1');assert.equal(await result('total'),'2,100');
  for(const [i,entry] of ['word/document.xml','xl/worksheets/sheet1.xml'].entries()){
   await user.locator('#output-document').selectOption(f.reports[i]);const file=user.waitForEvent('download');await user.locator('#export-document').click();
   const zip=await JSZip.loadAsync(fs.readFileSync(await (await file).path())),xml=await zip.file(entry).async('string');
   const numbers=await user.evaluate(({xml,docx})=>{
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    return [...doc.getElementsByTagNameNS('*',docx?'t':'v')].filter(el=>docx||!el.parentElement.hasAttribute('t')||el.parentElement.getAttribute('t')==='n').map(el=>el.textContent.replaceAll(',',''));
   },{xml,docx:i===0});
   assert.deepEqual(numbers.filter(x=>['900','1200','1','2100'].includes(x)),['900','1200','1','2100']);
  }
  await fill('applicant','11月の申請者');await create('12月精算');
  assert.equal(await user.locator('[data-input=applicant]').inputValue(),'');assert.equal(await result('total'),'0');
  await user.reload();await user.waitForFunction(()=>window.DocBenchApp);await user.locator('#files-open').click();await user.locator('#cases-open').click();await user.getByRole('button',{name:/11月精算/}).click();await user.locator('#modal').waitFor({state:'hidden'});
  assert.equal(await user.locator('[data-input=applicant]').inputValue(),'11月の申請者');assert.equal(await result('total'),'2,100');
  assert.deepEqual(errors,[]);
 }finally{await designer.close();await recipient.close();}
}
module.exports=async args=>{for(const portable of [false,true])await run(args,portable);};
