/* Shared roles: a selected target, editing, an independent result, and explicit definition commits. */
(function(root){
'use strict';const D=root.DocBench;
const stages={types:['型の管理','ほかの項目でも使える入力形式'],definition:['入力項目',''],rules:['条件の設定',''],form:['入力・出力','']};
function mountWorkflowShell(host,screen,cfg={}){
 const stage=stages[screen];document.body.classList.toggle('workflow-screen',!!stage);document.body.dataset.workflow=stage?screen:'';if(!stage)return;
 const bar=document.createElement('div');bar.className='workflow-stage-bar';bar.innerHTML='<strong>'+D.esc(cfg.context?'型の表示条件':stage[0])+'</strong><span>'+D.esc(cfg.context||stage[1])+'</span>';if(cfg.back){const back=document.createElement('button');back.type='button';back.className='workflow-return';back.textContent=cfg.context?'型の設定へ戻る':'元の対象へ戻る';back.onclick=cfg.back;bar.append(back);}host.prepend(bar);
 for(const footer of host.querySelectorAll('.flow-source>.workbench-flow-footer')){footer.querySelector('p')?.remove();for(const button of footer.querySelectorAll('button'))button.classList.remove('primary');}
 const settings=host.querySelector('.flow-settings');if(settings){settings.querySelector('.edit-footer')?.remove();const context=settings.querySelector('.selection-context');if(context)context.classList.add('workflow-target');}
 if(screen==='definition'){
  const layout=host.querySelector('#form-layout-open'),calculations=host.querySelector('#calculations-open');
  layout.dataset.icon='layout';calculations.dataset.icon='calculate';
  layout.textContent='タブ・グループ';calculations.textContent='計算項目';
  bar.append(layout,calculations);
 }
 D.mountDefinitionPreview(host,screen,bar);
 if(screen==='rules'){
  const source=host.querySelector('.rule-palette'),inspector=host.querySelector('.rule-properties'),work=host.querySelector('.rule-workbench');work.classList.add('workflow-rule-workbench');
  const canvas=host.querySelector('#rule-canvas'),area=document.createElement('div');area.className='workflow-rule-canvas-area';canvas.before(area);area.append(canvas,host.querySelector('.rule-minimap-panel'));
  const navigation=host.querySelector('.rule-search'),tools=document.createElement('div');tools.className='workflow-rule-viewport-tools';for(const id of ['rule-arrange','rule-fit','rule-zoom-out','rule-zoom-in']){const button=host.querySelector('#'+id);if(button)tools.append(button);}navigation.append(tools);
  const back=inspector.querySelector('[data-task-back]');if(back)back.textContent='ノードを追加';source.querySelector('.panel-head h3').textContent='ノードを追加';
  const add=source.querySelector('.panel-body'),buttons=[...add.querySelectorAll('[data-add-rule]')];if(buttons.length){const label=document.createElement('label'),select=document.createElement('select'),confirm=document.createElement('button');label.textContent='追加するノード';select.id='workflow-rule-kind';for(const b of buttons){const option=document.createElement('option');option.value=b.dataset.addRule;option.textContent=b.textContent;select.append(option);b.hidden=true;}label.append(select);confirm.id='workflow-rule-add';confirm.className='primary';confirm.textContent='ノードを追加';confirm.onclick=()=>buttons.find(b=>b.dataset.addRule===select.value)?.click();const field=add.querySelector('#rule-source-field').closest('label'),tree=add.querySelector('#rule-tree-field').closest('label');
   add.prepend(label,field,tree,confirm);
   for(const [kind,control] of [['field',field],['treeMatch',tree]]){
    select.querySelector('option[value="'+kind+'"]').disabled=!control.querySelector('option');
   }
   if(select.selectedOptions[0]?.disabled)select.value='literal';
   add.querySelector('h4')?.remove();
   select.onchange=()=>{field.hidden=select.value!=='field';tree.hidden=select.value!=='treeMatch';};
   select.onchange();
   }
 }
 if(screen==='form')mountInputReview(host,bar,cfg);
 D.addIcons(bar);
}
let panes='both',mobilePane='entry';
function mountInputReview(host,bar,cfg){
 const grid=host.querySelector('.form-grid'),small=matchMedia('(max-width:850px)');
 bar.innerHTML=`
  <button id="validate" data-icon="check">入力を検証</button>
  <button id="next-issue" hidden></button>
  <div class="view-choice" role="group" aria-label="入力とプレビューの表示">
   <button id="show-entry" data-show="entry" data-icon="form" title="入力欄だけを表示" aria-label="入力欄だけを表示"><span>入力</span></button>
   <button id="show-both" data-show="both" data-icon="split" title="並べて表示" aria-label="並べて表示"><span>並べて表示</span></button>
   <button id="show-proof" data-show="proof" data-icon="preview" title="プレビューだけを表示" aria-label="プレビューだけを表示"><span>プレビュー</span></button>
  </div>
  <button id="export-document" class="primary">出力</button>`;
 bar.querySelector('#validate').onclick=cfg.validate;
 bar.querySelector('#export-document').onclick=cfg.export;
 bar.querySelector('#next-issue').onclick=()=>cfg.showIssues(true);
 const buttons=[...bar.querySelectorAll('[data-show]')];
 function select(){
  const mode=small.matches?mobilePane:panes;
  grid.dataset.panes=mode;
  for(const b of buttons)b.setAttribute('aria-pressed',String(mode===b.dataset.show));
  grid.dispatchEvent(new Event('docbench:layout'));
 }
 for(const button of buttons)button.onclick=()=>{
  if(small.matches)mobilePane=button.dataset.show;
  else panes=button.dataset.show;
  select();
 };
 // This listener has the lifetime of the current form.
 small.addEventListener('change',select,{signal:cfg.signal});
 select();
 cfg.showIssues();
}
// Summary links, highlights, accessible descriptions and tab counts share a single
// path index. Never re-create the editing controls when validation changes.
function mountInputErrors(host){
 const issues=host.querySelector('#input-issues'),tools=host.querySelector('[data-form-tools]');
 const route=tools?.formRoute;
 if(!issues||!route)return;
 for(const node of host.querySelectorAll('[data-review-invalid]')){
  const id=node.dataset.reviewInvalid;
  const keep=(node.getAttribute('aria-describedby')||'').split(' ').filter(x=>x&&x!==id);
  if(keep.length)node.setAttribute('aria-describedby',keep.join(' '));
  else node.removeAttribute('aria-describedby');
  if(node.validity?.customError)node.setAttribute('aria-invalid','true');
  else node.removeAttribute('aria-invalid');
  delete node.dataset.reviewInvalid;
 }
 for(const note of host.querySelectorAll('[data-review-note]'))note.remove();
 for(const hint of host.querySelectorAll('[data-review-suppressed]')){
  hint.hidden=false;
  delete hint.dataset.reviewSuppressed;
 }
 const messages=new Map(),counts=new Map();
 for(const item of issues.querySelectorAll('[data-issue-path]')){
  const path=item.dataset.issuePath.replace(/\[(\d+)\]/g,(_,n)=>'.'+(Number(n)-1));
  if(!route.has(path))continue;
  const message=item.dataset.issueMessage;
  const button=document.createElement('button');
  button.type='button';
  button.textContent=route.trail(path)+'：'+message;
  button.onclick=()=>route.go(path);
  item.replaceChildren(button);
  if(!messages.has(path))messages.set(path,new Set());
  messages.get(path).add(message);
  const tab=route.target(path).closest('[role=tabpanel]')?.getAttribute('aria-labelledby');
  if(tab)counts.set(tab,(counts.get(tab)||0)+1);
 }
 for(const tab of tools.querySelectorAll('[role=tab]')){
  const count=counts.get(tab.id);
  if(count){
   tab.dataset.issueCount=count;
   tab.setAttribute('aria-description','要確認 '+count+'件');
  }else{
   delete tab.dataset.issueCount;
   tab.removeAttribute('aria-description');
  }
 }
 let n=0;
 for(const [path,lines] of messages){
  const target=route.target(path),controls=route.controls(path);
  const note=document.createElement('div');
  note.id='review-'+tools.dataset.navId+'-'+ ++n;
  note.className='error-text';
  note.dataset.reviewNote=path;
  note.textContent=[...lines].join('　');
  const block=target.closest('.decorated-input,.choice-list,.tree-input')||target.closest('label.check')||target;
  const hint=block.querySelector('[data-number-error],.tree-selection + .error-text');
  if(hint && (hint.dataset.numberError===path||block.matches('.tree-input'))){
   hint.hidden=true;
   hint.dataset.reviewSuppressed='';
  }
  if(block.matches('[data-form-path]'))block.append(note);
  else if(block.matches('tr'))block.cells[0].append(note);
  else block.after(note);
  for(const node of controls.length?controls:[target]){
   node.dataset.reviewInvalid=note.id;
   node.setAttribute('aria-invalid','true');
   node.setAttribute('aria-describedby',[node.getAttribute('aria-describedby'),note.id].filter(Boolean).join(' '));
  }
 }
}
function ruleExplanation(ws){
 const graph=D.ruleGraph(ws.definition),nodes=new Map(graph.nodes.map(n=>[n.id,n]));
 function explain(id,seen=new Set()){
  if(seen.has(id))return '循環';const node=nodes.get(id);if(!node)return '未接続';seen=new Set(seen).add(id);
  const inputs=port=>graph.connections.filter(e=>e.target===id&&(!port||e.input===port)).map(e=>explain(e.source,seen));
  if(node.type==='field')return D.fieldAt(ws.definition,node.field)?.label||node.field||'参照項目なし';if(node.type==='literal')return '「'+String(node.value??'')+'」';if(node.type==='treeMatch')return (D.fieldAt(ws.definition,node.field)?.label||node.field)+' が '+D.treeDisplay(D.fieldAt(ws.definition,node.field)||{},node.path)+(node.operator==='descendant'?' 以下に属する':' と一致する');
  if(node.type==='compare')return (inputs('left')[0]||'未接続')+' が '+(inputs('right')[0]||'未接続')+' '+(D.ruleOperators[node.operator]||'比較方法なし');
  if(node.type==='not')return '（'+(inputs()[0]||'未接続')+'）ではない';return inputs().length?'（'+inputs().join(node.type==='and'?' かつ ':' または ')+'）':'条件を接続してください';
 }
 return D.ruleTargets(ws).filter(target=>target.owner[target.property]).map(target=>({target,expression:target.owner[target.property].nodeId?explain(target.owner[target.property].nodeId):'項目の値が設定と一致するとき'}));
}
Object.assign(D,{mountWorkflowShell,mountInputErrors,ruleExplanation});
})(globalThis);
