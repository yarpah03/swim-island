import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {createPublicKey,createHash} from 'node:crypto';
import {openDatabase} from '../deploy/timeweb/database.mjs';
import {videoStore} from '../deploy/timeweb/review-video.mjs';
import {createReviewService} from '../chats/review.mjs';

test('Private video reply, range playback, full download, single notification and expiry',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'vip-film-'));
  const path=join(dir,'test.sqlite');writeFileSync(path,'');const db=openDatabase(path);
  const api=(uid,op,body)=>service({CHAT_DB:db},{id:uid,name:'Тест'},new Request('https://local/?id='+id+'&op='+op+'&key='+key,body?{method:'POST',body:JSON.stringify(body)}:{}),{waitUntil(){}},now);
  const run=s=>db.prepare(s).run();
  await run('CREATE TABLE chat_coaches(telegram_id INTEGER,name TEXT)');
  await run("INSERT INTO chat_coaches VALUES(5,'Макар')");
  const notices=[],id=crypto.randomUUID(),key=crypto.randomUUID();
  let now=Date.now(),viewer=5;
  const origin=new URL('https://vip.swimisland.ru');
  const vault=await videoStore(dir,async request=>{
    try{return Response.json(await service({CHAT_DB:db},{id:viewer,name:'test'},request,null,now));}
    catch(e){return Response.json({error:e.message},{status:e.status||500});}
  },origin,()=>now);
  const videoPublicKey=createPublicKey(readFileSync(join(dir,'receipts.pem'))).export({format:'der',type:'spki'}).subarray(-32).toString('hex');
  const service=createReviewService({videoPublicKey,owner:()=>false,check:async()=>({allowed:true}),input:r=>r.json(),
     ChatError:class extends Error{constructor(status,m){super(m);this.status=status;}},notify:async(...a)=>notices.push(a)});
  const server=createServer((req,res)=>vault(req,res,new URL(req.url,origin)).catch(e=>{console.error(e);res.writeHead(500).end()}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();rmSync(dir,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port+'/v1/review-video/';
  const post=(path,body,token)=>fetch(base+path,{method:'POST',headers:{Origin:'https://yarpah03.github.io',Authorization:token?'Bearer '+token:'tma fixture'},body});
  const qs='?id='+id+'&key='+key;
  const bytes=process.env.FULL_MOVIE_TEST?200*1048576:1432138;
  const start=n=>post('start'+qs+'&mime=video/mp4&bytes='+n);
  await api(1,'upload',{part:0,payload:btoa('0000ftyp'+'.'.repeat(48)),mime:'video/mp4'});
  await api(1,'submit',{style:'Брасс',bytes:56});
  assert.equal((await start(bytes)).status,403);
  await api(5,'claim',{});
  assert.equal((await start(200*1048576+1)).status,400);
  const {token,chunk}=await (await start(bytes)).json();
  assert.ok(token&&chunk);
  let receipt;
  const hash=createHash('sha256');
  const part=(n,b)=>post('part?n='+n,b,token);
  for(let n=0;n<Math.ceil(bytes/chunk);n++){
    const buf=Buffer.alloc(Math.min(chunk,bytes-n*chunk),n%251);
    if(!n){
      assert.equal((await part(n,buf)).status,400);
      buf.write('0000ftyp');
    }
    hash.update(buf);
    const r=await part(n,buf);assert.equal(r.status,200);
    receipt=(await r.json()).receipt;
    if(!n){
      assert.equal(receipt,undefined);
      assert.equal((await part(n,buf)).status,200);
      assert.deepEqual((await (await start(bytes)).json()).parts,[0]);
      assert.equal((await post('access'+qs)).status,410);
    }
  }
  assert.ok(receipt?.signature);
  await assert.rejects(api(5,'message',{key,text:'',bytes:bytes-1,receipt}),/invalid_reply/);
  const msg={key,text:'',bytes,receipt};
  await api(5,'message',msg);await api(5,'message',msg);
  assert.equal(notices.length,2);
  assert.equal(notices.at(-1)[4].first,true);
  assert.equal(notices.at(-1)[4].hasText,false);
  assert.equal(notices.at(-1)[4].hasFile,true);
  const thread=await api(1,'thread');
  assert.equal(thread.messages[0].firstPart,-1);
  assert.equal(thread.messages[0].expires,now+30*86400000);
  assert.equal(thread.messages.length,1);
  viewer=2;assert.equal((await post('access'+qs)).status,404);
  viewer=1;
  const access=await (await post('access'+qs)).json();
  const url=base+'watch?token='+access.token;
  const r=await fetch(url,{headers:{Range:'bytes=4-7'}});
  assert.equal(r.status,206);assert.equal(await r.text(),'ftyp');
  const download=await fetch(base+'download?token='+access.token);
  assert.ok(download.headers.get('Content-Disposition').includes('attachment'));
  const digest=createHash('sha256');for await(const data of download.body)digest.update(data);
  assert.equal(digest.digest('hex'),hash.digest('hex'));
  console.log('Verified bytes',bytes);
  now+=30*60000;assert.equal((await fetch(url)).status,410);
  now=thread.messages[0].expires-1;
  assert.equal((await post('access'+qs)).status,200);
  now++;
  assert.equal((await post('access'+qs)).status,410);
  const old=await api(1,'thread');assert.equal(old.messages.length,1);assert.equal(old.messages[0].media,null);
});
