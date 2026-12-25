(function(root){
'use strict';
const D=root.DocBench;
const normalize=value=>String(value).normalize('NFKC').toLocaleLowerCase().trim();
function matches(text,query){const haystack=normalize(text);return normalize(query).split(/\s+/).every(token=>haystack.includes(token));}
function element(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
function fillSelect(select,values,selected,empty){
 select.replaceChildren();
 if(empty)select.add(new Option(empty,''));
 for(const value of values)select.add(new Option(value,value));
 select.value=selected;
}
function openFormOrganizer(host,def,apply,close){
 const layout={mode:def.formLayout?.mode||'tabs',tabs:D.formSections(def).map(s=>({name:s.name,groups:[...s.groups.keys()].filter(Boolean)}))};
 const locations=new Map(def.fields.map(f=>[f.id,D.formLocation(f)])),checked=new Set();
 const names=new Map();
 for(const f of def.fields){const name=normalize(f.label);names.set(name,(names.get(name)||0)+1);}
 host.innerHTML=`<div class="form-organizer">
 <label>入力画面の表示<select data-org="mode"><option value="tabs">タブを切り替えて入力</option><option value="sections">1画面にすべて表示</option></select></label>
 <fieldset class="org-destination"><legend>移動先</legend>
 <label>タブ<select data-org="tab"></select></label><label>グループ<select data-org="group"></select></label>
 <details><summary>タブ・グループを編集</summary><div data-org="edit"></div></details></fieldset>
 <label>移動する項目を検索<input type="search" data-org="filter" placeholder="項目名・現在のタブ・グループ"></label>
 <label class="check"><input type="checkbox" data-org="all">表示中の項目をすべて選ぶ</label>
 <div class="org-fields" data-org="fields"></div>
 <div class="button-row"><button type="button" data-org="move">選択した項目を移動</button><span data-org="count"></span></div>
 <p role="status" data-org="status"></p>
 <div class="button-row"><button type="button" data-org="apply" class="primary">配置を適用</button><button type="button" data-org="cancel">キャンセル</button></div></div>`;
 const get=key=>host.querySelector('[data-org="'+key+'"]');
 const tabs=get('tab'),groups=get('group'),filter=get('filter'),list=get('fields'),all=get('all'),status=get('status');
 let tab=layout.tabs[0],group='';
 get('mode').value=layout.mode;
 const editors={};
 for(const [key,label] of [['tab','タブ'],['group','グループ']]){
  const row=element('div');row.className='org-edit-row';
  const name=element('input');name.type='text';name.placeholder=label+'名';name.setAttribute('aria-label',label+'名');row.append(name);
  const actions={};
  for(const [op,text] of [['add','追加'],['rename','名前を変更'],['up','上へ'],['down','下へ'],['remove','削除']]){
   const b=element('button',text);b.type='button';b.setAttribute('aria-label',op==='rename'?label+'名を変更':label+'を'+text);row.append(b);actions[op]=b;b.onclick=()=>edit(key,op,name.value.trim());
  }
  get('edit').append(row);editors[key]={name,actions};
 }
 function edit(key,op,name){
  const isTab=key==='tab',items=isTab?layout.tabs.map(t=>t.name):tab.groups,current=isTab?tab.name:group,index=items.indexOf(current);
  if(['add','rename'].includes(op)&&(!name||items.some(n=>n===name&&(op==='add'||n!==current)))){
   status.textContent=name?'同じ名前がすでにあります。':'名前を入力してください。';return;
  }
  if(op==='add'){
   if(isTab){tab={name,groups:[]};layout.tabs.push(tab);group='';}else{tab.groups.push(name);group=name;}
  }else if(op==='rename'){
   if(isTab)tab.name=name;else{tab.groups[index]=name;group=name;}
   for(const loc of locations.values()){
    if(isTab&&loc.tab===current)loc.tab=name;
    else if(!isTab&&loc.tab===tab.name&&loc.group===current)loc.group=name;
   }
  }else if(op==='remove'){
   if(isTab){
    layout.tabs.splice(index,1);tab=layout.tabs[Math.min(index,layout.tabs.length-1)];group='';
    for(const loc of locations.values())if(loc.tab===current){loc.tab=tab.name;loc.group='';}
   }else{
    tab.groups.splice(index,1);group='';
    for(const loc of locations.values())if(loc.tab===tab.name&&loc.group===current)loc.group='';
   }
  }else{
   const dest=index+(op==='up'?-1:1),values=isTab?layout.tabs:tab.groups;
   [values[index],values[dest]]=[values[dest],values[index]];
  }
  editors[key].name.value='';status.textContent=op==='remove'?'項目は「'+tab.name+'」のグループなしに残ります。':'';
  sync();
 }
 let shown=[];
 function selection(){
  all.checked=shown.length>0&&shown.every(f=>checked.has(f.id));all.indeterminate=!all.checked&&shown.some(f=>checked.has(f.id));
  all.disabled=!shown.length;get('count').textContent=checked.size+'項目を選択中';get('move').disabled=!checked.size;
 }
 function showFields(){
  list.replaceChildren();shown=[];
  for(const f of def.fields){
   const loc=locations.get(f.id),place=[loc.tab,loc.group].filter(Boolean).join(' › ');
   if(!matches([f.label,f.key,place].join(' '),filter.value))continue;
   shown.push(f);const row=element('label'),box=element('input');box.type='checkbox';box.value=f.id;box.checked=checked.has(f.id);
   box.onchange=()=>{if(box.checked)checked.add(f.id);else checked.delete(f.id);selection();};
   const label=names.get(normalize(f.label))>1?f.label+'（'+f.key+'）':f.label;
   row.append(box,element('span',label),element('small',place));list.append(row);
  }
  if(!shown.length)list.append(element('p','該当する項目がありません。'));
  selection();
 }
 function sync(){
  fillSelect(tabs,layout.tabs.map(t=>t.name),tab.name);fillSelect(groups,tab.groups,group,'グループなし');
  for(const [key,values,current] of [['tab',layout.tabs.map(t=>t.name),tab.name],['group',tab.groups,group]]){
   const a=editors[key].actions,i=values.indexOf(current);
   a.up.disabled=i<=0;a.down.disabled=i<0||i===values.length-1;a.rename.disabled=i<0;a.remove.disabled=i<0||key==='tab'&&values.length===1;
  }
  showFields();
 }
 tabs.onchange=()=>{tab=layout.tabs.find(t=>t.name===tabs.value);group='';sync();};
 groups.onchange=()=>{group=groups.value;sync();};
 filter.oninput=showFields;all.onchange=()=>{for(const f of shown){if(all.checked)checked.add(f.id);else checked.delete(f.id);}showFields();};
 get('move').onclick=()=>{
  const count=checked.size;for(const id of checked)locations.set(id,{tab:tab.name,group});
  checked.clear();showFields();status.textContent=count+'項目を「'+[tab.name,group].filter(Boolean).join(' › ')+'」に移動しました。';
 };
 get('apply').onclick=()=>{layout.mode=get('mode').value;apply(layout,locations);close();};
 get('cancel').onclick=close;
 sync();
}

const activeTabs=new Map();
let nextNavigationId=0;
function mountFormNavigation(host,def,context){
 const tools=host.querySelector('[data-form-tools]'),content=host.querySelector('[data-form-content]');
 if(!tools||!content)return;
 const panels=[...content.querySelectorAll('[data-form-panel]')],tabbed=def.formLayout?.mode==='tabs'&&panels.length>1;
 if(!tools.firstChild){
  tools.innerHTML='<div class="form-tabs" role="tablist" aria-label="入力フォームのタブ"></div><label class="form-search">'+D.uiIcon('search')+'<input type="search" aria-label="入力欄を検索" placeholder="入力欄を検索"></label><div class="form-search-results" hidden><p role="status"></p><div class="form-search-list"></div></div>';
  tools.dataset.navId=String(++nextNavigationId);
 }
 const tablist=tools.querySelector('[role=tablist]'),search=tools.querySelector('input'),results=tools.querySelector('.form-search-results'),list=tools.querySelector('.form-search-list');
 const tabNames=panels.map(p=>p.dataset.formPanel);
 function select(name){
  if(tabbed)activeTabs.set(context,name);
  panels.forEach((p,i)=>{
   const selected=!tabbed||p.dataset.formPanel===name;
   p.hidden=!selected;
   if(tabbed){
    const b=tablist.children[i];p.id=b.getAttribute('aria-controls');p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby',b.id);
    b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;
   }
  });
 }
 tablist.hidden=!tabbed;
 const signature=JSON.stringify(tabbed?tabNames:[]);
 if(tablist.dataset.signature!==signature){
  tablist.dataset.signature=signature;tablist.replaceChildren();
  if(tabbed)for(const [i,name] of tabNames.entries()){
   const b=element('button',name);b.type='button';b.id='form-tab-'+tools.dataset.navId+'-'+i;b.dataset.tabName=name;b.setAttribute('role','tab');b.setAttribute('aria-label',name);b.setAttribute('aria-controls',b.id+'-panel');tablist.append(b);
  }
 }
 tablist.onclick=ev=>{const b=ev.target.closest('[role=tab]');if(b)select(b.dataset.tabName);};
 tablist.onkeydown=ev=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;
  const buttons=[...tablist.children],at=buttons.indexOf(ev.target);if(at<0)return;
  const i=ev.key==='Home'?0:ev.key==='End'?buttons.length-1:(at+buttons.length+(ev.key==='ArrowRight'?1:-1))%buttons.length;
  ev.preventDefault();select(buttons[i].dataset.tabName);buttons[i].focus();
 };
 select(tabNames.includes(activeTabs.get(context))?activeTabs.get(context):tabNames[0]);
 const schema=new Map(D.schemaEntries(def).map(x=>[x.path,x.field]));
 const paths=new Map(),controls=new Map();
 for(const node of content.querySelectorAll('[data-form-path],[data-input],[data-calculated],[data-collection-path],[data-row-path]')){
  const path=node.dataset.input||node.dataset.calculated||node.dataset.formPath||node.dataset.collectionPath||node.dataset.rowPath;
  if(node.hasAttribute('data-input')){
   if(!controls.has(path))controls.set(path,[]);
   controls.get(path).push(node);
  }
  if(!paths.has(path)||node.hasAttribute('data-input')&&!paths.get(path).hasAttribute('data-input'))paths.set(path,node);
 }
 // Cascading tree selectors replace their children when a level changes.
 for(const tree of content.querySelectorAll('[data-tree-control]'))paths.set(tree.dataset.treeControl,tree);
 let fieldId=0;
 for(const [path,items] of controls){
  const first=items[0],field=first.closest('[data-form-path]');
  if(field?.dataset.formPath!==path)continue;
  const label=field.querySelector(':scope>label'),hint=field.querySelector(':scope>.description');
  const id='field-'+tools.dataset.navId+'-'+ ++fieldId;
  if(items.length===1&&first.matches('input:not([type=checkbox]),textarea,select')&&!first.closest('label')){
   first.id=first.id||id;
   if(label)label.htmlFor=first.id;
  }
  if(hint)hint.id=id+'-hint';
  for(const item of items){
   if(hint)item.setAttribute('aria-describedby',hint.id);
   if(label?.querySelector('.required')&&!item.matches('[type=checkbox]'))item.setAttribute('aria-required','true');
  }
 }
 function trail(path){
  const parts=path.split('.'),field=schema.get(parts[0]),loc=field?D.formLocation(field):{};
  const names=[loc.tab,loc.group].filter(Boolean);let prefix='';
  for(const part of parts){
   if(/^\d+$/.test(part)){names.push((Number(part)+1)+'行目');continue;}
   prefix=prefix?prefix+'.'+part:part;
   names.push(schema.get(prefix)?.label||part);
  }
  return names.join(' › ');
 }
 function go(path){
  const node=paths.get(path);if(!node)return;
  if(search.value){search.value='';find();}
  const panel=node.closest('[data-form-panel]');if(tabbed&&panel)select(panel.dataset.formPanel);
  for(let parent=node.parentElement;parent&&parent!==content;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  const focus=node.matches('input,select,textarea,button,[contenteditable=true]')?node:node.querySelector('[data-input]:not(:disabled),.tree-search,summary,[data-row=add]:not(:disabled)')||node;
  if(!focus.matches('input,select,textarea,button,summary,[contenteditable=true]'))focus.tabIndex=-1;
  focus.focus({preventScroll:true});focus.scrollIntoView({block:'center',inline:'nearest'});
 }
 tools.formRoute={
  has:path=>paths.has(path),trail,go,
  target:path=>paths.get(path),
  controls:path=>{
   const target=paths.get(path);
   return target?.hasAttribute('data-tree-control')?[...target.querySelectorAll('[data-input],input[type=search]')]:controls.get(path)||[];
  }
 };
 let entries;
 function find(){
  const query=search.value.trim();results.hidden=!query;list.replaceChildren();if(!query)return;
  if(!entries){
   entries=[...paths.keys()].filter(path=>!/(?:^|\.)\d+$/.test(path)).map(path=>({path,label:trail(path)}));
   const counts=new Map();
   for(const x of entries)counts.set(x.label,(counts.get(x.label)||0)+1);
   for(const x of entries)if(counts.get(x.label)>1)x.label+='（'+x.path+'）';
  }
  const hits=entries.filter(x=>matches(x.label+' '+x.path,query));
  const fragment=document.createDocumentFragment();
  for(const x of hits){const button=element('button',x.label);button.type='button';button.dataset.path=x.path;fragment.append(button);}
  list.append(fragment);results.querySelector('p').textContent=hits.length?hits.length+'件':'一致する入力欄がありません。';
 }
 search.oninput=find;
 list.onclick=ev=>{const b=ev.target.closest('button');if(b){search.value='';find();go(b.dataset.path);}};
 search.onkeydown=ev=>{
  if(ev.isComposing||ev.keyCode===229)return;
  if(ev.key==='Escape'){search.value='';find();}
  else if(['Enter','ArrowDown'].includes(ev.key)&&list.firstElementChild){
   ev.preventDefault();if(ev.key==='Enter'&&list.children.length===1)list.firstElementChild.click();else list.firstElementChild.focus();
  }
 };
 list.onkeydown=ev=>{
  if(ev.key==='Escape'){search.value='';find();search.focus();return;}
  if(!['ArrowUp','ArrowDown'].includes(ev.key))return;
  ev.preventDefault();(ev.key==='ArrowDown'?ev.target.nextElementSibling:ev.target.previousElementSibling||search)?.focus();
 };
 find();
}
Object.assign(D,{openFormOrganizer,mountFormNavigation});
})(globalThis);
