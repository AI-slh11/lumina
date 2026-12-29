import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const template = fileURLToPath(new URL('../templates/starter/', import.meta.url));
const enc = s => s.replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const exists = async p => {try {await fs.lstat(p); return true;} catch(e){if(e.code==='ENOENT')return false; throw e;}};
export async function initSite(target, {title='Lumina Studio'}={}) {
  const root = path.resolve(target);
  if(await exists(root)) throw new Error('Destination already exists. Choose a new directory.');
  await fs.mkdir(root,{recursive:false});
  try {
    await fs.cp(template,root,{recursive:true,errorOnExist:true});
    for (const name of ['index.html','about.html']) {
      const f=path.join(root,'public',name);
      await fs.writeFile(f,(await fs.readFile(f,'utf8')).replaceAll('LUMINA_TITLE',enc(title)));
    }
  } catch(e) {await fs.rm(root,{recursive:true,force:true}); throw e;}
  return root;
}
async function walk(root, relative='') {
  const d=path.join(root,relative), out=[];
  for(const entry of (await fs.readdir(d,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
    const rel=path.join(relative,entry.name);
    if(entry.isSymbolicLink())throw new Error('Symbolic links are not supported: '+rel);
    if(entry.isDirectory())out.push(...await walk(root,rel));
    else if(entry.isFile())out.push(rel);
    else throw new Error('Unsupported file: '+rel);
  }
  return out;
}
const attr=(tag,name)=>new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i').exec(tag)?.slice(1).find(v=>v!==undefined);
const sourceTags=(html,re)=>[...html.matchAll(re)].map(m=>m[0]);
const stripNonMarkup=s=>s.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,m=>m.slice(0,m.indexOf('>')+1));
function resolveURL(value,rel){
  if(!value||/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value))return null;
  const hash=value.indexOf('#');
  const fragment=hash>=0?value.slice(hash+1):undefined;
  const clean=(hash>=0?value.slice(0,hash):value).split('?',1)[0];
  if(!clean)return {path:rel,fragment};
  let decoded;try{decoded=decodeURIComponent(clean)}catch{return {invalid:true}};
  if(!decoded||decoded.includes('\\')||decoded.includes('\0'))return {invalid:true};
  const finish=decoded.startsWith('/')?decoded.slice(1):path.posix.join(path.posix.dirname(rel),decoded);
  const normalized=path.posix.normalize(finish);
  if(normalized.startsWith('../')||normalized==='..'||normalized.startsWith('/'))return {invalid:true};
  return {path: normalized==='.'?'':normalized,fragment};
}
export async function auditSite(root,{maxBytes=1024*1024}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1)throw new Error('maxBytes must be a positive integer.');
  const src=path.join(path.resolve(root),'public');
  if(!(await fs.lstat(src)).isDirectory())throw new Error('public must be a directory, not a symlink.');
  const files=await walk(src);
  const known=new Set(files.map(f=>f.split(path.sep).join('/')));
  const issues=[];
  const add=(file,rule,message,severity='error')=>issues.push({file,rule,message,severity});
  const idsByFile=new Map();
  for(const local of files){
    const file=local.split(path.sep).join('/');
    if(!/\.html?$/i.test(file))continue;
    const html=stripNonMarkup(await fs.readFile(path.join(src,local),'utf8'));
    const ids=new Set();
    for(const t of sourceTags(html,/<[a-z][^>]*>/gi)){const id=attr(t,'id');if(id)ids.add(id);}
    idsByFile.set(file,ids);
  }
  if(!known.has('index.html'))add('public','missing-home','Add public/index.html.');
  for(const local of files){
    const file=local.split(path.sep).join('/');
    const full=path.join(src,local);
    if((await fs.stat(full)).size>maxBytes)add(file,'size-budget','Asset exceeds '+maxBytes+' bytes.','warning');
    if(!/\.html?$/i.test(file))continue;
    const html=stripNonMarkup(await fs.readFile(full,'utf8'));
    const htmlTag=sourceTags(html,/<html\b[^>]*>/gi)[0]||'';
    if(!attr(htmlTag,'lang')?.trim())add(file,'document-language','Set a non-empty lang on <html>.');
    if(!/<title\b[^>]*>\s*[^<\s][^<]*<\/title\s*>/i.test(html))add(file,'document-title','Add a meaningful title.');
    if(!sourceTags(html,/<meta\b[^>]*>/gi).some(t=>attr(t,'name')?.toLowerCase()==='viewport'))add(file,'viewport','Add a mobile viewport meta element.');
    if(!/<main(?:\s|>)/i.test(html))add(file,'main-landmark','Include a main landmark.','warning');
    if(!sourceTags(html,/<h1\b[^>]*>/gi).length)add(file,'heading','Include a page heading.','warning');
    for(const t of sourceTags(html,/<img\b[^>]*>/gi))if(attr(t,'alt')===undefined)add(file,'image-alt','Image needs an alt attribute, empty only if decorative.');
    const ids=new Set();
    for(const t of sourceTags(html,/<[a-z][^>]*>/gi)){
      const id=attr(t,'id');
      if(id!==undefined&&id!==''){if(ids.has(id))add(file,'duplicate-id','Duplicate id: '+id);ids.add(id);}
      const name=/^<([a-z][\w-]*)/i.exec(t)?.[1].toLowerCase();
      const field={a:'href',link:'href',script:'src',img:'src',source:'src',video:'src',audio:'src'}[name];
      if(!field)continue;
      const url=attr(t,field);const resolved=resolveURL(url,file);
      if(!resolved)continue;
      if(resolved.invalid){add(file,'unsafe-path','Invalid or escaping URL: '+url);continue;}
      const dest=resolved.path.replace(/\/$/,'');
      const target=known.has(dest)?dest:(known.has((dest?dest+'/':'')+'index.html')?(dest?dest+'/':'')+'index.html':null);
      if(!target)add(file,'broken-link','Local target missing: '+url);
      else if(resolved.fragment){
        let fragment;try{fragment=decodeURIComponent(resolved.fragment)}catch{add(file,'broken-fragment','Fragment is not valid percent-encoding: '+url);continue;}
        const ids=idsByFile.get(target);
        if(ids&&!ids.has(fragment))add(file,'broken-fragment','Fragment target missing: #'+fragment+' in '+target+' (linked as '+url+')');
      }
    }
  }
  return {files:files.length,issues,errors:issues.filter(i=>i.severity==='error').length,warnings:issues.filter(i=>i.severity==='warning').length};
}
export async function buildSite(root, {maxBytes}={}){
  root=path.resolve(root);
  const report=await auditSite(root,{maxBytes});
  if(report.errors)return {report,output:null};
  const dest=path.join(root,'dist');
  if(await exists(dest))throw new Error('dist already exists. Rename or remove it manually before rebuilding.');
  const tmp=await fs.mkdtemp(path.join(root,'.lumina-build-'));
  try{
    await fs.cp(path.join(root,'public'),tmp,{recursive:true,errorOnExist:true});
    await fs.rename(tmp,dest);
  }catch(e){await fs.rm(tmp,{force:true,recursive:true});throw e;}
  return {report,output:dest};
}
