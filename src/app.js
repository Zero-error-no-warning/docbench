/* DocBench graphical workspace. No backend, AI calls or remote dependencies. */
(function(){
'use strict';
const D=DocBench,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],e=D.esc;
let editorDocumentId=null,outputDocumentId=null,ruleCanvas=null,ruleAbort=null,ruleMount=0,selectedRuleId=null,ruleFocusTarget=null,ruleViewport=null,ruleSearch=null,typeRuleScope=null;
let surfaceEvents=null,paneLayout=null,rendering=false,renderAgain=false,typeSelected=null,typeFieldSelected=null;
let ws,view='definition',selected,undo=[],redo=[],db,saveTimer,toastTimer,userMode=location.hash.toLowerCase()!=='#editor',editorView='definition',errors=[],dragId,mergeSession,canvasSelected=null,canvasRange=null,canvasZoom=100,canvasSnap=true,canvasController=null,previewURL=null,canvasPart='whole',designPropertiesOpen=false,wordCellSelectionKey=null,wordFormatUI=null,wordRulerVisible=false;
let lastWordPosition=null;
let wordWorkspaceUI=null,chosenWordZoom=null,publishedWs=null,draftScreen=null,publishedModal=false;
const definitionDrafts=D.createDefinitionDrafts(),definitionPreviewValues=new Map(),typeRulePreviewValues=new Map(),relatedNavigation=[];
function rememberOrigin(){relatedNavigation.push({definition:ws.definition.id,view,selected,typeSelected,typeFieldSelected,selectedRuleId,typeRuleScope,document:editorDocumentId,word:canvasController?.capture?.()});}
function returnToOrigin(){const origin=relatedNavigation.pop();if(!origin||origin.definition!==ws.definition.id)return;view=editorView=origin.view;selected=origin.selected;typeSelected=origin.typeSelected;typeFieldSelected=origin.typeFieldSelected;selectedRuleId=origin.selectedRuleId;typeRuleScope=origin.typeRuleScope;editorDocumentId=origin.document;render();if(origin.word)canvasController?.restore?.(origin.word);}

function publishedWorkspace(){return publishedWs||ws;}
function usePublishedWorkspace(){if(draftScreen)definitionDrafts.capture(ws);else if(ws)publishedWs=ws;draftScreen=null;ws=definitionDrafts.enter(null,publishedWs);}
function prepareDefinitionWorkspace(){
 // Create the initial format layout before taking a draft baseline.
 if(!draftScreen)for(const doc of ws.render.documents)D.ensureDesign(doc);
 if(!publishedWs)publishedWs=ws;const next=!publishedModal&&!userMode&&['types','definition','rules'].includes(view)?(view==='rules'&&typeRuleScope?'types':view):null;if(next===draftScreen&&(next||definitionDrafts.isCurrent(ws)))return;if(draftScreen)definitionDrafts.capture(ws);else publishedWs=ws;draftScreen=next;ws=definitionDrafts.enter(next,publishedWs);}
function formValues(){if(!['definition','rules'].includes(view))return ws.data.values;const id=ws.definition.id+':'+view;if(!definitionPreviewValues.has(id))definitionPreviewValues.set(id,D.clone(ws.data.values));return definitionPreviewValues.get(id);}
function definitionDraftHistory(direction){const next=definitionDrafts.history(direction,ws);if(!next)return false;const previous=ws;ws=next;if(view==='definition')definitionPreviewValues.set(ws.definition.id+':'+view,D.rebasePreviewValues(previous.definition.fields,ws.definition.fields,formValues(),ws.actor));render();return true;}
function applyDefinitionDraft(){if(!draftScreen)return false;definitionDrafts.capture(ws);const next=definitionDrafts.result(publishedWorkspace());if(next.conflicts.length){notify('他の画面で同じ設定が更新されています。キャンセルして最新の設定を読み直してください。');return false;}const original=new Set(D.validateDefinition(publishedWs.definition,publishedWs.render).errors.map(x=>x.path+':'+x.message)),issues=D.validateDefinition(next.value.definition,next.value.render).errors.filter(x=>!original.has(x.path+':'+x.message)&&!/^render|^documents|^blocks/.test(x.path));if(issues.length){if(!D.showDefinitionIssues($('#app'),issues))notify(issues.slice(0,3).map(x=>x.message).join('／'));return false;}const key=draftScreen;usePublishedWorkspace();definitionDrafts.clear(key);mutate(()=>{ws=next.value;});if(key==='rules'||view==='rules'&&typeRuleScope)notify('この画面の定義の変更をまとめて反映しました');return true;}
function definitionDraftImpact(){const base=publishedWorkspace(),next=definitionDrafts.result(base).value,oldFields=D.allFields(base.definition),fields=D.allFields(next.definition),changed=fields.filter(x=>!D.equal(oldFields.find(y=>y.field.id===x.field.id)?.field,x.field)).length+oldFields.filter(x=>!fields.some(y=>y.field.id===x.field.id)).length;const keys=[...new Set([...Object.keys(base.data.values),...Object.keys(next.data.values)])].filter(key=>!D.equal(base.data.values[key],next.data.values[key]));const names=keys.map(key=>next.definition.fields.find(f=>f.key===key)?.label||base.definition.fields.find(f=>f.key===key)?.label||key);return (changed?'変更する項目 '+changed+'件。':'')+(names.length?'入力値の更新：'+names.slice(0,3).join('、')+(names.length>3?' ほか'+(names.length-3)+'件':'')+'。':'実際の入力値の変更なし。');}
function syncDefinitionDraftUI(){const state=definitionDrafts.status(),bar=$('#definition-draft-actions');if(!bar)return;bar.querySelector('[data-draft-status]').textContent=state.conflicts.length?'確定済みの設定と競合しています':state.dirty?'未反映の変更があります': '変更は反映済み';bar.querySelector('[data-draft-apply]').disabled=!state.dirty||!!state.conflicts.length;bar.querySelector('[data-draft-cancel]').disabled=!state.dirty;$('#undo').disabled=!(state.canUndo||undo.length);$('#redo').disabled=!(state.canRedo||redo.length);bar.querySelector('[data-draft-impact]').textContent=state.dirty?definitionDraftImpact()+(state.storageFailed?'下書きを保存できません。画面を閉じないでください。':'反映するまで入力・出力には適用されません。'): '選択・検索・試入力だけでは、確定済みの内容は変わりません。';}
function mountDefinitionDraftUI(){if(!draftScreen)return;const work=$('#app > .builder,#app > .rule-workbench');if(!work)return;const bar=document.createElement('div');bar.id='definition-draft-actions';bar.className='definition-draft-actions';bar.innerHTML='<div><strong data-draft-status role="status"></strong><small data-draft-impact></small></div><button type="button" data-draft-cancel>キャンセル</button><button type="button" class="primary" data-draft-apply>'+({types:'型定義に反映',definition:'入力項目に反映',rules:'条件に反映'})[draftScreen]+'</button>';work.append(bar);const apply=bar.querySelector('[data-draft-apply]');
 apply.onclick=applyDefinitionDraft;
 // Native change runs on blur. A disabled button would swallow the first click.
 work.addEventListener('input',event=>{
  if(!event.target.matches('input[data-prop],textarea[data-prop],#type-name')||event.target.closest('.form-preview'))return;
  if(!definitionDrafts.status().conflicts.length)apply.disabled=false;
 });
 bar.querySelector('[data-draft-cancel]').onclick=()=>{const key=draftScreen;usePublishedWorkspace();definitionDrafts.clear(key);render();notify('この画面の未反映の変更を破棄しました');};syncDefinitionDraftUI();}
const continuity=D.createInteractionContinuity($('#app'));D.uiContinuity=continuity;let modalReturn=null;
$('#modal').addEventListener('close',()=>{if(publishedModal){publishedModal=false;render();}if(document.activeElement===document.body||$('#modal').contains(document.activeElement))continuity.restoreFocus(modalReturn);modalReturn=null;});
for(const [id,name,label]of [['sidebar-toggle','menu','サイドバー'],['undo','undo','元に戻す'],['redo','redo','やり直す']]){const button=$('#'+id);button.innerHTML=D.uiIcon(name);if(id!=='sidebar-toggle')button.setAttribute('aria-label',label);}
function notify(message){$('#toast').textContent=message;$('#toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').style.display='none',4500);}
function report(err){console.error(err);notify(err.message||String(err));}
window.addEventListener('unhandledrejection',ev=>{report(ev.reason);});
function openModal(title,html){if(!$('#modal').open)modalReturn=continuity.captureFocus();$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;if(!$('#modal').open)$('#modal').showModal();}
$('#modal-close').onclick=()=>$('#modal').close();
let workspaceReady = false, unsavedChanges = false, saveGeneration = 0;
let hasDocument=false;
const workspaceUI=D.setupWorkspace({
 ready:()=>workspaceReady&&$('#start').hidden, pending:definitionDrafts.pending,
 commitInput:continuity.commitInput, save:quickSave, open:action=>openFiles(undefined,action),
 recent:openCaseList, startCase:()=>{try{openCaseStart(D.envelope(publishedWorkspace(),'FormTemplate'));}catch(error){report(error);}}
});
function readRawStore(key) {
 if (!db) return Promise.resolve(localStorage.getItem('docbench:'+key));
 return new Promise((resolve,reject)=>{
  const request=db.transaction('workspaces').objectStore('workspaces').get(key);
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
}
function requireWorkspace(value) {
 if(value?.kind!=='Workspace' || !Array.isArray(value.definition?.fields) ||
    !Array.isArray(value.render?.documents) || !value.render.documents.length ||
    !value.data?.values || typeof value.data.values!=='object' || Array.isArray(value.data.values) ||
    value.data.definitionId!==value.definition.id || value.render.definitionId!==value.definition.id) {
  throw Error('案件全体のWorkspaceを読み込めません');
 }
 return value;
}
async function readStore(key) {
 const raw=await readRawStore(key);
 if((raw===null && !db) || raw===undefined)return null;
 return requireWorkspace(D.assertImport(db?raw:JSON.parse(raw),{fromStore:true}));
}
function describeCase(workspace){
 const current=workspace.id===ws?.id;
 const screen=current&&['form','definition','render','types','rules'].includes(view)?view:workspace.caseName?'form':'render';
 const document=workspace.render.documents.find(d=>d.id===workspace.render.defaultDocumentId);
 return {
  id:workspace.id,name:workspace.caseName||workspace.definition.title,savedAt:D.now(),
  format:document?.outputFormat,isCase:!!workspace.caseName,screen,
  editor:current?!userMode:!workspace.caseName
 };
}
function writeStore(key,workspace,preserveOriginal=false) {
 const value=D.packWorkspace(workspace),caseKey='case:'+workspace.id;
 const saveCase=key===caseKey||key==='current'&&workspace.caseName;
 const titleKey='case-title:'+workspace.id;
 const summary=saveCase?describeCase(workspace):null;
 if(!db) {
  const serialized=JSON.stringify(value);
  if(preserveOriginal) {
   const original=localStorage.getItem('docbench:current');
   if(original!==null)localStorage.setItem('docbench:recovery-original',original);
  }
  if(saveCase){
   localStorage.setItem('docbench:'+caseKey,serialized);
   localStorage.setItem('docbench:'+titleKey,JSON.stringify(summary));
  }
  if(key!==caseKey)localStorage.setItem('docbench:'+key,serialized);
  return Promise.resolve();
 }
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('workspaces','readwrite'),store=tx.objectStore('workspaces');
  tx.oncomplete=resolve;
  tx.onabort=()=>reject(tx.error||Error('保存を中断しました'));
  if(saveCase){store.put(value,caseKey);store.put(summary,titleKey);}
  if(preserveOriginal) {
   const current=store.get('current');
   current.onsuccess=()=>{
    if(current.result!==undefined)store.put(current.result,'recovery-original');
    store.put(value,key);
   };
  }else if(key!==caseKey)store.put(value,key);
 });
}
async function autoSave(){
 if(!workspaceReady||!hasDocument)return;
 const version=++saveGeneration;
 try {
  await writeStore('current',publishedWorkspace());
  if(version===saveGeneration){unsavedChanges=false;workspaceUI.setSaveStatus('このブラウザに保存済み');}
 }catch(err){workspaceUI.setSaveStatus('自動保存できません');notify('自動保存できません。「ファイル」からJSONを保存してください。');}
}
function scheduleSave(){unsavedChanges=true;saveGeneration++;clearTimeout(saveTimer);workspaceUI.setSaveStatus('保存中…');saveTimer=setTimeout(autoSave,350);}
async function downloadOriginal(key){
 const raw=await readRawStore(key);
 if(raw===undefined || (!db && raw===null))throw Error('退避した原本はありません');
 const blob=new Blob([db?JSON.stringify(raw):raw],{type:'application/json'});
 D.download(blob,'docbench-recovery-original.json');
}
function mutate(fn,refresh=true,preview=true,undoBase=null){if(draftScreen){const before=D.clone(ws),trial=D.clone(formValues());fn();if(view==='definition'&&!D.equal(before.definition.fields,ws.definition.fields))definitionPreviewValues.set(ws.definition.id+':'+view,D.rebasePreviewValues(before.definition.fields,ws.definition.fields,trial,ws.actor));definitionDrafts.change(before,ws);if(refresh)render();else if(preview)updatePreview();updateHeader();syncDefinitionDraftUI();return;}undo.push(undoBase||D.clone(ws));if(undo.length>40)undo.shift();redo=[];fn();publishedWs=ws;scheduleSave();if(refresh)render();else if(preview)updatePreview();updateHeader();}
function updateHeader(){$('#workspace-title').textContent=ws.caseName||ws.definition.title;$('#workspace-title').title=ws.definition.title;$('#definition-settings').hidden=userMode;$('#workspace-new').hidden=userMode;$('#branch-badge').textContent='⑂ '+ws.currentBranch;$('#actor').value=ws.actor;const draftState=definitionDrafts.status();$('#undo').disabled=!(draftScreen&&draftState.canUndo||undo.length);$('#redo').disabled=!(draftScreen&&draftState.canRedo||redo.length);document.body.classList.toggle('only-user',userMode);const mode=userMode?'編集者画面へ':'入力者画面へ';
 $('#mode-switch .sidebar-label').textContent=mode;$('#mode-switch').title=mode;
 $('#mode-switch').setAttribute('aria-label',mode);
 document.title=$('#workspace-title').textContent+' – DocBench';workspaceUI.sync();$$('[data-view]').forEach(b=>(b.classList.toggle('active',b.dataset.view===view),b.setAttribute('aria-current',b.dataset.view===view?'page':'false')));}
$('#undo').onclick=()=>{if(draftScreen&&definitionDraftHistory('undo'))return;if(!undo.length)return;usePublishedWorkspace();continuity.resetDrafts();redo.push(D.clone(ws));ws=undo.pop();publishedWs=ws;scheduleSave();render();};$('#redo').onclick=()=>{if(draftScreen&&definitionDraftHistory('redo'))return;if(!redo.length)return;usePublishedWorkspace();continuity.resetDrafts();undo.push(D.clone(ws));ws=redo.pop();publishedWs=ws;scheduleSave();render();};
$('#actor').onchange=ev=>mutate(()=>{ws.actor=ev.target.value.trim()||'作成者';},false);
function syncModeFromURL(){
 if(!workspaceReady||!hasDocument)return;
 const nextUser=location.hash.toLowerCase()!=='#editor';
 if(nextUser===userMode)return;
 if(!userMode&&['types','definition','render','rules'].includes(view))editorView=view;
 userMode=nextUser;view=userMode?'form':editorView;
 if(!ws)return;
 if(userMode&&editorView==='render')outputDocumentId=editorDocumentId;
 if($('#modal').open)$('#modal').close();
 render();
}
function switchMode(){
 const target=new URL(location.href);target.hash=userMode?'editor':'';
 try{history.pushState(null,'',target.href);syncModeFromURL();}catch{location.hash=userMode?'editor':'';}
}
$('#mode-switch').onclick=switchMode;
$('#definition-settings').onclick=()=>{
 if(userMode)return;usePublishedWorkspace();publishedModal=true;
 openModal('書類全体の設定','<label>書類名<input id="def-title" value="'+e(ws.definition.title)+'"></label><label>入力者への説明<textarea id="def-description">'+e(ws.definition.description)+'</textarea></label><button id="def-apply" class="primary">反映</button>');
 $('#def-title').select();$('#def-title').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.isComposing)$('#def-apply').click();};
 $('#def-apply').onclick=()=>{const title=$('#def-title').value.trim(),description=$('#def-description').value;if(!title){$('#def-title').focus();return;}if(title!==ws.definition.title||description!==ws.definition.description)mutate(()=>{const docs=ws.render.documents;if(docs.length===1&&/^無題の/.test(ws.definition.title)&&docs[0].title===ws.definition.title)docs[0].title=title;ws.definition.title=title;ws.definition.description=description;});$('#modal').close();};
};

$('#workspace-new').onclick=()=>{
 if(userMode)return;usePublishedWorkspace();publishedModal=true;
 openModal('新規書類を作成','<label>書類名<input id="new-workspace-title" value="新しい書類" maxlength="200"></label><label>入力者への説明<textarea id="new-workspace-description"></textarea></label><label>最初の書類の出力形式<select id="new-workspace-format">'+options(D.formats.map(format=>({value:format,label:D.formatNames[format]})),'docx')+'</select></label><p class="muted">入力項目・入力値・出力デザインが空の新規書類を作成します。現在の内容は自動バックアップに残し、Undoでも戻せます。</p><div class="button-row"><button id="workspace-save-current">現在の全体を保存</button><button id="workspace-create">入力項目から作成</button><button id="workspace-write" class="primary">書類を編集</button></div>');
 $('#workspace-save-current').onclick=()=>{try{D.download(D.encodeJSON(D.envelope(publishedWorkspace(),'Workspace'),false),'docbench-workspace.json');}catch(err){report(err);}};
 $('#new-workspace-title').select();
 $('#new-workspace-title').onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)$('#workspace-write').click();};
 $('#workspace-write').onclick=$('#workspace-create').onclick=async event=>{const title=$('#new-workspace-title').value.trim(),description=$('#new-workspace-description').value,format=$('#new-workspace-format').value;if(!title){notify('書類名を入力してください');$('#new-workspace-title').focus();return;}const button=event.currentTarget;$('#workspace-create').disabled=$('#workspace-write').disabled=true;try{await writeStore('case:'+ws.id,ws);await writeStore('backup',ws);mutate(()=>{ws=D.createWorkspace(title,ws.actor,format,description);selected=typeSelected=typeFieldSelected=selectedRuleId=ruleFocusTarget=ruleViewport=ruleSearch=editorDocumentId=outputDocumentId=canvasSelected=canvasRange=lastWordPosition=null;resetInputReview();relatedNavigation.length=0;typeRuleScope=null;view=editorView=button.id==='workspace-write'?'render':'definition';});$('#modal').close();focusDocument();notify('空の新規書類を作成しました');}catch(err){report(err);if(button.isConnected)$('#workspace-create').disabled=$('#workspace-write').disabled=false;}};
};

let sidebarCollapsed=true,mobileSidebarOpen=false;const narrowSidebar=matchMedia('(max-width:850px)');try{sidebarCollapsed=localStorage.getItem('docbench:sidebarCollapsed')!=='false';}catch{}
function updateSidebar(){const collapsed=narrowSidebar.matches?!mobileSidebarOpen:sidebarCollapsed;document.body.classList.toggle('sidebar-collapsed',collapsed);const button=$('#sidebar-toggle');button.setAttribute('aria-expanded',String(!collapsed));button.title=collapsed?'サイドバーを開く':'サイドバーを折りたたむ';button.setAttribute('aria-label',button.title);}
$('#sidebar-toggle').onclick=()=>{if(narrowSidebar.matches)mobileSidebarOpen=!mobileSidebarOpen;else{sidebarCollapsed=!sidebarCollapsed;try{localStorage.setItem('docbench:sidebarCollapsed',String(sidebarCollapsed));}catch{}}updateSidebar();};updateSidebar();
function resizeDefinitionEditors(){if(workspaceReady&&hasDocument&&['types','definition'].includes(view))render();}
function wordZoom(){return chosenWordZoom??(narrowSidebar.matches?0:100);}
narrowSidebar.addEventListener('change',()=>{
 mobileSidebarOpen=false;updateSidebar();resizeDefinitionEditors();
 if(chosenWordZoom===null&&document.body.classList.contains('word-authoring')&&$('#canvas-zoom')){
  $('#canvas-zoom').value=String(wordZoom());
  updatePreview();
 }
});
matchMedia('(max-width:1100px)').addEventListener('change',resizeDefinitionEditors);
document.addEventListener('pointerdown',event=>{if(narrowSidebar.matches&&mobileSidebarOpen&&!event.target.closest('#app-sidebar,#sidebar-toggle')){mobileSidebarOpen=false;updateSidebar();}},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&narrowSidebar.matches&&mobileSidebarOpen){const fromSidebar=$('#app-sidebar').contains(document.activeElement);mobileSidebarOpen=false;updateSidebar();if(fromSidebar)$('#sidebar-toggle').focus({preventScroll:true});}});
$('.workspace-info').addEventListener('toggle',()=>{if($('.workspace-info').open&&document.body.classList.contains('sidebar-collapsed')){if(narrowSidebar.matches)mobileSidebarOpen=true;else{sidebarCollapsed=false;try{localStorage.setItem('docbench:sidebarCollapsed','false');}catch{}}updateSidebar();}});

window.addEventListener('hashchange',syncModeFromURL);
window.addEventListener('popstate',syncModeFromURL);
$$('[data-view]').forEach(b=>b.onclick=()=>{if(narrowSidebar.matches){mobileSidebarOpen=false;updateSidebar();}
 if(view==='render'&&b.dataset.view==='form')outputDocumentId=editorDocumentId;
 if(view==='form'&&b.dataset.view==='render')editorDocumentId=outputDocumentId;
 view=b.dataset.view;if(view!=='rules')typeRuleScope=null;if(view==='rules'){openRuleEditor();return;}if(!userMode&&['types','definition','render','rules'].includes(view))editorView=view;render();focusDocument();});
function typeOwner(id){const current=D.allFields(ws.definition).find(x=>x.field.id===id);if(!current)return null;return D.allFields(ws.definition).filter(x=>x.field.typeRef&&(current.path===x.path||current.path.startsWith(x.path+'.'))).sort((a,b)=>a.path.length-b.path.length)[0]||null;}
function fieldTypeOptions(f){return '<optgroup label="基本型">'+options(D.types.filter(value=>value!=='Union'||f.type==='Union'&&!f.typeRef).map(value=>({value,label:D.basicTypeLabel(value)})),f.typeRef?'':f.type)+'</optgroup><optgroup label="登録した型">'+options(D.availableTypes(ws.definition).map(t=>({value:'@'+t.id,label:t.name})),f.typeRef?'@'+f.typeRef.id:'')+'</optgroup>';}
function openTypeLibrary(id){if(view!=='types')rememberOrigin();D.setTaskPane(ws.definition.id,'types',id?'edit':'list');typeSelected=id;typeFieldSelected=null;view=editorView='types';render();}
function registerFieldType(f){openModal('項目を型として登録','<label>型の名前<input id="register-type-name" value="'+e(f.label)+'"></label><p class="muted">構造・入力規則・表示設定を型として登録し、この項目で使用します。書類内の表示・必須条件は、この項目の設定として保持します。</p><button id="register-type-confirm" class="primary">登録して使用</button>');$('#register-type-confirm').onclick=()=>{const name=$('#register-type-name').value.trim();if(!name){notify('型の名前を入力してください');return;}const schema=D.cleanTypeSchema(f);delete schema.typeVisibleWhen;const checked=D.typeSchemaErrors(schema,ws.definition);if(checked.length){notify(checked[0].message);return;}mutate(()=>{const t=D.createType(ws.definition,name,f);D.applyType(ws,f.id,{id:t.id});});$('#modal').close();};}
function renderTypes(){D.mountTypeEditor($('#app'),{definition:ws.definition,actor:ws.actor,onExport:()=>{D.download(D.encodeJSON(D.envelope(publishedWorkspace(),'TypeLibrary'),false),'docbench-types.json');notify('型定義を保存しました');},onImport:async file=>{try{const value=await D.decodeJSON(file);if(value.kind!=='TypeLibrary')throw Error('型定義の読込にはTypeLibraryのJSONまたはgzipを選んでください');confirmImport(value);}catch(err){report(err);}},typeId:typeSelected,fieldId:typeFieldSelected,onOpenRules:openTypeRuleEditor,onSelect:(id,fieldId,refresh=true)=>{typeSelected=id;typeFieldSelected=fieldId;if(refresh)render();},onChange:(fn,typeId)=>mutate(()=>{fn();if(typeId)D.synchronizeTypes(ws,typeId);}),notify,previewHTML:(schema,value)=>fieldHTML(schema,value,'value',D.inputState({fields:[schema]},{value}))});}
function prop(name,label,value,type='text',extra=''){return '<label>'+e(label)+'<input data-prop="'+e(name)+'" type="'+type+'" value="'+e(value??'')+'" '+extra+'></label>';}
function options(values,value,empty){return (empty?'<option value="">'+e(empty)+'</option>':'')+values.map(v=>{const val=typeof v==='object'?v.value:v,label=typeof v==='object'?v.label:v;return '<option value="'+e(val)+'" '+(val===value?'selected':'')+'>'+e(label)+'</option>';}).join('');}
function fieldSelect(attr,value,empty='項目を選択'){return '<select '+attr+'>'+options(D.allFields(ws.definition).filter(x=>!D.allFields(ws.definition).some(p=>p.path!==x.path&&x.path.startsWith(p.path+'.')&&['Array','Table'].includes(p.field.type))).map(x=>({value:x.path,label:x.field.label+' · '+x.path})),value,empty)+'</select>';}
function findField(id,fs=ws.definition.fields,prefix=''){for(const f of fs){const path=prefix?prefix+'.'+f.key:f.key;if(f.id===id)return {field:f,list:fs,path};if(f.fields){const x=findField(id,f.fields,path);if(x)return x;}}return null;}
const definitionTreeExpanded=new Set();
function definitionTreeKey(id){return ws.definition.id+':'+id;}
function tree(fs){return fs.map(f=>{
 const children=D.editorChildren(f),open=definitionTreeExpanded.has(definitionTreeKey(f.id)),childId='field-children-'+f.id;
 const row=D.workbenchTreeRow({id:f.id,name:f.label,type:D.typeName(ws.definition,f),key:f.key,selected:f.id===selected,childrenId:children.length?childId:null,open});
 return '<div class="tree-branch">'+row+(children.length?'<div class="workbench-tree-children" id="'+e(childId)+'"'+(open?'':' hidden')+'>'+tree(children)+'</div>':'')+'</div>';
}).join('');}
function expandDefinitionParents(id){const target=findField(id);if(!target)return;for(const x of D.allFields(ws.definition))if(target.path===x.path||target.path.startsWith(x.path+'.'))definitionTreeExpanded.add(definitionTreeKey(x.field.id));}

function rewriteValues(fs,obj,id,operation){if(!obj||typeof obj!=='object')return;for(const f of fs){if(f.id===id)operation(obj,f);if(f.type==='Object')rewriteValues(f.fields||[],obj[f.key],id,operation);if(f.type==='Union'){const variant=D.arrayVariant(f,obj[f.key]);if(variant)rewriteValues([variant],obj[f.key],id,operation);}if(['Array','Table'].includes(f.type)&&Array.isArray(obj[f.key]))for(const row of obj[f.key])rewriteValues(D.rowFields(f,row),row,id,operation);}}
function addField(type='String',parent){if(parent)expandDefinitionParents(parent.id);mutate(()=>{const list=parent?parent.fields:ws.definition.fields;let n=list.length+1;while(list.some(f=>f.key==='field'+n))n++;const f=D.field('field'+n,'新しい項目',type);if(!parent&&ws.definition.formLayout)f.section=ws.definition.formLayout.tabs[0].name;if(['Object','Array','Table'].includes(type)){f.fields=type==='Object'?[]:[D.field('name','名称'),D.field('value','値','Integer')];if(type==='Array')f.itemType='Object';if(type!=='Object')Object.assign(f,{minItems:0,maxItems:30,initialRows:0,rowLabel:'行',allowAdd:true,allowDelete:true,allowDuplicate:true,allowReorder:true});}if(type==='TreeEnum')Object.assign(f,D.treeExample());if(['Enum','MultiEnum'].includes(type))f.options=['選択肢1','選択肢2'];list.push(f);selected=f.id;if(!parent)ws.data.values[f.key]=D.defaultValue(f,ws.actor);else rewriteValues(ws.definition.fields,ws.data.values,parent.id,(obj,p)=>{const targets=p.type==='Object'?[obj[p.key]]:obj[p.key]||[];for(const target of targets)if(target)target[f.key]=D.defaultValue(f,ws.actor);});});}
function setProperty(name,value){const info=findField(selected);if(!info)return;
 if(name==='section'&&ws.definition.formLayout){mutate(()=>{info.field.section=value;info.field.group='';});return;}const f=info.field,originalType=f.type,binding=typeOwner(f.id);if(name==='type'&&String(value).startsWith('@')){const selector=$('[data-prop="type"]');if(selector)selector.value=f.typeRef?'@'+f.typeRef.id:f.type;const t=D.availableTypes(ws.definition).find(t=>t.id===value.slice(1));if(t&&f.typeRef?.id!==t.id){const issues=D.typeSchemaErrors(t.schema,ws.definition,t.id);if(issues.length){notify(issues[0].message);return;}mutate(()=>D.applyType(ws,f.id,{id:t.id}));}return;}if(binding&&(binding.field.id!==f.id&&name!=='required'||binding.field.id===f.id&&!['label','key','description','section','group','required','type'].includes(name))){notify('構造と入力規則は「型を管理」で編集してください');return;}if(name==='type'&&f.typeRef&&value===f.type){mutate(()=>D.detachType(f));return;}if(name==='itemType'&&value===D.arrayItemType(f))return;if(name!=='itemType'&&D.equal(f[name],value)&&!(name==='required'&&value&&f.requiredWhen))return;
 if(name==='key'){if(value===f.key)return;if(!D.safeKey(value)||info.list.some(x=>x!==f&&x.key===value)){notify('項目キーが無効または重複しています');render();return;}mutate(()=>{const old=f.key;rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>{obj[value]=obj[old];delete obj[old];});for(const b of D.outputDesigns(ws.render).flatMap(r=>r.blocks||[]))if(b.field===info.path||b.field?.startsWith(info.path+'.'))b.field=b.field.replace(info.path,info.path.split('.').slice(0,-1).concat(value).join('.'));for(const x of D.allFields(ws.definition))for(const name of ['visibleWhen','requiredWhen']){const c=x.field[name];if(c&&(c.field===info.path||c.field?.startsWith(info.path+'.')))c.field=info.path.split('.').slice(0,-1).concat(value).join('.')+c.field.slice(info.path.length);}for(const n of D.ruleGraph(ws.definition).nodes)if(['field','treeMatch'].includes(n.type)&&(n.field===info.path||n.field?.startsWith(info.path+'.')))n.field=info.path.split('.').slice(0,-1).concat(value).join('.')+n.field.slice(info.path.length);for(const b of D.outputDesigns(ws.render).flatMap(r=>r.blocks||[]))if(b.when?.field===info.path)b.when.field=info.path.split('.').slice(0,-1).concat(value).join('.');for(const r of D.outputDesigns(ws.render))r.template=String(r.template||'').replace(/{{\s*([^{}]+?)\s*}}/g,(m,p)=>p===info.path?'{{'+info.path.split('.').slice(0,-1).concat(value).join('.')+'}}':m);const renameRef=p=>p===info.path||p?.startsWith(info.path+'.')?info.path.split('.').slice(0,-1).concat(value).join('.')+p.slice(info.path.length):p;const visit=node=>{if(!node||typeof node!=='object')return;if((['fieldRef','repeatBlock'].includes(node.type)||node.type==='tableRow'&&node.attrs?.repeatGroup)&&node.attrs)node.attrs.field=renameRef(node.attrs.field);if(node.type==='conditionBlock'&&node.attrs?.when?.field)node.attrs.when.field=renameRef(node.attrs.when.field);for(const child of node.content||[])visit(child);};for(const r of D.outputDesigns(ws.render))for(const b of r.blocks||[])visit(b.content);const parentPath=info.path.split('.').slice(0,-1).join('.');const parent=parentPath?D.fieldAt(ws.definition,parentPath):null;D.renameTypeRuleField(parent,old,value);if(parent)for(const name of ['businessKey','uniqueBy','sortBy'])if(parent[name]===old)parent[name]=value;f.key=value;});return;}
 mutate(()=>{if(name==='required'&&binding&&binding.field.id!==f.id)f.requiredOverride=value;if(value===''&&name!=='description'&&name!=='group'&&name!=='section'&&name!=='label')delete f[name];else if(name!=='itemType')f[name]=value;if(name==='required'&&value)delete f.requiredWhen;
 if(name==='type'){if(originalType==='TreeEnum')delete f.default;delete f.typeRef;delete f.typeFieldId;delete f.presentation;delete f.itemVariants;delete f.fields;delete f.typeRuleGraph;delete f.options;delete f.leafOnly;delete f.treeInput;if(value==='TreeEnum'){delete f.default;Object.assign(f,D.treeExample());}if(['Object','Array','Table','Union'].includes(value)){f.fields=[];if(value==='Array')f.itemType='Object';if(value!=='Object')Object.assign(f,{minItems:0,initialRows:0,maxItems:30,allowAdd:true,allowDelete:true,allowDuplicate:true,allowReorder:true,rowLabel:'行'});}if(['Enum','MultiEnum'].includes(value))f.options=['選択肢1','選択肢2'];rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>{obj[f.key]=D.defaultValue(f,ws.actor);});}
 if(name==='itemType'){D.setArrayItemType(ws.definition,f,value);rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>{obj[f.key]=D.defaultValue(f,ws.actor);});}
 });
}
function documentConditionChoices(){
 const path=findField(selected)?.path;
 return D.conditionFields(ws.definition).filter(x=>x.path!==path&&!x.path.startsWith(path+'.')).map(x=>({value:x.path,label:x.field.label+' · '+x.path,field:x.field}));
}
function conditionHTML(prefix,label,condition){
 const simple=D.simpleCondition(ws.definition,condition);
 return D.conditionEditorHTML(prefix,label,documentConditionChoices(),simple,{nodes:true,complex:!!condition?.nodeId&&!simple});
}
function conditionValueHTML(prefix,condition,definition=ws.definition){
 const simple=D.simpleCondition(definition,condition)||condition;
 return D.conditionValueHTML(prefix,D.fieldAt(definition,simple?.field),simple?.equals);
}
function bindCondition(prefix,name,f){
 D.bindConditionEditor($('#app'),prefix,documentConditionChoices(),D.simpleCondition(ws.definition,f[name]),{
  openNodes:()=>openRuleEditor('target:'+f.id+':'+name),notify,
  change:condition=>mutate(()=>{
   if(condition)f[name]=D.setSimpleRule(ws,f,name,condition);else delete f[name];
   if(name==='requiredWhen'){
    if(condition)f.required=false;
    if(f.typeFieldId)f.requiredOverride=!!f.required;
   }
  })
 });
}

function presentationHTML(f){const p=f.presentation||{},numeric=['Integer','Float'].includes(f.type);if(f.type!=='Object'&&!['String','Text','Integer','Float','Date','DateTime','Enum'].includes(f.type))return '';let html='<details data-disclosure="field-presentation"><summary>入力・表示</summary>';
 if(f.type==='Object')html+='<label>子項目の配置<select id="field-input-layout">'+options([{value:'stacked',label:'縦並び'},{value:'inline',label:'横並び'}],p.layout||'stacked')+'</select></label><label class="check"><input id="field-hide-child-labels" type="checkbox" '+(p.hideChildLabels?'checked':'')+'>子項目の表示名を隠す</label><label>出力時の区切り<input id="field-input-separator" maxlength="40" value="'+e(p.separator||'')+'"></label><button id="field-year-example" '+(f.fields?.length?'disabled':'')+'>和暦年の設定例を使う</button><p class="muted">子項目がないObjectに、元号の選択と年数の入力を追加します。元年は1として保存し、0は許可しません。</p>';
 else {html+='<div class="property-grid"><label>前に表示する文字<input id="field-input-prefix" maxlength="100" value="'+e(p.prefix||'')+'"></label><label>後ろに表示する文字<input id="field-input-suffix" maxlength="100" value="'+e(p.suffix||'')+'"></label></div>';if(numeric)html+='<p class="muted">数値の表示名（例：保存値1 → 表示名「元」）。計算・条件判定には数値を使います。</p><div class="value-labels">'+Object.entries(p.valueLabels||{}).map(([n,label],i)=>'<div class="value-label-row"><label>保存値<input id="field-label-number-'+i+'" data-display-value="'+e(n)+'" type="number" step="'+(f.type==='Integer'?'1':'any')+'" value="'+e(n)+'"></label><label>表示名<input id="field-label-text-'+i+'" data-display-label="'+e(n)+'" maxlength="100" value="'+e(label)+'"></label><button class="small" data-display-remove="'+e(n)+'" aria-label="表示名を削除">×</button></div>').join('')+'</div><button id="field-label-add" '+(Object.keys(p.valueLabels||{}).length>=100?'disabled':'')+'>＋ 表示名を追加</button>';}
 return html+D.integerFormatHTML(f)+'</details>';
}
function bindPresentation(f){const update=change=>{const p=D.clone(f.presentation||{});change(p);if(p.valueLabels&&!Object.keys(p.valueLabels).length)delete p.valueLabels;if(D.equal(p,f.presentation||{}))return;mutate(()=>{if(Object.keys(p).length)f.presentation=p;else delete f.presentation;});};for(const [id,key]of [['field-input-layout','layout'],['field-hide-child-labels','hideChildLabels'],['field-input-separator','separator'],['field-input-prefix','prefix'],['field-input-suffix','suffix']]){const el=$('#'+id);if(el)el.onchange=()=>update(p=>{const v=el.type==='checkbox'?el.checked:el.value;if(v===''||v===false||key==='layout'&&v==='stacked')delete p[key];else p[key]=v;});}
 const example=$('#field-year-example');if(example)example.onclick=()=>{if(f.fields?.length)return;mutate(()=>{Object.assign(f,D.yearInputExample());rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>{obj[f.key]=D.defaultValue(f,ws.actor);});});};
 const add=$('#field-label-add');if(add)add.onclick=()=>update(p=>{const labels=p.valueLabels||={},start=Number.isFinite(f.min)?Math.ceil(f.min):0;let n=start;while(Object.hasOwn(labels,String(n)))n++;if(f.max!==undefined&&n>f.max){notify('範囲内に未使用の整数がありません。既存の表示名を編集してください');return;}labels[n]='';p.valueLabels=labels;});
 $$('[data-display-value]').forEach(el=>el.onchange=()=>{const old=el.dataset.displayValue,n=Number(el.value),k=String(n);if(!el.value.trim()||D.numberInputError(f,n)||k!==old&&Object.hasOwn(f.presentation?.valueLabels||{},k)){notify('型・範囲に一致する、重複しない数値を入力してください');el.value=old;return;}update(p=>{const label=p.valueLabels[old];delete p.valueLabels[old];p.valueLabels[k]=label;});});
 $$('[data-display-label]').forEach(el=>el.onchange=()=>update(p=>{p.valueLabels[el.dataset.displayLabel]=el.value.trim();}));$$('[data-display-remove]').forEach(el=>el.onclick=()=>update(p=>{delete p.valueLabels[el.dataset.displayRemove];}));
}
function openCalculations(initialId){
 const def=ws.definition,catalog=D.calculationCatalog(def),numeric=e=>['Integer','Float'].includes(e.field.type);
 const targets=catalog.entries.filter(numeric);
 if(!targets.length){openModal('計算項目を設定','<p>先に、計算結果を表示する整数または小数の入力項目を追加してください。</p>');return;}
 openModal('計算項目を設定','<label>計算結果を表示する項目<select id="calc-target"></select></label><label>計算方法<select id="calc-op"></select></label><div id="calc-inputs"></div><p id="calc-error" role="status"></p><button id="calc-save" class="primary">設定する</button>');
 const target=$('#calc-target'),op=$('#calc-op'),inputs=$('#calc-inputs'),error=$('#calc-error');
 const choice=e=>({value:e.field.id,label:catalog.label(e)});
 target.innerHTML=options(targets.map(choice),targets.some(e=>e.field.id===initialId)?initialId:targets[0].field.id);
 op.innerHTML=options([{value:'manual',label:'手入力'},{value:'multiply',label:'掛け算（数量 × 単価など）'},{value:'add',label:'足し算（物品合計 ＋ 旅費合計など）'},{value:'count',label:'明細の件数'},{value:'sum',label:'明細の合計'}]);
 const field=(id,label,choices,value,empty)=>'<label>'+e(label)+'<select id="calc-'+id+'">'+options(choices,value,empty)+'</select></label>';
 function settings(rule={}){
  inputs.replaceChildren();error.textContent='';
  const peers=catalog.peers(catalog.byId.get(target.value));
  if(['add','multiply'].includes(op.value)){
   const numbers=peers.filter(numeric).map(choice);
   inputs.innerHTML=field('left','1つ目の項目',numbers,rule.inputs?.[0],'選択してください')+
    field('right','2つ目の項目',numbers,rule.inputs?.[1],'選択してください');return;
  }
  if(op.value==='manual')return;
  const lists=peers.filter(e=>['Table','Array'].includes(e.field.type)).map(choice);
  inputs.innerHTML=field('collection','集計する明細',lists,rule.collection,'選択してください')+'<div id="calc-filter"></div>';
  const select=$('#calc-collection');
  function filter(){
   const list=catalog.byId.get(select.value),branches=catalog.variants(list);
   $('#calc-filter').innerHTML=(branches.length?field('variant','集計する行の種類',branches.map(f=>({value:f.id,label:f.label})),rule.variant,op.value==='count'?'すべての種類':'選択してください'):'')+'<div id="calc-amount"></div>';
   function amount(){
    const branch=branches.find(f=>f.id===$('#calc-variant')?.value);
    $('#calc-amount').innerHTML=op.value==='sum'?field('source','合計する項目',catalog.sources(list,branch).map(choice),rule.source,'選択してください'):'';
   }
   if($('#calc-variant'))$('#calc-variant').onchange=amount;amount();
  }
  select.onchange=filter;filter();
 }
 function load(){const rule=def.calculations?.[target.value]||{};op.value=rule.op||'manual';settings(rule);}
 target.onchange=load;op.onchange=()=>settings();load();
 $('#calc-save').onclick=()=>{
  const rules={...def.calculations},id=target.value;
  if(op.value==='manual')delete rules[id];
  else if(['add','multiply'].includes(op.value))rules[id]={op:op.value,inputs:[$('#calc-left').value,$('#calc-right').value]};
  else rules[id]={op:op.value,collection:$('#calc-collection').value,...($('#calc-variant')?.value?{variant:$('#calc-variant').value}:{}),...(op.value==='sum'?{source:$('#calc-source').value}:{})};
  const existing=D.calculationErrors(def);
  const issues=D.calculationErrors({...def,calculations:rules}).filter(x=>x.path===catalog.byId.get(id).path||!existing.some(old=>old.path===x.path&&old.message===x.message));
  if(issues.length){error.textContent=issues.map(x=>x.path+' '+x.message).join('／');return;}
  mutate(()=>{if(Object.keys(rules).length)def.calculations=rules;else delete def.calculations;});
  $('#modal').close();
 };
}
function fieldPlacementProperties(f){
 const def=ws.definition;
 if(!def.formLayout)return prop('section','セクション',f.section)+prop('group','グループ',f.group);
 if(!def.fields.includes(f))return '';
 const sections=D.formSections(def),loc=D.formLocation(f),tab=sections.find(t=>t.name===loc.tab);
 return '<label>タブ<select data-prop="section">'+options(sections.map(t=>t.name),loc.tab)+'</select></label><label>グループ<select data-prop="group">'+options([...tab.groups.keys()].filter(Boolean),loc.group,'グループなし')+'</select></label>';
}
function renderDefinition(){definitionPreviewValues.set(ws.definition.id+':'+view,normalizeValues(ws.definition.fields,formValues()));const info=findField(selected)||{field:ws.definition.fields[0]};if(info.field)selected=info.field.id;const f=info.field;let properties=f?'<div class="property-grid">'+prop('label','表示名',f.label)+prop('key','項目キー',f.key)+'<label class="wide">入力形式<select data-prop="type">'+fieldTypeOptions(f)+'</select></label></div><details data-disclosure="field-description"><summary>説明・グループ<span class="detail-status">'+(f.description||f.section||f.group?'設定あり':'未設定')+'</span></summary><div class="property-grid">'+fieldPlacementProperties(f)+'<label class="wide">説明文<textarea data-prop="description">'+e(f.description)+'</textarea></label></div></details><label class="check"><input data-prop="required" type="checkbox" '+(f.required?'checked':'')+'>入力必須（表示されているとき）</label>':'<div class="empty">「項目追加」を押して入力項目を追加してください。</div>';
 if(f){const binding=typeOwner(f.id);if(binding){properties+='<div class="notice type-binding"><strong>'+e(D.typeName(ws.definition,binding.field))+'</strong><p>構造・入力規則は「型を管理」で編集します。</p><div class="button-row"><button id="field-type-open">型を開く</button><button id="field-type-detach">通常の項目に展開</button></div></div>';}else properties+='<details data-disclosure="field-register"><summary>型として再利用</summary><button id="field-register-type">この項目を型として登録</button></details>';properties+='<details data-disclosure="field-validation"><summary>入力規則</summary><div class="property-grid">';if(['String','Text','RichText'].includes(f.type))properties+=prop('minLength','最小文字数',f.minLength,'number','min="0"')+prop('maxLength','最大文字数',f.maxLength,'number','min="0"');if(['Integer','Float'].includes(f.type))properties+=prop('min','最小値',f.min,'number','step="any"')+prop('max','最大値',f.max,'number','step="any"');if(['Date','DateTime'].includes(f.type))properties+=prop('minDate','最も早い日付',f.minDate,f.type==='Date'?'date':'datetime-local')+prop('maxDate','最も遅い日付',f.maxDate,f.type==='Date'?'date':'datetime-local');if(['Enum','MultiEnum'].includes(f.type))properties+='<label class="wide">選択肢（1行に1件）<textarea data-prop="options">'+e((f.options||[]).join('\n'))+'</textarea></label>';if(f.type==='MultiEnum')properties+=prop('minSelections','最小選択数',f.minSelections,'number','min="0"')+prop('maxSelections','最大選択数',f.maxSelections,'number','min="0"');properties+='</div></details><details data-disclosure="field-conditions"><summary>表示・必須条件<span class="detail-status">'+(f.visibleWhen||f.requiredWhen||f.typeVisibleWhen?'設定あり':'条件なし')+'</span></summary>'+(f.typeVisibleWhen?'<p class="muted">この項目には型の表示条件があります。書類側でも条件を設定した場合は、両方を満たすときに表示します。</p>':'')+conditionHTML('visible','表示する条件：参照項目',f.visibleWhen)+conditionHTML('required','必須にする条件：参照項目',f.requiredWhen)+'<p class="muted">表示条件が一致しない項目は入力・検証・書類出力の対象から外します。入力済みの値は保存し、再表示時に戻します。</p></details>';
 if(f.type==='Union')properties+=D.arrayVariantSettings(ws.definition,f,undefined,true);
 if(f.type==='TreeEnum')properties+=D.treeSettingsHTML(f,!!typeOwner(f.id));
 properties+=presentationHTML(f);
 if(['Array','Table'].includes(f.type))properties+=D.collectionRulesHTML(f,{
  input:prop,select:(key,label,choices,value)=>'<label>'+label+'<select data-prop="'+key+'">'+options(choices,value)+'</select></label>',
  check:(key,label,checked)=>'<label class="check"><input data-prop="'+key+'" type="checkbox" '+(checked?'checked':'')+'>'+label+'</label>',
  definition:ws.definition,bound:!!binding,openId:'array-element-type-open'
 });
 if(f.fields&&f.type!=='Union'&&!f.itemVariants&&!D.arrayItemField(f))properties+='<details open><summary>'+(['Array','Table'].includes(f.type)?'列の定義':'内部の項目')+'</summary><p class="muted">左側の子項目を選んで編集します。</p><button id="add-child">＋ 子項目を追加</button></details>';
 properties+='<details><summary>配置・削除</summary><div class="button-row"><button id="field-up">↑ 上へ</button><button id="field-down">↓ 下へ</button><button id="field-copy">複製</button><button id="field-delete" class="danger">削除</button></div><p class="muted">型の変更は、この項目の入力値を初期化します。Undoで戻せます。</p></details>';}
 properties=properties.replace('<details data-disclosure="field-validation"><summary>入力規則</summary><div class="property-grid"></div></details>','');
 const checked=D.validateDefinition(ws.definition,ws.render);
 $('#app').innerHTML='<div class="intro"><div><h2>書類要件定義</h2><p>項目を選択し、型と入力規則を設定します。右側でフォームを確認できます。</p></div></div><div class="builder" data-definition-id="'+e(ws.definition.id)+'" data-definition-field="'+e(f?.id||'')+'"><section class="panel"><div class="panel-head"><h3>入力項目 <span class="badge">'+ws.definition.fields.length+'</span></h3><div class="button-row"><button id="form-layout-open" class="small">入力フォームの配置</button><button id="calculations-open" class="small">計算項目を設定</button><button id="add-field" class="small primary">＋ 項目追加</button></div></div><div class="field-tree" data-definition-scroll="fields">'+tree(ws.definition.fields)+'</div><details class="panel-guide" data-disclosure="field-guide"><summary>項目の操作ガイド</summary><p>左の三角ボタンで子項目を開閉します。初期状態では閉じています。同じ階層の項目をドラッグして並び替えます。表やオブジェクトの内側にも項目を作れます。</p></details></section><section class="panel"><div class="panel-head"><h3>項目の設定</h3><span class="badge">'+e(D.basicTypeLabel(f?.type))+'</span></div><div class="panel-body" data-definition-scroll="properties">'+properties+'</div></section><section class="panel form-preview" data-definition-scroll="preview"><div class="panel-head"><h3>フォームプレビュー</h3></div><div class="panel-body">'+issueList(checked.errors,'定義を確認してください')+inputFormsHTML()+'</div><div class="panel-note">編集中の入力例です。試入力は実際の入力値を変更しません。</div></section></div>';
 $('#add-field').onclick=()=>addField();$('#form-layout-open').onclick=()=>{
  openModal('入力フォームの配置','<div id="form-layout-editor"></div>');
  D.openFormOrganizer($('#form-layout-editor'),ws.definition,(layout,locations)=>mutate(()=>{
   ws.definition.formLayout=layout;
   for(const f of ws.definition.fields){const loc=locations.get(f.id);f.section=loc.tab;f.group=loc.group;}
  }),()=>$('#modal').close());
 };$('#calculations-open').onclick=()=>openCalculations(selected);
 $$('[data-tree-toggle]').forEach(button=>button.onclick=ev=>{ev.stopPropagation();const id=button.dataset.treeToggle,key=definitionTreeKey(id),open=button.getAttribute('aria-expanded')!=='true';if(open)definitionTreeExpanded.add(key);else definitionTreeExpanded.delete(key);button.setAttribute('aria-expanded',String(open));button.setAttribute('aria-label',findField(id).field.label+'の子項目を'+(open?'折りたたむ':'展開'));button.textContent=open?'▾':'▸';document.getElementById(button.getAttribute('aria-controls')).hidden=!open;});
 $$('[data-select]').forEach(el=>{D.bindWorkbenchTreeSelection($('#app'),el,'data-select',()=>{selected=el.dataset.select;render();});el.ondragstart=ev=>{dragId=el.dataset.select;ev.dataTransfer.setData('text/plain',dragId);};el.ondragover=ev=>ev.preventDefault();el.ondrop=ev=>{ev.preventDefault();const a=findField(dragId),b=findField(el.dataset.select);if(a&&b&&a.list===b.list&&a!==b)mutate(()=>{const i=a.list.indexOf(a.field),j=a.list.indexOf(b.field);a.list.splice(i,1);a.list.splice(j,0,a.field);});};});
 $$('[data-prop]').forEach(el=>el.onchange=()=>{const name=el.dataset.prop;let value=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?'':Number(el.value)):el.value;if(name==='options')value=el.value.split('\n').map(s=>s.trim()).filter(Boolean);setProperty(name,value);});
 if(f){const binding=typeOwner(f.id);if(binding){$$('[data-prop]').forEach(el=>{el.disabled=binding.field.id!==f.id?el.dataset.prop!=='required':!['label','key','description','section','group','required','type'].includes(el.dataset.prop);});$$('#field-input-layout,#field-hide-child-labels,#field-input-separator,#field-input-prefix,#field-input-suffix,#field-label-add,#field-year-example,[data-display-value],[data-display-label],[data-display-remove],#add-child').forEach(el=>el.disabled=true);if(binding.field.id!==f.id)$$('#field-up,#field-down,#field-copy,#field-delete').forEach(el=>el.disabled=true);$('#field-type-open').onclick=()=>openTypeLibrary(binding.field.typeRef.id);$('#field-type-detach').onclick=()=>mutate(()=>D.detachType(binding.field));}else $('#field-register-type').onclick=()=>registerFieldType(f);if(f.type==='TreeEnum')D.bindTreeSettings($('#app'),{field:f,disabled:!!binding,onChange:fn=>mutate(()=>{const old=D.clone(f);fn(f);D.rebaseTreeReferences(ws,findField(f.id).path,old,f);rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>{const v=obj[f.key],entry=D.treePathEntry(old,v),next=entry&&D.treeEntries(f).find(x=>x.node.id===v.at(-1));if(next)obj[f.key]=D.clone(next.path);});}),notify});bindPresentation(f);D.bindIntegerFormat($('#app'),f,!!binding,edit=>mutate(()=>{f.presentation||={};edit(f.presentation);}));bindCondition('visible','visibleWhen',f);bindCondition('required','requiredWhen',f);
 if(f.itemVariants||f.type==='Union')D.bindArrayVariantSettings($('#app'),{definition:ws.definition,change:fn=>{if(!binding&&f.type!=='Union')mutate(()=>fn(f));},open:openTypeLibrary});
 if($('#array-element-type-open'))$('#array-element-type-open').onclick=()=>openTypeLibrary(D.arrayItemField(f).typeRef.id);
 if($('#add-child'))$('#add-child').onclick=()=>addField('String',f);
 $('#field-up').onclick=()=>moveField(-1);$('#field-down').onclick=()=>moveField(1);
 $('#field-copy').onclick=()=>mutate(()=>{const x=findField(selected);const copy=D.clone(f),ids=new Map();for(const {field} of D.allFields({fields:[copy]})){const id=D.uid();ids.set(field.id,id);field.id=id;}D.remapLocalConditions(copy,ids);let k=f.key+'Copy';while(x.list.some(c=>c.key===k))k+='Copy';copy.key=k;copy.label+='（コピー）';x.list.splice(x.list.indexOf(f)+1,0,copy);selected=copy.id;const parentPath=x.path.split('.').slice(0,-1).join('.');if(!parentPath)ws.data.values[k]=D.defaultValue(copy,ws.actor);else{const parent=D.fieldAt(ws.definition,parentPath);rewriteValues(ws.definition.fields,ws.data.values,parent.id,(obj,p)=>{for(const target of p.type==='Object'?[obj[p.key]]:obj[p.key]||[])target[k]=D.defaultValue(copy,ws.actor);});}});
 $('#field-delete').onclick=()=>{openModal('項目を削除','<p>「'+e(f.label)+'」とその入力値を削除します。</p><p class="muted">出力定義にある参照は検証エラーとして表示されます。Undoで戻せます。</p><button id="confirm-delete" class="danger">削除する</button>');$('#confirm-delete').onclick=()=>{mutate(()=>{const x=findField(selected);rewriteValues(ws.definition.fields,ws.data.values,f.id,obj=>delete obj[f.key]);if(ws.definition.calculations)for(const item of D.allFields({fields:[f]}))delete ws.definition.calculations[item.field.id];x.list.splice(x.list.indexOf(f),1);selected=null;});$('#modal').close();};};}
 bindForm();
}
function moveField(delta){const x=findField(selected);if(!x)return;const i=x.list.indexOf(x.field),j=i+delta;if(j>=0&&j<x.list.length)mutate(()=>{x.list.splice(i,1);x.list.splice(j,0,x.field);});}
function issueList(list,title='入力を確認してください',kind='error'){
 if(!list.length)return '';
 const rows=items=>'<ul>'+items.map(x=>'<li data-issue-path="'+e(x.path)+'" data-issue-message="'+e(x.message)+'">'+e(x.path)+': '+e(x.message)+'</li>').join('')+'</ul>';
 let html='<div class="notice '+kind+'"><strong>'+e(title)+'</strong>'+rows(list.slice(0,15));
 if(list.length>15){
  const remaining=list.length-15;
  html+=list===errors?'<details><summary>残り'+remaining+'件を表示</summary>'+rows(list.slice(15))+'</details>':'<span>ほか '+remaining+' 件</span>';
 }
 return html+'</div>';
}
function decoratedControl(f,path,html,value){const p=f.presentation||{},numeric=['Integer','Float'].includes(f.type),message=numeric?D.numberInputError(f,value):'';if(!p.prefix&&!p.suffix&&!p.valueLabels&&!p.integerFormat)return html;return '<div class="decorated-input">'+(p.prefix?'<span class="input-prefix">'+e(p.prefix)+'</span>':'')+'<div class="input-control">'+html+'</div>'+(p.suffix?'<span class="input-suffix">'+e(p.suffix)+'</span>':'')+'<span class="error-text" data-number-error="'+e(path)+'" role="status">'+e(message)+'</span></div>';}
function control(f,v,path,input=D.inputState(ws.definition,formValues())){if(!input.visible(path))return '';const attr='data-input="'+e(path)+'" data-type="'+f.type+'"',value=e(v??''),presentation=f.presentation||{},alias=['Integer','Float'].includes(f.type)&&(!!presentation.integerFormat||Object.keys(presentation.valueLabels||{}).length>0);
 if(ws.definition.calculations?.[f.id])return '<output data-calculated="'+e(path)+'" aria-label="'+e(f.label)+'（自動計算）">'+e(D.display(f,v))+'</output>';
 if(f.type==='Union'){
  const variant=D.arrayVariant(f,v);
  const selector='<label>入力する型<select '+attr+' aria-label="'+e(f.label)+'の型">'+options((f.fields||[]).map(c=>({value:c.key,label:c.label})),variant?.key,'選択してください')+'</select></label>';
  return '<div class="nested">'+selector+(variant?control(variant,v[variant.key],path+'.'+variant.key,input):'')+'</div>';
 }
 if(f.type==='Object')return '<div role="group" aria-label="'+e(f.label)+'" class="nested '+(presentation.layout==='inline'?'compound-input':'')+(presentation.hideChildLabels?' hide-child-labels':'')+'">'+(f.fields||[]).map(c=>fieldHTML(c,v?.[c.key],path+'.'+c.key,input)).join('')+'</div>';
 if(['Array','Table'].includes(f.type)){const rows=Array.isArray(v)?v:[],cols=D.collectionFields(f).filter(c=>input.visible(path+'.'+c.key));
 const variants=D.collectionVariantField(f),wrapper=variants&&variants!==f?variants.key:null;
 const variantOptions=variants?.fields?.filter(c=>input.visible(path+(wrapper?'.'+wrapper:'')+'.'+c.key))||[];const actions=(r,i)=>'<span class="row-actions">'+(f.allowReorder!==false?'<button data-row="up" data-path="'+path+'" data-index="'+i+'" '+(i===0?'disabled':'')+' title="上へ">↑</button><button data-row="down" data-path="'+path+'" data-index="'+i+'" '+(i===rows.length-1?'disabled':'')+' title="下へ">↓</button>':'')+(f.allowDuplicate!==false?'<button data-row="copy" data-path="'+path+'" data-index="'+i+'" '+(f.maxItems!==undefined&&rows.length>=f.maxItems?'disabled':'')+' title="複製">⧉</button>':'')+(f.allowDelete!==false?'<button data-row="delete" data-path="'+path+'" data-index="'+i+'" '+(rows.length<=(f.minItems||0)?'disabled':'')+' title="削除" class="danger">×</button>':'')+'</span>';
 const table=f.type==='Table'?'<div class="table-scroll" data-table-path="'+e(path)+'"><table><thead><tr><th class="row-number">#</th>'+cols.map(c=>'<th>'+e(c.label)+(input.required(c)?'<span class="required">必須</span>':'')+'</th>').join('')+'<th>操作</th></tr></thead><tbody>'+rows.map((r,i)=>'<tr data-row-id="'+e(r._id)+'" data-row-path="'+e(path+'.'+i)+'"><td class="row-number" title="'+e(r._id)+'">'+(i+1)+'</td>'+cols.map(c=>'<td>'+control(c,r[c.key],path+'.'+i+'.'+c.key,input)+'</td>').join('')+'<td class="row-actions">'+actions(r,i)+'</td></tr>').join('')+'</tbody></table></div>':rows.map((r,i)=>{
  const rowPath=path+'.'+i,variantPath=rowPath+(wrapper?'.'+wrapper:''),variantValue=wrapper?r[wrapper]:r,variant=D.arrayVariant(variants,variantValue);
  const body=variants?(variant?control(variant,variantValue[variant.key],variantPath+'.'+variant.key,input):'<p class="error-text">この行の型を定義から確認してください。入力値は保持されています。</p>'):cols.map(c=>fieldHTML(c,r[c.key],rowPath+'.'+c.key,input)).join('');
  return '<div class="row-card" data-row-id="'+e(r._id)+'" data-row-path="'+e(rowPath)+'"><div class="row-card-head"><strong>'+e(f.rowLabel||'要素')+' '+(i+1)+(variant?' · '+e(variant.label):'')+'</strong>'+actions(r,i)+'</div>'+body+'</div>';
 }).join('');
 const addDisabled=f.maxItems!==undefined&&rows.length>=f.maxItems;
 const addRow=variants?'<details data-disclosure="variant-add-'+e(path)+'"><summary>＋ '+e(f.rowLabel||'行')+'追加</summary><div class="button-row" role="group" aria-label="追加する行の型">'+variantOptions.map(c=>'<button type="button" data-row="add" data-path="'+e(path)+'" data-variant="'+e(c.key)+'">'+e(c.label)+'</button>').join('')+'</div></details>':'<button data-row="add" data-path="'+e(path)+'" class="small" '+(addDisabled?'disabled':'')+'>＋ '+e(f.rowLabel||'行')+'追加</button>';
 return '<div class="collection" data-collection-path="'+e(path)+'">'+table+(!rows.length?'<div class="empty">まだ'+e(f.rowLabel||'行')+'がありません</div>':'')+'<div class="collection-bottom"><span class="muted">'+rows.length+' 件'+(f.maxItems!==undefined?' / 最大 '+f.maxItems+' 件':'')+'</span><span>'+(f.sortBy?'<button data-row="sort" data-path="'+path+'" class="small">規則順に整列</button> ':'')+(f.allowAdd!==false&&(!variants||!addDisabled&&variantOptions.length)?addRow:'')+'</span></div></div>';}
 if(f.type==='TreeEnum')return D.treeInputHTML(f,v,path);
 if(f.type==='Boolean')return '<label class="check"><input '+attr+' aria-label="'+e(f.label)+'" type="checkbox" '+(v?'checked':'')+'>該当する</label>';
 if(f.type==='Enum')return decoratedControl(f,path,'<select '+attr+' aria-label="'+e(f.label)+'">'+options(f.options||[],v,'選択してください')+'</select>');
 if(f.type==='MultiEnum')return '<div class="choice-list" role="group" aria-label="'+e(f.label)+'">'+(f.options||[]).map(x=>'<label><input '+attr+' type="checkbox" data-choice="'+e(x)+'" '+(Array.isArray(v)&&v.includes(x)?'checked':'')+'>'+e(x)+'</label>').join('')+'</div>';
 if(f.type==='Text')return decoratedControl(f,path,'<textarea '+attr+' aria-label="'+e(f.label)+'">'+value+'</textarea>',v);
 if(f.type==='RichText')return '<div class="rich-tools">'+['bold','italic','insertUnorderedList'].map((cmd,i)=>'<button class="small" data-rich="'+cmd+'" data-target="'+path+'">'+['太字','斜体','箇条書き'][i]+'</button>').join('')+'</div><div '+attr+' class="rich" role="textbox" aria-label="'+e(f.label)+'" aria-multiline="true" contenteditable="true">'+D.sanitize(v)+'</div>';
 if(['File','Image'].includes(f.type))return '<input '+attr+' aria-label="'+e(f.label)+'" type="file" '+(f.type==='Image'?'accept="image/png,image/jpeg,image/gif,image/webp"':'')+'>'+(v?'<div class="attachment">'+(f.type==='Image'&&/^data:image\/(png|jpeg|gif|webp);base64,/.test(v.content||'')?'<img src="'+v.content+'" alt="'+e(v.name)+'">':'')+'<span>'+e(v.name)+' · '+Math.round((v.size||0)/1024)+' KB</span><button class="small" data-remove-file="'+path+'">外す</button></div>':'');
 return decoratedControl(f,path,'<input '+attr+' aria-label="'+e(f.label)+'" type="'+(alias?'text':({Integer:'number',Float:'number',Date:'date',DateTime:'datetime-local'}[f.type]||'text'))+'" value="'+(alias?e(D.inputLabel(f,v)):value)+'" '+(alias?'data-number-label="true" inputmode="'+(f.type==='Integer'?'numeric':'decimal')+'"':'')+(['Integer','Float'].includes(f.type)?' step="'+(f.type==='Float'?'any':'1')+'"'+(f.min!==undefined?' min="'+e(f.min)+'"':'')+(f.max!==undefined?' max="'+e(f.max)+'"':''):'')+'>',v);
}
function fieldHTML(f,v,path,input=D.inputState(ws.definition,formValues())){
 if(!input.visible(path))return '';
 return '<div class="form-field" data-form-path="'+e(path)+'"><label>'+e(f.label)+
  (input.required(f)?'<span class="required">必須</span>':'')+'</label>'+
  (f.description?'<span class="description">'+e(f.description)+'</span>':'')+control(f,v,path,input)+'</div>';
}
function formHTML(){
 const input=D.inputState(ws.definition,formValues());
 if(ws.definition.formLayout){
  let html='';
  for(const tab of D.formSections(ws.definition)){
   let body='';
   for(const [group,fields] of tab.groups){
    const visible=fields.filter(f=>input.visible(f.key));if(!visible.length)continue;
    const controls=visible.map(f=>fieldHTML(f,input.raw[f.key],f.key,input)).join('');
    body+=group?'<section class="form-input-group"><h4 class="group-heading">'+e(group)+'</h4>'+controls+'</section>':controls;
   }
   if(body)html+='<section class="form-section" data-form-panel="'+e(tab.name)+'"><h3 class="section-heading">'+e(tab.name)+'</h3>'+body+'</section>';
  }
  return html;
 }
 let section,group,html='';for(const f of ws.definition.fields){if(!input.visible(f.key))continue;if((f.section||'基本情報')!==section){if(section)html+='</section>';section=f.section||'基本情報';group='';html+='<section class="form-section" data-form-panel="'+e(section)+'"><h3 class="section-heading">'+e(section)+'</h3>';}if(f.group&&f.group!==group){group=f.group;html+='<div class="group-heading">'+e(group)+'</div>';}html+=fieldHTML(f,input.raw[f.key],f.key,input);}return html+(section?'</section>':'');}
function mountFormNavigation(){
 if(!$('#app [data-form-tools]'))return;
 D.mountFormNavigation($('#app'),ws.definition,ws.id+':'+view);
 if(view==='form'&&!ws.definition.formLayout)D.mountInputSections($('#app'));
}
function inputFormsHTML(){
 if(!ws.definition.fields.length){
  if(view==='definition')return '<p class="form-empty">項目を追加すると、ここで入力を試せます。</p>';
  return '<div class="form-empty"><h3>入力項目はありません</h3><p>書類をそのまま出力できます。</p>'+
   (userMode?'':'<button id="empty-add-field">入力項目を設定</button>')+'</div>';
 }
 return '<div data-form-tools></div><div data-form-content>'+formHTML()+'</div>';}
function formSignature(){return D.inputState(ws.definition,formValues()).signature();}
function requiredCounts(){const input=D.inputState(ws.definition,formValues()),fields=ws.definition.fields.filter(f=>input.visible(f.key)&&input.required(f));return {total:fields.length,filled:fields.filter(f=>{const value=input.raw[f.key];return f.type==='Union'?!!D.arrayVariant(f,value):value!==''&&value!=null&&(!Array.isArray(value)||value.length>0);}).length};}
function refreshInputForms(){
 if(continuity.defer('forms',refreshInputForms))return;const editing=continuity.capture();
 const active=document.activeElement,path=active?.dataset.input,choice=active?.dataset.choice,treeLevel=active?.dataset.treeLevel,selection=path?{start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection}:null,x=window.scrollX,y=window.scrollY;
 const tables=$$('.table-scroll[data-table-path]').map(el=>({path:el.dataset.tablePath,top:el.scrollTop,left:el.scrollLeft}));
 $$('[data-form-content]').forEach(el=>el.innerHTML=formHTML());mountFormNavigation();showInputIssues();bindForm();
 for(const saved of tables){const el=$$('.table-scroll[data-table-path]').find(el=>el.dataset.tablePath===saved.path);if(el){el.scrollTop=saved.top;el.scrollLeft=saved.left;}}
 const target=path?$$('[data-input]').find(el=>el.dataset.input===path&&el.dataset.choice===choice&&(treeLevel===undefined||el.dataset.treeLevel===treeLevel)):null;if(target){target.focus({preventScroll:true});if(selection.start!=null&&typeof target.setSelectionRange==='function')target.setSelectionRange(selection.start,selection.end,selection.direction||'none');}
 window.scrollTo(x,y);continuity.restore(editing);
}
function updateRequiredProgress(){
 if(view==='form'&&reviewActive){
  validateForm();
  // Removing an error above the tabs during pointerdown moves the target before click.
  if(!continuity.defer('validation',showInputIssues))showInputIssues();
 }
 if(ws.definition.calculations){
  const values=D.calculatedValues(ws.definition,formValues());
  for(const output of $$('[data-calculated]')){const path=output.dataset.calculated;output.textContent=D.display(dataField(path),D.get(values,path));}
 }
 const {total,filled}=requiredCounts();if($('#required-progress'))$('#required-progress').textContent=filled+' / '+total+' 必須項目';if($('#required-progress-bar'))$('#required-progress-bar').style.width=(total?filled/total*100:100)+'%';}
function dataField(path){return D.fieldAt(ws.definition,D.schemaPath(path));}
function dataAt(path){return D.get(formValues(),path);}
function setData(path,value){const parts=path.split('.');let obj=formValues();for(let i=0;i<parts.length-1;i++){obj=obj[parts[i]];if(obj?._meta){obj._meta.modifiedBy=ws.actor;obj._meta.modifiedAt=D.now();}}obj[parts.at(-1)]=value;if(!['definition','rules'].includes(view)){ws.data.modifiedBy=ws.actor;ws.data.modifiedAt=D.now();}}
function bindForm(){
 D.bindTreeInputs($('#app'),{fieldAt:dataField,valueAt:dataAt,onChange:(path,value)=>{if(D.equal(dataAt(path),value))return;const before=formSignature();mutate(()=>setData(path,value),false);if(before!==formSignature())refreshInputForms();updateRequiredProgress();}});
 $$('[data-input]:not([data-type="TreeEnum"])').forEach(el=>{const save=async()=>{const path=el.dataset.input,type=el.dataset.type;let v;
 if(['File','Image'].includes(type)){const file=el.files[0];if(!file)return;if(file.size>10*1024*1024){notify('添付ファイルは1件10MB以内にしてください');el.value='';return;}if(type==='Image'&&!['image/png','image/jpeg','image/gif','image/webp'].includes(file.type)){notify('PNG/JPEG/GIF/WebP画像を指定してください');return;}const content=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(file);});v={id:D.uid(),name:file.name,size:file.size,type:file.type,content};mutate(()=>setData(path,v));return;}
 if(type==='Union'){
  const f=dataField(path),branch=f?.fields?.find(c=>c.key===el.value);
  if(D.arrayVariant(f,dataAt(path))?.key===branch?.key&&branch)return;
  mutate(()=>setData(path,branch?{[branch.key]:D.defaultValue(branch,ws.actor)}:{}));
  return;
 }
 if(type==='MultiEnum'){v=[...document.querySelectorAll('[data-input]')].filter(x=>x.dataset.input===path&&x.checked).map(x=>x.dataset.choice);}
 else if(type==='Boolean')v=el.checked;else if(['Integer','Float'].includes(type)){
  if(el.dataset.numberLabel){const field=dataField(path);if(!field)return;v=D.parseNumberInput(field,el.value);}
  else v=el.value===''?'':Number(el.value);
 }else if(type==='RichText')v=D.sanitize(el.innerHTML);else v=el.value;
 if(!D.equal(dataAt(path),v)){const before=formSignature();mutate(()=>setData(path,v),false);if(before!==formSignature())refreshInputForms();updateRequiredProgress();}
 if(['Integer','Float'].includes(type)&&dataField(path)?.presentation){const f=dataField(path),message=D.numberInputError(f,v);el.setCustomValidity(message);el.setAttribute('aria-invalid',String(!!message||el.hasAttribute('data-review-invalid')));const hint=$$('[data-number-error]').find(x=>x.dataset.numberError===path);if(hint)hint.textContent=message;if(el.dataset.numberLabel)el.value=D.inputLabel(f,v);}
 };
 // Persist ordinary text after a pause without moving the caret or ending IME conversion.
 if(view==='form'&&['String','Text','RichText'].includes(el.dataset.type)&&!el.matches('select')){
  let timer;
  const cancel=()=>clearTimeout(timer);
  const schedule=event=>{
   cancel();
   if(event.isComposing)return;
   timer=setTimeout(()=>{if(el.isConnected&&document.activeElement===el)continuity.commitInput();},450);
  };
  el.oninput=el.oncompositionend=schedule;
  el.oncompositionstart=cancel;
 }
 if(el.isContentEditable){el.onblur=save;el.onchange=save;}else {el.onchange=save;if(el.dataset.numberLabel)el.onblur=save;}if(['Integer','Float'].includes(el.dataset.type)&&dataField(el.dataset.input)?.presentation){const message=D.numberInputError(dataField(el.dataset.input),dataAt(el.dataset.input));el.setCustomValidity(message);el.setAttribute('aria-invalid',String(!!message||el.hasAttribute('data-review-invalid')));}});
 $$('[data-rich]').forEach(b=>{b.onmousedown=ev=>ev.preventDefault();b.onclick=()=>{const el=$$('[data-input]').find(x=>x.dataset.input===b.dataset.target);el.focus();document.execCommand(b.dataset.rich,false,null);};});
 $$('[data-remove-file]').forEach(b=>b.onclick=()=>mutate(()=>setData(b.dataset.removeFile,null)));
 $$('[data-row]').forEach(b=>continuity.bindRowAction(b,()=>{const path=b.dataset.path,f=dataField(path);if(!f)return;const op=b.dataset.row,rows=dataAt(path)||[],i=Number(b.dataset.index);if(['add','copy'].includes(op)&&f.maxItems!==undefined&&rows.length>=f.maxItems)return;if(op==='delete'&&rows.length<=(f.minItems||0))return;mutate(()=>{if(!Array.isArray(dataAt(path)))setData(path,rows);if(op==='add')rows.push(D.newRow(f,ws.actor,undefined,b.dataset.variant));if(op==='copy')rows.splice(i+1,0,D.newRow(f,ws.actor,rows[i]));if(op==='delete')rows.splice(i,1);if(op==='up'&&i>0)rows.splice(i-1,0,rows.splice(i,1)[0]);if(op==='down'&&i<rows.length-1)rows.splice(i+1,0,rows.splice(i,1)[0]);if(op==='sort')rows.sort((a,c)=>{const x=a[f.sortBy],y=c[f.sortBy],v=typeof x==='number'&&typeof y==='number'?x-y:String(x??'').localeCompare(String(y??''),'ja');return f.sortDirection==='desc'?-v:v;});setData(path,rows);});}));
}
function activeDocument(){return D.renderDocument(ws.render,(view==='render'?editorDocumentId:outputDocumentId)||ws.render.defaultDocumentId);}
function activeDesign(){return D.ensureDesign(activeDocument());}
function reconcileDocuments(){const ids=new Set(ws.render.documents.map(d=>d.id));if(!ids.has(editorDocumentId))editorDocumentId=ws.render.defaultDocumentId;const available=D.availableDocuments(ws.definition,ws.render,ws.data.values);if(!available.some(d=>d.id===outputDocumentId))outputDocumentId=available.find(d=>d.id===ws.render.defaultDocumentId)?.id||available[0]?.id||ws.render.defaultDocumentId;}
function selectDocument(id){canvasController?.destroy?.();canvasController=null;canvasSelected=null;canvasRange=null;wordCellSelectionKey=null;if(view==='render')editorDocumentId=id;else outputDocumentId=id;render();}
function documentOptions(selectedId,availableOnly=false){return options((availableOnly?D.availableDocuments(ws.definition,ws.render,ws.data.values):ws.render.documents).map(d=>({value:d.id,label:d.title+' · '+D.formatNames[d.outputFormat]+(d.id===ws.render.defaultDocumentId?'（既定）':'')})),selectedId);}
function documentManager(){return '<section class="document-manager panel" aria-label="出力書類の管理"><label>編集する書類<select id="editor-document">'+documentOptions(activeDocument().id)+'</select></label><div class="button-row"><button id="document-add">＋ 書類追加</button><details class="action-menu" data-menu="document-actions"><summary>書類の操作</summary><div class="action-menu-body"><button id="document-copy">複製</button><button id="document-condition">生成条件</button><button id="document-default" title="入力画面で最初に選ぶ書類にします" '+(activeDocument().id===ws.render.defaultDocumentId?'disabled':'')+'>既定にする</button><button id="document-delete" class="danger" '+(ws.render.documents.length===1?'disabled':'')+'>削除</button></div></details></div></section>';}
function bindDocumentManager(){
 $('#editor-document').onchange=ev=>selectDocument(ev.target.value);
 $('#document-add').onclick=()=>{openModal('出力書類を追加','<label>書類名<input id="new-document-title" value="新しい書類"></label><label>出力形式<select id="new-document-format">'+options(D.formats.map(f=>({value:f,label:D.formatNames[f]})),'docx')+'</select></label><button id="document-create" class="primary">追加する</button>');$('#document-create').onclick=()=>{const title=$('#new-document-title').value.trim();if(!title){notify('書類名を入力してください');return;}const format=$('#new-document-format').value;mutate(()=>{const document=D.createOutputDocument(title,format);ws.render.documents.push(document);editorDocumentId=document.id;canvasSelected=null;canvasRange=null;});$('#modal').close();};};
 $('#document-condition').onclick=()=>openRuleEditor('target:'+activeDocument().id+':generateWhen');
 $('#document-copy').onclick=()=>mutate(()=>{const document=D.duplicateOutputDocument(activeDocument());ws.render.documents.push(document);editorDocumentId=document.id;canvasSelected=null;canvasRange=null;});
 $('#document-default').onclick=()=>mutate(()=>{ws.render.defaultDocumentId=activeDocument().id;});
 $('#document-delete').onclick=()=>{if(ws.render.documents.length<=1)return;const document=activeDocument();openModal('出力書類を削除','<p>「'+e(document.title)+'」とそのデザインを削除します。入力データは保持されます。Undoで戻せます。</p><button id="document-delete-confirm" class="danger">削除する</button>');$('#document-delete-confirm').onclick=()=>{mutate(()=>{ws.render.documents=ws.render.documents.filter(d=>d.id!==document.id);if(ws.render.defaultDocumentId===document.id)ws.render.defaultDocumentId=ws.render.documents[0].id;canvasSelected=null;canvasRange=null;});$('#modal').close();};};
}
function designInput(scope,key,label,value,type='text',extra=''){return '<label>'+e(label)+'<input data-design-scope="'+scope+'" data-design-key="'+key+'" type="'+type+'" '+(type==='checkbox'?(value?'checked':''):'value="'+e(value??'')+'"')+' '+extra+'></label>';}
function designSelect(scope,key,label,value,choices){return '<label>'+e(label)+'<select data-design-scope="'+scope+'" data-design-key="'+key+'">'+options(choices,value)+'</select></label>';}
function designSettings(f,d){const s=D.settings({...d,outputFormat:f}),input=(k,l,t='text',extra='')=>designInput('settings',k,l,s[k],t,extra);let html='<div class="property-grid">'+input('font','フォント')+input('fontSize','標準文字サイズ（pt）','number','min="1" max="96"')+input('color','文字色','color')+input('accent','見出し色','color');if(f==='docx'){html+=designSelect('settings','pageSize','用紙',s.pageSize,['A4','Letter'])+designSelect('settings','orientation','向き',s.orientation,[{value:'portrait',label:'縦'},{value:'landscape',label:'横'}]);for(const [k,l] of [['marginTop','上余白'],['marginBottom','下余白'],['marginLeft','左余白'],['marginRight','右余白']])html+=input(k,l+'（mm）','number','min="0" max="100"');html+=input('lineHeight','行間（倍率）','number','min="1" max="3" step="0.1"')+input('header','ヘッダー')+input('footer','フッター')+input('pageNumbers','ページ番号','checkbox');}if(f==='xlsx'){html+=input('sheetName','シート名')+input('columnWidths','列幅（A列からカンマ区切り）')+input('rowHeight','標準行高（pt）','number','min="10" max="400"')+input('freezeRows','先頭の固定行数','number','min="0" max="100"')+input('showGridLines','グリッド線を表示','checkbox')+input('headerFill','表の見出し背景','color')+input('printArea','印刷範囲（例：A1:H30）')+designSelect('settings','orientation','印刷の向き',s.orientation,[{value:'portrait',label:'縦'},{value:'landscape',label:'横'}]);}if(f==='pptx')html+=input('width','スライド幅（cm）','number','min="5" max="100" step="0.01"')+input('height','スライド高さ（cm）','number','min="5" max="100" step="0.01"')+input('background','スライド背景','color');return html+'</div>';}
function extraCanvasTools(f){
 let html='<div class="canvas-ribbon"><label>対象<select id="canvas-part"><option value="whole">要素全体</option><option value="label">項目名</option><option value="value">本文・値</option></select></label><button id="canvas-italic" title="斜体" data-needs-selection>斜体</button><button id="canvas-underline" title="文字の下線" data-needs-selection>下線</button><button id="canvas-strike" title="取り消し線" data-needs-selection>取消線</button><button id="canvas-clear-fill" data-needs-selection>背景なし</button><details class="ribbon-details"><summary>罫線</summary><div class="ribbon-popup"><label>色<input id="canvas-border-color" type="color" value="#172b39"></label><label>太さ（pt）<input id="canvas-border-width" type="number" min="0.1" max="10" step="0.1" value="0.5"></label><button id="canvas-border-none" data-needs-selection>なし</button><button id="canvas-border-all" data-needs-selection>全周</button><button id="canvas-border-bottom" data-needs-selection>下罫線</button></div></details>';
 if(f==='pptx')html+='<label>回転（度）<input id="canvas-rotation" type="number" min="-360" max="360" step="1" data-needs-selection></label>';
 if(f==='xlsx')html+='<button id="sheet-merge">セル結合</button><button id="sheet-unmerge">結合解除</button>';
 return html+'</div>';
}
function canvasToolbar(f) {
 if(f==='docx')return wordToolbar();
 const flows=['html','pdf','docx'].includes(f);
 return '<div id="canvas-tools" class="canvas-tools"><div class="canvas-selection"><strong id="canvas-selection">要素をクリックして選択</strong><label>表示倍率<select id="canvas-zoom">'+options([50,75,100,125,150,200].map(n=>({value:String(n),label:n+'%'})),String(canvasZoom))+'</select></label></div><div class="canvas-ribbon"><label>フォント<input id="canvas-font" type="text" data-needs-selection></label><label>文字サイズ<input id="canvas-font-size" type="number" min="1" max="96" aria-label="選択要素の文字サイズ" data-needs-selection></label><button id="canvas-bold" title="太字" aria-pressed="false" data-needs-selection>太字</button><label>文字色<input id="canvas-color" type="color" data-needs-selection></label><label>背景<input id="canvas-fill" type="color" data-needs-selection></label>'+['left','center','right'].map((a,i)=>'<button data-canvas-align="'+a+'" aria-pressed="false" data-needs-selection>'+['左揃え','中央','右揃え'][i]+'</button>').join('')+'<button data-canvas-command="duplicate" data-needs-selection>複製</button><button data-canvas-command="delete" data-needs-selection>削除</button>'+(flows&&f!=='docx'?'<button data-canvas-command="up" data-needs-selection>上へ</button><button data-canvas-command="down" data-needs-selection>下へ</button>':'')+(f==='pptx'?'<button data-canvas-command="front" data-needs-selection>前面へ</button><button data-canvas-command="back" data-needs-selection>背面へ</button><label>スライド<input id="canvas-slide" type="number" min="1" max="500" data-needs-selection></label><label class="check"><input id="canvas-snap" type="checkbox" '+(canvasSnap?'checked':'')+'>0.1cmに合わせる</label>':'')+'</div>'+extraCanvasTools(f)+'<div class="canvas-insert"><select id="canvas-insert-type" aria-label="挿入する要素">'+options([{value:'field',label:'入力項目'},{value:'table',label:'表'},{value:'heading',label:'見出し'},{value:'text',label:'固定文章'},...(f==='pptx'?[{value:'shape',label:'図形'}]:[])],'field')+'</select>'+fieldSelect('id="canvas-insert-field"',ws.definition.fields[0]?.key)+'<button id="canvas-insert" class="primary">挿入</button>'+(f==='xlsx'?'<span id="canvas-range" class="muted">セルをドラッグして範囲選択</span><button id="canvas-place" data-needs-selection>選択範囲へ配置</button>':'')+'</div>'+(f==='xlsx'?'<div class="sheet-formula-bar"><input id="sheet-address" aria-label="セルまたは範囲" value="A1"><label for="sheet-value">セル内容</label><input id="sheet-value" aria-label="選択セルの内容"><span id="sheet-binding" class="muted"></span><label>表示形式<select id="sheet-number-format">'+options([{value:'General',label:'標準'},{value:'0',label:'整数'},{value:'#,##0',label:'桁区切り'},{value:'0.00',label:'小数2桁'},{value:'0%',label:'%'}],'General')+'</select></label></div>':'')+'<p class="canvas-hint">'+(f==='pptx'?'ドラッグで移動、右下のハンドルでサイズ変更。矢印キーで微調整。':f==='xlsx'?'セルを選んで挿入。既存要素は選択範囲へ配置、または左の一覧からセルへドラッグします。':'段落や表をドラッグして並び替えます。')+'見出し・固定文章はダブルクリックで編集。Ctrl+Zで元に戻せます。</p></div>';
}
let wordInsertionUndoBase=null;
const wordScalarTypes=['String','Text','Integer','Float','Date','DateTime','Boolean','Image','File'];
const createWordField={
 types(){
  return [...wordScalarTypes.map(value=>({value,label:D.basicTypeLabel(value)})),
   ...D.availableTypes(ws.definition).filter(t=>!['Array','Table','Object','Union'].includes(t.schema?.type)).map(t=>({value:'@'+t.id,label:t.name}))];
 },
 insert(label,type){
  if(!label)throw Error('項目名を入力してください。');
  if(ws.definition.fields.some(f=>f.label.trim().normalize('NFKC')===label.normalize('NFKC')))throw Error('同じ名前の入力項目があります。上の検索結果から選んでください。');
  if(!this.types().some(choice=>choice.value===type))throw Error('入力形式を選んでください。');
  let n=ws.definition.fields.length+1;
  while(ws.definition.fields.some(f=>f.key==='field'+n))n++;
  const key='field'+n,field=D.field(key,label,type.startsWith('@')?'String':type);
  if(ws.definition.formLayout)field.section=ws.definition.formLayout.tabs[0].name;
  const add=()=>{ws.definition.fields.push(field);ws.data.values[key]=D.defaultValue(field,ws.actor);if(type.startsWith('@'))D.applyType(ws,field.id,{id:type.slice(1)});};
  const ref={type:'fieldRef',attrs:{field:key,part:$('#word-field-part').value}};
  if(canvasController?.activeEditor?.()){
   const before=D.clone(ws);
   try{
    add();wordInsertionUndoBase=before;
    if(!canvasController.command('insert',ref))throw Error('差し込む位置を本文で選んでください。');
   }catch(error){ws=publishedWs=before;queueMicrotask(render);throw error;}
   finally{wordInsertionUndoBase=null;}
  }else{
   const content=D.identifyRich({type:'doc',content:[{type:'paragraph',content:[ref]}]});
   mutate(()=>{add();activeDesign().blocks.push({id:D.uid(),type:'rich',content,text:D.richSourceText(content)});},false,false);
   queueMicrotask(render);
  }
 }
};
function wordInsertFields(){
 const scopes=canvasController?.controlScopes?.()||[],all=D.schemaEntries(ws.definition),result=all.filter(x=>!['Array','Table','Object','Union'].includes(x.field.type)&&D.wordRepeatParents(ws.definition,x.path,all).every(path=>scopes.includes(path)));
 return result.map(x=>({value:x.path,label:D.wordFieldName(ws.definition,x.path)+(scopes.some(p=>x.path.startsWith(p+'.'))?'（この1件の値）':'')}));
}
function syncWordInsertion(){
 const select=$('#canvas-insert-field');if(!select||activeDocument().outputFormat!=='docx')return;
 const choices=wordInsertFields(),signature=JSON.stringify(choices);
 if(select.dataset.choices!==signature){const previous=select.value;select.innerHTML=options(choices,previous);select.value=previous;select.dataset.choices=signature;}
 select._fieldPicker?.refresh();
 const part=$('#word-field-part');
 const example=$('#word-binding-example'),jump=$('#word-binding-definition');
 if(jump){jump.hidden=!select.value;jump.textContent='この項目の要件を開く';}
 if(example){
  const inItem=(canvasController?.controlScopes?.()||[]).some(path=>select.value.startsWith(path+'.'));
  const f=D.richFieldAt(ws.definition,select.value),value=D.get(ws.data.values,select.value),text=f?D.display(f,value):'';
  example.textContent=!select.value?'入力画面で記入した値を、本文の選択位置に差し込みます。「入力項目を検索」で既存の項目を探すか、新しい項目を作ってください。':part?.value==='label'?'入力値の代わりに、項目名「'+(f?.label||'')+'」を差し込みます。':inItem?'この位置に、くり返し中のデータ1件分の値が入ります。':'入力画面で記入した値が入ります'+(text?'。現在の値：'+String(text).slice(0,45):'。未入力なら空欄になります。');
 }
 const control=canvasController?.control?.();$('#word-range-tools').hidden=!control;if(control)$('#word-range-label').textContent=D.wordControlLabel({type:control.type,attrs:control.attrs},ws.definition);
}
function openWordSettings(title,html){if(wordWorkspaceUI)return wordWorkspaceUI.openSettings(title,html);openModal(title,html);return $('#modal-body');}
function closeWordSettings(){if(wordWorkspaceUI)wordWorkspaceUI.closeSettings();else $('#modal').close();}
function mountWordChoice(id,label,scopes){
 return D.mountFieldPicker($('#'+id),{inline:true,label,definition:()=>ws.definition,scopes:scopes||(()=>canvasController?.controlScopes?.()||[])});
}
function wordCollectionChoices(scopes=[],current){
 const def=ws.definition,all=D.allFields(def),active=scopes.filter(path=>path!==current);
 return all.filter(x=>{
  const source=D.wordRepeatSource(def,x.path);
  return source&&!active.some(path=>D.wordRepeatSource(def,path)?.path===source.path)&&D.wordRepeatParents(def,source.path,all).every(path=>active.includes(path));
 }).map(x=>({value:x.path,label:D.wordFieldName(def,x.path)}));
}
function openWordRowRepeat(){
 const controller=canvasController,info=controller?.rowRepeatInfo?.();if(!info)return;const saved=controller.capture(),scopes=(controller.controlScopes?.()||[]).filter(p=>p!==info.field),choices=wordCollectionChoices(scopes,info.field);
 openWordSettings(info.group?'明細行のくり返しを変更':'表の明細行をくり返す','<p>指定した行を1件分として、入力データの件数に応じて増やします。見出しや合計など、指定外の行はそのまま残します。</p><div class="property-grid"><label>開始行<input id="word-repeat-row-from" type="number" min="1" max="'+info.total+'" value="'+(info.from+1)+'"></label><label>終了行<input id="word-repeat-row-to" type="number" min="1" max="'+info.total+'" value="'+info.to+'"></label></div><p class="muted">表の上から数えた行番号です。複数行を指定すると、そのまとまりを1件分にします。</p><label>件数の元になる要件の項目<select id="word-row-repeat-field">'+options(choices,info.field||choices[0]?.value)+'</select></label><p class="word-control-example">明細セルには、選んだ項目の子項目を差し込めます。行ごとに型を選ぶ配列では、選んだ型の行だけを出力します。0件なら指定行だけを省きます。縦結合は結合全体を指定してください。</p><p id="word-row-repeat-error" class="error-text" role="alert"></p><div class="button-row"><button id="word-row-repeat-apply" class="primary" '+(!choices.length?'disabled':'')+'>明細行に設定</button>'+(info.group?'<button id="word-row-repeat-remove">くり返しを解除して行を残す</button>':'')+'</div>'+(!choices.length?'<p>要件定義に配列または表の項目を追加してください。</p>':''));
 mountWordChoice('word-row-repeat-field','明細行に使う要件の項目',()=>scopes);
 $('#word-row-repeat-apply').onclick=()=>{
  const from=Number($('#word-repeat-row-from').value)-1,to=Number($('#word-repeat-row-to').value),field=$('#word-row-repeat-field').value;
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>info.total||from>=to){$('#word-row-repeat-error').textContent='開始行から終了行までを、表の行数内で指定してください';return;}if(!field)return;
  if(canvasController!==controller){notify('編集対象が変わりました。明細行を選び直してください');return;}controller.restore(saved);
  if(controller.setRowRepeat({from,to,field})){closeWordSettings();syncCanvasTools();}
 };
 if($('#word-row-repeat-remove'))$('#word-row-repeat-remove').onclick=()=>{if(canvasController!==controller)return;controller.restore(saved);if(controller.setRowRepeat({from:info.from,to:info.to,remove:true})){closeWordSettings();syncCanvasTools();}};
}
function openWordControl(type){
 const controller=canvasController;if(!controller)return;const current=type?null:controller.control?.();type=type||current?.type;if(!type)return;
 const saved=controller.capture?.(),attrs=current?.attrs||{},isRepeat=type==='repeatBlock';
 const finish=(next,mode='insert')=>{if(canvasController!==controller){notify('編集対象が変わりました。範囲を選び直してください');return;}closeWordSettings();if(saved)controller.restore(saved);if(!controller.setControl(type,next,mode)){notify('選択した範囲に適用できません。段落または表を選択してください');}syncCanvasTools();};
 if(isRepeat){const scopes=controller.controlScopes?.()||[],choices=wordCollectionChoices(scopes,current?.attrs.field);
  openWordSettings(current?'くり返す内容の設定':'件数分くり返す','<p class="muted">'+(saved&&!controller.activeEditor()?.state.selection.empty?'対象：選択した段落・表をひとまとまりにして、データ1件につき1回出力します。':'対象：カーソル位置に、1件分の文章・表を書き込む枠を追加します。')+'</p><div class="word-control-example"><strong>例：経費が3件ある場合</strong><p>「品名：［経費 › 品名］　金額：［経費 › 金額］」という1件分の段落を書けば、品名と金額を入れ替えて3回出力します。表を入れた場合は、その表全体を3回出力します。</p></div><label>件数の元になる要件の項目（配列・表）<select id="word-repeat-field">'+options(choices,attrs.field||choices[0]?.value)+'</select></label><p class="muted">枠の内側が「1件分の内容」です。行ごとに型を選ぶ配列では「明細 › 物品」のように型を選ぶと、その型の行だけを繰り返します。0件なら出力しません。「続きを外に書く」で通常の本文へ戻ります。</p><button id="word-range-apply" class="primary" '+(!choices.length?'disabled':'')+'>'+(current?'変更を適用':saved&&!controller.activeEditor()?.state.selection.empty?'選択した内容に設定':'文章を書く枠を追加')+'</button>'+(!choices.length?'<p class="muted">要件定義で配列または表を追加してください。</p>':''));mountWordChoice('word-repeat-field','くり返しに使う要件の項目');if(controller.rowRepeatInfo?.()){const shortcut=document.createElement('button');shortcut.type='button';shortcut.textContent='表の明細行を増やす場合はこちら';shortcut.onclick=()=>{controller.restore(saved);openWordRowRepeat();};(wordWorkspaceUI?.settingsBody()||$('#modal-body')).prepend(shortcut);}$('#word-range-apply').onclick=()=>finish({field:$('#word-repeat-field').value},current?'update':'insert');return;
 }
 const condition=attrs.when,fields=D.conditionFields(ws.definition),first=fields[0]?.path,simple=D.simpleCondition(ws.definition,condition)||{field:first},nodes=D.ruleGraph(ws.definition).nodes.filter(n=>D.ruleNodeType(ws.definition,n)==='boolean'),mode=condition?.nodeId&&!D.simpleCondition(ws.definition,condition)?condition.nodeId:'simple';
 openWordSettings(current?'表示条件の設定':'条件で表示を切り替える','<p class="muted">対象：選択した段落・表、またはカーソル位置に追加する枠の内側。条件に一致するときだけ、ひとまとまりで出力します。</p><div class="word-control-example"><strong>例：「進捗」が「完了」のときだけ</strong><p>「完了日：［完了日］」という段落を対象にします。「完了」なら段落を表示し、それ以外なら段落ごと省きます。</p></div><label>表示する条件<select id="word-condition-mode">'+options([{value:'simple',label:'入力項目の値が一致するとき'},...nodes.map(n=>({value:n.id,label:'既存の条件：'+(n.label||D.ruleTypes[n.type]||n.id)}))],mode)+'</select></label><div id="word-condition-simple"><label>判定に使う要件の項目<select id="word-condition-field">'+options(fields.map(x=>({value:x.path,label:D.wordFieldName(ws.definition,x.path)})),simple.field||first)+'</select></label><label>この値に一致したとき<div id="word-condition-value-wrap">'+conditionValueHTML('word-condition',simple)+'</div></label></div><p class="muted">枠の内側が表示・非表示を切り替える対象です。書類全体の入力値を使って判定します。条件に一致しなければ、内側の文章・表をすべて省きます。</p><button id="word-range-apply" class="primary">'+(current?'変更を適用':saved&&!controller.activeEditor()?.state.selection.empty?'選択した内容に設定':'文章を書く枠を追加')+'</button>');
 mountWordChoice('word-condition-field','表示条件に使う要件の項目');
 const refresh=()=>{$('#word-condition-simple').hidden=$('#word-condition-mode').value!=='simple';$('#word-range-apply').disabled=$('#word-condition-mode').value==='simple'&&!fields.length;};$('#word-condition-mode').onchange=refresh;refresh();
 $('#word-condition-field').onchange=()=>{const field=$('#word-condition-field').value;$('#word-condition-value-wrap').innerHTML=conditionValueHTML('word-condition',{field});};
 $('#word-range-apply').onclick=()=>{let when;if($('#word-condition-mode').value!=='simple')when={nodeId:$('#word-condition-mode').value};else{const field=$('#word-condition-field').value,f=D.fieldAt(ws.definition,field),el=$('#word-condition-value');let equals=el.value;if(f?.type==='TreeEnum')equals=JSON.parse(equals);else if(f?.type==='Boolean')equals=equals==='true';else if(['Integer','Float'].includes(f?.type)){equals=el.valueAsNumber;if(!Number.isFinite(equals)||f.type==='Integer'&&!Number.isInteger(equals)){notify('条件の値に'+(f.type==='Integer'?'整数':'数値')+'を入力してください');return;}}when={field,equals};}finish({when},current?'update':'insert');};
}

function wordToolbar(){
 const cmd=(name,label,title=label)=>'<button type="button" data-word-command="'+name+'" aria-label="'+e(title)+'" title="'+e(title)+'"'+(['bulletList','orderedList','subscript','superscript'].includes(name)?' aria-pressed="false"':'')+'>'+label+'</button>';
 const toggle=(key,label,title)=>'<button id="canvas-'+key+'" type="button" aria-label="'+title+'" title="'+title+'" aria-pressed="false" data-needs-selection>'+label+'</button>';
 const border=(key,label)=>'<button type="button" data-word-border="'+key+'">'+label+'</button>';
 return '<div id="canvas-tools" class="canvas-tools word-toolbar" role="region" aria-label="Word編集ツール"><div class="canvas-selection"><strong id="canvas-selection">本文をクリックして文章を入力</strong><button id="word-write" type="button">本文を書く</button><label>表示倍率<select id="canvas-zoom">'+options([50,75,100,125,150,200].map(n=>({value:String(n),label:n+'%'})),String(canvasZoom))+'</select></label></div>'+
 '<div class="word-toolbar-row" role="toolbar" aria-label="書式"><div class="word-tool-group" aria-label="編集履歴">'+cmd('undo','↶','本文の編集を元に戻す（Ctrl+Z）')+cmd('redo','↷','本文の編集をやり直す（Ctrl+Shift+Z）')+'</div><div class="word-tool-group"><select id="word-heading" aria-label="段落スタイル">'+options(D.wordStyleOptions(activeDesign()),'paragraph')+'</select><input id="canvas-font" list="word-fonts" aria-label="フォント" data-needs-selection><datalist id="word-fonts">'+['Yu Gothic','Meiryo','Arial','Times New Roman','Calibri'].map(f=>'<option value="'+f+'">').join('')+'</datalist><input id="canvas-font-size" type="number" min="1" max="96" aria-label="選択要素の文字サイズ" title="文字サイズ（pt）" data-needs-selection></div>'+
 '<div class="word-tool-group">'+toggle('bold','<b>B</b>','太字（Ctrl+B）')+toggle('italic','<i>I</i>','斜体（Ctrl+I）')+toggle('underline','<u>U</u>','下線（Ctrl+U）')+toggle('strike','<s>S</s>','取り消し線')+cmd('subscript','x<sub>2</sub>','下付き文字')+cmd('superscript','x<sup>2</sup>','上付き文字')+'</div><div class="word-tool-group"><label title="文字色">文字色<input id="canvas-color" type="color" aria-label="文字色" data-needs-selection></label><label title="文字の背景色">蛍光ペン<input id="canvas-fill" type="color" aria-label="文字の背景色" data-needs-selection></label><button id="canvas-clear-fill" data-needs-selection title="文字の背景を解除">背景なし</button>'+cmd('clear','書式解除','選択文字の書式を解除')+'</div></div>'+
 '<div class="word-toolbar-row" role="toolbar" aria-label="段落と挿入"><div class="word-tool-group">'+['left','center','right','justify'].map((a,i)=>'<button data-canvas-align="'+a+'" aria-pressed="false" data-needs-selection>'+['左揃え','中央','右揃え','両端揃え'][i]+'</button>').join('')+cmd('bulletList','• 箇条書き')+cmd('orderedList','1. 番号')+cmd('outdent','←','リストのインデントを減らす')+cmd('indent','→','リストのインデントを増やす')+cmd('pageBreak','改ページ')+'</div>'+D.wordParagraphTools()+'<details class="word-merge-tools ribbon-details"><summary>差し込み・制御</summary><div class="ribbon-popup"><div class="word-tool-group word-insertion"><select id="canvas-insert-field" aria-label="挿入項目"></select><select id="word-field-part" aria-label="項目の差込内容"><option value="value">入力値</option><option value="label">項目名</option></select><button id="canvas-insert" class="primary" disabled>カーソル位置に差し込む</button></div><div class="button-row"><button id="word-repeat-insert">繰り返し範囲</button><button id="word-condition-insert">条件付き範囲</button></div></div></details>'+
 '<details class="ribbon-details"><summary>表の操作</summary><div class="ribbon-popup word-table-insert"><strong id="word-table-size">表を挿入</strong><div class="word-table-grid" role="group" aria-label="表の行列数を選択">'+Array.from({length:48},(_,i)=>{const rows=Math.floor(i/8)+1,cols=i%8+1;return '<button type="button" data-word-grid="'+rows+','+cols+'" aria-label="'+rows+'行 '+cols+'列の表を挿入" title="'+rows+'行 '+cols+'列"></button>';}).join('')+'</div><div class="word-table-dimensions"><label>行<input id="word-table-rows" type="number" min="1" max="20" value="2"></label><label>列<input id="word-table-cols" type="number" min="1" max="20" value="2"></label><button data-word-command="table">表を挿入</button></div></div></details></div>'+
 '<div id="word-table-tools" class="word-table-context" hidden><div class="word-toolbar-row" role="toolbar" aria-label="表の構造"><strong>表・セル</strong><div class="word-tool-group">'+[['row','行を追加'],['column','列を追加'],['merge','結合'],['split','分割'],['deleteRow','行を削除'],['deleteColumn','列を削除'],['headerRow','見出し行'],['headerColumn','見出し列']].map(([k,l])=>cmd(k,l)).join('')+'</div><button id="word-row-repeat" type="button">この行をくり返す</button><details class="ribbon-details"><summary>セルの設定</summary><div class="ribbon-popup"><label>セル内余白（px）<input id="word-cell-padding" type="number" min="0" max="100" value="6"></label><label>縦位置<select id="word-cell-valign"><option value="top">上</option><option value="middle">中央</option><option value="bottom">下</option></select></label>'+cmd('cellStyles','セルへ適用')+'<label>セル背景<input id="word-cell-fill" type="color" value="#ffffff"></label><label class="check"><input id="word-cell-transparent" type="checkbox">透明</label>'+cmd('cellFill','背景を適用')+'</div></details></div>'+
 '<div class="word-toolbar-row word-border-tools" role="toolbar" aria-label="表の罫線"><label>罫線の対象<select id="word-border-scope"><option value="selection">選択セル</option><option value="table">表全体</option></select></label><label>色<input id="word-border-color" type="color" value="#172b39"></label><label>太さ<select id="word-border-width">'+options([.5,1,1.5,2,3].map(n=>({value:String(n),label:n+' pt'})), '0.5')+'</select></label><select id="word-border-style" aria-label="罫線の種類">'+options([{value:'single',label:'実線'},{value:'dashed',label:'破線'},{value:'dotted',label:'点線'},{value:'double',label:'二重線'}],'single')+'</select><div class="word-tool-group">'+[['top','上辺'],['bottom','下辺'],['left','左辺'],['right','右辺']].map(([k,l])=>border(k,l)).join('')+'</div><label class="check"><input id="word-border-erase" type="checkbox">指定した辺を消す</label><details class="ribbon-details"><summary>まとめて指定</summary><div class="ribbon-popup">'+border('outer','外枠だけ')+border('inside','内側だけ')+border('all','すべて')+border('none','なし')+[['horizontal','内側の横'],['vertical','内側の縦']].map(([k,l])=>border(k,l)).join('')+'</div></details></div><p class="canvas-hint">Shift＋クリックまたはドラッグで複数セルを選択。Tabで次のセルへ移動。点線は編集用のガイドで、出力されません。</p></div>'+
 '<div id="word-range-tools" class="word-range-tools" hidden><strong id="word-range-label"></strong><div class="button-row"><button id="word-range-edit">くり返し・表示条件を変更</button><button id="word-range-unwrap">設定を解除して内容を残す</button><button id="word-range-delete" class="danger">内容ごと削除</button>'+cmd('exitRange','このまとまりの外へ')+'</div></div><div id="word-block-tools" class="canvas-ribbon" hidden><label>対象<select id="canvas-part"><option value="whole">要素全体</option><option value="label">項目名</option><option value="value">本文・値</option></select></label><details class="ribbon-details"><summary>要素の罫線</summary><div class="ribbon-popup"><input id="canvas-border-color" type="color" value="#172b39" aria-label="要素の罫線色"><input id="canvas-border-width" type="number" value="0.5" min="0.1" max="10" step="0.1" aria-label="要素の罫線の太さ"><button id="canvas-border-none">なし</button><button id="canvas-border-all">全周</button><button id="canvas-border-bottom">下罫線</button></div></details><button data-canvas-command="duplicate">要素を複製</button><button data-canvas-command="delete">要素を削除</button></div><p class="canvas-hint">紙面にそのまま文章を入力できます。Enterで段落、Shift＋Enterで改行。項目や繰り返しは「差し込み・制御」から挿入します。</p></div>';
}
function styleForSelection(){const b=selectedDesignBlock(),s=D.settings({...activeDesign(),outputFormat:activeDocument().outputFormat||'html'});const editor=canvasController?.activeEditor?.();if(editor){const attrs=editor.getAttributes('textStyle'),st=D.blockStyle(b||{},s);return {...st,...Object.fromEntries(['bold','italic','underline','strike'].map(k=>[k,editor.isActive(k)])),font:attrs.fontFamily||st.font,align:editor.getAttributes(editor.isActive('heading')?'heading':'paragraph').textAlign||st.align,fontSize:attrs.fontSize?parseFloat(attrs.fontSize)*(attrs.fontSize.endsWith('px')?.75:1):editor.isActive('heading')?[22,18,16,14,12,11][Math.max(0,Math.min(5,(editor.getAttributes('heading').level||1)-1))]:st.fontSize,color:attrs.color||st.color,fill:attrs.backgroundColor||null};}if((activeDocument().outputFormat||'html')==='xlsx'&&canvasRange){const cell=D.colName(canvasRange.col)+canvasRange.row;return D.excelModel(ws.definition,{...activeDesign(),outputFormat:'xlsx'},ws.data.values).cells.find(c=>D.colName(c.col)+c.row===cell)?.style||D.blockStyle({},s);}return b?D.blockStyle(b,s,canvasPart):null;}
function selectedDesignBlock(){return activeDesign().blocks.find(b=>b.id===canvasSelected);}
function syncCanvasTools(){
 const toolbar=$('#canvas-tools');if(!toolbar)return;
 const b=selectedDesignBlock(),f=activeDocument().outputFormat||'html',s=D.settings({...activeDesign(),outputFormat:f});
 $('#canvas-selection').textContent=b?({heading:'見出し',text:'固定文章',rich:'文章・表',shape:'図形',field:'入力項目',table:'表',pagebreak:'改ページ'}[b.type])+'：'+String(b.text||D.fieldAt(ws.definition,b.field)?.label||'').split('\n')[0].slice(0,60):'要素をクリックして選択';
 $$('[data-needs-selection]').forEach(el=>el.disabled=!b&&!(f==='xlsx'&&canvasRange)&&!(f==='docx'&&canvasController?.activeEditor?.()));
 if($('#canvas-part')){$('#canvas-part').value=canvasPart;$('#canvas-part').disabled=!b||!['field','table'].includes(b.type)||f==='xlsx';}
 const selectedStyle=styleForSelection();if(selectedStyle){if(document.activeElement!==$('#canvas-font'))$('#canvas-font').value=selectedStyle.font;if(document.activeElement!==$('#canvas-font-size'))$('#canvas-font-size').value=selectedStyle.fontSize;$('#canvas-color').value=selectedStyle.color||s.color;$('#canvas-fill').value=selectedStyle.fill||'#ffffff';for(const key of ['bold','italic','underline','strike'])$('#canvas-'+key)?.setAttribute('aria-pressed',String(!!selectedStyle[key]));$$('[data-canvas-align]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.canvasAlign===selectedStyle.align)));if($('#canvas-slide'))$('#canvas-slide').value=b?.layout?.slide||1;if($('#canvas-rotation')){$('#canvas-rotation').value=b?.layout?.rotation||0;$('#canvas-rotation').disabled=!b||b.type==='table';}}
 $$('[data-drag-block]').forEach(el=>el.classList.toggle('canvas-selected',el.dataset.dragBlock===canvasSelected));
 if(canvasRange&&$('#canvas-range'))$('#canvas-range').textContent=D.colName(canvasRange.col)+canvasRange.row+':'+D.colName(canvasRange.endCol)+canvasRange.endRow;
 if($('#canvas-place'))$('#canvas-place').disabled=!b||!canvasRange;
 if(f==='xlsx'){for(const button of $$('[data-canvas-command]'))button.disabled=!b;if($('#sheet-merge'))$('#sheet-merge').disabled=!canvasRange;if($('#sheet-unmerge'))$('#sheet-unmerge').disabled=!canvasRange;}
 if(f==='docx'){if(canvasController?.activeEditor?.())$('#canvas-selection').textContent='本文を編集中';syncWordInsertion();const editor=canvasController?.activeEditor?.(),inTable=!!editor?.isActive('table');$('#word-table-tools').hidden=!inTable;const rowRepeat=canvasController?.rowRepeatInfo?.();$('#word-row-repeat').textContent=rowRepeat?.group?'明細行のくり返しを変更':'この行をくり返す';$('#word-block-tools').hidden=!!editor||!b;$('#word-heading').disabled=!editor;for(const [id,key,fallback] of [['word-line-height','lineHeight',1.5],['word-space-before','spaceBefore',0],['word-space-after','spaceAfter',8]]){const el=$('#'+id);el.disabled=!editor;if(editor&&document.activeElement!==el)el.value=editor.getAttributes(editor.isActive('heading')?'heading':'paragraph')[key]??fallback;}if(editor&&document.activeElement!==$('#word-heading'))$('#word-heading').value=editor.isActive('heading')?String(editor.getAttributes('heading').level):'paragraph';for(const el of $$('[data-word-command]')){const op=el.dataset.wordCommand;el.disabled=op==='table'?false:!canvasController?.canCommand?.(op);if(['bulletList','orderedList','subscript','superscript'].includes(op))el.setAttribute('aria-pressed',String(!!editor?.isActive(op)));}for(const el of $$('[data-word-border]'))el.disabled=!inTable;const a=editor?.getAttributes(editor.isActive('tableHeader')?'tableHeader':'tableCell')||{};const cellKey=inTable?b?.id+':'+a.id:null;if(inTable&&cellKey!==wordCellSelectionKey){for(const [id,value] of [['word-cell-padding',a.padding??6],['word-cell-valign',a.valign||'top'],['word-cell-fill',a.fill||'#ffffff'],['word-cell-transparent',!a.fill]]){const el=$('#'+id);if(document.activeElement!==el){if(el.type==='checkbox')el.checked=value;else el.value=value;}}}wordCellSelectionKey=cellKey;}
 if(f==='xlsx'&&canvasRange){const key=D.colName(canvasRange.col)+canvasRange.row,model=D.excelModel(ws.definition,{...activeDesign(),outputFormat:'xlsx'},ws.data.values),cell=model.cells.find(c=>c.row===canvasRange.row&&c.col===canvasRange.col),block=activeDesign().blocks.find(b=>b.id===cell?.blockId),bound=!!block&&!['text','heading','rich'].includes(block.type);if(document.activeElement!==$('#sheet-address'))$('#sheet-address').value=key+(canvasRange.endRow!==canvasRange.row||canvasRange.endCol!==canvasRange.col?':'+D.colName(canvasRange.endCol)+canvasRange.endRow:'');if(document.activeElement!==$('#sheet-value'))$('#sheet-value').value=cell?.value??'';$('#sheet-value').readOnly=bound;$('#sheet-binding').textContent=bound?'入力フォームに連動':'';if(document.activeElement!==$('#sheet-number-format'))$('#sheet-number-format').value=cell?.style?.numberFormat||'General';}
 // Preserve the inspector while updating coordinates after a drag, resize or range placement.
 $$('[data-block]').forEach(el=>{const block=activeDesign().blocks.find(x=>x.id===el.dataset.block);if(!block)return;const value=D.get(block,el.dataset.property);if(value===undefined)return;if(el.type==='checkbox')el.checked=value;else if(document.activeElement!==el)el.value=value;});
 if(f==='docx'){wordFormatUI?.sync();wordWorkspaceUI?.sync();}
}
function selectCanvasBlock(id,fromSurface=false){canvasSelected=id;if(!fromSurface)canvasController?.select(id,false);syncCanvasTools();}
function canvasChange(change){
 const d=activeDesign(),b=d.blocks.find(x=>x.id===change.id),f=activeDocument().outputFormat||'html';
 if(f==='docx'&&change.kind==='wordDocument'){mutate(()=>{d.blocks=change.blocks;canvasSelected=change.selectedId;},false,false,wordInsertionUndoBase);syncCanvasTools();return;}
 if(['cellValue','columnWidths','rowHeight'].includes(change.kind)){mutate(()=>{if(change.kind==='cellValue'){d.cellValues=d.cellValues||{};if(change.value==='')delete d.cellValues[change.cell];else d.cellValues[change.cell]=change.value;}if(change.kind==='columnWidths')d.columnWidths={...d.columnWidths,...change.values};if(change.kind==='rowHeight')d.rowHeights={...d.rowHeights,[change.row]:change.height};},false,!change.live);if(change.kind==='cellValue')syncCanvasTools();return;}
 if(!b&&f==='docx'&&change.kind==='rich'){mutate(()=>{d.blocks.splice(change.beforeId?Math.max(0,d.blocks.findIndex(x=>x.id===change.beforeId)):d.blocks.length,0,{id:change.id,type:'rich',content:change.content,text:D.richSourceText(change.content)});canvasSelected=change.id;},false,false);syncCanvasTools();return;}if(!b)return;let layout;
 if(change.kind==='range'){layout=D.rangeLayout(b,change.range);const candidate=D.clone(d);Object.assign(candidate.blocks.find(x=>x.id===b.id),{layout});try{D.excelModel(ws.definition,{...candidate,outputFormat:f},ws.data.values);}catch(err){notify(err.message);return;}}
 mutate(()=>{
  if(change.kind==='layout')b.layout=change.layout;
  if(change.kind==='text'){b.text=change.value;delete b.content;}
  if(change.kind==='rich'){b.content=change.content;b.text=D.richSourceText(change.content);}
  if(change.kind==='range')b.layout=layout;
  if(change.kind==='reorder')d.blocks=D.reorderDesignBlocks(d.blocks,change.id,change.target,change.after);
 },change.kind==='reorder',!change.live);
 syncCanvasTools();
}
function canvasStyle(key,value,keepFocus=false){
 const d=activeDesign(),f=activeDocument().outputFormat||'html',b=selectedDesignBlock(),patch=typeof key==='object'?key:{[key]:value};
 if(f==='docx'&&canvasController?.activeEditor?.()){if(typeof key!=='object'&&canvasController.command(key,value,{keepFocus}))return;}
 if(f==='xlsx'&&canvasRange){mutate(()=>{d.cellStyles=d.cellStyles||{};for(let row=canvasRange.row;row<=canvasRange.endRow;row++)for(let col=canvasRange.col;col<=canvasRange.endCol;col++){const cell=D.colName(col)+row;d.cellStyles[cell]={...d.cellStyles[cell],...patch};}},false,false);canvasController?.applyStyles?.();syncCanvasTools();return;}
 if(!b)return;const scope=canvasPart==='label'?'labelStyle':canvasPart==='value'&&b.type==='field'?'valueStyle':'style';mutate(()=>{b[scope]=b[scope]||{};Object.assign(b[scope],patch);},false);syncCanvasTools();
}
function canvasCommand(command){
 if(activeDocument().outputFormat==='docx'&&canvasController?.blockCommand?.(command,canvasSelected))return;
 if(command==='undo'||command==='redo'){$('#'+command).click();return;}
 const d=activeDesign(),b=selectedDesignBlock();if(!b)return;const i=d.blocks.indexOf(b),f=activeDocument().outputFormat||'html';let excelLast; if(command==='duplicate'&&f==='xlsx'){try{excelLast=D.excelModel(ws.definition,{...d,outputFormat:f},ws.data.values).lastRow;}catch(err){notify(err.message);return;}}
 mutate(()=>{
  if(command==='delete'){d.blocks.splice(i,1);canvasSelected=null;}
  if(command==='duplicate'){
   const copy=D.clone(b);copy.id=D.uid();if(copy.content)copy.content=D.identifyRich(copy.content,true);
   if(f==='pptx')copy.layout=D.adjustDesignBox(copy.layout,0.4,0.4,D.settings({...d,outputFormat:f}));
   if(f==='xlsx'){const pos=D.cellPosition(b.layout?.cell)||{col:1};copy.layout={...copy.layout,cell:D.colName(pos.col)+(excelLast+2)};}
   d.blocks.splice(i+1,0,copy);canvasSelected=copy.id;
  }
  if(['up','down','front','back'].includes(command)){const j=command==='up'?Math.max(0,i-1):command==='down'?Math.min(d.blocks.length-1,i+1):command==='front'?d.blocks.length-1:0;d.blocks.splice(i,1);d.blocks.splice(j,0,b);}
 });
}
function bindCanvasTools(){
 if(!$('#canvas-tools'))return;
 $('#canvas-zoom').onchange=ev=>{canvasZoom=Number(ev.target.value);updatePreview();};
 $('#canvas-font').onchange=ev=>canvasStyle('font',ev.target.value,true);const fontSizeInput=$('#canvas-font-size');const applyFontSize=ev=>{const n=Number(ev.target.value);if(ev.target.value!==''&&n>=1&&n<=96&&Number.isFinite(n)){canvasStyle('fontSize',n,true);fontSizeInput.dataset.applied=ev.target.value;}};fontSizeInput.oninput=applyFontSize;fontSizeInput.onchange=ev=>{if(fontSizeInput.dataset.applied!==ev.target.value)applyFontSize(ev);};fontSizeInput.addEventListener('blur',()=>{delete fontSizeInput.dataset.applied;syncCanvasTools();});fontSizeInput.onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();applyFontSize(ev);canvasController?.write?.();}};
 $('#canvas-color').onchange=ev=>canvasStyle('color',ev.target.value,true);$('#canvas-fill').onchange=ev=>canvasStyle('fill',ev.target.value,true);
 for(const key of ['bold','italic','underline','strike'])$('#canvas-'+key).onclick=()=>canvasStyle(key,!styleForSelection()?.[key]);
 $('#canvas-part').onchange=ev=>{canvasPart=ev.target.value;syncCanvasTools();};$('#canvas-clear-fill').onclick=()=>canvasStyle('fill',null);
 $('#canvas-border-none').onclick=()=>canvasStyle({border:'none',bottomBorder:'none'});$('#canvas-border-all').onclick=()=>canvasStyle('border',$('#canvas-border-color').value);$('#canvas-border-bottom').onclick=()=>canvasStyle('bottomBorder',$('#canvas-border-color').value);$('#canvas-border-width').onchange=ev=>canvasStyle('borderWidth',Number(ev.target.value));
 if($('#canvas-rotation'))$('#canvas-rotation').onchange=ev=>{const b=selectedDesignBlock();if(b&&b.type!=='table')canvasChange({kind:'layout',id:b.id,layout:{...b.layout,rotation:Number(ev.target.value)}});};
 $$('[data-canvas-align]').forEach(el=>el.onclick=()=>canvasStyle('align',el.dataset.canvasAlign));
 $$('[data-canvas-command]').forEach(el=>el.onclick=()=>canvasCommand(el.dataset.canvasCommand));
 if($('#canvas-snap'))$('#canvas-snap').onchange=ev=>{canvasSnap=ev.target.checked;updatePreview();};
 if($('#canvas-slide'))$('#canvas-slide').onchange=ev=>{const b=selectedDesignBlock(),n=Number(ev.target.value);if(b&&Number.isInteger(n)&&n>=1&&n<=500)canvasChange({kind:'layout',id:b.id,layout:{...b.layout,slide:n}});};
 if($('#canvas-place'))$('#canvas-place').onclick=()=>{if(canvasSelected&&canvasRange)canvasChange({kind:'range',id:canvasSelected,range:canvasRange});};
 const insertKind=$('#canvas-insert-type');
 if(insertKind)insertKind.onchange=()=>{
  const type=insertKind.value,select=$('#canvas-insert-field');
  select.disabled=!['field','table'].includes(type);
  select.innerHTML=options(D.allFields(ws.definition).filter(x=>type==='table'?['Table','Array'].includes(x.field.type):!['Table','Array','Object'].includes(x.field.type)).map(x=>({value:x.path,label:x.field.label})),undefined);
 };
 $('#canvas-insert').onmousedown=ev=>{if(canvasController?.activeEditor?.())ev.preventDefault();};
 $('#canvas-insert').onclick=()=>{
  const d=activeDesign(),f=activeDocument().outputFormat||'html',type=f==='docx'?'field':insertKind.value,b={id:D.uid(),type};
  if(['field','table'].includes(type)){b.field=$('#canvas-insert-field').value;if(!b.field){notify('配置する項目を選択してください');return;}}
  if(f==='docx'){
   const fieldRef={type:'fieldRef',attrs:{field:b.field,part:$('#word-field-part').value}};
   if(canvasController?.activeEditor?.()){
    canvasController.command('insert',fieldRef);
    return;
   }
   b.type='rich';
   b.content=D.identifyRich({type:'doc',content:[{type:'paragraph',content:[fieldRef]}]});
   b.text=D.richSourceText(b.content);
   delete b.field;
  }else if(type==='shape'){b.shape='rect';b.style={border:'#172b39',fill:null};}else if(!['field','table'].includes(type))b.text=type==='heading'?'新しい見出し':'文章を入力';
  if(f==='pptx'){const page=D.settings({...d,outputFormat:f}),source=selectedDesignBlock()?.layout;b.layout={slide:source?.slide||1,x:1.6,y:3,w:Math.min(12,page.width-1.6),h:Math.min(type==='table'?5:2.5,page.height-3)};}
  if(f==='xlsx'){
   if(canvasRange)b.layout=D.rangeLayout(b,canvasRange);
   else{const m=D.excelModel(ws.definition,{...d,outputFormat:f},ws.data.values);b.layout={cell:'A'+(m.lastRow+2),span:type==='heading'?6:1};}
   try{D.excelModel(ws.definition,{...d,blocks:[...d.blocks,b],outputFormat:f},ws.data.values);}catch(err){notify(err.message);return;}
  }
  mutate(()=>{const i=d.blocks.findIndex(x=>x.id===canvasSelected);d.blocks.splice(i<0?d.blocks.length:i+1,0,b);canvasSelected=b.id;});if(f==='docx')canvasController?.edit?.(b.id);
 };
 if($('#sheet-address'))$('#sheet-address').onchange=ev=>{const parts=ev.target.value.trim().toUpperCase().split(':'),a=D.cellPosition(parts[0]),b=D.cellPosition(parts[1]||parts[0]);if(!a||!b||Math.max(a.row,b.row)>500||Math.max(a.col,b.col)>100){notify('セル範囲はA1〜CV500で指定してください');return;}canvasController?.range?.({row:Math.min(a.row,b.row),col:Math.min(a.col,b.col),endRow:Math.max(a.row,b.row),endCol:Math.max(a.col,b.col)});};
 if($('#sheet-value')){$('#sheet-value').onchange=ev=>{if(!ev.target.readOnly&&canvasRange)canvasController?.value?.(D.colName(canvasRange.col)+canvasRange.row,ev.target.value);};$('#sheet-value').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();$('#sheet-value').blur();canvasController?.sheet?.()?.updateSelectionFromCoords(canvasRange.col-1,canvasRange.row,canvasRange.col-1,canvasRange.row);}};$('#sheet-number-format').onchange=ev=>canvasStyle('numberFormat',ev.target.value);}
 if($('#word-cell-fill'))$('#word-cell-fill').oninput=()=>{$('#word-cell-transparent').checked=false;};
 if($('#word-heading'))$('#word-heading').onchange=ev=>canvasController?.command('heading',ev.target.value);
 if(activeDocument().outputFormat==='docx'){
  $('.word-toolbar').addEventListener('pointerdown',ev=>{if(ev.target.closest('input,select'))canvasController?.holdSelection?.();},true);$('.word-toolbar').addEventListener('focusin',ev=>{if(ev.target.closest('input,select'))canvasController?.holdSelection?.();});
  for(const [id,key] of [['word-line-height','lineHeight'],['word-space-before','spaceBefore'],['word-space-after','spaceAfter']])$('#'+id).onchange=ev=>{if(!ev.target.checkValidity()){notify('段落設定の範囲内の数値を入力してください');return;}canvasController?.command('paragraph',{[key]:ev.target.valueAsNumber},{keepFocus:true});};
  $('#word-row-repeat').onclick=()=>openWordRowRepeat();$('#word-write').onclick=()=>canvasController?.write?.();$('#word-repeat-insert').onclick=()=>openWordControl('repeatBlock');$('#word-condition-insert').onclick=()=>openWordControl('conditionBlock');$('#word-range-edit').onclick=()=>openWordControl();for(const [id,mode] of [['word-range-unwrap','unwrap'],['word-range-delete','delete']])$('#'+id).onclick=()=>{const current=canvasController?.control?.();if(current)canvasController.setControl(current.type,{},mode);syncCanvasTools();};
  $$('.word-toolbar [role="toolbar"]').forEach(bar=>bar.addEventListener('keydown',ev=>{if(ev.target.tagName!=='BUTTON'||!['ArrowLeft','ArrowRight'].includes(ev.key))return;const controls=[...bar.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),summary')].filter(el=>el.getClientRects().length),index=controls.indexOf(ev.target);if(index<0||!controls.length)return;ev.preventDefault();controls[(index+(ev.key==='ArrowRight'?1:-1)+controls.length)%controls.length].focus();}));
  $$('.word-toolbar button').forEach(el=>el.addEventListener('mousedown',ev=>{if(canvasController?.activeEditor?.())ev.preventDefault();}));
  $$('[data-word-grid]').forEach(el=>{const size=el.dataset.wordGrid.split(',').map(Number);el.onmouseenter=()=>{$('#word-table-size').textContent=size[0]+'行 × '+size[1]+'列';$$('[data-word-grid]').forEach(b=>{const [r,c]=b.dataset.wordGrid.split(',').map(Number);b.classList.toggle('grid-active',r<=size[0]&&c<=size[1]);});};el.onfocus=el.onmouseenter;el.onclick=()=>{$('#word-table-rows').value=size[0];$('#word-table-cols').value=size[1];$('[data-word-command="table"]').click();};});
  $$('[data-word-border]').forEach(el=>el.onclick=()=>{canvasController?.command('borders',{preset:el.dataset.wordBorder,scope:$('#word-border-scope').value,color:$('#word-border-color').value,width:Number($('#word-border-width').value),style:$('#word-border-style').value,erase:$('#word-border-erase').checked});el.closest('.ribbon-details')?.removeAttribute('open');});
  syncWordInsertion();
  $('#canvas-insert-field').onchange=()=>syncWordInsertion();$('#word-field-part').onchange=()=>syncWordInsertion();
 }
 if($('#word-edit'))$('#word-edit').onclick=()=>{const b=selectedDesignBlock();if(b)canvasController?.edit?.(b.id);};
 $$('[data-word-command]').forEach(el=>el.onmousedown=ev=>{if(canvasController?.activeEditor?.())ev.preventDefault();});
 $$('[data-word-command]').forEach(el=>el.onclick=()=>{
  const op=el.dataset.wordCommand;
  if(op==='table'&&['word-table-rows','word-table-cols'].some(id=>{const n=Number($('#'+id).value);return !Number.isInteger(n)||n<1||n>20;})){notify('表の行・列は1〜20で指定してください');return;}
  if(op==='table'&&!canvasController?.activeEditor?.()){const b={id:D.uid(),type:'rich',content:D.identifyRich(D.tableRich(Number($('#word-table-rows').value),Number($('#word-table-cols').value)))};mutate(()=>{activeDesign().blocks.push(b);canvasSelected=b.id;});canvasController?.edit?.(b.id);return;}
  if(!canvasController?.activeEditor?.()&&!['undo','redo'].includes(op)){notify('文章・表をクリックしてから操作してください');return;}
  const value=op==='table'?{rows:Number($('#word-table-rows').value),cols:Number($('#word-table-cols').value)}:op==='field'?{field:$('#canvas-insert-field').value,part:$('#word-field-part').value}:op==='cellStyles'?{padding:Number($('#word-cell-padding').value),valign:$('#word-cell-valign').value}:op==='cellFill'?($('#word-cell-transparent').checked?null:$('#word-cell-fill').value):undefined;
  canvasController.command(op,value);el.closest('.ribbon-details')?.removeAttribute('open');
 });
 if($('#sheet-merge'))$('#sheet-merge').onclick=()=>sheetMerge(false);
 if($('#sheet-unmerge'))$('#sheet-unmerge').onclick=()=>sheetMerge(true);
 if(activeDocument().outputFormat==='docx')wordFormatUI=D.bindWordFormatting({design:activeDesign,controller:()=>canvasController,changeDesign:fn=>mutate(()=>fn(activeDesign()),false),modal:openWordSettings,close:closeWordSettings,notify,rulerVisible:value=>{if(value!==undefined)wordRulerVisible=value;return wordRulerVisible;}});
 syncCanvasTools();
}
function sheetMerge(remove){
 if(!canvasRange)return;const d=activeDesign(),candidate=D.clone(d),r=canvasRange,cell=D.colName(r.col)+r.row;
 candidate.cellMerges=candidate.cellMerges||[];
 if(remove){candidate.cellMerges=candidate.cellMerges.filter(m=>m.cell!==cell);for(const b of candidate.blocks)if(b.layout?.cell===cell){b.layout.span=1;b.layout.rowSpan=1;}}
 else{const model=D.excelModel(ws.definition,{...candidate,outputFormat:'xlsx'},ws.data.values),occupied=model.cells.filter(c=>c.row>=r.row&&c.row<=r.endRow&&c.col>=r.col&&c.col<=r.endCol&&c.value!=='');if(occupied.some(c=>c.row!==r.row||c.col!==r.col)){notify('結合すると複数の内容が失われます。内容を移動してから結合してください');return;}const b=candidate.blocks.find(b=>b.layout?.cell===cell&&['heading','text'].includes(b.type));if(b)b.layout={...b.layout,span:r.endCol-r.col+1,rowSpan:r.endRow-r.row+1};else candidate.cellMerges.push({id:D.uid(),cell,span:r.endCol-r.col+1,rowSpan:r.endRow-r.row+1});}
 try{D.excelModel(ws.definition,{...candidate,outputFormat:'xlsx'},ws.data.values);}catch(err){notify(err.message);return;}mutate(()=>Object.assign(d,candidate),false);
}
function typeRuleOwner(workspace){
 if(!typeRuleScope||typeRuleScope.definitionId!==workspace.definition.id)return null;
 const entry=D.availableTypes(workspace.definition).find(t=>t.id===typeRuleScope.typeId);
 const field=entry&&D.allFields({fields:[entry.schema]}).find(x=>x.field.id===typeRuleScope.parentId)?.field;
 return field?.type==='Object'?{entry,field}:null;
}
function typeRuleContextName({entry,field}){return entry.schema===field?entry.name:entry.name+' › '+field.label;}
function ruleWorkspace(workspace=ws){
 const owner=typeRuleOwner(workspace);
 if(!owner)return workspace===ws?{...ws,data:{...ws.data,values:formValues()}}:workspace;
 const definition=D.typeRuleDefinition(owner.field,workspace.definition.id+':type-rule:'+owner.field.id);
 if(workspace===ws&&!typeRulePreviewValues.has(definition.id))typeRulePreviewValues.set(definition.id,normalizeValues(definition.fields,{}));
 return {definition,data:{values:typeRulePreviewValues.get(definition.id)||{}}};
}
function rulesDefinition(){return ruleWorkspace().definition;}
function rulesErrors(){
 const scope=ruleWorkspace();
 return typeRuleScope?[...D.validateRuleGraph(scope.definition),...D.conditionDependencyErrors(scope.definition)]:D.validateDefinition(ws.definition,ws.render).errors;
}
function openTypeRuleEditor(typeId,parentId,fieldId){
 const entry=D.availableTypes(ws.definition).find(t=>t.id===typeId);
 const parent=D.allFields({fields:[entry.schema]}).find(x=>x.field.id===parentId).field;
 const field=parent.fields.find(child=>child.id===fieldId);
 openRuleEditor(D.typeRuleTarget(field),{definitionId:ws.definition.id,typeId,parentId});
}
function openRuleEditor(targetId,scope=null){
 if(targetId&&view!=='rules')rememberOrigin();
 typeRuleScope=scope;view=editorView='rules';prepareDefinitionWorkspace();
 const definition=rulesDefinition();
 if(targetId)D.setTaskPane(definition.id,'rules','edit');
 const copy=D.clone(ws);
 if(scope)D.ensureLocalType(copy.definition,scope.typeId);
 const context=ruleWorkspace(copy),count=D.migrateRuleConditions(context);
 if(scope){
  typeRulePreviewValues.set(definition.id,normalizeValues(definition.fields,typeRulePreviewValues.get(definition.id)));
  if(count)mutate(()=>{ws=copy;D.synchronizeTypes(ws,scope.typeId);},false,false);
 }else{
  const graph=D.ruleGraph(copy.definition);
  let positioned=0,nextPosition=Object.keys(graph.targetPositions||{}).length;
  for(const target of D.ruleTargets(copy).filter(t=>t.owner[t.property]))if(!graph.targetPositions?.[target.id]){
   (graph.targetPositions||={})[target.id]={x:1000,y:nextPosition++*190};positioned++;
  }
  if(count||positioned)mutate(()=>{ws=copy;},false,false);
  if(targetId&&!D.ruleGraph(ws.definition).targetPositions?.[targetId])mutate(()=>{
   const positions=D.ensureRuleGraph(ws.definition).targetPositions||={};
   positions[targetId]={x:1000,y:Object.keys(positions).length*190};
  },false,false);
 }
 if(targetId||scope){ruleFocusTarget=targetId;selectedRuleId=targetId;}
 else{if(selectedRuleId?.endsWith(':typeVisibleWhen'))selectedRuleId=null;if(ruleFocusTarget?.endsWith(':typeVisibleWhen'))ruleFocusTarget=null;}
 render();
}
function renderRuleExplanation(){const stage=$('.rule-stage');if(!stage)return;let summary=stage.querySelector('.workflow-rule-explanation');if(!summary){summary=document.createElement('details');summary.className='workflow-rule-explanation';stage.append(summary);}const items=D.ruleExplanation(ruleWorkspace());summary.innerHTML='<summary>条件の意味と使用先（'+items.length+'件）</summary>'+items.map(x=>'<p>'+e(x.expression)+' → '+e(x.target.label||x.target.id)+'</p>').join('');}
function refreshRules(){if(view!=='rules')return;const issues=rulesErrors();syncDefinitionDraftUI();renderRuleExplanation();$('#rule-issues').innerHTML=issueList(issues,'条件を確認してください');$('#rule-count').textContent=D.ruleGraph(rulesDefinition()).nodes.length+' ノード';renderRuleInspector();ruleCanvas?.sync().catch(report);}
function changeRules(fn){
 mutate(()=>{
  if(typeRuleScope)D.ensureLocalType(ws.definition,typeRuleScope.typeId);
  fn();
  if(typeRuleScope)D.synchronizeTypes(ws,typeRuleScope.typeId);
 },false,false);
 refreshRules();
}
function addRuleNode(type){const graph=D.ruleGraph(rulesDefinition());if(graph.nodes.length>=500){notify('条件ノードの上限は500です');return;}const node={id:D.uid(),type,position:{x:60+graph.nodes.length%3*290,y:60+Math.floor(graph.nodes.length/3)*260}};if(type==='field'){node.field=$('#rule-source-field').value;if(!node.field){notify('参照できる入力項目がありません');return;}}if(type==='treeMatch'){node.field=$('#rule-tree-field').value;const f=D.fieldAt(rulesDefinition(),node.field);if(!f){notify('階層選択の項目を作成してください');return;}node.path=D.treeEntries(f)[0]?.path||[];node.operator='descendant';}if(type==='literal'){node.valueType='string';node.value='';}if(type==='compare')node.operator='eq';selectedRuleId=node.id;changeRules(()=>D.ensureRuleGraph(rulesDefinition()).nodes.push(node));}
function showRuleTarget(id){if(!id)return;selectedRuleId=id;ruleFocusTarget=id;changeRules(()=>{const graph=D.ensureRuleGraph(rulesDefinition());graph.targetPositions||={};graph.targetPositions[id]||={x:1000,y:Object.keys(graph.targetPositions).length*190};});}
function arrangeRules(){changeRules(()=>{const graph=D.ensureRuleGraph(rulesDefinition()),rank=new Map(),visiting=new Set();const depth=id=>{if(rank.has(id))return rank.get(id);if(visiting.has(id))return 0;visiting.add(id);const before=graph.connections.filter(e=>e.target===id);const n=before.length?Math.min(12,Math.max(...before.map(e=>depth(e.source)))+1):0;visiting.delete(id);rank.set(id,n);return n;};graph.nodes.forEach(n=>depth(n.id));const rows=new Map();for(const node of graph.nodes){const column=rank.get(node.id),row=rows.get(column)||0;node.position={x:50+column*310,y:40+row*260};rows.set(column,row+1);}let index=0;const column=Math.max(0,...rank.values())+1;for(const target of D.ruleTargets(ruleWorkspace()).filter(t=>t.owner[t.property]||graph.targetPositions?.[t.id]))(graph.targetPositions||={})[target.id]={x:50+column*310,y:40+index++*190};});ruleCanvas?.sync().then(()=>ruleCanvas?.fit()).catch(report);}
function renderRuleInspector(){if(continuity.defer('inspector',renderRuleInspector))return;const editing=continuity.capture();const panel=$('#rule-inspector');if(!panel)return;const context=ruleWorkspace(),definition=context.definition,values=context.data.values;const graph=D.ruleGraph(definition),target=D.ruleTargets(context).find(t=>t.id===selectedRuleId),node=graph.nodes.find(n=>n.id===selectedRuleId);if(node||target)D.revealTaskInspector($('#app'));if(!node&&!target){panel.innerHTML='<div class="empty">ノードを選択すると設定と判定結果を確認できます。</div>';return;}const input=D.inputState(definition,values),result=target?(target.owner[target.property]?.nodeId?D.ruleRuntime(definition,values,p=>input.visible(p)).evaluate(target.owner[target.property].nodeId):{status:'known',value:target.kind==='required'?input.required(target.owner):!target.owner[target.property]||input.matches(target.owner[target.property]),valueType:'boolean'}):D.ruleRuntime(definition,values,p=>input.visible(p)).evaluate(node.id),incoming=target?[]:graph.connections.filter(e=>e.target===node.id);
 let html='<h3>'+e(target?target.label:D.ruleNodeLabel(definition,node))+'</h3><div class="rule-result" data-status="'+(result.status==='known'?String(result.value):'unknown')+'">'+e(D.ruleResultText(result))+'</div>';
 if(node){html+='<label>ノード名<input id="rule-node-label" value="'+e(node.label||'')+'" placeholder="任意の名前"></label>';if(node.type==='field'){html+='<label>参照する項目<select id="rule-node-field">'+options(D.conditionFields(definition).filter(x=>x.field.type!=='TreeEnum').map(x=>({value:x.path,label:x.field.label+' · '+x.path})),node.field)+'</select></label><label>判定の試入力（実際の入力値は変更しません）'+conditionValueHTML('rule-sample',{field:node.field,equals:D.get(values,node.field)},definition)+'</label>';}if(node.type==='treeMatch'){const f=D.fieldAt(definition,node.field);html+='<label>階層選択の項目<select id="rule-tree-source">'+options(D.conditionFields(definition).filter(x=>x.field.type==='TreeEnum').map(x=>({value:x.path,label:x.field.label})),node.field)+'</select></label><label>判定方法<select id="rule-tree-operator">'+options([{value:'eq',label:'この選択肢と一致'},{value:'descendant',label:'この選択肢以下に属する（自身を含む）'}],node.operator)+'</select></label><label>判定する選択肢<select id="rule-tree-path">'+options(D.treeEntries(f||{}).map(x=>({value:JSON.stringify(x.path),label:x.labels.join(' ／ ')})),JSON.stringify(node.path))+'</select></label>';}if(node.type==='literal'){html+='<label>固定値の型<select id="rule-literal-type">'+options(Object.entries(D.ruleLiteralTypeLabels).map(([value,label])=>({value,label})),node.valueType)+'</select></label><label>固定値'+(node.valueType==='boolean'?'<select id="rule-literal-value">'+options([{value:'true',label:'はい（true）'},{value:'false',label:'いいえ（false）'}],String(node.value))+'</select>':'<input id="rule-literal-value" type="'+({number:'number',date:'date',datetime:'datetime-local'}[node.valueType]||'text')+'" '+(node.valueType==='number'?'step="any"':'')+' value="'+e(node.value)+'">')+'</label>';}if(node.type==='compare')html+='<label>比較方法<select id="rule-operator">'+options(Object.entries(D.ruleOperators).map(([value,label])=>({value,label})),node.operator)+'</select></label>';
 }else html+='<p class="muted">'+(target.kind==='required'?'成立したときに必須にします。非表示中は検証しません。':target.kind==='visible'?'成立したときに表示します。入力済みの値は保持します。':target.kind==='generate'?'成立した書類を入力者の出力候補に表示します。複数成立した場合はすべて候補になります。':'成立したときにこの出力要素を含めます。')+'</p>';
 const ports=target?['condition']:D.rulePorts(node);if(ports.length){html+='<hr><h4>接続</h4>'+incoming.map(edge=>'<div class="rule-edge-row"><span>'+e(D.ruleNodeLabel(definition,graph.nodes.find(n=>n.id===edge.source))||edge.source)+' → '+e(edge.input)+'</span><button data-rule-unlink="'+e(edge.id)+'" class="small">外す</button></div>').join('');if(target?.owner[target.property])html+='<button id="rule-clear-target" class="small danger">条件を解除'+(target.kind==='required'?'（任意入力）':target.kind==='generate'?'（常に生成）':target.kind==='visible'?'（常に表示）':'（常に出力）')+'</button>';else html+='<label>接続元<select id="rule-connect-source">'+options(graph.nodes.filter(n=>n.id!==selectedRuleId&&(!target&&!['and','or','not'].includes(node.type)||D.ruleNodeType(definition,n)==='boolean')).map(n=>({value:n.id,label:D.ruleNodeLabel(definition,n)})),'','選択してください')+'</select></label>'+(ports.length>1?'<label>入力先<select id="rule-connect-port">'+options(ports.map(p=>({value:p,label:p==='left'?'左の値':'右の値'})),ports[0])+'</select></label>':'')+'<button id="rule-connect" class="primary small">接続</button>';}
 if(node){const uses=D.ruleTargets(context).filter(t=>t.owner[t.property]?.nodeId===node.id);html+='<hr><h4>適用先 '+uses.length+'件</h4>'+uses.map(t=>'<button data-rule-select="'+e(t.id)+'" class="rule-target-link">'+e(t.label)+'</button>').join('')+'<button id="rule-delete-node" class="danger small">ノードを削除</button>';}else if(!target.owner[target.property])html+='<hr><button id="rule-hide-target" class="small">この適用先を画面から外す</button>';
 panel.innerHTML=html;panel.dataset.ruleSelection=selectedRuleId||'';
 if(node){$('#rule-node-label').onchange=ev=>{if((node.label||'')!==ev.target.value)changeRules(()=>{node.label=ev.target.value;});};if($('#rule-node-field'))$('#rule-node-field').onchange=ev=>changeRules(()=>{node.field=ev.target.value;});if($('#rule-sample-value'))$('#rule-sample-value').onchange=ev=>{const f=D.fieldAt(definition,node.field);let value=ev.target.value;if(f.type==='Boolean')value=value==='true';if(['Integer','Float'].includes(f.type))value=value===''?'':Number(value);if(typeRuleScope){values[node.field]=value;refreshRules();}else changeRules(()=>setData(node.field,value));};if($('#rule-tree-source'))$('#rule-tree-source').onchange=ev=>changeRules(()=>{node.field=ev.target.value;node.path=D.treeEntries(D.fieldAt(definition,node.field))[0]?.path||[];});if($('#rule-tree-operator'))$('#rule-tree-operator').onchange=ev=>changeRules(()=>{node.operator=ev.target.value;});if($('#rule-tree-path'))$('#rule-tree-path').onchange=ev=>changeRules(()=>{node.path=JSON.parse(ev.target.value);});if($('#rule-literal-type'))$('#rule-literal-type').onchange=ev=>changeRules(()=>{node.valueType=ev.target.value;node.value=node.valueType==='boolean'?true:node.valueType==='number'?0:'';});if($('#rule-literal-value'))$('#rule-literal-value').onchange=ev=>{let value=ev.target.value;if(node.valueType==='boolean')value=value==='true';if(node.valueType==='number'){value=ev.target.valueAsNumber;if(!Number.isFinite(value)){notify('固定値に数値を入力してください');return;}}changeRules(()=>{node.value=value;});};if($('#rule-operator'))$('#rule-operator').onchange=ev=>changeRules(()=>{node.operator=ev.target.value;});$('#rule-delete-node').onclick=()=>{openModal('条件ノードを削除','<p>このノードと接続を削除します。直接適用している項目・書類の条件は解除されます。Undoで戻せます。</p><button id="rule-delete-confirm" class="danger">削除する</button>');$('#rule-delete-confirm').onclick=()=>{changeRules(()=>D.removeRuleNode(ruleWorkspace(),node.id));selectedRuleId=null;renderRuleInspector();$('#modal').close();};};}
 if($('#rule-connect'))$('#rule-connect').onclick=()=>{const source=$('#rule-connect-source').value,port=$('#rule-connect-port')?.value||ports[0],message=D.ruleConnectionError(ruleWorkspace(),source,selectedRuleId,port);if(message){notify(message);return;}changeRules(()=>D.connectRule(ruleWorkspace(),source,selectedRuleId,port));};
 $$('[data-rule-unlink]').forEach(el=>el.onclick=()=>changeRules(()=>D.disconnectRule(ruleWorkspace(),el.dataset.ruleUnlink)));if($('#rule-clear-target'))$('#rule-clear-target').onclick=()=>changeRules(()=>D.disconnectRule(ruleWorkspace(),target.id));if($('#rule-hide-target'))$('#rule-hide-target').onclick=()=>{ruleFocusTarget=null;selectedRuleId=null;changeRules(()=>{const positions=D.ruleGraph(rulesDefinition()).targetPositions;if(positions)delete positions[target.id];});};$$('[data-rule-select]').forEach(el=>el.onclick=()=>{selectedRuleId=el.dataset.ruleSelect;ruleCanvas?.select(selectedRuleId).catch(report);renderRuleInspector();});
 continuity.restore(editing);
}
function renderRules(){const context=ruleWorkspace(),definition=context.definition,fields=D.conditionFields(definition),graph=D.ruleGraph(definition),targets=D.ruleTargets(context),owner=typeRuleOwner(ws);$('#app').innerHTML='<div class="intro"><div><h2>'+e(owner?typeRuleContextName(owner)+'の表示条件':'条件を設計')+'</h2><p>'+e(owner?'この複合型内の項目を使い、同じ型を使う箇所ごとに判定します。':'入力値を比較し、AND・OR・NOTでまとめて適用先へ接続します。')+'</p></div><div class="button-row"><span class="badge" id="rule-count">'+graph.nodes.length+' ノード</span><button id="rule-arrange">整列</button><button id="rule-fit">全体表示</button><button id="rule-zoom-out" aria-label="縮小">−</button><button id="rule-zoom-in" aria-label="拡大">＋</button></div></div><div id="rule-issues" class="rule-issues"></div><div class="rule-workbench"><aside class="panel rule-palette"><div class="panel-head"><h3>ノード追加</h3></div><div class="panel-body"><label>入力項目<select id="rule-source-field">'+options(fields.filter(x=>x.field.type!=='TreeEnum').map(x=>({value:x.path,label:x.field.label+' · '+x.path})),fields.find(x=>x.field.type!=='TreeEnum')?.path)+'</select></label><button data-add-rule="field">＋ 項目の値</button><button data-add-rule="literal">＋ 固定値</button><button data-add-rule="compare">＋ 比較</button><label>階層選択の項目<select id="rule-tree-field">'+options(fields.filter(x=>x.field.type==='TreeEnum').map(x=>({value:x.path,label:x.field.label})))+'</select></label><button data-add-rule="treeMatch">＋ 階層選択の判定</button><h4>条件の合成</h4><button data-add-rule="and">＋ AND · すべて</button><button data-add-rule="or">＋ OR · いずれか</button><button data-add-rule="not">＋ NOT · 否定</button><hr><label>適用先<select id="rule-target">'+options(targets.map(t=>({value:t.id,label:t.label})),ruleFocusTarget)+'</select></label><button id="rule-add-target">＋ 適用先</button><details data-disclosure="rule-guide"><summary>ノードの操作ガイド</summary><p class="muted">ノードをドラッグで移動。丸から丸へ接続します。背景ドラッグで移動、ホイールで拡大縮小できます。</p><p class="muted">'+(owner?'ノードの判定にはこの画面の試入力を使います。':'ノードの判定には現在の入力データを使います。')+'入力項目ノードの設定からサンプル値を変更できます。</p></details></div></aside><section class="rule-stage" id="rule-navigation"><div class="rule-search"><label class="sr-only" for="rule-search">ノード名を検索</label><input id="rule-search" type="search" placeholder="ノード名を検索" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="rule-search-results" aria-expanded="false"><span id="rule-search-count" role="status" aria-live="polite"></span><button id="rule-search-clear" aria-label="検索を解除" title="検索を解除" disabled>×</button><div id="rule-search-results" role="listbox" aria-label="検索結果" hidden></div></div><div id="rule-canvas" class="rule-canvas" role="region" aria-label="条件ノードエディタ"></div><aside class="rule-minimap-panel" aria-label="ノード名と接続線のミニマップ"><button id="rule-minimap-toggle" aria-expanded="true" aria-controls="rule-minimap-body">ミニマップを隠す</button><div id="rule-minimap-body"><svg id="rule-minimap" viewBox="0 0 320 180" role="group" aria-label="ノード名をクリックして移動、背景や表示範囲をドラッグして移動"></svg></div></aside></section><aside class="panel rule-properties"><div class="panel-head"><h3>ノードの設定・判定</h3></div><div class="panel-body" id="rule-inspector"></div></aside></div>';
 $$('[data-add-rule]').forEach(el=>el.onclick=()=>addRuleNode(el.dataset.addRule));$('#rule-add-target').onclick=()=>showRuleTarget($('#rule-target').value);$('#rule-arrange').onclick=arrangeRules;$('#rule-fit').onclick=()=>ruleCanvas?.fit().catch(report);$('#rule-zoom-in').onclick=()=>ruleCanvas?.zoom(1.2).catch(report);$('#rule-zoom-out').onclick=()=>ruleCanvas?.zoom(1/1.2).catch(report);renderRuleInspector();$('#rule-issues').innerHTML=issueList(rulesErrors(),'条件を確認してください');
 ruleAbort=new AbortController();const mount=ruleMount,viewport=ruleViewport?.definitionId===definition.id?ruleViewport:null;
 D.attachRuleEditor($('#rule-canvas'),{navigator:$('#rule-navigation'),searchQuery:ruleSearch?.definitionId===definition.id?ruleSearch.query:'',onSearch:query=>{ruleSearch={definitionId:definition.id,query};},signal:ruleAbort.signal,read:ruleWorkspace,selectedId:selectedRuleId,focusTarget:ruleFocusTarget,viewport,onSelect:id=>{selectedRuleId=id;renderRuleInspector();},onError:err=>typeof err==='string'?notify(err):report(err),onConnect:(source,target,input,id)=>{changeRules(()=>D.connectRule(ruleWorkspace(),source,target,input,id));},onDisconnect:id=>{changeRules(()=>D.disconnectRule(ruleWorkspace(),id));},onMove:moved=>{const graph=D.ruleGraph(rulesDefinition()),changed=moved.filter(x=>{const node=graph.nodes.find(n=>n.id===x.id),position=node?.position||graph.targetPositions?.[x.id];return !position||!D.equal(position,x.position);});if(changed.length)changeRules(()=>{const graph=D.ensureRuleGraph(rulesDefinition());for(const move of changed){const node=graph.nodes.find(n=>n.id===move.id);if(node)node.position=move.position;else (graph.targetPositions||={})[move.id]=move.position;}});}}).then(controller=>{if(mount!==ruleMount){controller.destroy();return;}ruleCanvas=controller;}).catch(report);
}

function renderOutput(){const f=activeDocument().outputFormat||'html',d=activeDesign(),check=D.validateDefinition(ws.definition,ws.render),labels={html:'HTMLの構成・CSS',pdf:'PDFの構成・CSS',docx:'Wordのページ・段落',xlsx:'Excelのセル・表',pptx:'PowerPointのスライド・配置'},notes={html:'HTMLテンプレートとCSSを編集できます。',pdf:'HTMLとCSSで印刷レイアウトを設定します。',docx:'用紙・余白と、段落・表の書式を設定します。',xlsx:'各要素の開始セル、結合列数、行高と書式を設定します。',pptx:'スライド番号、位置・サイズをcm単位で設定します。'};
 $('#app').innerHTML='<div class="intro"><div><h2>書類出力定義</h2><p>共通の入力項目を使い、書類ごとに出力形式とレイアウトを設定します。</p></div><button id="sample-import">サンプルデータ読込</button></div>'+documentManager()+'<div class="format-choices" aria-label="デザインする出力形式">'+D.formats.map(format=>'<button data-design-format="'+format+'" class="'+(f===format?'active':'')+'" aria-pressed="'+(f===format)+'">'+D.formatNames[format]+'</button>').join('')+'</div><div class="render-grid interactive-builder '+(['docx','xlsx'].includes(f)?'native-format':'')+'" data-inspector="'+designPropertiesOpen+'"><section class="panel design-inspector"><div class="panel-head"><h3>'+labels[f]+'</h3><span class="badge">'+d.blocks.length+' 要素</span></div><div class="panel-body"><p class="muted">'+notes[f]+'</p><label>成果物のタイトル<input id="render-title" value="'+e(activeDocument().title)+'"></label><details '+(['docx','xlsx'].includes(f)?'':'open')+'><summary>全体の書式</summary>'+designSettings(f,d)+'</details>'+issueList(check.errors,'出力定義を確認してください')+(['html','pdf'].includes(f)?'<label class="check"><input id="template-switch" type="checkbox" '+(d.useTemplate?'checked':'')+'>HTMLテンプレートを使う</label>':'')+(d.useTemplate?'<div class="notice">{{projectName}} の形式で項目を参照します。class属性・id属性をCSSで指定できます。</div><label>HTMLテンプレート<textarea id="template" class="code-editor">'+e(d.template)+'</textarea></label>':'<div id="blocks">'+d.blocks.map(blockHTML).join('')+'</div><div class="button-row"><select id="block-type" style="width:160px">'+options([{value:'field',label:'入力項目'},{value:'table',label:'表・配列'},{value:'heading',label:'見出し'},{value:'text',label:'固定文章'},{value:'pagebreak',label:f==='pptx'?'次のスライド':f==='xlsx'?'印刷の改ページ':'改ページ'}],'field')+'</select><button id="block-add" class="primary">＋ 追加</button></div>')+(['html','pdf'].includes(f)?'<details open><summary>CSS</summary><p class="muted">標準CSSに追加して適用します。例：h1 { color: #003366; }。外部ファイルの参照は使用できません。</p><textarea id="custom-css" class="code-editor" aria-label="CSS">'+e(d.css||'')+'</textarea></details>':'')+'</div></section><section class="panel sticky"><div class="panel-head"><h3>'+D.formatNames[f]+(f==='docx'?' 本文編集':' デザイン')+'</h3><div class="button-row">'+(['docx','xlsx'].includes(f)?'<button id="design-properties" aria-expanded="'+designPropertiesOpen+'">ページ・要素の設定</button>':'')+'<button id="design-export" class="primary">出力して確認</button></div></div>'+(f==='docx'?'<div class="word-workbench">':'')+(!d.useTemplate?canvasToolbar(f):'')+'<div class="paper-frame"><div id="document-preview" class="paper" role="region" aria-label="書類プレビュー"></div></div>'+(f==='docx'?'</div>':'')+'<div class="panel-note">'+(f==='html'?'プレビューとHTML出力には同じCSSを適用します。':f==='pdf'?'PDFはブラウザの印刷画面から保存します。':'プレビューは配置・書式の確認用です。改ページや文字の折返しはOfficeでの出力確認を併用してください。')+'</div></section></div>';
 bindDocumentManager();$$('[data-design-format]').forEach(el=>el.onclick=()=>mutate(()=>{D.ensureDesign(activeDocument(),el.dataset.designFormat);activeDocument().outputFormat=el.dataset.designFormat;canvasSelected=null;canvasRange=null;}));$('#render-title').onchange=ev=>{mutate(()=>{activeDocument().title=ev.target.value;},false);$('#editor-document').innerHTML=documentOptions(activeDocument().id);};$('#sample-import').onclick=()=>openFiles('DocumentData');$('#design-export').onclick=exportDocument;if($('#design-properties'))$('#design-properties').onclick=()=>{designPropertiesOpen=!designPropertiesOpen;$('.native-format').dataset.inspector=String(designPropertiesOpen);$('#design-properties').setAttribute('aria-expanded',String(designPropertiesOpen));if(designPropertiesOpen)$('.design-inspector').scrollIntoView({block:'start'});};
 if($('#template-switch'))$('#template-switch').onchange=ev=>mutate(()=>{d.useTemplate=ev.target.checked;if(ev.target.checked&&!d.template)d.template='<h1>{{projectName}}</h1>\n<p>{{summary}}</p>';});for(const [id,key] of [['template','template'],['custom-css','css']])if($('#'+id))$('#'+id).onchange=ev=>mutate(()=>{d[key]=ev.target.value;},false);
 $$('[data-design-scope]').forEach(el=>el.onchange=()=>mutate(()=>{d[el.dataset.designScope]=d[el.dataset.designScope]||{};d[el.dataset.designScope][el.dataset.designKey]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value;},false));
 if($('#block-add'))$('#block-add').onclick=()=>mutate(()=>{const type=$('#block-type').value,b={id:D.uid(),type};if(['field','table'].includes(type))b.field=ws.definition.fields.find(f=>type==='table'?['Table','Array'].includes(f.type):!['Table','Array'].includes(f.type))?.key||'';else if(type!=='pagebreak')b.text=type==='heading'?'新しい見出し':'文章を入力';if(f==='pptx'){const prev=d.blocks.filter(b=>b.layout).at(-1)?.layout;b.layout={slide:(prev?.slide||0)+1,x:1.6,y:1.2,w:D.settings({...d,outputFormat:f}).width-3.2,h:5};}if(f==='xlsx')b.layout={cell:'A'+((d.blocks.length+1)*10),span:type==='heading'?6:1};d.blocks.push(b);});
 $$('[data-block]').forEach(el=>el.onchange=()=>{const b=d.blocks.find(b=>b.id===el.dataset.block),key=el.dataset.property;mutate(()=>{const value=el.type==='checkbox'?el.checked:el.type==='number'?(el.value===''?undefined:Number(el.value)):el.value;const parts=key.split('.');if(parts.length===2){b[parts[0]]=b[parts[0]]||{};b[parts[0]][parts[1]]=value;}else{b[key]=value;if(key==='text')delete b.content;}},false);});
 $$('[data-block-action]').forEach(el=>el.onclick=()=>{const i=d.blocks.findIndex(x=>x.id===el.dataset.id),op=el.dataset.blockAction;mutate(()=>{if(op==='delete')d.blocks.splice(i,1);else{const j=i+(op==='up'?-1:1);if(j>=0&&j<d.blocks.length)d.blocks.splice(j,0,d.blocks.splice(i,1)[0]);}});});
 $$('[data-block-rules]').forEach(el=>el.onclick=()=>openRuleEditor('target:'+activeDocument().id+':'+f+':'+el.dataset.blockRules+':when'));
 $$('[data-drag-block]').forEach(el=>{el.addEventListener('click',()=>selectCanvasBlock(el.dataset.dragBlock));el.ondragstart=ev=>{dragId=el.dataset.dragBlock;ev.dataTransfer.setData('text/plain',dragId);};el.ondragover=ev=>ev.preventDefault();el.ondrop=ev=>{ev.preventDefault();const a=d.blocks.findIndex(x=>x.id===dragId),b=d.blocks.findIndex(x=>x.id===el.dataset.dragBlock);if(a>=0&&b>=0)mutate(()=>{d.blocks.splice(b,0,d.blocks.splice(a,1)[0]);});};});bindCanvasTools();mountDocumentEditor();mountWordImportActions();updatePreview();}
function blockHTML(b,i){const f=activeDocument().outputFormat||'html',s=D.settings({...activeDesign(),outputFormat:f}),title={heading:'見出し',text:'固定文章',rich:'文章・表',shape:'図形',field:'入力項目',table:'表・配列',pagebreak:f==='pptx'?'次のスライド':f==='xlsx'?'印刷の改ページ':'改ページ'}[b.type],attrs='data-block="'+b.id+'"';const input=(key,label,value,type='text',extra='')=>'<label>'+label+'<input '+attrs+' data-property="'+key+'" type="'+type+'" '+(type==='checkbox'?(value?'checked':''):'value="'+e(value??'')+'"')+' '+extra+'></label>';let content='';if(b.type==='shape')content='<label>図形<select '+attrs+' data-property="shape">'+options([{value:'rect',label:'四角形'},{value:'ellipse',label:'楕円'},{value:'line',label:'直線'}],b.shape)+'</select></label>';if(['field','table'].includes(b.type))content='<label>出力する項目'+fieldSelect(attrs+' data-property="field"',b.field)+'</label>'+input('showLabel','項目名を表示',b.showLabel!==false,'checkbox');if(['heading','text'].includes(b.type)&&!b.content)content='<textarea '+attrs+' data-property="text">'+e(b.text)+'</textarea>';if(b.type!=='pagebreak'){let layout='';if(f==='pptx')for(const [k,l] of [['slide','スライド番号'],['x','左から（cm）'],['y','上から（cm）'],['w','幅（cm）'],['h','高さ（cm）']])layout+=input('layout.'+k,l,b.layout?.[k],'number','min="'+(['x','y'].includes(k)?'0':'0.01')+'" step="'+(k==='slide'?'1':'0.1')+'" '+(k==='slide'?'max="500"':''));if(f==='xlsx')layout+=input('layout.cell','開始セル',b.layout?.cell||'A1')+input('layout.span','結合列数',b.layout?.span||1,'number','min="1" max="100"')+input('layout.rowSpan','結合行数',b.layout?.rowSpan||1,'number','min="1" max="100"')+input('layout.rowHeight','行高（pt）',b.layout?.rowHeight||s.rowHeight,'number','min="10" max="400"')+input('style.numberFormat','数値の表示形式',b.style?.numberFormat||'General');if(['html','pdf'].includes(f))layout+=input('cssClass','CSSクラス',b.cssClass);content+='<details><summary>'+(['xlsx','pptx'].includes(f)?'配置・書式':'書式')+'</summary><div class="property-grid">'+layout+input('style.fontSize','文字サイズ（pt）',b.style?.fontSize||(b.type==='heading'?22:s.fontSize),'number','min="1" max="96"')+input('style.color','文字色',b.style?.color||(b.type==='heading'?s.accent:s.color),'color')+input('style.fill','背景色',b.style?.fill||'#ffffff','color')+input('style.bold','太字',b.style?.bold??b.type==='heading','checkbox')+'<label>文字揃え<select '+attrs+' data-property="style.align">'+options([{value:'left',label:'左'},{value:'center',label:'中央'},{value:'right',label:'右'}],b.style?.align||'left')+'</select></label>'+(f==='docx'?input('style.spaceBefore','段落前（pt）',b.style?.spaceBefore||0,'number','min="0"')+input('style.spaceAfter','段落後（pt）',b.style?.spaceAfter??8,'number','min="0"'):'')+(b.type==='table'?input('style.headerFill','表見出しの背景',b.style?.headerFill||'#edf4f5','color')+(f!=='xlsx'?input('style.columnWidths','列幅の比率（カンマ区切り）',b.style?.columnWidths||''):''):'')+(['docx','xlsx'].includes(f)&&D.fieldAt(ws.definition,b.field)?.type==='Image'?input('style.imageWidth','画像最大幅（mm）',b.style?.imageWidth||100,'number','min="1"'):'')+'</div></details><details><summary>出力ルール</summary><p class="muted">'+e(b.when?(D.simpleCondition(ws.definition,b.when)?'条件付き出力':'複合条件付き出力'):'常に出力')+'</p><button type="button" class="small" data-block-rules="'+e(b.id)+'">ノードで条件を編集</button>'+(b.type==='field'?input('appendixAfter','この文字数を超えたら別添化',b.appendixAfter,'number','min="0"'):'')+(b.type==='table'?input('rowsPerPage',f==='pptx'?'1スライドの表に出す行数':'1つの表に出す行数',b.rowsPerPage,'number','min="1"'):'')+'</details>';}return '<article class="block-card" draggable="true" data-drag-block="'+b.id+'"><div class="block-card-head"><strong><span class="muted">'+String(i+1).padStart(2,'0')+'　</span>'+title+'</strong><div class="button-row"><button class="small" data-block-action="up" data-id="'+b.id+'" title="上へ">↑</button><button class="small" data-block-action="down" data-id="'+b.id+'" title="下へ">↓</button><button class="small danger" data-block-action="delete" data-id="'+b.id+'" title="削除">×</button></div></div>'+content+'</article>';}
function renderForm(){
 if(reviewActive)validateForm();
 const {total,filled}=requiredCounts();
 $('#app').innerHTML=`
  <div class="form-grid">
   <section class="panel entry-panel" aria-label="入力欄">
    <div class="panel-head">
     <h3>入力欄</h3>
     <span id="required-progress">${filled} / ${total} 必須項目</span>
     <div class="progress-track"><span id="required-progress-bar" style="width:${total?filled/total*100:100}%"></span></div>
    </div>
    <div class="panel-body">
     ${ws.definition.description?'<p class="muted input-description">'+e(ws.definition.description)+'</p>':''}
     <div id="input-issues" role="region" aria-label="入力内容の確認" tabindex="-1" hidden></div>
     ${inputFormsHTML()}
    </div>
   </section>
   <section class="panel sticky proof-panel" aria-label="出力する書類">
    <div class="panel-head">
     <h3>プレビュー</h3>
     <select id="output-document" aria-label="出力する書類"></select>
     <span class="badge" id="output-format"></span>
    </div>
    <div class="paper-frame"><iframe id="document-preview" class="paper" title="書類プレビュー" sandbox=""></iframe></div>
    <div class="panel-note proof-status">
     <span>改ページや折り返しは出力した書類でご確認ください。</span>
     <label>表示倍率<select id="proof-zoom">${[60,75,90,100,110,125,150,200].map(n=>'<option value="'+n+'">'+n+'%</option>').join('')}</select></label>
    </div>
   </section>
  </div>`;
 if($('#empty-add-field'))$('#empty-add-field').onclick=()=>$('[data-view=definition]').click();
 $('#output-document').onchange=event=>selectDocument(event.target.value);
 $('#proof-zoom').value=String(proofZoom);
 $('#proof-zoom').onchange=event=>{proofZoom=Number(event.target.value);scaleProof();};
 scaleProof();bindForm();
}
let proofZoom=100;
function scaleProof(){
 const frame=$('#document-preview');
 frame.style.transform='scale('+(proofZoom/100)+')';
 frame.style.transformOrigin='0 0';
 frame.style.width=frame.style.height=(10000/proofZoom)+'%';
}
// A review starts on request or export. Keep it in sync through edits, undo and row changes.
let reviewActive=false;
function resetInputReview(){reviewActive=false;errors=[];}
function validateForm(){
 reviewActive=true;
 errors=[...D.validateDefinition(ws.definition,ws.render).errors,...D.validateData(ws.definition,ws.data.values)];
}
function checkInput(){
 validateForm();
 showInputIssues(true);
 if(!errors.length)notify('入力内容に問題はありません');
}
function showInputIssues(reveal=false){
 const issues=$('#input-issues');
 if(!issues)return;
 issues.hidden=!errors.length;
 const summary='入力内容を確認してください（'+errors.length+'件）';
 issues.setAttribute('aria-label',summary);
 issues.innerHTML=issueList(errors,summary);
 D.mountInputErrors($('#app'));
 const next=$('#next-issue');
 if(next){next.hidden=!errors.length;next.textContent='要確認 '+errors.length+'件';}
 if(reveal&&errors.length){
  if($('.form-grid').dataset.panes==='proof')$('#show-entry').click();
  const pane=issues.closest('.panel-body');
  pane.scrollTop=0;
  const top=issues.getBoundingClientRect().top-pane.getBoundingClientRect().top;
  if(top+Math.min(issues.offsetHeight,130)>pane.clientHeight)pane.scrollTop=Math.max(0,top-10);
  issues.focus({preventScroll:true});
 }
}
function wordImportReportHTML(report){report=report&&typeof report==='object'?report:{};report={sourceName:typeof report.sourceName==='string'?report.sourceName:'取り込んだWord',paragraphs:Number.isSafeInteger(report.paragraphs)?report.paragraphs:0,tables:Number.isSafeInteger(report.tables)?report.tables:0,warnings:Array.isArray(report.warnings)?report.warnings.filter(w=>w&&typeof w.message==='string').slice(0,100):[]};return '<p>'+e(report.sourceName)+' ／ '+report.paragraphs+'段落・'+report.tables+'表</p>'+(report.warnings.length?'<div class="notice warn"><strong>取り込み時の注意点</strong><ul>'+report.warnings.map(w=>'<li>'+e(w.message)+(w.count>1?'（'+w.count+'箇所）':'')+'</li>').join('')+'</ul></div>':'<p class="notice">対応範囲外の要素は検出されませんでした。</p>')+'<p class="muted">取り込み後はWord出力でも配置・改ページを確認してください。元のDOCXファイルは変更しません。</p>';}
function mountWordImportActions(){const actions=$('.word-file-actions')||$('.document-manager .action-menu-body');if(!actions)return;const button=document.createElement('button');button.id='word-import-open';button.textContent='Word様式を取り込む';button.onclick=openWordImport;actions.prepend(button);if(activeDocument().wordImport){const report=document.createElement('button');report.id='word-import-report';report.textContent='取り込み結果';report.onclick=()=>openModal('Wordの取り込み結果',wordImportReportHTML(activeDocument().wordImport));actions.append(report);}}
function openWordImport({standalone=false}={}){
 if(userMode&&!standalone)return;let prepared=null,request=0;
 openModal('Word様式を取り込む','<p>既存のWord文書を、新しい出力書類として追加します。文章・表・基本書式を編集し、入力項目を差し込めます。</p><label>Word文書（.docx、20MBまで）<input id="word-import-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label><p class="muted">画像・図形・複雑なレイアウトなど、対応していない内容は取り込み前にお知らせします。.doc・.docmはWordで.docxへ保存してください。</p><div id="word-import-status" role="status" aria-live="polite"></div><div id="word-import-details"></div><label>追加する書類名<input id="word-import-title" maxlength="100" disabled></label><div class="button-row"><button id="word-import-apply" class="primary" disabled>出力書類として追加</button><button id="word-import-cancel">キャンセル</button></div>');
 if(standalone){
  $('#modal-body p').textContent='文書を確認してから、新しい書類として開きます。';
  $('#word-import-apply').textContent='新しい書類として開く';
 }
 const input=$('#word-import-file'),apply=$('#word-import-apply'),title=$('#word-import-title'),status=$('#word-import-status'),details=$('#word-import-details');
 $('#word-import-cancel').onclick=()=>$('#modal').close();
 input.onchange=async()=>{const token=++request;prepared=null;apply.disabled=true;title.disabled=true;details.replaceChildren();const file=input.files[0];if(!file){status.textContent='';return;}status.setAttribute('role','status');status.textContent='Word文書を読み込んでいます…';try{const result=await D.importDOCX(file);if(token!==request||!input.isConnected||!$('#modal').open)return;prepared=result;title.value=result.document.title;title.disabled=false;details.innerHTML=wordImportReportHTML(result.report)+'<details><summary>取り込む本文を確認</summary><pre class="word-import-text">'+e(D.richSourceText(result.document.designs.docx.blocks[0].content).slice(0,8000))+'</pre></details>';status.textContent='取り込み内容を確認してから追加してください。';apply.disabled=false;}catch(err){if(token===request&&input.isConnected){status.textContent=err.message;status.setAttribute('role','alert');}}};
 apply.onclick=async()=>{if(!prepared)return;const name=title.value.trim();if(!name){title.focus();notify('書類名を入力してください');return;}apply.disabled=true;try{const imported=D.clone(prepared.document);imported.title=name;
  if(standalone){
   const next=D.createWorkspace(name,ws.actor);
   next.render.documents=[imported];next.render.defaultDocumentId=imported.id;
   next.history[0].state=D.state(next);
   validateIncoming(next);
   await switchCase(next,'render');return;
  }
  const candidate=D.clone(ws.render);candidate.documents.push(imported);const check=D.validateDefinition(ws.definition,candidate);if(check.errors.length)throw Error(check.errors[0].message||'出力定義を確認してください');await writeStore('backup',ws);mutate(()=>{ws.render.documents.push(imported);editorDocumentId=imported.id;canvasSelected=null;canvasRange=null;view='render';editorView='render';resetInputReview();});$('#modal').close();notify('Word様式を新しい出力書類として追加しました');}catch(err){apply.disabled=false;report(err);}};
}
function releasePreview(){if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}}
window.addEventListener('pagehide',releasePreview);
function showProof(frame,html){
 releasePreview();
 previewURL=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
 // A sandboxed file:// frame can keep displaying its previous blob after a rapid switch.
 // Give the new proof its own navigation, preserving the sandbox, title and zoom.
 const next=frame.cloneNode(false);
 next.src=previewURL;
 frame.replaceWith(next);
}
function updatePreview(options={}){
 if(continuity.defer('preview',()=>updatePreview(options)))return;const editing=continuity.capture(),wordTab=wordWorkspaceUI?.tab?.();
 reconcileDocuments();const frame=$('#document-preview');if(!frame)return;if(view==='form'){const available=D.availableDocuments(ws.definition,ws.render,ws.data.values);$('#output-document').innerHTML=documentOptions(activeDocument().id,true);$('#output-document').disabled=!available.length;$('#export-document').disabled=!available.length;const format=activeDocument().outputFormat||'html';
 $('#output-format').textContent=available.length?D.formatNames[format]:'対象なし';
 $('#export-document').textContent=available.length?(format==='pdf'?'印刷・PDF':D.formatNames[format]+'を出力'):'出力';
 if(!available.length){showProof(frame,'<!doctype html><meta charset="utf-8"><p>生成条件に一致する書類がありません。</p>');return;}}
 const f=activeDocument().outputFormat||'html',restoreFocus=document.activeElement===frame,scroller=frame.querySelector('.jss_content')||frame,scrollTop=scroller.scrollTop,scrollLeft=scroller.scrollLeft;
 const wordSelection=canvasController?.capture?.();
 canvasController?.destroy?.();canvasController=null;
 if(frame.tagName==='IFRAME'){let html;try{html=D.previewHTML(ws.definition,activeDocument(),ws.data.values);}catch(err){html='<p>'+e(err.message)+'</p>';}showProof(frame,html);return;}
 releasePreview();
 const config={definition:ws.definition,values:ws.data.values,format:f,design:activeDesign(),selectedId:canvasSelected,range:canvasRange,restoreFocus,zoom:f==='docx'?wordZoom():canvasZoom,snap:canvasSnap,initialScroll:options.scrollToSelection?null:{top:scrollTop,left:scrollLeft},onViewport:()=>updatePreview({scrollToSelection:true}),onSelect:id=>selectCanvasBlock(id,true),onPart:part=>{canvasPart=part;syncCanvasTools();},onChange:canvasChange,onRange:range=>{canvasRange=range;syncCanvasTools();},onCommand:canvasCommand,onSelectionStyle:syncCanvasTools,onWordControl:()=>openWordControl(),onInvalid:message=>{const error=$('#word-row-repeat-error');if(error)error.textContent=message;notify(message);}};
 try{
  if(f==='xlsx')canvasController=D.attachSpreadsheet(frame,config);
  else if(f==='pptx')canvasController=D.attachSlideEditor(frame,config);
  else{const doc=D.createDesignSurface(frame,D.previewHTML(ws.definition,activeDocument(),ws.data.values));canvasController=f==='docx'?D.attachWordEditor(frame,config,doc):D.attachDesignCanvas(frame,{...config,document:doc});}
  frame.scrollTop=scrollTop;frame.scrollLeft=scrollLeft;canvasController?.restore?.(wordSelection);wordWorkspaceUI?.restoreTab?.(wordTab);continuity.restore(editing);syncCanvasTools();
 }catch(err){if(err.code==='WORD_EDITOR_DEPENDENCY'){const main=frame.shadowRoot?.querySelector('main')||frame;main.innerHTML='<section class="notice error" role="alert" style="border:1px solid #f0ccc8;background:#fff2f0;color:#a84944;padding:16px;white-space:pre-wrap;font:14px/1.8 sans-serif">'+e(err.message)+'</section>';syncCanvasTools();notify(err.message);}else report(err);}
}
async function exportDocument(){if(!D.canGenerate(ws.definition,activeDocument(),ws.data.values)){notify('この書類の生成条件が成立していません');return;}const document=D.clone(activeDocument()),values=D.clone(ws.data.values),format=document.outputFormat||'html';validateForm();if(errors.length){
  if(view==='render'){outputDocumentId=activeDocument().id;view='form';render();}
  showInputIssues(true);notify('出力前に確認が必要な箇所があります');return;
 }if(format==='pdf'){const popup=window.open('','_blank');if(!popup){notify('印刷画面を開くため、ポップアップを許可してください');return;}let printed=false;const print=()=>{if(!printed){printed=true;popup.print();}};popup.document.write(D.renderHTML(ws.definition,D.designFor(activeDocument()),ws.data.values));popup.document.close();popup.onload=print;setTimeout(()=>{if(popup.document.readyState==='complete')print();},600);return;}const button=$('#export-document')||$('#design-export'),label=button.textContent;button.disabled=true;button.textContent='生成中…';try{const blob=format==='html'?new Blob([D.renderHTML(ws.definition,D.designFor(document),values)],{type:'text/html;charset=utf-8'}):await D[{docx:'word',xlsx:'excel',pptx:'pptx'}[format]](ws.definition,document,values);D.download(blob,(document.title||ws.definition.title).replace(/[\\/:*?"<>|]/g,'_')+'.'+format);notify('成果物を生成しました');}catch(err){report(err);}finally{if(button.isConnected){button.disabled=false;button.textContent=label;}}}
function renderHelp(){
 const tasks=userMode?[
  ['配布された様式に入力する','ホームの「様式・案件を開く」で配布されたファイルを選び、案件名を付けます。同じ様式でもう一件作るには「新規案件」を使います。'],
  ['入力する場所を探す','「入力・出力」で項目名を検索します。結果を選ぶと、別のタブにある入力欄にも移動できます。「入力を検証」を押し、一覧から項目を選ぶと、該当する欄の下に修正する理由が表示されます。'],
  ['提出する','「提出用を保存」（Ctrl＋S）で今回の入力値と添付を提出用の JSON に保存します。完成した書類が必要な場合は、プレビューで書類を選び、画面右上の出力ボタンを押します。']
 ]:[
  ['書類を作る','ホームで文書・表・スライドのいずれかを選びます。既存の Word 文書から始めるには「Word文書を取り込む」を選びます。作業中の案件に追加するときは「ファイル」から取り込みます。'],
  ['繰り返し使う入力欄を作る','「入力項目」の「項目追加」で名前と入力形式を指定します。「タブ・グループ」で配置を決め、画面下で反映します。共通の入力形式は「型」に登録できます。表示・必須・出力の条件は「条件」で設定できます。'],
  ['Word の本文に差し込む','「書類」でカーソルを置き、「差し込み」を開きます。項目を選んで挿入し、「入力・出力」で実際の入力値と結果を確認します。繰り返す表や段落は「くり返し・条件」で指定します。'],
  ['様式を配布する','入力項目・型・条件の未反映の変更を各画面で確認します。「ファイル」の「配布用の様式を保存」で入力者向けのファイルを作成できます。テンプレート本文に直接書いた内容は残るので配布前に確認してください。'],
  ['編集を引き継ぐ','「全体を保存」（Ctrl＋S）で履歴・派生・過去の添付も含む全体ファイルを保存します。修正版を統合するには、同じ全体ファイルから編集し、「履歴」で修正版を取り込みます。提出用データは入力者画面で保存できます。']
 ];
 $('#app').innerHTML='<article class="help-content"><h2>使い方</h2>'+
 tasks.map(([title,text])=>'<section><h3>'+title+'</h3><p>'+text+'</p></section>').join('')+
 '<section><h3>キーボード操作</h3><dl>'+
 [['Alt＋Q','操作を検索。上下キーで選び、Enter で実行'],['Ctrl＋O','ファイルを開く'],['Ctrl＋Shift＋S','名前と保存形式を選ぶ'],['Ctrl＋Z ／ Ctrl＋Y','元に戻す ／ やり直す'],['F6 ／ Shift＋F6','次の領域へ ／ 前の領域へ'],['Esc','検索やダイアログを閉じる']].map(([key,action])=>'<dt>'+key+'</dt><dd>'+action+'</dd>').join('')+
 '</dl></section><section><h3>保存先と動作環境</h3><p>自動保存先はこのブラウザです。別の端末で開くときや、ブラウザのデータを消す前にはファイルを保存してください。全体ファイルには過去の入力や添付も入ります。</p><p>通常の Edge または Chrome で利用してください。IE モードは対象外です。入力者画面と編集者画面は表示の切り替えです。閲覧・編集の権限は配置先で管理してください。</p><button id="demo-reset">サンプルを新しく作る</button></section></article>';
 if(userMode)$('#demo-reset').remove();else $('#demo-reset').onclick=()=>{openModal('新しいサンプル','<p>現在の内容を新しいサンプルに置き換えます。必要な場合は先に全体JSONを保存してください。</p><button id="reset-confirm" class="primary">置き換える</button>');$('#reset-confirm').onclick=()=>{mutate(()=>{ws=D.sample();selected=null;});$('#modal').close();};};}
function captureDefinitionUI(){
 const builder=$('.builder[data-definition-id]');if(view!=='definition'||!builder)return null;
 const properties=builder.querySelector('[data-definition-scroll="properties"]'),active=document.activeElement;
 const focus=properties.contains(active)&&(active.dataset.prop||active.id)?{property:active.dataset.prop,id:active.id,start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection}:null;
 return {definitionId:builder.dataset.definitionId,field:builder.dataset.definitionField,x:window.scrollX,y:window.scrollY,
  scroll:[...builder.querySelectorAll('[data-definition-scroll]')].map(el=>({key:el.dataset.definitionScroll,top:el.scrollTop,left:el.scrollLeft})),
  tables:[...builder.querySelectorAll('.form-preview .table-scroll')].map(el=>({top:el.scrollTop,left:el.scrollLeft})),
  details:[...properties.querySelectorAll('details')].map(el=>({label:el.querySelector(':scope > summary')?.textContent,open:el.open})),focus};
}
function restoreDefinitionUI(saved){
 const builder=$('.builder[data-definition-id]');if(!saved||view!=='definition'||!builder||saved.definitionId!==builder.dataset.definitionId)return;
 const properties=builder.querySelector('[data-definition-scroll="properties"]');
 if(saved.field===builder.dataset.definitionField){
  for(const detail of properties.querySelectorAll('details')){const state=saved.details.find(x=>x.label===detail.querySelector(':scope > summary')?.textContent);if(state)detail.open=state.open;}
  if(saved.focus){const f=saved.focus,target=f.property?properties.querySelector('[data-prop="'+CSS.escape(f.property)+'"]'):properties.querySelector('#'+CSS.escape(f.id));if(target){target.focus({preventScroll:true});if(f.start!==null&&typeof target.setSelectionRange==='function')target.setSelectionRange(f.start,f.end,f.direction||'none');}}
 }
 for(const state of saved.scroll){const target=builder.querySelector('[data-definition-scroll="'+state.key+'"]');if(target){target.scrollTop=state.top;target.scrollLeft=state.left;}}
 [...builder.querySelectorAll('.form-preview .table-scroll')].forEach((el,i)=>{if(saved.tables[i]){el.scrollTop=saved.tables[i].top;el.scrollLeft=saved.tables[i].left;}});
 window.scrollTo(saved.x,saved.y);
}
const disclosureState=new Map();
function disclosureKey(el){const screen=$('#app').dataset.screen,context=screen==='definition'?$('.builder')?.dataset.definitionField:screen==='types'?$('.type-builder')?.dataset.type:screen==='render'?activeDocument().id:'';return [ws.definition.id,screen,context,el.dataset.disclosure].join(':');}
function restoreDisclosures(){for(const el of $$('#app [data-disclosure]')){const key=disclosureKey(el);el.disclosureKey=key;if(disclosureState.has(key))el.open=disclosureState.get(key);el.addEventListener('toggle',()=>{if(el.isConnected)disclosureState.set(key,el.open);});}}
// Menus close after an action, on Escape, or when focus/click moves away.
document.addEventListener('click',ev=>{for(const menu of $$('details.action-menu[open]'))if(!menu.contains(ev.target)||ev.target.closest('button'))menu.open=false;});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){const menu=$('details.action-menu[open]');if(menu){ev.preventDefault();menu.open=false;menu.querySelector('summary').focus();}}});
document.addEventListener('pointerdown',ev=>{if(!ev.target.closest?.('.word-toolbar,.word-task-panel,.word-document-bar,.field-picker-dialog,.field-picker-inline,.pane-resizer'))canvasController?.releaseSelection?.();},true);
document.addEventListener('focusin',ev=>{if(!ev.target.closest?.('.word-toolbar,.word-task-panel,.word-document-bar,.field-picker-dialog,.field-picker-inline,.pane-resizer'))canvasController?.releaseSelection?.();});
document.addEventListener('focusin',ev=>{for(const menu of $$('details.action-menu[open]'))if(!menu.contains(ev.target))menu.open=false;});
function mountDocumentEditor(){
 const grid=$('.render-grid'),stage=grid.querySelector(':scope > .sticky'),inspector=$('.design-inspector'),tools=$('#canvas-tools'),paper=stage.querySelector('.paper-frame'),head=stage.querySelector('.panel-head'),note=stage.querySelector('.panel-note');
 const controls=document.createElement('section');controls.className='panel output-controls';
 const format=activeDocument().outputFormat;
 if(format!=='docx'){
  const bar=document.createElement('div');bar.className='output-command-bar';
  const manager=$('.document-manager'),choices=$('.format-choices'),actions=head.querySelector('.button-row');
  manager.classList.remove('panel');
  $('#design-export').textContent=format==='pdf'?'印刷・PDF':D.formatNames[format]+'を出力';
  const properties=actions.querySelector('#design-properties');
  if(properties){
   properties.setAttribute('aria-label','ページ・要素の設定');
   properties.innerHTML='<span class="settings-prefix">ページ・要素の</span>設定';
  }
  bar.append(manager,choices,actions);grid.before(bar);
  if(tools&&format==='html'){
   const disclosure=document.createElement('details');disclosure.className='html-format-tools';
   disclosure.dataset.disclosure='html-format-tools';
   disclosure.innerHTML='<summary>選択要素の書式・配置</summary>';
   disclosure.append(tools);controls.append(disclosure);
  }else if(tools)controls.append(tools);
  controls.append(inspector);
  const guide=document.createElement('details');guide.className='output-guide';guide.innerHTML='<summary>出力について</summary>';
  guide.append(note);controls.append(guide);
  stage.classList.add('output-stage');
  const formula=tools?.querySelector('.sheet-formula-bar');
  if(formula)stage.replaceChildren(formula,paper);else stage.replaceChildren(paper);
  grid.replaceChildren(controls,stage);
  return;
 }
 const files=document.createElement('details');files.className='output-document-settings';files.dataset.disclosure='output-document-settings';const summary=document.createElement('summary');summary.textContent='書類の切替・管理';files.append(summary,$('.document-manager'));
 controls.append(head,$('.format-choices'),files,tools,inspector);
 stage.replaceChildren(paper);stage.classList.add('output-stage');grid.replaceChildren(controls,stage);
  grid.classList.add('word-workbench');
  wordWorkspaceUI=D.mountWordWorkspace({createField:createWordField,setInspectorOpen:value=>{designPropertiesOpen=value;$('.native-format').dataset.inspector=String(value);},documentId:()=>activeDocument().id,definition:()=>ws.definition,design:activeDesign,controller:()=>canvasController,zoom:wordZoom,notify,preview:()=>D.previewHTML(ws.definition,activeDocument(),ws.data.values),changeSettings:patch=>mutate(()=>{const d=activeDesign();d.settings={...d.settings,...patch};},false)});
  $('#word-binding-definition').onclick=()=>{rememberOrigin();const path=$('#canvas-insert-field').value,f=D.fieldAt(ws.definition,path)||D.fieldAt(ws.definition,path.replace(/\.value$/,''));if(f){selected=f.id;expandDefinitionParents(selected);}D.setTaskPane(ws.definition.id,'definition','edit');view=editorView='definition';render();};syncWordInsertion();
  $('#canvas-zoom').onchange=ev=>{chosenWordZoom=Number(ev.target.value);updatePreview();};
}
function compactWorkHeader(){
 const intro=$('#app > .intro');if(!intro)return;
 if(view==='rules'){const actions=intro.querySelector('.button-row');actions.classList.add('rule-actions');$('.rule-palette .panel-head').append($('#rule-count'));$('.rule-palette .panel-body').prepend(actions,$('#rule-issues'));}
 if(view==='render')($('.word-file-actions')||$('.document-manager .action-menu-body'))?.append($('#sample-import'));
 if(view==='help')return;
 intro.remove();
}
// Blur/change handlers may request a render while the current DOM is being replaced.
function render(){if(continuity.defer('render',render))return;prepareDefinitionWorkspace();if(view==='rules'&&typeRuleScope&&!typeRuleOwner(ws)){typeRuleScope=null;view=editorView='types';}const editing=continuity.capture(),wordTab=wordWorkspaceUI?.tab?.();if(rendering){renderAgain=true;return;}rendering=true;try{surfaceEvents?.abort();surfaceEvents=new AbortController();wordWorkspaceUI?.destroy();wordWorkspaceUI=null;paneLayout?.destroy();paneLayout=null;for(const el of $$('#app [data-disclosure]'))if(el.disclosureKey)disclosureState.set(el.disclosureKey,el.open);if(ruleCanvas)ruleViewport=ruleCanvas.capture();ruleAbort?.abort();ruleAbort=null;ruleMount++;ruleCanvas?.destroy();ruleCanvas=null;reconcileDocuments();const typeUI=D.captureTypeEditor($('#app')),definitionUI=captureDefinitionUI();
 const currentPosition=canvasController?.capture?.();
 if(currentPosition?.document)lastWordPosition={id:$('#editor-document')?.value,position:currentPosition};
 const wordSelection=view==='render'&&activeDocument().outputFormat==='docx'&&lastWordPosition?.id===activeDocument().id?lastWordPosition.position:null;
 canvasController?.destroy?.();canvasController=null;wordCellSelectionKey=null;releasePreview();updateHeader();if(userMode&&['types','definition','render','rules'].includes(view))view='form';$('#app').dataset.screen=view;$('#app').dataset.definitionId=view==='rules'&&typeRuleScope?rulesDefinition().id:ws.definition.id;$('#app').dataset.format=view==='render'?activeDocument().outputFormat:'';try{if(!userMode&&view!=='help')sessionStorage.setItem('docbench:editDocument',view==='render'?ws.id:'');}catch{}
 document.body.classList.toggle('word-authoring',view==='render'&&activeDocument().outputFormat==='docx');if(view!=='form')resetInputReview();if(view==='types')renderTypes();else if(view==='definition')renderDefinition();else if(view==='rules')renderRules();else if(view==='render')renderOutput();else if(view==='form')renderForm();else renderHelp();compactWorkHeader();D.mountWorkbenchUI($('#app'),view,ws.definition);D.mountDefinitionEditorUI($('#app'),view,ws.definition,openTypeLibrary);D.mountTaskFlow($('#app'),view,view==='rules'&&typeRuleScope?rulesDefinition():ws.definition,{render,typeSelected,ruleSelected:selectedRuleId});mountFormNavigation();mountDefinitionDraftUI();D.mountWorkflowShell($('#app'),view,{signal:surfaceEvents.signal,validate:checkInput,export:exportDocument,showIssues:showInputIssues,back:relatedNavigation.at(-1)?.definition===ws.definition.id?returnToOrigin:null,context:view==='rules'&&typeRuleScope?typeRuleContextName(typeRuleOwner(ws)):null});if(view==='form'){updatePreview();showInputIssues();}if(view==='rules')renderRuleExplanation();paneLayout=D.mountPaneLayout($('#app'),view);restoreDisclosures();canvasController?.restore?.(wordSelection);wordWorkspaceUI?.restoreTab?.(wordTab);continuity.restore(editing);updateHeader();restoreDefinitionUI(definitionUI);D.restoreTypeEditor($('#app'),typeUI);continuity.restore(editing);}finally{rendering=false;if(renderAgain){renderAgain=false;queueMicrotask(render);}}}
function normalizeValues(fs,old){return Object.fromEntries(fs.map(f=>{let v=old?.[f.key];if(v===undefined)v=D.defaultValue(f,ws.actor);else if(f.type==='Object')v=normalizeValues(f.fields||[],v);else if(f.type==='Union'){const branch=D.arrayVariant(f,v);if(branch)v=normalizeValues([branch],v);}else if(['Array','Table'].includes(f.type)&&Array.isArray(v)&&f.fields)v=v.map(r=>({...Object.fromEntries(Object.entries(r).filter(([k])=>k.startsWith('_'))),...(f.itemVariants&&!D.arrayVariant(f,r)?r:normalizeValues(f.itemVariants?D.rowFields(f,r):f.fields,r))}));return [f.key,v];}));}
async function archivedCases(){
 const prefix='case-title:';
 if(!db)return Object.keys(localStorage).filter(k=>k.startsWith('docbench:'+prefix)).map(k=>JSON.parse(localStorage.getItem(k)));
 return new Promise((resolve,reject)=>{
  const request=db.transaction('workspaces').objectStore('workspaces').getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'));
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
async function switchCase(next,nextView='form',editor=false){
 requireWorkspace(next);
 clearTimeout(saveTimer);saveGeneration++;
 try{
  if(hasDocument){
   const previous=publishedWorkspace();
   await writeStore('case:'+previous.id,previous);
   await writeStore('backup',previous);
  }
  await writeStore('current',next);
 }
 catch(error){if(unsavedChanges)scheduleSave();throw error;}
 unsavedChanges=false;
 undo=[];redo=[];resetInputReview();relatedNavigation.length=0;definitionPreviewValues.clear();typeRulePreviewValues.clear();continuity.resetDrafts();
 selected=typeSelected=typeFieldSelected=selectedRuleId=typeRuleScope=editorDocumentId=outputDocumentId=canvasSelected=canvasRange=lastWordPosition=null;
 ws=publishedWs=next;draftScreen=null;view=nextView;userMode=view==='form'&&!editor;editorView=view==='form'?'definition':view;
 hasDocument=true;publishedModal=false;$('#start').hidden=true;mobileSidebarOpen=false;updateSidebar();
 const url=new URL(location.href);url.hash=userMode?'':'editor';history.replaceState(null,'',url.href);
 workspaceUI.setSaveStatus('このブラウザに保存済み');$('#modal').close();render();focusDocument();
}
function openCaseStart(template){
 openModal('この様式で入力を始める','<p>'+e(template.definition.title)+'（出力書類 '+template.render.documents.length+' 件）</p><label>案件名<input id="case-name" maxlength="200"></label><p>作業中の案件は「保存した案件を開く」から再開できます。</p><button id="case-start" class="primary">この様式で入力を始める</button>');
 $('#case-name').value=template.definition.title+' '+new Date().toLocaleDateString('ja-JP');
 $('#case-start').onclick=async event=>{
  const button=event.currentTarget;button.disabled=true;
  try{await switchCase(D.startCase(template,$('#case-name').value,ws.actor));}catch(error){button.disabled=false;report(error);}
 };
}
async function recentCases(){
 return (await archivedCases()).filter(c=>c.id!==ws.id).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));
}
async function openCaseList(){
 try{
  const cases=await recentCases();
  if(!cases.length){openModal('保存した案件を開く','<p>このブラウザに保存したほかの案件はありません。</p>');return;}
  openModal('保存した案件を開く',`
   <section class="recent-documents">
    <label class="recent-search" data-icon="search"><input type="search" aria-label="保存した案件を検索" placeholder="書類名・形式で検索"></label>
    <div id="case-list"></div><p class="recent-result" role="status"></p>
   </section>`);
  const host=$('#modal .recent-documents');
  D.addIcons(host);
  D.showRecent(host,cases,async c=>{
   host.inert=true;
   try{await switchCase(await readStore('case:'+c.id));}
   catch(error){host.inert=false;report(error);}
  });
  if(cases.length>1)host.querySelector('input').focus();
 }catch(error){report(error);}
}
function openFiles(preselect=D.quickSaveKind(userMode),action=''){
 const pending=userMode?[]:definitionDrafts.pending();
 if(draftScreen){usePublishedWorkspace();publishedModal=true;}
 const kinds=Object.entries(D.fileKinds)
  .filter(([key])=>!userMode||key==='DocumentData'||key==='Workspace')
  .map(([value,file])=>({value,label:file.label}));
 openModal('ファイル',`
  <div class="file-grid" data-action="${action}">
   <section class="file-save-group" aria-labelledby="file-save-title">
    <h3 id="file-save-title">名前を付けて保存</h3>
    <label>保存する内容<select id="file-kind" aria-describedby="file-explanation">${options(kinds,preselect)}</select></label>
    <p id="file-explanation" role="status"></p>
    <label>ファイル名<span class="file-name-row"><input id="file-name" maxlength="150"><span id="file-extension"></span></span></label>
    <label class="check"><input id="gzip" type="checkbox">ファイルを圧縮する</label>
    <div class="button-row">
     <button id="file-save" class="primary" aria-describedby="file-explanation"></button>
     <button id="json-show" aria-expanded="false" aria-controls="json-content">JSONを確認</button>
    </div>
    <div id="json-content"></div>
    ${userMode?'':`<div class="file-template">
     <h4>入力者に渡す様式</h4>
     <p>入力値や添付、履歴を含まない様式を作ります。</p>
     <button id="template-download" data-icon="form">配布用の様式を保存</button>
    </div>`}
   </section>
   <section class="file-open-group" aria-labelledby="file-open-title">
    <h3 id="file-open-title">開く</h3>
    <div class="file-drop">
     <label for="file-load" class="file-picker" data-icon="folder">DocBenchのファイルを開く</label>
     <input id="file-load" type="file" accept=".json,.gz,application/json,application/gzip" aria-describedby="file-formats">
     <small id="file-formats">様式、入力データ、全体ファイルなど（.json / .gz）</small>
    </div>
    ${userMode?'':'<button id="word-import-shortcut" data-icon="form">Word文書を取り込む（.docx）</button>'}
    <button id="cases-open" data-icon="history">保存した案件を開く</button>
    <button id="template-start" data-icon="new">この様式で入力を始める</button>
    <details>
     <summary>JSONを貼り付けて読み込む</summary>
     <textarea id="json-paste" class="code-editor" aria-label="読み込むJSON"></textarea>
     <button id="paste-load">読み込む</button>
    </details>
    <details>
     <summary>自動バックアップから復元</summary>
     <p>直近の履歴の記録前、またはファイルの読み込み前の状態を確認できます。</p>
     <button id="restore-backup">バックアップを確認</button>
     <button id="recovery-original-save" hidden>復旧前の原本をダウンロード</button>
    </details>
   </section>
  </div>`);
 D.addIcons($('#modal-body'));
 if(pending.length){
  const notice=document.createElement('div');notice.className='pending-notice';
  notice.textContent='未反映の変更は保存ファイルや出力に含まれません。';
  for(const key of pending){
   const back=document.createElement('button');back.textContent=({definition:'入力項目',types:'型',rules:'条件'})[key]+'を確認';
   back.onclick=()=>{$('#modal').close();publishedModal=false;$('[data-view="'+key+'"]').click();};
   notice.append(back);
  }
  $('#modal-body').prepend(notice);
 }
 if(!userMode){
  $('#template-download').onclick=()=>{
   try{
    const template=D.envelope(publishedWorkspace(),'FormTemplate');
    D.download(D.encodeJSON(template,false),template.definition.title+'.template.json');
   }catch(error){report(error);}
  };
  $('#word-import-shortcut').onclick=openWordImport;
 }
 $('#template-start').onclick=()=>{
  try{openCaseStart(D.envelope(publishedWorkspace(),'FormTemplate'));}catch(error){report(error);}
 };
 $('#cases-open').onclick=openCaseList;
 const recoveryDownload=$('#recovery-original-save');
 // Check existence without reading a potentially large recovery file.
 if(db){const request=db.transaction('workspaces').objectStore('workspaces').count('recovery-original');request.onsuccess=()=>{recoveryDownload.hidden=!request.result;};}
 else recoveryDownload.hidden=localStorage.getItem('docbench:recovery-original')===null;
 recoveryDownload.onclick=()=>downloadOriginal('recovery-original').catch(report);
 const selector=$('#file-kind'),name=$('#file-name'),compression=$('#gzip'),preview=$('#json-content');
 let automaticName='';
 function clearPreview(){
  preview.replaceChildren();
  $('#json-show').textContent='JSONを確認';
  $('#json-show').setAttribute('aria-expanded','false');
 }
 function updateSaveAction(){
  const kind=selector.value,file=D.fileKinds[kind];
  if(!name.value||name.value===automaticName)name.value=automaticName=(ws.caseName||ws.definition.title)+'_'+file.name;
  const explanation=$('#file-explanation');
  explanation.textContent=file.description;
  explanation.dataset.kind=kind;
  $('#file-save').textContent=file.name+'を保存';
  clearPreview();
 }
 selector.onchange=updateSaveAction;
 updateSaveAction();
 compression.onchange=()=>$('#file-extension').textContent=compression.checked?'.json.gz':'.json';
 compression.onchange();
 $('#file-save').onclick=()=>saveFile(selector.value,name.value,compression.checked);
 if(action==='open')$('#file-load').focus();
 if(action==='save')name.select();
 $('#json-show').onclick=()=>{
  if(preview.childElementCount){clearPreview();return;}
  try{
   const value=JSON.stringify(D.envelope(publishedWorkspace(),selector.value),null,2);
   preview.innerHTML='<textarea id="json-display" class="code-editor" aria-label="保存するJSON" readonly></textarea><button id="json-copy" class="small">コピー</button>';
   $('#json-display').value=value;
   $('#json-copy').onclick=()=>copyText($('#json-display'));
   $('#json-show').textContent='JSONを閉じる';
   $('#json-show').setAttribute('aria-expanded','true');
  }catch(err){report(err);}
 };
 $('#file-load').onchange=async ev=>{try{if(ev.target.files[0])confirmImport(await D.decodeJSON(ev.target.files[0]));}catch(err){report(err);}};$('#paste-load').onclick=()=>{try{confirmImport(D.assertImport(JSON.parse($('#json-paste').value)));}catch(err){report(err);}};
 $('#restore-backup').onclick=async()=>{try{const backup=await readStore('backup');if(!backup){notify('バックアップはまだありません');return;}confirmImport(backup);}catch(err){report(err);}};
}
async function copyText(el){try{if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(el.value);notify('コピーしました');}else{el.focus();el.select();if(document.execCommand('copy'))notify('コピーしました');else notify('選択された文字をCtrl+Cでコピーしてください');}}catch{el.focus();el.select();notify('選択された文字をCtrl+Cでコピーしてください');}}
function validateIncoming(v){if(v.kind==='TypeLibrary'){if(userMode)throw Error('型ライブラリは編集者画面で読み込んでください');D.importTypeLibrary(ws.definition,v);return;}const def=v.kind==='Definition'?v:v.kind==='Workspace'?v.definition:ws.definition,render=v.kind==='RenderDefinition'?v:v.kind==='Workspace'?v.render:null;
 const checked=D.validateDefinition(def,render);if(checked.errors.length)throw Error('読み込む定義に問題があります: '+checked.errors.map(x=>x.path+' '+x.message).slice(0,5).join(' / '));
 if(v.kind==='DocumentData'&&(!v.values||typeof v.values!=='object'))throw Error('入力データにvaluesがありません');if(['DocumentData','RenderDefinition'].includes(v.kind)&&v.definitionId!==ws.definition.id)throw Error('現在の要件定義とIDが一致しません。対応するDefinitionを先に読み込んでください。');
 if(v.kind==='Workspace'&&(v.data.definitionId!==v.definition.id||v.render.definitionId!==v.definition.id))throw Error('全体ファイル内の要件定義IDが一致しません');}
function confirmImport(v){if(v.kind==='FormTemplate'){openCaseStart(v);return;}try{validateIncoming(v);}catch(err){report(err);return;}if(v.kind==='TypeLibrary'){const merged=D.importTypeLibrary(ws.definition,v);openModal('型ライブラリを読み込む','<p>型 '+v.typeDefinitions.length+' 件をこの書式へコピーします。同じIDで定義が異なる型は別の型として追加し、既存の項目と入力値を保持します。</p><div class="button-row"><button id="import-confirm" class="primary">読み込む</button><button id="import-cancel">キャンセル</button></div>');$('#import-cancel').onclick=()=>$('#modal').close();$('#import-confirm').onclick=async()=>{try{await writeStore('backup',ws);mutate(()=>{D.snapshot(ws,'型ライブラリ読込前');ws.definition.typeDefinitions=merged;D.snapshot(ws,'型ライブラリを読み込み');});$('#modal').close();notify('型ライブラリを読み込みました');}catch(err){report(err);}};return;}openModal('読込内容を確認','<p><strong>'+e(v.kind)+'</strong> を読み込みます。</p><p class="muted">現在の'+(v.kind==='Workspace'?'全体':v.kind==='Definition'?'要件定義':v.kind==='RenderDefinition'?'出力定義':'入力データ')+'を置き換えます。現在の内容はバックアップに残します。</p><div class="button-row"><button id="import-confirm" class="primary">読み込む</button><button id="import-cancel">キャンセル</button></div>');$('#import-cancel').onclick=()=>$('#modal').close();$('#import-confirm').onclick=async()=>{try{if(v.kind==='Workspace'&&v.id!==ws.id)await writeStore('case:'+ws.id,ws);await writeStore('backup',ws);mutate(()=>{const incoming=D.clone(v);delete incoming.history;if(v.kind==='Workspace'){ws=D.clone(v);selected=null;}else{D.snapshot(ws,'読込前の状態');if(v.kind==='Definition'){ws.definition=incoming;ws.data.values=normalizeValues(incoming.fields,ws.data.values);ws.data.definitionId=incoming.id;ws.render.definitionId=incoming.id;selected=null;}if(v.kind==='RenderDefinition')ws.render=incoming;if(v.kind==='DocumentData')ws.data=incoming;D.snapshot(ws,v.kind+'を読み込み');}resetInputReview();});$('#modal').close();notify('読み込みました');}catch(err){report(err);}};}
function openReference(kind){
 const isDefinition=kind==='definition',value=isDefinition?JSON.stringify(ws.definition,null,2):D.specification;
 openModal(isDefinition?'項目定義（Definition）':'出力定義の仕様','<p class="muted">'+(isDefinition?'現在の入力項目・型・入力規則をJSONで表示します。LLMに出力デザインを依頼する際に、この定義と出力仕様を渡してください。':'公開JSON仕様です。形式別の配置・書式・参照方法を含みます。LLMにはこの仕様と現在の項目定義を渡してください。')+'</p><div class="button-row"><button id="reference-save" class="primary">保存</button><button id="reference-copy">コピー</button><button id="reference-select">全選択</button><button id="reference-other">'+(isDefinition?'出力定義の仕様を表示':'項目定義を表示')+'</button></div><textarea id="reference-text" class="code-editor reference-text" readonly aria-label="'+(isDefinition?'項目定義JSON':'公開JSON仕様')+'"></textarea>');
 $('#reference-text').value=value||'仕様を読み込めませんでした';
 $('#reference-save').onclick=()=>{const filename=isDefinition?(ws.definition.title||'definition').replace(/[\\/:*?"<>|]/g,'_')+'.definition.json':'docbench-output-specification.md';D.download(new Blob([$('#reference-text').value],{type:isDefinition?'application/json;charset=utf-8':'text/markdown;charset=utf-8'}),filename);};
 $('#reference-select').onclick=()=>{$('#reference-text').focus();$('#reference-text').select();};
 $('#reference-copy').onclick=async()=>{try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText($('#reference-text').value);else{$('#reference-text').focus();$('#reference-text').select();if(!document.execCommand('copy'))throw Error('コピーできません。全選択してCtrl+Cでコピーしてください。');}notify('コピーしました');}catch(err){$('#reference-text').focus();$('#reference-text').select();notify('全選択しました。Ctrl+Cでコピーしてください。');}};
 $('#reference-other').onclick=()=>openReference(isDefinition?'specification':'definition');
}
$('#definition-json-open').onclick=()=>openReference('definition');
$('#specification-open').onclick=()=>openReference('specification');
$('#files-open').onclick=()=>openFiles();
function saveFile(kind,name,gzip=false){
 try{
  const safe=name.trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\.json(?:\.gz)?$/i,'')||'DocBench';
  const filename=safe+'.json'+(gzip?'.gz':'');
  D.download(D.encodeJSON(D.envelope(publishedWorkspace(),kind),gzip),filename);
  notify('「'+filename+'」のダウンロードを開始しました');
 }catch(error){report(error);}
}
function quickSave(){
 if(!userMode&&definitionDrafts.pending().length){openFiles('Workspace','save');return;}
 const current=publishedWorkspace(),kind=D.quickSaveKind(userMode);
 saveFile(kind,(current.caseName||current.definition.title)+'_'+D.fileKinds[kind].name);
}
function dirty(){const head=ws.history.find(n=>n.id===ws.branches[ws.currentBranch]);return !D.equal(head?.state,D.state(ws));}
function showHistory(){usePublishedWorkspace();publishedModal=true;const head=ws.branches[ws.currentBranch],nodes=[...ws.history].reverse();openModal('履歴・派生','<div class="dialog-grid"><section><h3>現在の状態を記録</h3><p class="muted">'+e(ws.currentBranch)+' '+(dirty()?'· 未記録の編集があります':'· 記録済み')+'</p><label>変更内容<input id="snapshot-message" placeholder="例：提出版 / 予算説明追記"></label><button id="snapshot-create" class="primary">スナップショットを記録</button><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h3>派生と統合</h3><label>派生先<select id="branch-select">'+options(Object.keys(ws.branches),ws.currentBranch)+'</select></label><div class="button-row"><button id="branch-switch">切り替え</button><button id="branch-merge">現在の版へマージ</button></div><label style="margin-top:15px">新しい派生名<input id="new-branch" placeholder="例：室長修正版"></label><button id="branch-create">この状態から派生</button><details><summary>他の人の修正版を取り込む</summary><p class="muted">同じ全体ファイルから派生したWorkspaceを選びます。共通の履歴IDで関連付けます。</p><input id="branch-import" type="file" accept=".json,.gz"></details><details open><summary>差分表示</summary><label>比較元<select id="diff-from">'+options(nodes.map(n=>({value:n.id,label:n.message+' · '+n.author})),head)+'</select></label><label>比較先<select id="diff-to">'+options([{value:'working',label:'現在の編集中の状態'},...nodes.map(n=>({value:n.id,label:n.message+' · '+n.author}))],'working')+'</select></label><button id="diff-show">差分を表示</button></details></section><section><h3>状態の履歴 <span class="badge">'+nodes.length+'</span></h3>'+nodes.map(n=>'<article class="history-node"><h3>'+e(n.message)+' '+(n.id===head?'<span class="badge">現在の親状態</span>':'')+'</h3><div class="history-meta">'+e(n.author)+' · '+new Date(n.createdAt).toLocaleString('ja-JP')+'<br>親：'+e(n.parents.map(p=>ws.history.find(x=>x.id===p)?.message||p).join(' ＋ ')||'なし')+'<br>'+e(n.id)+'</div>'+Object.entries(ws.branches).filter(([,id])=>id===n.id).map(([name])=>'<span class="badge">⑂ '+e(name)+'</span>').join(' ')+(n.comments||[]).map(c=>'<div class="comment">'+e(c.author)+'：'+e(c.text)+'</div>').join('')+'<div class="history-tools"><input data-comment-input="'+n.id+'" aria-label="コメント" placeholder="指摘・対応内容"><button data-comment="'+n.id+'" class="small">コメント</button><button data-restore="'+n.id+'" class="small">復元</button></div></article>').join('')+'</section></div>');
 $('#snapshot-create').onclick=async()=>{const message=$('#snapshot-message').value,controls=$$('#modal-body input,#modal-body select,#modal-body button');controls.forEach(el=>el.disabled=true);$('#snapshot-create').textContent='記録中…';try{await writeStore('backup',ws);mutate(()=>D.snapshot(ws,message));showHistory();}catch(err){report(err);}finally{controls.forEach(el=>el.disabled=false);}};
 $('#branch-create').onclick=()=>{const name=$('#new-branch').value.trim();if(!name||name.length>80||['__proto__','constructor','prototype'].includes(name)||Object.hasOwn(ws.branches,name)){notify('80文字以内の一意な派生名を入力してください');return;}mutate(()=>{if(dirty())D.snapshot(ws,'派生前の編集を記録');ws.branches[name]=ws.branches[ws.currentBranch];ws.currentBranch=name;});showHistory();};
 $('#branch-switch').onclick=()=>{const name=$('#branch-select').value;if(name===ws.currentBranch)return;mutate(()=>{if(dirty())D.snapshot(ws,'切り替え前の編集を記録');D.checkout(ws,name);selected=null;resetInputReview();});showHistory();};
 $('#branch-merge').onclick=()=>beginMerge($('#branch-select').value);
 $('#branch-import').onchange=async ev=>{try{const incoming=await D.decodeJSON(ev.target.files[0]);if(incoming.kind!=='Workspace')throw Error('派生の取込には全体ファイルを使います');validateIncoming(incoming);const ids=new Set(ws.history.map(n=>n.id));if(!incoming.history.some(n=>ids.has(n.id)))throw Error('共通の履歴がありません。同じ全体ファイルから派生した修正版を指定してください');if(incoming.definition.id!==ws.definition.id)throw Error('別の要件定義の修正版です');for(const n of incoming.history){const local=ws.history.find(x=>x.id===n.id);if(local&&(!D.equal(n.state,local.state)||!D.equal(n.parents,local.parents)))throw Error('同じ履歴IDの内容が一致しません');}let count=0;mutate(()=>{if(!D.equal(incoming.history.find(n=>n.id===incoming.branches[incoming.currentBranch])?.state,D.state(incoming)))D.snapshot(incoming,'取込時の未記録編集');for(const n of incoming.history){const local=ws.history.find(x=>x.id===n.id);if(!local){ws.history.push(n);count++;}else for(const c of n.comments||[])if(!(local.comments||[]).some(x=>x.id===c.id))(local.comments||=[]).push(c);}for(const [name,id] of Object.entries(incoming.branches)){if(ws.branches[name]===id)continue;let k=name;if(Object.hasOwn(ws.branches,k)){k=name+'（取込）';while(Object.hasOwn(ws.branches,k))k+='+';}ws.branches[k]=id;}});notify(count+'件の履歴を取り込みました');showHistory();}catch(err){report(err);}};
 $('#diff-show').onclick=()=>{const a=ws.history.find(n=>n.id===$('#diff-from').value)?.state,b=$('#diff-to').value==='working'?D.state(ws):ws.history.find(n=>n.id===$('#diff-to').value)?.state;const changes=D.diff(a,b);openModal('項目ごとの差分','<p class="muted">'+changes.length+'件の変更 · 配列はIDごとに比較し、順序を別の変更として表示します。</p><table class="diff-table"><thead><tr><th>項目</th><th>変更前</th><th>変更後</th></tr></thead><tbody>'+changes.map(x=>'<tr><td>'+e(x.path)+'</td><td>'+e(pretty(x.before))+'</td><td>'+e(pretty(x.after))+'</td></tr>').join('')+'</tbody></table><button id="diff-back" style="margin-top:15px">履歴へ戻る</button>');$('#diff-back').onclick=showHistory;};
 $$('[data-comment]').forEach(b=>b.onclick=()=>{const input=$$('[data-comment-input]').find(x=>x.dataset.commentInput===b.dataset.comment);if(!input.value.trim())return;mutate(()=>ws.history.find(n=>n.id===b.dataset.comment).comments.push({id:D.uid(),author:ws.actor,createdAt:D.now(),text:input.value.trim()}));showHistory();});
 $$('[data-restore]').forEach(b=>b.onclick=()=>{const n=ws.history.find(n=>n.id===b.dataset.restore);mutate(()=>{if(dirty())D.snapshot(ws,'復元前の編集を記録');Object.assign(ws,D.clone(n.state));D.snapshot(ws,'復元：'+n.message);selected=null;resetInputReview();});showHistory();});
}
function pretty(v){return v===undefined?'（削除・未定義）':JSON.stringify(v,null,2);}
$('#history-open').onclick=showHistory;
function beginMerge(branch){if(branch===ws.currentBranch){notify('別の派生を選んでください');return;}if(dirty())mutate(()=>D.snapshot(ws,'マージ前の編集を記録'));const leftId=ws.branches[ws.currentBranch],rightId=ws.branches[branch],baseId=D.ancestor(ws,leftId,rightId);if(!baseId){notify('共通の親状態がありません');return;}const n=id=>ws.history.find(x=>x.id===id);mergeSession={branch,leftId,rightId,base:D.clone(n(baseId).state),left:D.clone(n(leftId).state),right:D.clone(n(rightId).state),choices:{}};showMerge();}
function mergedResult(){const m=mergeSession,result=m.editedState?{value:D.clone(m.editedState),conflicts:[]}:D.merge(m.base,m.left,m.right,m.choices);const check=D.validateDefinition(result.value.definition,result.value.render),validation=[...check.errors,...D.validateData(result.value.definition,result.value.data.values)];if(result.value.data.definitionId!==result.value.definition.id||result.value.render.definitionId!==result.value.definition.id)validation.push({path:'definitionId',message:'要件定義との参照ID不一致'});return {...result,validation};}
function showMerge(){const m=mergeSession,r=mergedResult();openModal('マージ：'+m.branch+' → '+ws.currentBranch,'<p class="muted">共通の親状態をもとに、要件定義・出力定義・入力データを統合します。</p><div class="notice '+(r.conflicts.length?'warn':'')+'">'+(r.conflicts.length?r.conflicts.length+'件の競合を解決してください。':'項目単位の競合はすべて解決済みです。')+'</div>'+r.conflicts.map((c,i)=>'<article class="conflict-card"><h3>'+e(c.reason)+'</h3><p class="muted">'+e(c.path)+'</p><div class="conflict-values"><div><strong>現在の版</strong><pre>'+e(pretty(c.left))+'</pre></div><div><strong>'+e(m.branch)+'</strong><pre>'+e(pretty(c.right))+'</pre></div></div><div class="button-row"><button data-resolve="left" data-conflict="'+i+'">現在の版を採用</button><button data-resolve="right" data-conflict="'+i+'">修正版を採用</button><button data-resolve="base" data-conflict="'+i+'">親状態に復元</button><button data-resolve="delete" data-conflict="'+i+'">削除</button></div><details><summary>値を編集・両方統合</summary><p class="muted">JSONで値を入力します。配列はIDを保って編集し、複製・追加する要素には新しいIDを付けてください。</p><textarea data-custom="'+i+'" class="code-editor">'+e(pretty(c.left===undefined?c.right:c.left))+'</textarea><button data-resolve="custom" data-conflict="'+i+'">編集値を採用</button></details></article>').join('')+issueList(r.validation,'マージ後の検証：このまま確定できません')+'<details><summary>統合結果を編集して制約違反を修正</summary><p class="muted">要素の追加・削除・復元・移動、キー重複や最小・最大行数の修正は統合結果で行えます。項目単位の競合を解決後に使用してください。</p><textarea id="merged-json" class="code-editor">'+e(JSON.stringify(r.value,null,2))+'</textarea><button id="merged-edit">この統合結果を検証</button></details><div class="button-row" style="margin-top:18px"><button id="merge-finish" class="primary" '+(r.conflicts.length||r.validation.length?'disabled':'')+'>マージを確定</button><button id="merge-cancel">キャンセル</button><button id="merge-reset">解決をやり直す</button></div>');
 $$('[data-resolve]').forEach(b=>b.onclick=()=>{const c=r.conflicts[Number(b.dataset.conflict)],mode=b.dataset.resolve;try{const choice={mode};if(mode==='custom')choice.value=JSON.parse($$('[data-custom]').find(x=>x.dataset.custom===b.dataset.conflict).value);m.choices[c.path]=choice;showMerge();}catch(err){report(err);}});
 $('#merge-cancel').onclick=()=>{mergeSession=null;$('#modal').close();};$('#merge-reset').onclick=()=>{m.choices={};delete m.editedState;showMerge();};
 $('#merged-edit').onclick=()=>{if(r.conflicts.length){notify('先に項目単位の競合を解決してください');return;}try{const edited=JSON.parse($('#merged-json').value);D.assertImport({kind:'Workspace',formatVersion:1,definition:edited.definition,render:edited.render,data:edited.data,history:ws.history,branches:ws.branches,currentBranch:ws.currentBranch});const check=[...D.validateDefinition(edited.definition,edited.render).errors,...D.validateData(edited.definition,edited.data.values)];if(check.length){notify(check.slice(0,3).map(x=>x.path+': '+x.message).join(' / '));return;}m.editedState=edited;showMerge();}catch(err){report(err);}};
 $('#merge-finish').onclick=async()=>{const final=mergedResult();if(final.conflicts.length||final.validation.length)return;$('#merge-finish').disabled=true;$('#merge-finish').textContent='保存中…';try{await writeStore('backup',ws);mutate(()=>{Object.assign(ws,D.clone(final.value));D.snapshot(ws,'マージ：'+m.branch,[m.leftId,m.rightId]);selected=null;resetInputReview();});mergeSession=null;$('#modal').close();notify('マージしました');}catch(err){report(err);}};
}
// Home is outside the editor. Returning to the open document never reconstructs it.
function focusDocument(){
 if(view!=='render')return;
 requestAnimationFrame(()=>{if(view==='render'&&$('#start').hidden&&!$('dialog[open]'))canvasController?.activeEditor?.()?.view.focus();});
}
const start=$('#start'),feedback=$('#start-feedback');
async function startAction(job){
 if(start.inert)return;
 start.inert=true;feedback.textContent='';
 try{await job();}catch(error){feedback.textContent=error.message;}
 finally{start.inert=false;}
}
function returnFromStart(){
 if(!hasDocument)return;
 start.hidden=true;
 $('#home-open').focus();focusDocument();
}
let homeGeneration=0;
async function showStart(){
 const generation=++homeGeneration;
 const recent=$('#start .recent-documents');
 start.hidden=false;feedback.textContent='';start.scrollTop=0;
 $('#home-return').hidden=!hasDocument;
 $('#start-recent').replaceChildren();
 recent.querySelector('.recent-search').hidden=true;
 recent.querySelector('.recent-result').textContent='';
 if(hasDocument)$('#home-return').focus({preventScroll:true});
 const rows=hasDocument?[{...describeCase(ws),current:true}]:[];
 try{rows.push(...await recentCases());}
 catch(error){feedback.textContent='保存した案件の一覧を取得できません。'+error.message;}
 if(generation!==homeGeneration||start.hidden)return;
 D.showRecent(recent,rows,c=>{
  if(c.current){returnFromStart();return;}
  startAction(async()=>{
   const next=await readStore('case:'+c.id);
   const screen=['form','definition','render','types','rules'].includes(c.screen)?c.screen:next.caseName?'form':'render';
   await switchCase(next,screen,c.editor===true);
  });
 });
}
async function untitledName(base){
 const used=new Set([hasDocument?ws.caseName||ws.definition.title:'']);
 try{for(const c of await archivedCases())used.add(c.name);}
 catch{notify('以前の書類との名前の重複を確認できませんでした。');}
 if(!used.has(base))return base;
 let i=2;
 while(used.has(base+' '+i))i++;
 return base+' '+i;
}
$('#home-open').onclick=showStart;
$('#home-return').onclick=returnFromStart;
$('#start-word').onclick=()=>openWordImport({standalone:true});
$('#start-json').onclick=()=>$('#start-upload').click();
$('#start-upload').onchange=event=>{
 const file=event.target.files[0];event.target.value='';
 if(file)startAction(async()=>{
  const value=await D.decodeJSON(file);
  if(value.kind==='FormTemplate'){openCaseStart(value);return;}
  if(value.kind!=='Workspace')throw Error('配布された様式か全体ファイルを選んでください。入力データは対象の書類を開き、「ファイル」から読み込みます。');
  validateIncoming(value);
  openModal('案件を開く','<p>'+e(value.caseName||value.definition.title)+'（書類 '+value.render.documents.length+' 件）</p><p class="muted">同じ案件を開いている場合は、現在の内容をバックアップに残します。</p><button id="start-confirm" class="primary">開く</button>');
  $('#start-confirm').onclick=async event=>{
   const b=event.currentTarget;b.disabled=true;
   try{await switchCase(value,value.caseName?'form':'render');}catch(error){b.disabled=false;report(error);}
  };
 });
};
for(const button of $$('[data-new]'))button.onclick=()=>startAction(async()=>{
 const kind=button.dataset.new;
 if(kind==='sample')return switchCase(D.sample());
 const name=await untitledName({docx:'無題の文書',xlsx:'無題の表',pptx:'無題のスライド',definition:'無題のフォーム'}[kind]);
 await switchCase(D.createWorkspace(name,ws.actor,kind==='definition'?'docx':kind),kind==='definition'?'definition':'render');
});
document.addEventListener('keydown',event=>{
 if(start.hidden||$('dialog[open]')||event.isComposing)return;
 if(event.key==='Escape')returnFromStart();
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='o'){event.preventDefault();$('#start-json').click();}
});

function showRecovery(error) {
 workspaceReady=false;
 clearTimeout(saveTimer);
 workspaceUI.setSaveStatus('復旧待ち');
 $('.topbar').inert=true;
 $('#app-sidebar').inert=true;
 const host=$('#app');
 host.innerHTML='<section class="panel"><div class="panel-body"><h2>保存済みの案件を復元</h2><p>原本を保持し、自動保存を停止しました。</p><p role="status" id="recovery-status"></p><div class="button-row"><button id="recovery-download">原本をダウンロード</button><button id="recovery-retry">再読み込み</button></div><h3>復元する案件を選ぶ</h3><button id="recovery-backup">自動バックアップを確認</button><label>全体ファイルから復元<input type="file" id="recovery-file" accept=".json,.gz"></label><p id="recovery-choice" role="status"></p><button id="recovery-apply" class="primary" disabled>この案件を復元</button></div></section>';
 $('#recovery-status').textContent=error.message;
 $('#recovery-download').onclick=()=>downloadOriginal('current').catch(report);
 $('#recovery-retry').onclick=()=>location.reload();
 let candidate;
 const apply=$('#recovery-apply'),choice=$('#recovery-choice'),file=$('#recovery-file'),backup=$('#recovery-backup');
 async function select(load){
  candidate=null;apply.disabled=true;backup.disabled=true;file.disabled=true;
  try {
   const value=await load();
   if(!value)throw Error('自動バックアップはありません');
   candidate=requireWorkspace(value);
   choice.textContent=candidate.definition.title+'（履歴 '+candidate.history.length+'件）。復元前の原本も退避します。';
   apply.disabled=false;
  }catch(err){choice.textContent=err.message;}
  finally{backup.disabled=false;file.disabled=false;}
 }
 backup.onclick=()=>select(()=>readStore('backup'));
 file.onchange=()=>{if(file.files[0])select(()=>D.decodeJSON(file.files[0]));};
 apply.onclick=async()=>{
  apply.disabled=true;backup.disabled=true;file.disabled=true;
  try {
   await writeStore('current',candidate,true);
   location.reload();
  }catch(err){choice.textContent=err.message;apply.disabled=false;backup.disabled=false;file.disabled=false;}
 };
}
async function init(){
 try {
  if(window.indexedDB)db=await new Promise((resolve,reject)=>{
   let blocked=false;
   const request=indexedDB.open('docbench-workspace-v1',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('workspaces');
   request.onsuccess=()=>{if(blocked)request.result.close();else resolve(request.result);};
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>{blocked=true;reject(Error('ほかのタブが保存領域を使用しています'));};
  });
 }catch(err){
  // Some browsers disable IndexedDB altogether, but still support localStorage.
  if(!['SecurityError','NotSupportedError'].includes(err.name)){
   $('.topbar').inert=true;$('#app-sidebar').inert=true;workspaceUI.setSaveStatus('復旧待ち');
   $('#app').innerHTML='<section class="panel"><div class="panel-body"><h2>保存領域を開けません</h2><p>案件の自動保存を停止しました。</p><p id="storage-error"></p><button id="storage-retry">再読み込み</button></div></section>';
   $('#storage-error').textContent=err.message;$('#storage-retry').onclick=()=>location.reload();
   return;
  }
 }
 try {
  const saved=await readStore('current');
  ws=saved||D.createWorkspace('無題の文書');
  userMode=location.hash.toLowerCase()!=='#editor';view=userMode?'form':'definition';selected=ws.definition.fields[0]?.id;
  hasDocument=!!saved||!userMode;
  if(hasDocument){
   try{if(saved&&!userMode&&sessionStorage.getItem('docbench:editDocument')===ws.id)view=editorView='render';}catch{}
   render();
  }else showStart();
  workspaceReady=true;
  if(saved)workspaceUI.setSaveStatus('このブラウザに保存済み');
  else workspaceUI.setSaveStatus('新規書類');
  rootAPI();
 }catch(err){showRecovery(err);}
}
function rootAPI(){window.DocBenchApp={getWorkspace:()=>D.clone(ws),getPublishedWorkspace:()=>D.clone(publishedWorkspace()),getPreviewValues:()=>D.clone(formValues()),applyDefinitionDraft,definitionDraftStatus:()=>definitionDrafts.status(),setWorkspace:value=>{value=D.assertImport(D.clone(value));validateIncoming(value);hasDocument=true;$('#start').hidden=true;usePublishedWorkspace();definitionDrafts.reset(value.definition.id);definitionPreviewValues.clear();typeRulePreviewValues.clear();typeRuleScope=null;relatedNavigation.length=0;continuity.resetDrafts();mutate(()=>{ws=D.clone(value);selected=null;resetInputReview();});},save:autoSave,showHistory,openFiles};}
window.addEventListener('pagehide',()=>{if(!workspaceReady||!hasDocument)return;continuity.commitInput();if(draftScreen)definitionDrafts.capture(ws);clearTimeout(saveTimer);if(unsavedChanges)autoSave();});
init().catch(report);
})();
