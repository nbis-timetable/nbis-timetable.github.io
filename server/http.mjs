import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
import {docs,openDatabase,RequestError,login,logout,schoolRequest,sessionLifetime} from './store.mjs';

// Serve the same public shell as Pages. Only this deployment advertises the
// same-origin API. The shell contains no account or school-specific data.
const assets=new Set([
  'index.html','school.css','school.js','entry.js','clock.js','ui.js','icons.js',
  'student-file.js','student-library.js','profile.js','profile-form.js','school-access.js','school-feed.js','sw.js','offline.js',
  'public-model.js','public-schema.js','public-export.js','timetable.js','timetable.json',
  'generator.js','model.js','manage.js','storage.js','term-corrections.js',
  'scanner.js','scanner-ui.js','scanner-image.js','scanner-worker.js','scanner-geometry.js','scanner.css',
  'assets/brand.svg','assets/inter.woff2','assets/Inter-LICENSE.txt',
  'practice.html','practice.css','practice.js','examples/Classframe-demo.json','examples/Example-Academy.json',
  'ocr/tesseract.esm.min.js','ocr/worker.min.js','ocr/tesseract-core-lstm.wasm.js',
  'ocr/eng.traineddata.gz','ocr/mon.traineddata.gz','ocr/Core-LICENSE.txt','ocr/English-model-LICENSE.txt',
  'ocr/Mongolian-model-NOTICE.txt','ocr/Tesseract-LICENSE.txt','ocr/tesseract.min.js.LICENSE.txt','ocr/worker.min.js.LICENSE.txt'
]);
const types={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml',
  '.gz':'application/gzip','.txt':'text/plain; charset=utf-8'
};
async function serveAsset(req,res,path){
  const file=path==='/'?'index.html':path.slice(1);
  if(!path.startsWith('/') || !assets.has(file) || !['GET','HEAD'].includes(req.method))
    throw new RequestError(404,'not_found');
  let data=await readFile(join(docs,file));
  if(file==='index.html')data=Buffer.from(data.toString().replace('<head>','<head><meta name="classframe-api" content="./api/">'));
  const schoolLink=file==='index.html' && new URL(req.url,'http://localhost').searchParams.has('school');
  res.writeHead(200,{'Content-Type':types[extname(file)],'Content-Length':data.length,
    'Cache-Control':schoolLink?'private, no-store':'no-cache'});
  res.end(req.method==='HEAD'?undefined:data);
}

function json(res,status,value){
  res.writeHead(status,{'Content-Type':types['.json']});
  res.end(JSON.stringify(value));
}
async function readBody(req,limit){
  if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')
    throw new RequestError(415,'json_required');
  if(Number(req.headers['content-length'])>limit)throw new RequestError(413,'too_large');
  const chunks=[];
  let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>limit)throw new RequestError(413,'too_large');
    chunks.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch{throw new RequestError(400,'invalid_json');}
}

// Count attempts before starting scrypt, including simultaneous requests.
// Never trust client-supplied forwarding headers as an identity.
function loginLimiter(){
  const attempts=new Map();
  let running=0;
  return async (address,username,authenticate)=>{
    const now=Date.now();
    for(const [key,entry] of attempts)if(entry.until<=now)attempts.delete(key);
    const keys=[['ip:'+address,100],['user:'+String(username).toLowerCase().trim(),12]];
    if(running>=4 || attempts.size>10000 || keys.some(([key,max])=>attempts.get(key)?.count>=max))
      throw new RequestError(429,'try_later');
    const entries=keys.map(([key])=>{
      const entry=attempts.get(key)??{count:0,until:now+600000};
      entry.count++;
      attempts.set(key,entry);
      return entry;
    });
    running++;
    try{
      const token=await authenticate();
      for(const entry of entries)entry.count--;
      return token;
    }finally{running--;}
  };
}

export function createApp(db,{origin}={}){
  if(origin){
    const url=new URL(origin);
    if(url.origin!==origin || (url.protocol!=='https:' &&
       !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname))))
      throw Error('Set CLASSFRAME_ORIGIN to the exact HTTPS origin, without a path.');
  }
  const secure=origin?.startsWith('https:');
  const cookie=secure?'__Host-classframe':'classframe_local';
  const setCookie=(res,token)=>res.setHeader('Set-Cookie',cookie+'='+token+
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age='+(token?sessionLifetime/1000:0)+(secure?'; Secure':''));
  const limit=loginLimiter();
  const server=createServer(async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','private, no-store');
    try{
      const expected=origin||'http://127.0.0.1:'+server.address().port;
      if(req.headers.host!==new URL(expected).host)throw new RequestError(403,'invalid_host');
      const path=req.url.split('?')[0];
      if(!path.startsWith('/api/'))return await serveAsset(req,res,path);
      if(req.url!==path)throw new RequestError(400,'invalid_request');
      const {method,headers}=req;
      if(method!=='GET' && headers.origin!==expected)throw new RequestError(403,'invalid_origin');
      if(!['GET','POST','PUT','DELETE'].includes(method))throw new RequestError(405,'invalid_method');
      const value=headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith(cookie+'='));
      const token=value?.slice(cookie.length+1);
      if((method==='DELETE'||method==='GET') && (headers['transfer-encoding']||Number(headers['content-length'])>0))
        throw new RequestError(400,'invalid_request');
      if(method==='POST' && path==='/api/session'){
        const body=await readBody(req,4096);
        if(typeof body?.username!=='string')throw new RequestError(400,'invalid_request');
        const next=await limit(req.socket.remoteAddress,body.username,()=>login(db,body,token));
        setCookie(res,next);
        return json(res,200,schoolRequest(db,next,'GET',path));
      }
      if(method==='DELETE' && path==='/api/session'){
        logout(db,token);
        setCookie(res,'');
        return json(res,200,{ok:true});
      }
      const body=method==='PUT'?await readBody(req,path.endsWith('/schedule')?1024*1024:65536):null;
      const result=schoolRequest(db,token,method,path,body,{
        account:headers['x-classframe-account'],ifMatch:headers['if-match']
      });
      if(result.etag)res.setHeader('ETag',result.etag);
      json(res,200,result);
    }catch(error){
      if(!req.complete){res.setHeader('Connection','close');req.resume();}
      if(error instanceof RequestError)return json(res,error.status,{error:error.message});
      console.error('Classframe request failed',error.code||error.name);
      json(res,500,{error:'server_error'});
    }
  });
  server.requestTimeout=30000;
  server.headersTimeout=10000;
  return server;
}

if(import.meta.main){
  process.umask(0o077);
  const db=openDatabase();
  const port=Number(process.env.PORT||8000);
  const server=createApp(db,{origin:process.env.CLASSFRAME_ORIGIN});
  server.listen(port,'127.0.0.1',()=>console.log('Classframe listening on http://127.0.0.1:'+server.address().port));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>db.close()));
}
