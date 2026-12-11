/* Numeric requirements use field IDs so renaming an input keeps its calculations. */
(function(root){
'use strict';
const D=root.DocBench;
const numeric=f=>['Integer','Float'].includes(f.type);
const collection=f=>['Array','Table'].includes(f.type);
const join=(prefix,key)=>prefix?prefix+'.'+key:key;

function calculationCatalog(def){
 const entries=D.schemaEntries(def);
 const byId=new Map(entries.map(entry=>[entry.field.id,entry]));
 const byPath=new Map(entries.map(entry=>[entry.path,entry]));
 const parent=entry=>entry.path.split('.').slice(0,-1).join('.');
 const label=entry=>entry.path.split('.').map((_,i,keys)=>byPath.get(keys.slice(0,i+1).join('.'))?.field.label).join(' › ');
 const peers=target=>entries.filter(e=>e!==target&&parent(e)===parent(target));
 const variants=list=>D.collectionVariantField(list?.field)?.fields||[];
 function sources(list,variant){
  if(!list)return [];
  const selector=D.collectionVariantField(list.field);
  let prefix=list.path;
  if(selector&&selector!==list.field)prefix=join(prefix,selector.key);
  if(variant)prefix=join(prefix,variant.key);
  return entries.filter(entry=>{
   if(!numeric(entry.field)||!(entry.path===prefix||entry.path.startsWith(prefix+'.')))return false;
   for(let p=parent(entry);p!==list.path;p=p.slice(0,Math.max(0,p.lastIndexOf('.')))){
    const f=byPath.get(p)?.field;
    if(!f||collection(f)||f.type==='Union'&&f!==selector)return false;
   }
   return !selector||!!variant;
  });
 }
 return {entries,byId,label,peers,variants,sources};
}

function calculationErrors(def){
 const rules=def.calculations;if(rules===undefined)return [];
 if(!rules||typeof rules!=='object'||Array.isArray(rules))return [{path:'calculations',message:'計算式の形式が不正です'}];
 const catalog=calculationCatalog(def),errors=[],visiting=new Set(),done=new Set();
 function visit(id){
  const target=catalog.byId.get(id),rule=rules[id];
  const issue=message=>errors.push({path:target?.path||'calculations',message});
  if(visiting.has(id)){issue('計算式が循環しています');return;}
  if(done.has(id))return;
  done.add(id);visiting.add(id);
  let dependencies=[];
  if(!target||!numeric(target.field)||!rule||typeof rule!=='object')issue('計算結果を入れる数値項目を確認してください');
  else if(['multiply','add'].includes(rule.op)){
   const ids=rule.inputs,allowed=catalog.peers(target).filter(e=>numeric(e.field));
   if(!Array.isArray(ids)||ids.length!==2||!ids.every(id=>allowed.some(e=>e.field.id===id)))issue('同じ階層にある数値項目を2つ選んでください');
   else dependencies=ids;
  }else if(['count','sum'].includes(rule.op)){
   const list=catalog.peers(target).find(e=>e.field.id===rule.collection&&collection(e.field));
   const variant=catalog.variants(list).find(f=>f.id===rule.variant);
   if(!list||rule.variant&&!variant)issue('集計する明細と行の種類を確認してください');
   else if(rule.op==='sum'){
    if(!catalog.sources(list,variant).some(e=>e.field.id===rule.source))issue('合計する数値項目を選んでください');
    else dependencies=[rule.source];
   }
  }else issue('計算方法を選んでください');
  for(const dep of dependencies)if(Object.hasOwn(rules,dep))visit(dep);
  visiting.delete(id);
 }
 Object.keys(rules).forEach(visit);return errors;
}

function calculatedValues(def,raw){
 const rules=def.calculations;
 if(!rules||!Object.keys(rules).length||!raw)return raw;
 const catalog=calculationCatalog(def),pending=[];
 // Only copy schema containers. Attachment objects and large binary strings are shared.
 function copy(fields,obj,prefix){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))return obj;
  const result={...obj};
  for(const f of fields){
   const value=obj[f.key],path=join(prefix,f.key);
   if(numeric(f)&&Object.hasOwn(rules,f.id)){
    pending.push({result,key:f.key,prefix,path,rule:rules[f.id]});
   }else if(f.type==='Object')result[f.key]=copy(f.fields||[],value,path);
   else if(f.type==='Union'){const variant=D.arrayVariant(f,value);if(variant)result[f.key]=copy([variant],value,path);}
   else if(collection(f)&&Array.isArray(value))result[f.key]=value.map((row,i)=>copy(D.rowFields(f,row),row,join(path,i)));
  }
  return result;
 }
 const values=copy(def.fields,raw,''),visiting=new Set();let input;
 function readNumber(path){
  if(!input.visible(path))return '';
  const v=D.get(values,path);return Number.isFinite(v)?v:'';
 }
 function compute({rule,prefix}){
  if(!rule)return '';
  const entry=id=>catalog.byId.get(id);
  if(rule.op==='add'||rule.op==='multiply'){
   const operands=(Array.isArray(rule.inputs)?rule.inputs:[]).map(id=>readNumber(join(prefix,entry(id)?.field.key)));
   if(operands.length!==2||operands.includes(''))return '';
   return rule.op==='add'?operands[0]+operands[1]:operands[0]*operands[1];
  }
  const list=entry(rule.collection);if(!list||!collection(list.field))return '';
  const listPath=join(prefix,list.field.key),rows=D.get(values,listPath);
  if(!input.visible(listPath)||!Array.isArray(rows))return 0;
  const variant=catalog.variants(list).find(f=>f.id===rule.variant),selector=D.collectionVariantField(list.field);
  const source=entry(rule.source);if(rule.op==='sum'&&!source)return '';
  let total=0;
  for(const [i,row] of rows.entries()){
   const rowPath=join(listPath,i),wrapped=selector&&selector!==list.field;
   if(variant&&(D.arrayVariant(selector,wrapped?row?.[selector.key]:row)?.id!==variant.id||!input.visible(join(wrapped?join(rowPath,selector.key):rowPath,variant.key))))continue;
   if(rule.op==='count'){total++;continue;}
   if(rule.op!=='sum')return '';
   const path=rowPath+source.path.slice(list.path.length);
   if(!input.visible(path))continue;
   const value=readNumber(path);if(value==='')return '';
   total+=value;
  }
  return total;
 }
 for(const item of pending){
  Object.defineProperty(item.result,item.key,{enumerable:true,configurable:true,get(){
   if(visiting.has(item.path))return '';
   visiting.add(item.path);
   try{const n=compute(item),value=Number.isFinite(n)?n:'';
    Object.defineProperty(item.result,item.key,{value,enumerable:true,configurable:true,writable:true});return value;
   }finally{visiting.delete(item.path);}
  }});
 }
 input=D.inputState(def,values,true);
 for(const item of pending)void item.result[item.key];
 return values;
}
Object.assign(D,{calculationCatalog,calculationErrors,calculatedValues});
})(globalThis);
