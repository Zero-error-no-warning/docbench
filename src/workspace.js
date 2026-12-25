/* Commands operate the live controls. The menu holds no document state of its own. */
(function (D) {
'use strict';
const $ = selector => document.querySelector(selector);
const normalize = text => text.normalize('NFKC').toLocaleLowerCase('ja').trim();
const stages = {definition:'入力項目', types:'型', rules:'条件'};
// One vocabulary for the title bar, command search, file dialog and download.
const fileKinds={
 DocumentData:{name:'提出用',label:'提出用データ',description:'今回の入力値と添付を保存します。過去の値や編集履歴は含みません。'},
 Workspace:{name:'全体',label:'編集用の全体ファイル',description:'過去の入力値・添付、編集履歴、派生を含みます。提出には「提出用データ」を選んでください。'},
 Definition:{name:'入力項目',label:'入力項目と条件',description:'入力項目、型、条件とその変更履歴を保存します。入力値は含みません。'},
 RenderDefinition:{name:'出力定義',label:'書類のレイアウト',description:'出力する書類のレイアウトと変更履歴を保存します。条件は「入力項目と条件」に含まれます。'},
 TypeLibrary:{name:'型',label:'型ライブラリ',description:'ほかの書類でも使える登録型を保存します。'}
};
function quickSaveKind(inputMode){return inputMode?'DocumentData':'Workspace';}
function addIcons(host) {
 for (const item of host.querySelectorAll('[data-icon]')) {
  if (!item.querySelector(':scope > .ui-icon')) item.insertAdjacentHTML('afterbegin',D.uiIcon(item.dataset.icon));
 }
}
// Work from the small local index. Never decode the contents of other cases to filter the list.
function showRecent(host,items,open){
 const list=host.querySelector('#start-recent,#case-list');
 const search=host.querySelector('input[type=search]'),message=host.querySelector('.recent-result');
 const formats={docx:'Word',xlsx:'Excel',pptx:'PowerPoint',html:'HTML',pdf:'PDF'};
 const rows=items.map(item=>{
  const row=document.createElement('button'),title=document.createElement('strong'),note=document.createElement('small');
  const details=document.createElement('span'),date=document.createElement('time');
  const format=formats[item.format]||'';
  title.textContent=item.name;
  const section=({definition:'入力項目',render:'書類の編集',types:'型',rules:'条件',form:item.editor?'入力・出力（編集者）':'入力・出力'})[item.screen];
  note.textContent=[format,item.isCase?'案件':'',section].filter(Boolean).join(' ・ ');
  if(item.current)date.textContent='作業中';
  else{
   date.dateTime=item.savedAt;
   date.textContent=new Date(item.savedAt).toLocaleString('ja-JP',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  }
  row.type='button';row.className='case-choice';
  row.title=item.name;
  row.innerHTML=D.uiIcon(item.isCase?'form':'layout');
  details.append(title,note);
  row.append(details,date);
  row.onclick=()=>open(item);
  const key=normalize([item.name,note.textContent,item.format,date.textContent].join(' '));
  return {row,key};
 });
 list.replaceChildren(...rows.map(x=>x.row));
 search.value='';
 search.closest('label').hidden=items.length<2;
 function filter(){
  const query=normalize(search.value),parts=query.split(/\s+/);
  let count=0;
  for(const {row,key} of rows){
   row.hidden=!parts.every(part=>key.includes(part));
   if(!row.hidden)count++;
  }
  message.textContent=!items.length?'このブラウザで開いた書類がここに表示されます。':
   !query?'':count?count+'件の書類':'一致する書類がありません。';
 }
 search.oninput=filter;
 search.onkeydown=event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.key==='Escape'&&search.value){
   event.preventDefault();event.stopPropagation();search.value='';filter();
  }else if(event.key==='ArrowDown'||event.key==='Enter'){
   event.preventDefault();
   const first=list.querySelector('button:not([hidden])');
   if(event.key==='Enter')first?.click();else first?.focus();
  }
 };
 list.onkeydown=event=>{
  if(!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  const visible=[...list.querySelectorAll('button:not([hidden])')],at=visible.indexOf(event.target);
  if(!at&&event.key==='ArrowUp'&&items.length>1)search.focus();
  else visible[at+(event.key==='ArrowDown'?1:-1)]?.focus();
 };
 filter();
}
function setupWorkspace({ready, save, open, commitInput, pending, startCase, recent}) {
 addIcons(document);
 $('#start .brand-name').prepend($('#home-open svg').cloneNode(true));
 const dialog=$('#command-dialog'), query=$('#command-query'), list=$('#command-list');
 const saveButton=$('#quick-save'), pendingButton=$('#pending-definitions');
 const user=()=>document.body.classList.contains('only-user');
 const paneSelector='.topbar,.word-document-bar,#app-sidebar,.workflow-stage-bar,.builder > .panel,.rule-workbench > .panel,.render-grid > .panel,.form-grid > .panel,.word-task-panel,.definition-draft-actions';
 const visible=node=>node&&node.getClientRects().length>0&&!node.closest('[hidden],[inert]');
 const goStage=name=>$('[data-view="'+name+'"]').click();
 let saveState=$('#save-status').textContent;
 function setSaveStatus(message=saveState){
  saveState=message;
  const status=$('#save-status');
  const summary=message==='このブラウザに保存済み'&&!pendingButton.hidden?'反映した内容のみ保存済み':message;
  if(status.textContent!==summary)status.textContent=summary;
  status.dataset.failed=String(message==='自動保存できません');
 }
 function sync() {
  const editing=!user(), drafts=editing?pending():[];
  const kind=quickSaveKind(user()),file=fileKinds[kind];
  const label=file.name+'を保存';
  saveButton.querySelector('span').textContent=file.name;
  saveButton.dataset.kind=kind;
  saveButton.title=label+'（Ctrl+S）'+(drafts.length?'　未反映の変更を確認します。':'　'+file.description);
  saveButton.setAttribute('aria-label',label+'（'+file.label+'）');
  pendingButton.hidden=!drafts.length;
  setSaveStatus();
  pendingButton.textContent='未反映 '+drafts.length;
  pendingButton.title='未反映の変更を確認（'+drafts.map(key=>stages[key]).join('、')+'）';
  for(const key in stages) {
   const tab=$('[data-view="'+key+'"]');
   tab.toggleAttribute('data-pending',drafts.includes(key));
   tab.title=tab.getAttribute('aria-label')+(drafts.includes(key)?'（未反映の変更あり）':'');
  }
 }
 function openPending(){
  const keys=pending();
  if(keys.length===1) goStage(keys[0]);
  else if(keys.length) open();
 }
 $('#case-new').onclick=startCase;
 $('#case-recent').onclick=recent;
 pendingButton.onclick=openPending;
 saveButton.onclick=save;
 function focusPane(back) {
  const panes=[...document.querySelectorAll(paneSelector)].filter(visible);
  const current=document.activeElement.closest(paneSelector);
  const next=panes[(panes.indexOf(current)+(back?-1:1)+panes.length)%panes.length];
  if(!next)return;
  const target=[...next.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,iframe,[tabindex="0"]')].find(visible);
  if(!target)next.tabIndex=-1;
  (target||next).focus();
 }
 function commands(){
  const result=[];
  function command(title,selector,icon,keys='',tags=''){
   const element=$(selector);
   if(!element||element.disabled||element.hidden||element.closest('[inert]'))return;
   result.push({title,icon,keys,tags,run:()=>element.click()});
  }
  // Resolve a destination's control after navigation. Running the existing button
  // keeps validation, draft handling, editor focus and undo behavior identical.
  function task(screen,title,selector,icon,tags=''){
   const here=$('#app').dataset.screen===screen;
   if(here){command(title,selector,icon,'',tags);return;}
   const tab=$('[data-view="'+screen+'"]');
   if(!tab||tab.disabled||user())return;
   const destination=stages[screen]||({form:'入力・出力',render:'書類'})[screen];
   result.push({title,icon,tags,keys:'',destination,run:()=>{
    goStage(screen);
    const control=$(selector);
    if($('#app').dataset.screen===screen&&control&&!control.disabled)control.click();
   }});
  }
  command('ホームへ戻る','#home-open','layout','','新規作成 最近使った書類');
  result.push({title:'ファイルを開く',icon:'folder',keys:'Ctrl O',tags:'読込 読み込み json gzip 復元',run:()=>open('open')});
  result.push({title:'名前を付けて保存',icon:'save',keys:'Ctrl Shift S',tags:'書き出す 圧縮 JSON gzip 別名 提出用 全体',run:()=>open('save')});
  command(saveButton.getAttribute('aria-label'),'#quick-save','save','Ctrl S','書き出す JSON');
  if(user()){
   command('新しい案件を作成','#case-new','new','','今の様式で入力');
   command('保存した案件を開く','#case-recent','history');
  }else{
   command('新規書類を作成','#workspace-new','new','','白紙');
   command('書類名・説明を変更','#definition-settings','edit','','名前 タイトル');
   command('履歴・派生を開く','#history-open','history','','スナップショット マージ 復元');
   task('render','Word文書を取り込む','#word-import-open','form','docx インポート Word様式 読み込み');
   task('definition','入力項目を追加','#add-field','new','項目追加 入力欄 フィールド');
   task('types','型を追加','#type-add','new','型の登録');
   task('definition','タブ・グループを設定','#form-layout-open','layout','入力フォームの配置');
   task('definition','計算項目を設定','#calculations-open','calculate','合計');
   command('この画面の変更を反映','[data-draft-apply]','check');
   task('render','出力書類を追加','#document-add','new','書類追加');
   command('書類を出力','#design-export','form','','保存 ダウンロード');
   for(const tab of document.querySelectorAll('.word-editor-tabs button:not([hidden])')){
    if(visible(tab))command(tab.textContent+'を開く','#'+tab.id,'layout','','Word');
   }
   command('項目定義 JSON を表示','#definition-json-open','code');
   command('出力定義の仕様を表示','#specification-open','book');
  }
  const search=$('.entry-panel .form-search input');
  if(search)result.push({title:'入力欄を検索',icon:'search',keys:'',tags:'タブ 項目を探す',run:()=>{
   if(!visible(search))$('#show-entry').click();
   search.focus();
   search.select();
  }});
  if(user())command('入力を検証','#validate','check','','エラー 確認');
  else task('form','入力を検証','#validate','check','エラー 確認');
  command('書類を出力','#export-document','form','','保存 ダウンロード 印刷');
  for(const tab of document.querySelectorAll('.tabs [data-view]')){
   if(user()&&!['form','help'].includes(tab.dataset.view))continue;
   command(tab.getAttribute('aria-label'),'[data-view="'+tab.dataset.view+'"]',tab.dataset.icon,'',tab.textContent);
  }
  command($('#mode-switch').title,'#mode-switch','switch');
  return result;
 }
 let matches=[], active=0;
 function select(index){
  if(!matches.length){active=0;query.removeAttribute('aria-activedescendant');return;}
  active=(index+matches.length)%matches.length;
  for(const [i,item] of [...list.children].entries())item.setAttribute('aria-selected',String(i===active));
  query.setAttribute('aria-activedescendant',list.children[active].id);
  list.children[active].scrollIntoView({block:'nearest'});
 }
 function find(){
  const parts=normalize(query.value).split(/\s+/);
  matches=commands().filter(x=>parts.every(part=>normalize(x.title+' '+x.tags+' '+x.keys).includes(part)));
  list.replaceChildren();
  for (const [i,cmd] of matches.entries()){
   const item=document.createElement('div');
   item.id='cmd-'+i;
   item.setAttribute('role','option');
   item.innerHTML=D.uiIcon(cmd.icon)+'<span>'+D.esc(cmd.title)+'</span>'+(cmd.keys?'<kbd>'+cmd.keys+'</kbd>':'')+
    (cmd.destination?'<small>'+D.esc(cmd.destination)+'で実行</small>':'');
   item.onclick=()=>run(i);
   list.append(item);
  }
  dialog.querySelector('p').textContent=matches.length?'↑ ↓ で選択　 Enter で実行　 Esc で閉じる':'一致する操作がありません';
  select(0);
 }
 function run(i){
  const cmd=matches[i];
  if(!cmd)return;
  dialog.close();
  cmd.run();
 }
 function show(){
  query.value='';
  dialog.showModal();
  query.focus();
  find();
 }
 $('#command-open').onclick=show;
 query.oninput=find;
 dialog.onkeydown=event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.key==='Escape'){event.preventDefault();dialog.close();return;}
  if(!['ArrowUp','ArrowDown','Enter'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='Enter')run(active);
  else select(active+(event.key==='ArrowDown'?1:-1));
 };
 document.addEventListener('keydown',event=>{
  if(!ready()||event.isComposing||event.keyCode===229||event.defaultPrevented||$('dialog[open]'))return;
  const key=event.key.toLowerCase(),primary=event.ctrlKey||event.metaKey;
  const target=event.composedPath()[0];
  if(!primary&&event.altKey&&key==='q'){
   event.preventDefault();show();return;
  }
  if(!primary&&!event.altKey&&event.key==='F6'){
   event.preventDefault();focusPane(event.shiftKey);return;
  }
  if(!primary||event.altKey)return;
  if(key==='s'||key==='o'){
   event.preventDefault();
   if(event.repeat)return;
   commitInput();
   if(key==='s'&&!event.shiftKey)save();
   else open(key==='o'?'open':'save');
  }else if((key==='z'||key==='y')&&!target.isContentEditable&&!target.matches('input,textarea,select')&&!target.closest('.jss_container')){
   event.preventDefault();
   $(key==='y'||event.shiftKey?'#redo':'#undo').click();
  }
 });
 return {sync,setSaveStatus};
}
Object.assign(D,{setupWorkspace,addIcons,fileKinds,quickSaveKind,showRecent});
})(DocBench);
