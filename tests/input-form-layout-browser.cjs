const assert=require('node:assert/strict'),path=require('node:path');
const {publishDefinition}=require('./ui-helpers.cjs');

function fixture(){
 const D=DocBench,w=D.createWorkspace('精算書'),f=D.field;
 const rows=f('lines','支出明細','Table',{fields:[f('place','支払先','String',{required:true}),f('amount','金額','Integer')],initialRows:2});
 w.definition.fields=[f('requester','氏名'),f('bank','銀行名'),f('account','口座番号'),f('other','氏名'),rows,
  f('urgent','緊急申請','Boolean'),f('reason','緊急理由','String',{visibleWhen:{field:'urgent',equals:true}})];
 for(let i=0;i<45;i++)w.definition.fields.push(f('extra'+i,'補足項目 '+i));
 w.data.values=Object.fromEntries(w.definition.fields.map(f=>[f.key,D.defaultValue(f,w.actor)]));
 w.data.values.lines[0].place='購入先A';
 DocBenchApp.setWorkspace(w);
 return Object.fromEntries(w.definition.fields.map(f=>[f.key,f.id]));
}

module.exports=async function({page,root,url}){
 for(const portable of [false,true]){
  const ctx=await page.context().browser().newContext({viewport:{width:1360,height:860}}),p=await ctx.newPage(),errors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.goto((portable?'file://'+path.join(root,'portable/docbench.html'):url+'/')+'#editor');await p.waitForFunction(()=>window.DocBenchApp);
   const ids=await p.evaluate(fixture);
   const org=key=>p.locator('[data-org="'+key+'"]'),tab=name=>p.getByRole('tab',{name,exact:true});
   const search=p.getByRole('searchbox',{name:'入力欄を検索'}),results=p.locator('.form-search-list');
   const open=p.locator('#form-layout-open');
   async function edit(action,name,value){
    const details=org('edit').locator('..');
    if(!await details.evaluate(d=>d.open))await details.locator('summary').click();
    if(value)await p.getByRole('textbox',{name:name+'名',exact:true}).fill(value);
    await p.getByRole('button',{name:action==='改名'?name+'名を変更':name+'を'+action,exact:true}).click();
   }
   async function move(keys){
    for(const k of keys)await org('fields').locator('input[value="'+ids[k]+'"]').check();
    await org('move').click();
   }
   await open.click();await edit('改名','タブ','申請内容');await edit('追加','グループ','申請者');
   await org('fields').getByRole('checkbox',{name:/氏名（requester）/}).check();assert.equal(await org('fields').getByRole('checkbox',{name:/氏名（other）/}).isChecked(),false);await org('move').click();
   await edit('追加','グループ','振込先');await move(['bank','account']);
   await edit('追加','タブ','明細');await move(['lines','other']);
   await edit('追加','タブ','緊急時');await move(['reason']);
   await org('filter').fill('補足項目');await org('all').check();await org('tab').selectOption('明細');await org('move').click();
   assert.equal(await org('fields').locator('small').first().innerText(),'明細');await org('apply').click();
   assert.equal(await p.evaluate(()=>DocBenchApp.getPublishedWorkspace().definition.formLayout),undefined);
   await open.click();await edit('改名','タブ','取消用');await org('cancel').click();
   await publishDefinition(p);
   const template=await p.evaluate(()=>DocBench.envelope(DocBenchApp.getPublishedWorkspace(),'FormTemplate'));
   assert.deepEqual(template.definition.formLayout.tabs.map(t=>t.name),['申請内容','明細','緊急時']);
   assert.equal(template.definition.fields.find(f=>f.key==='account').group,'振込先');
   assert.equal(template.definition.fields.find(f=>f.key==='extra44').section,'明細');
   await p.locator('[data-view=form]').click();
   assert.equal(await tab('申請内容').getAttribute('aria-selected'),'true');assert.equal(await tab('緊急時').count(),0);
   assert(!await p.locator('[data-input="lines.0.place"]').isVisible());
   await p.locator('[data-input=requester]').fill('山田');await tab('明細').click();await tab('申請内容').click();assert.equal(await p.locator('[data-input=requester]').inputValue(),'山田');
   await search.fill('氏名');assert.deepEqual(await results.locator('button').allTextContents(),['申請内容 › 申請者 › 氏名','明細 › 氏名']);
   await results.getByText('明細 › 氏名',{exact:true}).click();assert.equal(await p.evaluate(()=>document.activeElement.dataset.input),'other');
   await search.fill('振込先 口座');await search.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.dataset.input),'account');await p.keyboard.type('12345');
   await p.locator('#validate').click();await p.locator('#input-issues').getByRole('button',{name:/明細 › 支出明細 › 2行目 › 支払先/}).click();
   assert.equal(await tab('明細').getAttribute('aria-selected'),'true');assert.equal(await p.evaluate(()=>document.activeElement.dataset.input),'lines.1.place');await p.keyboard.type('B');
   await tab('申請内容').click();await p.locator('[data-input=urgent]').check();await tab('緊急時').click();assert(await p.locator('[data-input=reason]').isVisible());
   await tab('明細').click();await p.locator('[data-row=add][data-path=lines]').click();assert.equal(await tab('明細').getAttribute('aria-selected'),'true');
   await tab('申請内容').click();await p.locator('[data-input=urgent]').uncheck();await search.fill('緊急理由');assert.equal(await results.locator('button').count(),0);await search.press('Escape');
   await p.evaluate(()=>DocBenchApp.save());await p.reload();await p.waitForFunction(()=>window.DocBenchApp);
   await p.locator('[data-view=form]').click();
   assert.equal(await p.locator('[data-input=account]').inputValue(),'12345');assert.equal(await p.locator('[data-input="lines.1.place"]').inputValue(),'B');
   await p.setViewportSize({width:375,height:812});
   await tab('申請内容').focus();await p.keyboard.press('ArrowRight');assert.equal(await tab('明細').getAttribute('aria-selected'),'true');
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.setViewportSize({width:1360,height:860});
   await p.locator('[data-view=definition]').click();await open.click();await org('mode').selectOption('sections');await org('apply').click();await publishDefinition(p);await p.locator('[data-view=form]').click();
   assert.equal(await p.locator('.form-tabs:visible').count(),0);assert(await p.locator('[data-input=bank]').isVisible());assert(await p.locator('[data-input="lines.0.amount"]').isVisible());await p.locator('#files-open').click();await p.locator('#file-load').setInputFiles({name:'精算.template.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template))});
   await p.locator('#case-name').fill('新しい精算');await p.locator('#case-start').click();await p.locator('#modal').waitFor({state:'hidden'});
   await tab('明細').click();assert(await p.locator('[data-input="lines.0.place"]').isVisible());assert.equal(await p.locator('[data-input=account]').inputValue(),'');
   await search.fill('振込先 口座');await search.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.dataset.input),'account');assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 }
};
