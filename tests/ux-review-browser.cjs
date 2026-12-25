/* Same tasks on a fresh profile in development and the offline distribution. */
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

function example(){
 const D=DocBench,w=D.createWorkspace('精算書'),f=D.field;
 w.definition.fields=[
  f('requester','申請者','String',{required:true,minLength:2,description:'氏名を入力',section:'申請'}),
  f('lines','支出明細','Table',{section:'明細',initialRows:2,fields:[
   f('place','支払先','String',{required:true}),f('amount','金額','Integer')
  ]})
 ];
 w.definition.formLayout={mode:'tabs',tabs:['申請','明細'].map(name=>({name,groups:[]}))};
 w.data.values={requester:'山',lines:D.defaultValue(w.definition.fields[1],w.actor)};
 w.data.values.lines[0].place='商店';
 DocBenchApp.setWorkspace(w);
}
module.exports=async({page:runner,url,root})=>{
 const browser=runner.context().browser();
 for(const address of [url,pathToFileURL(path.join(root,'portable/docbench.html')).href]){
  const p=await browser.newPage({viewport:{width:1280,height:720},locale:'ja-JP'});
  p.setDefaultTimeout(7500);
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  const el=s=>p.locator(s),click=s=>el(s).click(),key=s=>p.keyboard.press(s);
  const active=()=>p.evaluate(()=>document.activeElement.id||document.activeElement.dataset.input);
  const command=async text=>{
   await key('Alt+q');
   await el('#command-query').fill(text);
   await el('#command-list [role=option]').first().waitFor();
   await key('Enter');
  };
  try{
   await p.goto(address);
   await click('[data-new=sample]');
   await el('#start').waitFor({state:'hidden'});
   assert.equal(await el('#quick-save').innerText().then(x=>x.replace(/\s/g,'')),'提出用を保存');
   await key('Control+o');
   assert.equal(await active(),'file-load');
   assert.equal(await el('#file-kind').inputValue(),'DocumentData');
   assert.equal(await el('#file-save').textContent(),'提出用を保存');
   await el('#file-kind').selectOption('Workspace');
   assert.match(await el('#file-explanation').textContent(),/過去の入力値・添付/);
   assert.equal(await el('#file-save').textContent(),'全体を保存');
   assert.match(await el('#file-name').inputValue(),/_全体$/);
   await el('#file-name').fill('別の名前');
   await el('#gzip').check();
   assert.equal(await el('#file-extension').textContent(),'.json.gz');
   await el('#file-kind').selectOption('DocumentData');
   assert.equal(await el('#file-name').inputValue(),'別の名前');
   await key('Escape');

   await p.evaluate(example);
   const name=el('[data-input=requester]'),cell=el('[data-input="lines.1.place"]');
   assert.equal(await el('[data-review-note]').count(),0);
   await click('#show-proof');
   await click('#validate');
   assert.equal(await active(),'input-issues');
   assert.equal(await el('[data-review-note]').count(),2);
   assert.equal(await el('[role=tab][data-tab-name=明細]').getAttribute('data-issue-count'),'1');
   assert.equal(await name.getAttribute('aria-invalid'),'true');
   assert.equal(await name.evaluate(e=>e.labels[0].textContent),'申請者必須');
   assert.deepEqual(await name.evaluate(e=>e.getAttribute('aria-describedby').split(' ').map(id=>document.getElementById(id).textContent)),['氏名を入力','2文字以上で入力してください']);
   await key('Tab');await key('Enter');
   assert.equal(await name.evaluate(n=>n===document.activeElement),true);
   await name.fill('山田');
   await name.press('Tab');
   await el('[data-review-note=requester]').waitFor({state:'detached'});
   assert.equal(await name.getAttribute('aria-invalid'),null);
   assert.equal(await name.evaluate(e=>document.getElementById(e.getAttribute('aria-describedby')).textContent),'氏名を入力');
   await click('#next-issue');
   await el('#input-issues').getByRole('button',{name:/明細 › 支出明細 › 2行目 › 支払先/}).click();
   assert(await cell.evaluate(e=>e===document.activeElement));
   assert.equal(await cell.getAttribute('aria-invalid'),'true');
   await cell.fill('商社');
   await el('#input-issues').waitFor({state:'hidden'});
   assert(await cell.evaluate(e=>e===document.activeElement));
   assert.equal(await el('[data-review-note],[data-issue-count],[data-review-invalid]').count(),0);
   await click('#undo');
   assert.equal(await cell.getAttribute('aria-invalid'),'true');
   await click('#redo');
   assert.equal(await el('[data-review-note]').count(),0);

   await click('#mode-switch');
   assert.equal(await el('#quick-save').getAttribute('data-kind'),'Workspace');
   await click('[data-view=render]');
   await command('タブ グループ');
   await el('#form-layout-editor').waitFor();
   await key('Escape');
   await click('[data-view=render]');
   await command('入力項目を追加');
   await el('#pending-definitions').waitFor();
   assert.equal(await el('#app').getAttribute('data-screen'),'definition');
   assert.equal(await el('[data-draft-apply]').innerText(),'入力項目に反映');
   for(const width of [320,360,390,768,1024,1280]){
    await p.setViewportSize({width,height:800});
    const layout=await p.evaluate(()=>{
     const header=document.querySelector('.topbar'),search=document.querySelector('#command-open');
     const r=search.getBoundingClientRect();
     return header.scrollWidth<=innerWidth+1&&search.clientWidth>=28&&
      search.scrollWidth<=search.clientWidth+1&&search.contains(document.elementFromPoint(r.right-3,r.top+r.height/2));
    });
    assert(layout,'header at '+width);
   }
   await click('[data-draft-cancel]');
   await click('[data-view=form]');
   for(const kind of ['docx','docx','xlsx']){
    await click('#home-open');await click('[data-new='+kind+']');
    await el('#start').waitFor({state:'hidden'});
   }
   await click('#home-open');
   const search=el('#start .recent-search input');
   await search.fill('ｗｏｒｄ 文書');
   assert.deepEqual(await el('#start-recent button:visible strong').allTextContents(),['無題の文書 2','無題の文書']);
   await search.fill('存在しない書類');
   assert.equal(await el('#start-recent button:visible').count(),0);
   await search.press('Escape');
   assert(await el('#start').isVisible());
   await search.fill('文書 ２');
   await search.press('Enter');
   await el('#start').waitFor({state:'hidden'});
   assert.equal(await el('#workspace-title').innerText(),'無題の文書 2');
   await p.setViewportSize({width:390,height:844});
   await p.waitForFunction(()=>document.querySelector('#canvas-zoom')?.value==='0');
   await el('#canvas-zoom').selectOption('75');
   await p.setViewportSize({width:1366,height:768});
   await p.waitForFunction(()=>document.querySelector('#app-sidebar').getBoundingClientRect().width>0);
   assert.equal(await el('#canvas-zoom').inputValue(),'75');
   await click('#home-open');
   await search.fill('精算書');
   await search.press('Enter');
   await el('#start').waitFor({state:'hidden'});
   assert.equal(await el('#app').getAttribute('data-screen'),'form');
   assert.equal(await el('#quick-save').getAttribute('data-kind'),'Workspace');
   assert.deepEqual(errors,[]);
  }finally{await p.close();}
 }
};
