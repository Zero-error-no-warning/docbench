'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const zlib = require('node:zlib');

async function download(page, selector) {
 const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
 return fs.readFile(await file.path());
}
async function start(page, url) {
 await page.goto(url);
 await page.waitForFunction(() => window.DocBenchApp);
}
module.exports = async function checkRecoveryAndSubmission({page: runner, url}) {
 const browser = runner.context().browser();
 const page = await browser.newPage();
 try {
  await start(page, url);
  // Seed exactly the inline Workspace stored by the previous release.
  const identity = await page.evaluate(async () => {
   const D = DocBench, w = D.sample();
   w.data.values.projectName = '復元試験の案件';
   w.data.values.attachment = {id:D.uid(),name:'原本.bin',type:'application/octet-stream',
    size:9*1024**2,content:'data:application/octet-stream;base64,'+'AQID'.repeat(3*1024**2)};
   for(let i=1;i<=6;i++) D.snapshot(w,'添付付きの記録 '+i);
   await new Promise((resolve,reject)=>{
    const request=indexedDB.open('docbench-workspace-v1',1);
    request.onsuccess=()=>{
     const db=request.result, tx=db.transaction('workspaces','readwrite');
     tx.objectStore('workspaces').put(w,'current');
     tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
    };
   });
   return {id:w.id,history:w.history.map(n=>n.id),bytes:JSON.stringify(w).length};
  });
  assert(identity.bytes > 84*1024**2);
  await page.addInitScript(()=>{
   if(!sessionStorage.getItem('simulate-read-failure'))return;
   sessionStorage.removeItem('simulate-read-failure');
   const get=IDBObjectStore.prototype.get;
   IDBObjectStore.prototype.get=function(key){
    if(this.name==='workspaces' && key==='current'){
     IDBObjectStore.prototype.get=get;
     throw Error('試験用の一時的な読込失敗');
    }
    return get.call(this,key);
   };
  });
  await page.evaluate(()=>sessionStorage.setItem('simulate-read-failure','1'));
  await page.reload();
  await page.locator('#recovery-download').waitFor();
  // Exercise the close handler as well. Neither startup nor pagehide may persist a sample.
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  const original=JSON.parse(await download(page,'#recovery-download'));
  assert.equal(original.id,identity.id);
  assert.deepEqual(original.history.map(n=>n.id),identity.history);
  const attachment=original.data.values.attachment;
  const expectedBytes=Buffer.alloc(9*1024**2,Buffer.from([1,2,3]));
  assert.deepEqual(Buffer.from(attachment.content.split(',')[1],'base64'),expectedBytes);
  for(const n of original.history.slice(1))assert.deepEqual(n.state.data.values.attachment,attachment);
  await page.locator('#recovery-retry').click();
  await page.waitForFunction(()=>window.DocBenchApp);
  assert.equal(await page.locator('[data-input="projectName"]').inputValue(),'復元試験の案件');
  async function assertRestored() {
   const recovered=await page.evaluate(()=>{
    const w=DocBenchApp.getPublishedWorkspace(),file=w.data.values.attachment;
    return {id:w.id,history:w.history.map(n=>n.id),same:w.history.slice(1).every(n=>n.state.data.values.attachment.content===file.content),
     contentMatches:file.content==='data:application/octet-stream;base64,'+'AQID'.repeat(3*1024**2)};
   });
   assert.deepEqual(recovered,{id:identity.id,history:identity.history,same:true,contentMatches:true});
  }
  await assertRestored();
  await page.evaluate(()=>DocBenchApp.save());
  await page.reload();await page.waitForFunction(()=>window.DocBenchApp);
  await assertRestored();
  // Full handoff must also round-trip through the ordinary file picker.
  await page.locator('#files-open').click();
  await page.locator('#file-kind').selectOption('Workspace');
  const [handoff]=await Promise.all([page.waitForEvent('download'),page.locator('#file-save').click()]);
  const path=await handoff.path();
  assert((await fs.stat(path)).size < 13*1024**2);
  await page.locator('#file-load').setInputFiles(path);
  await page.locator('#import-confirm').click();
  await page.locator('#modal').waitFor({state:'hidden'});
  await assertRestored();
 } finally {await page.close();}

 const submit=await browser.newPage();
 try {
  await start(submit,url);
  await submit.evaluate(()=>{
   const D=DocBench,w=D.sample();
   const file=(name,body)=>({id:D.uid(),name,type:'text/plain',size:body.length,content:'data:text/plain;base64,'+btoa(body)});
   w.data.values.projectName='前案件の氏名';
   w.data.values.attachment=file('前案件の添付.txt','previous file contents');
   w.branches.previous=D.snapshot(w,'前案件の記録').id;
   w.data.values.projectName='今回の氏名';
   w.data.values.attachment=file('今回の添付.txt','current file contents');
   // A legacy full workspace can also carry a standalone history inside its data.
   w.data.history={nodes:[{state:{values:{old:'古い埋込履歴'}}}]};
   DocBenchApp.setWorkspace(w);
  });
  await submit.locator('#files-open').click();
  assert.equal(await submit.locator('#file-kind').inputValue(),'DocumentData');
  await submit.locator('#json-show').click();
  const preview=await submit.locator('#json-display').inputValue();
  for(const gzip of [false,true]){
   await submit.locator('#gzip').setChecked(gzip);
   const bytes=await download(submit,'#file-save');
   const text=(gzip?zlib.gunzipSync(bytes):bytes).toString('utf8');
   const data=JSON.parse(text);
   assert.deepEqual(data,JSON.parse(preview));
   assert(!Object.hasOwn(data,'history'));
   for(const secret of ['前案件の氏名','前案件の添付.txt','古い埋込履歴',Buffer.from('previous file contents').toString('base64')])assert(!text.includes(secret));
   assert.equal(data.values.projectName,'今回の氏名');
   assert.equal(data.values.attachment.name,'今回の添付.txt');
   assert.equal(data.values.attachment.content,'data:text/plain;base64,'+Buffer.from('current file contents').toString('base64'));
  }
  await submit.locator('#file-kind').selectOption('Workspace');
  assert.equal(await submit.locator('#json-display').count(),0);
  await submit.locator('#gzip').uncheck();
  const handoff=JSON.parse(await download(submit,'#file-save'));
  assert(handoff.history.some(n=>n.state.data.values.projectName==='前案件の氏名'));
 } finally {await submit.close();}

 const damaged=await browser.newPage();
 try {
  await start(damaged,url);
  const {raw,replacement}=await damaged.evaluate(async ()=>{
   const replacement=DocBenchApp.getWorkspace(),raw={kind:'Workspace',formatVersion:42,marker:'元の案件'};
   replacement.data.values.projectName='手元の全体ファイル';
   await new Promise((resolve,reject)=>{
    const request=indexedDB.open('docbench-workspace-v1',1);
    request.onsuccess=()=>{const db=request.result,tx=db.transaction('workspaces','readwrite');
     tx.objectStore('workspaces').put(raw,'current');tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);};
   });
   return {raw,replacement};
  });
  await damaged.reload();
  await damaged.locator('#recovery-file').setInputFiles({name:'case.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(replacement))});
  await damaged.locator('#recovery-apply').click();
  await damaged.waitForFunction(()=>window.DocBenchApp);
  assert.equal(await damaged.locator('[data-input="projectName"]').inputValue(),'手元の全体ファイル');
  await damaged.locator('#files-open').click();
  await damaged.getByText('自動バックアップから復元',{exact:true}).click();
  assert.deepEqual(JSON.parse(await download(damaged,'#recovery-original-save')),raw);
 } finally {await damaged.close();}

 const fallback=await browser.newPage();
 try {
  await fallback.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:null}));
  await start(fallback,url);
  const raw='{"broken":';
  await fallback.evaluate(raw=>{
   const backup=DocBenchApp.getWorkspace();backup.data.values.projectName='退避済み案件';
   localStorage.setItem('docbench:backup',JSON.stringify(backup));
   localStorage.setItem('docbench:current',raw);
  },raw);
  await fallback.reload();
  assert.equal((await download(fallback,'#recovery-download')).toString(),raw);
  await fallback.locator('#recovery-backup').click();
  await fallback.locator('#recovery-apply').click();
  await fallback.waitForFunction(()=>window.DocBenchApp);
  assert.equal(await fallback.locator('[data-input="projectName"]').inputValue(),'退避済み案件');
  await fallback.locator('#files-open').click();
  await fallback.getByText('自動バックアップから復元',{exact:true}).click();
  assert.equal((await download(fallback,'#recovery-original-save')).toString(),raw);
 } finally {await fallback.close();}
};
