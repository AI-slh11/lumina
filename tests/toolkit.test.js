import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {initSite,auditSite,buildSite} from '../lib/index.js';
async function fixture(t){const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'lumina-test-'));t.after(()=>fs.rm(tmp,{force:true,recursive:true}));const p=path.join(tmp,'site');await initSite(p);return p;}
const html=body=>`<!doctype html><html lang="en"><head><title>Test</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Hello</h1>${body}</main></body></html>`;
async function write(site,body){await fs.writeFile(path.join(site,'public','index.html'),html(body));}
test('starter includes clean, navigable pages',async t=>{const p=await fixture(t);assert.deepEqual(await auditSite(p),{files:3,issues:[],errors:0,warnings:0});});
test('init refuses existing destination without changing files',async t=>{const p=await fixture(t);const a=await fs.readFile(path.join(p,'public','index.html'));await assert.rejects(initSite(p),/already exists/);assert.deepEqual(await fs.readFile(path.join(p,'public','index.html')),a);});
test('title escapes HTML',async t=>{const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'lumina-title-'));t.after(()=>fs.rm(tmp,{recursive:true,force:true}));const p=path.join(tmp,'site');await initSite(p,{title:'<script>&"'});const h=await fs.readFile(path.join(p,'public','index.html'),'utf8');assert.match(h,/&lt;script&gt;&amp;&quot;/);assert.doesNotMatch(h,/<script>/);});
test('broken local link detected',async t=>{const p=await fixture(t);await write(p,'<a href="/missing.html">x</a>');assert.equal((await auditSite(p)).issues[0].rule,'broken-link');});
test('empty alternate text may be intentional',async t=>{const p=await fixture(t);await fs.writeFile(path.join(p,'public','pic.svg'),'<svg/>');await write(p,'<img src="/pic.svg" alt="">');assert.equal((await auditSite(p)).errors,0);});
test('missing alt detected',async t=>{const p=await fixture(t);await fs.writeFile(path.join(p,'public','pic.svg'),'<svg/>');await write(p,'<img src="/pic.svg">');assert.equal((await auditSite(p)).issues[0].rule,'image-alt');});
test('duplicate ID detected',async t=>{const p=await fixture(t);await write(p,'<p id="a">1</p><p id="a">2</p>');assert.equal((await auditSite(p)).issues[0].rule,'duplicate-id');});
test('external, fragment and mailto links skipped',async t=>{const p=await fixture(t);await write(p,'<a href="https://example.test">External</a><a href="#x">Jump</a><a href="mailto:a@example.test">Mail</a>');assert.equal((await auditSite(p)).errors,0);});
test('comments and script bodies ignored',async t=>{const p=await fixture(t);await write(p,'<!-- <img src="/bad"> --><script>const s="<img src=/bad>"</script>');assert.equal((await auditSite(p)).errors,0);});
test('nested path and query/hash resolve',async t=>{const p=await fixture(t);await fs.mkdir(path.join(p,'public','docs'));await fs.writeFile(path.join(p,'public','docs','index.html'),html('<a href="../about.html?foo=bar#main">About</a>'));await write(p,'<a href="/docs/">Docs</a>');assert.equal((await auditSite(p)).errors,0);});
test('encoded paths resolve and malformed escapes fail',async t=>{const p=await fixture(t);await fs.writeFile(path.join(p,'public','file name.txt'),'ok');await write(p,'<a href="/file%20name.txt">OK</a><a href="/%ZZ">Bad</a>');const r=await auditSite(p);assert.equal(r.errors,1);assert.equal(r.issues[0].rule,'unsafe-path');});
test('escaping relative links rejected',async t=>{const p=await fixture(t);await write(p,'<a href="../outside">Bad</a>');assert.equal((await auditSite(p)).issues[0].rule,'unsafe-path');});
test('missing language,title and viewport detected',async t=>{const p=await fixture(t);await fs.writeFile(path.join(p,'public','index.html'),'<html><head></head><body><main><h1>Hi</h1></main></body></html>');assert.deepEqual((await auditSite(p)).issues.map(i=>i.rule),['document-language','document-title','viewport']);});
test('no main landmark or heading yields warnings',async t=>{const p=await fixture(t);await fs.writeFile(path.join(p,'public','index.html'),'<html lang="en"><head><title>Hi</title><meta name="viewport" content="width=device-width"></head><body><p>Hi</p></body></html>');assert.equal((await auditSite(p)).warnings,2);});
test('missing home detected',async t=>{const p=await fixture(t);await fs.rm(path.join(p,'public','index.html'));assert.ok((await auditSite(p)).issues.some(i=>i.rule==='missing-home'));});
test('asset budget gives warning and build can succeed',async t=>{const p=await fixture(t);const r=await buildSite(p,{maxBytes:100});assert.ok(r.report.warnings);assert.ok(r.output);});
test('build copies exact files to dist',async t=>{const p=await fixture(t);const r=await buildSite(p);assert.equal(r.output,path.join(p,'dist'));assert.deepEqual(await fs.readFile(path.join(p,'dist','index.html')),await fs.readFile(path.join(p,'public','index.html')));});
test('build refuses invalid input and creates no dist',async t=>{const p=await fixture(t);await write(p,'<img src="/missing">');assert.equal((await buildSite(p)).output,null);await assert.rejects(fs.access(path.join(p,'dist')),e=>e.code==='ENOENT');});
test('build refuses existing outputs',async t=>{const p=await fixture(t);await buildSite(p);await assert.rejects(buildSite(p),/dist already exists/);});
test('symlink in source rejected without following it',async t=>{const p=await fixture(t);try{await fs.symlink('index.html',path.join(p,'public','link.html'));}catch(e){if(e.code==='EPERM'||e.code==='EACCES')return t.skip('symlink privilege unavailable');throw e;}await assert.rejects(auditSite(p),/Symbolic links/);});
test('public symlink rejected',async t=>{const p=await fixture(t);await fs.rename(path.join(p,'public'),path.join(p,'elsewhere'));await fs.symlink(path.join(p,'elsewhere'),path.join(p,'public'),process.platform==='win32'?'junction':'dir');await assert.rejects(auditSite(p),/not a symlink/);});
test('JSON CLI correctly reports exit status',async t=>{const p=await fixture(t);await write(p,'<a href="/bad">bad</a>');const r=spawnSync(process.execPath,['bin/lumina.js','check',p,'--json'],{encoding:'utf8'});assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).errors,1);});
test('invalid CLI byte budget fails',async t=>{const p=await fixture(t);const r=spawnSync(process.execPath,['bin/lumina.js','check',p,'--max-bytes','no'],{encoding:'utf8'});assert.equal(r.status,1);assert.match(r.stderr,/Invalid byte budget/);});

test('query-only navigation stays on the current page',async t=>{const p=await fixture(t);await write(p,'<a href="?page=2">Next</a>');assert.equal((await auditSite(p)).errors,0);});
