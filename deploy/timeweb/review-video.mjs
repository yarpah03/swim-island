// Private reply videos on the VIP server. Only a verified coach can start an upload.
// Never put original names, Telegram credentials or URLs into the media directory.
import {createReadStream} from 'node:fs';
import {open,stat,statfs,readdir,unlink,rename,readFile,writeFile,mkdir} from 'node:fs/promises';
import {createPrivateKey,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';

const MAX=200*1024*1024, CHUNK=640*1024, DAY=86400000;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const formats={'video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm'};
const secret=()=>randomBytes(32).toString('hex');
const app='https://yarpah03.github.io';
const prefix='/v1/review-video/';
export async function videoStore(directory,api,origin,clock=Date.now){
  await mkdir(directory,{recursive:true,mode:0o700});
  const keyPath=join(directory,'receipts.pem');
  try{await stat(keyPath);}catch(e){
    if(e.code!=='ENOENT')throw e;
    const pair=generateKeyPairSync('ed25519');
    await writeFile(keyPath,pair.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
  }
  const signer=createPrivateKey(await readFile(keyPath));
  const uploads=new Map(),reads=new Map();
  async function sweep(){
    const now=clock();
    for(const map of [uploads,reads])for(const [token,s] of map)if(s.until<=now)map.delete(token);
    for(const name of await readdir(directory)){
      if(!/^[a-f0-9]{64}\.(part|clip)$/.test(name))continue;
      const path=join(directory,name);
      const age=now-(await stat(path)).mtimeMs;
      if(age>(name.endsWith('.clip')?30*DAY+3600000:2*3600000))await unlink(path);
    }
  }
  const clean=()=>sweep().catch(()=>console.error('Video cleanup failed'));
  await clean();
  const interval=setInterval(clean,15*60000);interval.unref();
  return async function handle(req,res,url){
    const action=url.pathname.slice(prefix.length), q=url.searchParams;
    const from=req.headers.origin, tg=from===app;
    const respond=(status,obj)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(obj?JSON.stringify(obj):undefined);};
    const fail=(status=403,error='forbidden')=>respond(status,{error});
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Vary','Origin');
    const download=action==='download';
    if(download)res.setHeader('Access-Control-Allow-Origin','https://web.telegram.org');
    else if(from&&from!==origin.origin&&!tg)return fail();
    else if(tg)res.setHeader('Access-Control-Allow-Origin',app);
    if(req.method==='OPTIONS'){
      res.setHeader('Access-Control-Allow-Methods','POST, GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization, Range');
      res.setHeader('Access-Control-Max-Age','600');return respond(204);
    }
    if(['start','access'].includes(action)&&req.method==='POST'){
      if(!from||(!tg&&action==='start'))return fail();
      const id=q.get('id'),key=q.get('key');
      if(!idPattern.test(id)||!idPattern.test(key))return fail(400,'invalid_reply');
      const route=tg?'/v1/chats/review':'/v1/client/review';
      const check=new URL(route,origin);
      check.search=new URLSearchParams({op:action==='start'?'begin-video':'watch-video',id,key});
      const headers=tg?{Authorization:req.headers.authorization||'',Origin:app}:{Cookie:req.headers.cookie||'',Origin:origin.origin};
      const verified=await api(new Request(check,{headers}));
      if(!verified.ok)return fail(verified.status,(await verified.json().catch(()=>null))?.error||'unavailable');
      const data=await verified.json(),now=clock();
      if(action==='access'){
        if(!/^[a-f0-9]{64}$/.test(data.file)||!formats[data.mime]||!(data.expires>now))return fail(410,'video_expired');
        const path=join(directory,data.file+'.clip');
        if((await stat(path).catch(()=>null))?.size!==data.bytes)return fail(410,'video_expired');
        const token=secret(),until=Math.min(data.expires,now+30*60000);
        reads.set(token,{path,mime:data.mime,bytes:data.bytes,until});
        return respond(200,{token,until});
      }
      const bytes=Number(q.get('bytes')),mime=q.get('mime');
      if(!Number.isSafeInteger(data.coach)||data.coach<=0)return fail();
      if(!Number.isSafeInteger(bytes)||bytes<33||bytes>MAX||!formats[mime])return fail(400,'invalid_reply');
      for(const [token,s] of uploads)if(s.key===key&&s.id===id&&s.bytes===bytes&&s.mime===mime&&s.coach===data.coach&&s.until>now)
        return respond(200,{token,chunk:CHUNK,parts:[...s.received],receipt:s.receipt});
      const disk=await statfs(directory);
      const reserved=[...uploads.values()].reduce((acc,s)=>acc+(s.receipt?0:s.bytes),0);
      if(disk.bavail*disk.bsize-reserved-bytes<3*1024**3)return fail(507,'storage');
      const token=secret(),file=secret(),path=join(directory,file+'.part');
      const handle=await open(path,'wx',0o600);await handle.close();
      uploads.set(token,{id,key,coach:data.coach,mime,bytes,path,file,received:new Set(),busy:new Set(),until:now+3600000});
      return respond(200,{token,chunk:CHUNK,parts:[]});
    }
    if(action==='part'&&req.method==='POST'&&tg){
      const token=req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
      const s=uploads.get(token),part=Number(q.get('n'));
      if(!s||s.until<=clock())return fail(410,'session_expired');
      if(!Number.isInteger(part)||part<0||part*CHUNK>=s.bytes)return fail(400,'invalid_reply');
      if(s.received.has(part))return respond(200,{ok:true,receipt:s.receipt});
      if(s.busy.has(part))return fail(409,'busy');
      const expected=Math.min(CHUNK,s.bytes-part*CHUNK);
      if(+req.headers['content-length']!==expected)return fail(400,'incomplete');
      s.busy.add(part);
      try{
        const parts=[];let n=0;
        for await(const buf of req){n+=buf.length;if(n>expected)return fail(413,'invalid_reply');parts.push(buf);}
        const chunk=Buffer.concat(parts);
        if(n!==expected)return fail(400,'incomplete');
        if(!part&&(s.mime==='video/webm'?chunk.readUInt32BE(0)!==0x1a45dfa3:chunk.toString('ascii',4,8)!=='ftyp'))return fail(400,'invalid_reply');
        const h=await open(s.path,'r+');
        try{const written=await h.write(chunk,0,n,part*CHUNK);if(written.bytesWritten!==n)throw Error('short write');}
        finally{await h.close();}
        s.received.add(part);
        if(s.received.size===Math.ceil(s.bytes/CHUNK)){
          try{
            const h=await open(s.path,'r+');
            try{await h.sync();if((await h.stat()).size!==s.bytes)throw Error('incomplete');}finally{await h.close();}
            const at=clock();
            const value=JSON.stringify(['review-video-v1',s.id,s.key,s.coach,s.bytes,s.mime,s.file,at]);
            const signature=sign(null,Buffer.from(value),signer).toString('base64');
            await rename(s.path,join(directory,s.file+'.clip'));
            s.receipt={file:s.file,mime:s.mime,at,signature};
          }catch(e){s.received.delete(part);throw e;}
        }
        return respond(200,{ok:true,receipt:s.receipt});
      }finally{s.busy.delete(part);}
    }
    if((action==='watch'||download)&&['GET','HEAD'].includes(req.method)){
      const item=reads.get(q.get('token'));
      if(!item||item.until<=clock())return fail(410,'video_expired');
      const {path,mime,bytes}=item;
      let start=0,end=bytes-1;
      if(req.headers.range){
        const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if(!m||(!m[1]&&!m[2]))return fail(416,'range');
        if(m[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
        else start=Math.max(0,bytes-Number(m[2]));
        if(start>end){res.setHeader('Content-Range','bytes */'+bytes);return fail(416,'range');}
        res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes);
      }
      res.setHeader('Content-Type',mime);
      res.setHeader('Content-Length',end-start+1);
      res.setHeader('Accept-Ranges','bytes');
      res.setHeader('Content-Disposition',(download?'attachment':'inline')+'; filename="Swim-Island-review.'+formats[mime]+'"');
      res.statusCode=req.headers.range?206:200;
      if(req.method==='HEAD')return res.end();
      try{await pipeline(createReadStream(path,{start,end}),res);}catch{res.destroy();}
      return;
    }
    return fail(404,'not_found');
  };
}

