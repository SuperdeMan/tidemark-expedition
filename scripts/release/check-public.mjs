// Check the public release inputs from a plain GitHub source archive, too.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {releaseAssets,loadBgmManifest} from './assets.mjs';

const json=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const pkg=json('package.json');
const lock=json('package-lock.json');
const native=json('src-tauri/tauri.conf.json');
const index=fs.readFileSync('index.html','utf8');
const cargo=fs.readFileSync('src-tauri/Cargo.toml','utf8');
const media=releaseAssets(),tracks=loadBgmManifest().tracks;

assert.equal(pkg.name,'tidemark-expedition');
assert.equal(native.identifier,'io.github.superdeman.tidemarkexpedition');
for(const info of [lock,lock.packages[''],native])assert.equal(info.version,pkg.version);
assert.equal(lock.name,pkg.name);
assert.equal(cargo.match(/^version = "(.*?)"/m)?.[1],pkg.version);
assert.equal(cargo.match(/^name = "(.*?)"/m)?.[1],pkg.name);
assert.equal(index.match(/<title>(.+)<\/title>/)?.[1],native.app.windows[0].title);
assert.equal(native.app.windows[0].title,native.productName+' '+pkg.version);
assert.deepEqual(json('data/name-overrides.json'),{},'Only the default name dictionary may ship');
const registry={...json('data/name-defaults.json'),...json('data/name-phrases.json')};
assert(Object.values(registry).includes(native.productName));
assert(Object.values(registry).every(v=>typeof v==='string'&&v.trim()));
assert(media.every(p=>fs.lstatSync(path.join('public',p)).isFile()));
const textFiles=[];
function inspect(dir){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.posix.join(dir,e.name);
  assert(!e.isSymbolicLink()&&!/\/(?:node_modules|\.git|\.env|reference|saves|\.cache|scratch)(?:\/|$)/.test(p),p);
  if(e.isDirectory())inspect(p);
  else{
   assert(e.isFile()&&/\.(?:ts|tsx|css|json|rs|md|jpg|webp|svg|mjs|nsi|ps1)$/.test(p),p);
   if(!/\.(jpg|webp)$/.test(p))textFiles.push(p);
  }
 }
}
for(const dir of ['data','src','src-tauri/src','tests','scripts','docs'])inspect(dir);
textFiles.push('site/index.html','site/mark.svg','site/style.css','site/app.js','CONTRIBUTING.md','index.html','README.md','CONTENT.md','PLAY.txt','package.json','src-tauri/Cargo.toml','src-tauri/tauri.conf.json','vite.config.ts');
const blocked=/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\bgh[pousr]_[a-zA-Z0-9]{35,}|\bgithub_pat_[a-zA-Z0-9_]{50,}|\bAKIA[A-Z0-9]{16,}|[a-zA-Z]:[\\/]+(?:Users|Personal)[\\/]+|names\.personal\.json|names\.review\.tsv|\.codex[\\/]/i;
for(const file of textFiles) {
 const text=fs.readFileSync(file,'utf8');
 if(file!=='scripts/release/check-public.mjs')assert(!blocked.test(text),'Review private data in '+file);
 if(file.endsWith('.md')) for(const [,link]of text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)){
   if(/^https?:\/\//i.test(link))continue;
   const dest=path.resolve(path.dirname(file),decodeURIComponent(link));
   assert(dest.startsWith(process.cwd()+path.sep)&&fs.existsSync(dest),'Broken link '+file+' -> '+link);
 }
}
console.log({version:pkg.version,app:native.identifier,media:media.length,tracks:tracks.length,labels:Object.keys(registry).length,reviewed:textFiles.length});
