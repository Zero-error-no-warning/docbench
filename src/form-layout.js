/* Tab and group membership uses the existing top-level section and group fields. */
(function(root){
'use strict';
const D=root.DocBench;
function formLocation(field){return {tab:field.section||'基本情報',group:field.group||''};}

function formLayoutErrors(layout){
 if(layout===undefined)return [];
 const issue=message=>[{path:'formLayout',message}];
 if(!layout||!['tabs','sections'].includes(layout.mode)||!Array.isArray(layout.tabs)||!layout.tabs.length)
  return issue('フォームの表示方法とタブを確認してください');
 const names=new Set();
 for(const tab of layout.tabs){
  if(!tab||typeof tab.name!=='string'||!tab.name.trim()||names.has(tab.name)||!Array.isArray(tab.groups))
   return issue('タブには重複しない名前とグループの一覧が必要です');
  if(tab.groups.some(name=>typeof name!=='string'||!name.trim())||new Set(tab.groups).size!==tab.groups.length)
   return issue('同じタブ内のグループには重複しない名前が必要です');
  names.add(tab.name);
 }
 return [];
}

// Include sections from older files and fields added since the layout was last edited.
function formSections(def){
 const configured=def.formLayout&&!formLayoutErrors(def.formLayout).length?def.formLayout.tabs:[];
 const tabs=new Map();
 function section(name){
  if(!tabs.has(name))tabs.set(name,{name,groups:new Map([['',[]]])});
  return tabs.get(name);
 }
 for(const t of configured){const tab=section(t.name);for(const g of t.groups)tab.groups.set(g,[]);}
 for(const field of def.fields){
  const location=formLocation(field),tab=section(location.tab);
  if(!tab.groups.has(location.group))tab.groups.set(location.group,[]);
  tab.groups.get(location.group).push(field);
 }
 if(!tabs.size)section('基本情報');
 return [...tabs.values()];
}
Object.assign(D,{formLocation,formLayoutErrors,formSections});
})(globalThis);
