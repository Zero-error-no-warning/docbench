/* Start with a new profile. Use the same local files a user downloads and reopens. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function download(page, action) {
 const [download] = await Promise.all([page.waitForEvent('download'), action()]);
 return fs.readFile(await download.path());
}
module.exports = async ({page: runner, url, root}) => {
 for(const address of [url, 'file://'+path.join(root,'portable/docbench.html')]){
  const page = await runner.context().browser().newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const el = selector => page.locator(selector);
  const click = selector => el(selector).click();
  const key = chord => page.keyboard.press(chord);
  const current = () => page.evaluate(()=>DocBenchApp.getPublishedWorkspace());
  const word = el('#document-preview .tiptap');
  const openHome = () => click('#home-open');
  const save = async () => JSON.parse(await download(page,()=>key('Control+s')));
  try {
   await page.goto(address);
   await el('#start').waitFor();
   assert.equal(await el('#start-recent button').count(),0);
   await click('[data-new=docx]');
   await word.waitFor();
   await page.waitForFunction(()=>document.querySelector('#document-preview').shadowRoot.activeElement?.isContentEditable);
   await page.keyboard.insertText('会議の予定');
   await key('ArrowLeft');
   const full = await save();
   assert.equal(full.kind,'Workspace');
   assert(JSON.stringify(full.render).includes('会議の予定'));
   await click('[data-view=form]');
   assert(await el('#empty-add-field').isVisible());
   await click('[data-view=render]');
   await page.waitForFunction(()=>document.querySelector('#document-preview').shadowRoot.activeElement?.isContentEditable);
   await page.keyboard.insertText('決');
   assert((await word.innerText()).includes('会議の予決定'));
   await openHome();
   await el('#start-upload').setInputFiles({name:'meeting.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(full))});
   await el('#start-confirm').waitFor();
   assert(JSON.stringify((await current()).render).includes('会議の予決定'));
   await click('#start-confirm');
   await word.getByText('会議の予定',{exact:true}).waitFor();
   const docx = await download(page,()=>click('#design-export'));
   assert.equal(docx.toString('ascii',0,2),'PK');
   await openHome();
   await click('#start-word');
   await el('#word-import-file').setInputFiles({name:'会議.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:docx});
   await click('#word-import-apply');
   await el('#start').waitFor({state:'hidden'});
   assert.notEqual((await current()).id,full.id);
   assert((await word.innerText()).includes('会議の予定'));
   await key('Alt+q');
   await el('#command-query').fill('入力項目を設定');
   await key('Enter');
   await click('#add-field');
   await el('[data-prop=label]').fill('申請者名');
   await key('Control+s');
   await el('.pending-notice button').click();
   await click('[data-draft-apply]');
   assert.equal((await current()).definition.fields[0].label,'申請者名');
   await el('[data-prop=label]').fill('申請者');
   await click('[data-draft-apply]');
   assert.equal((await current()).definition.fields[0].label,'申請者');
   await click('[data-view=rules]');
   await page.waitForFunction(()=>document.querySelector('#rule-canvas')?.dataset.ruleReady==='true');
   await click('[data-view=form]');
   assert(await el('#pending-definitions').isHidden());
   await click('#mode-switch');
   const input=el('[data-input=field1]');
   await input.fill('春');
   await page.waitForFunction(()=>DocBenchApp.getPublishedWorkspace().data.values.field1==='春');
   assert(await input.evaluate(node=>document.activeElement===node));
   await input.fill('春の担当');
   const submission=await save();
   assert.equal(submission.kind,'DocumentData');
   assert.equal(submission.values.field1,'春の担当');
   assert(!Object.hasOwn(submission,'history'));
   await click('#show-proof');
   assert(!await input.isVisible());
   await click('#show-entry');
   assert.equal(await input.inputValue(),'春の担当');
   await openHome();
   await el('#start-recent button').nth(1).waitFor();
   await click('[data-new=xlsx]');
   await el('.jss_container').first().waitFor();
   await openHome();
   await click('[data-new=pptx]');
   await el('.konva-page canvas').first().waitFor();
   await page.setViewportSize({width:390,height:844});
   await openHome();
   await click('[data-new=docx]');
   await click('#word-tab-insert');
   await click('#word-task-close');
   const stage=await el('.output-stage').boundingBox();
   assert(stage.height>600);
   assert(await page.evaluate(()=>document.scrollingElement.scrollWidth<=innerWidth));
   assert.deepEqual(errors,[]);
  } catch(error) {
   console.error(address,await page.evaluate(()=>[document.title,document.querySelector('#app')?.dataset.screen,document.querySelector('dialog[open]')?.innerText.slice(0,160),document.querySelector('#toast')?.textContent]),errors);
   throw error;
  } finally {await page.close();}
 }
};
