import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const folder=fileURLToPath(new URL('.',import.meta.url));
const base=fs.existsSync(path.join(folder,'index.html'))?folder:path.resolve(folder,'../../dist');
const root=fs.realpathSync(base);
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.webp':'image/webp','.ico':'image/x-icon','.ogg':'audio/ogg'};
if(!fs.existsSync(path.join(root,'index.html')))throw Error('Build or extract the browser package first.');
const port=Number(process.argv[2]??1423);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a port between 1024 and 65535.');
const server=createServer((req,res)=>{
  function fail(n=404){res.writeHead(n);res.end();}
  try{
    if(!['GET','HEAD'].includes(req.method)||!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))return fail(403);
    const url=new URL(req.url,'http://127.0.0.1');
    const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
    if(!/^(?:index\.html|favicon\.ico|(?:assets|art|audio)\/[-_.a-zA-Z0-9/]+)$/.test(rel)||rel.includes('..'))return fail();
    const file=fs.realpathSync(path.join(root,rel)),mime=types[path.extname(file)];
    if(!file.startsWith(root+path.sep)||!mime)return fail();
    const stat=fs.statSync(file);
    if(!stat.isFile())return fail();
    res.writeHead(200,{'Content-Type':mime,'Content-Length':stat.size,'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"});
    if(req.method==='HEAD')return res.end();
    fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{return fail();}
});
server.listen(port,'127.0.0.1',()=>console.log('潮痕远征  http://127.0.0.1:'+port+'/   Ctrl+C 退出'));
