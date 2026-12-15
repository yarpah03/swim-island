// The same service is bundled into Pages and the web portal.
export function createReviewService({check, owner, input, ChatError, notify, canNotify=()=>false, videoPublicKey='3df7813bd562d34f4aa8eadfa556fa4cf2c74d41096624482ad6d1d25379cfa6'}) {
  const initialized = new WeakMap();
  const day = 86400000, size = 384 * 1024, limit = 20 * 1024 * 1024;
  const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  function fail(code, status = 400) { throw new ChatError(status, code); }
  async function schema(db) {
    if (!initialized.has(db)) {
      initialized.set(db, db.batch([
        db.prepare('CREATE TABLE IF NOT EXISTS vip_reviews (id TEXT PRIMARY KEY, member INTEGER NOT NULL, month TEXT NOT NULL, author TEXT NOT NULL, style TEXT NOT NULL, question TEXT NOT NULL, created INTEGER NOT NULL, answered INTEGER, parts INTEGER NOT NULL, mime TEXT NOT NULL, UNIQUE(member,month))'),
        db.prepare('CREATE TABLE IF NOT EXISTS vip_review_chat (id TEXT PRIMARY KEY, ticket TEXT NOT NULL REFERENCES vip_reviews(id), sender INTEGER NOT NULL, coach INTEGER NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL)'),
        db.prepare('CREATE TABLE IF NOT EXISTS vip_review_media (member INTEGER NOT NULL, ticket TEXT NOT NULL, part INTEGER NOT NULL, payload TEXT NOT NULL, bytes INTEGER NOT NULL, mime TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(member,ticket,part))'),
        db.prepare('CREATE TABLE IF NOT EXISTS vip_review_notice(ticket TEXT PRIMARY KEY REFERENCES vip_reviews(id), enabled INTEGER NOT NULL CHECK(enabled IN (0,1)))'),
        db.prepare('CREATE TABLE IF NOT EXISTS vip_review_assign(ticket TEXT PRIMARY KEY REFERENCES vip_reviews(id), coach INTEGER NOT NULL, name TEXT NOT NULL, taken INTEGER NOT NULL)'),
        db.prepare('CREATE TABLE IF NOT EXISTS vip_review_replies(ticket TEXT NOT NULL, msg TEXT NOT NULL, coach INTEGER NOT NULL, part INTEGER NOT NULL, payload TEXT NOT NULL, bytes INTEGER NOT NULL, mime TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(ticket,msg,part))'),
      ]).then(()=>db.batch([
        db.prepare('CREATE INDEX IF NOT EXISTS vip_review_reply_expiry ON vip_review_replies(expires)'),
        db.prepare('CREATE INDEX IF NOT EXISTS vip_reviews_due ON vip_reviews(answered,created)'),
        db.prepare('CREATE INDEX IF NOT EXISTS vip_review_chat_order ON vip_review_chat(ticket,sent)'),
        db.prepare('CREATE INDEX IF NOT EXISTS vip_review_expiry ON vip_review_media(expires)')
      ])).catch(e=>{initialized.delete(db);throw e;}));
    }
    await initialized.get(db);
  }
  function clean(value,max) {
    if(typeof value !== 'string' || value.length > max) fail('invalid_message');
    return value.trim();
  }
  return async function review(env,player,request,ctx,now,web=false) {
    const db=env.CHAT_DB, uid=player.id;
    if(web && !player.paidWeb) fail('paid_only',403);
    const trainer= !web && (owner(env,uid) || !!await db.prepare('SELECT 1 FROM chat_coaches WHERE telegram_id=?').bind(uid).first());
    if(!trainer && !web){
      if(!(uid>0)) fail('paid_only',403);
      const access=await check(env,uid,now);
      if(!access.allowed) {
        if(access.reason==='unavailable') fail('vip_unavailable',503);
        fail(access.reason==='trial'?'trial':'paid_only',403);
      }
    }
    const query=new URL(request.url).searchParams;
    const op=query.get('op')||'list', id=query.get('id');
    if(!['list','thread','part','upload','submit','message','claim','release','attach','media','notice','begin-video','watch-video'].includes(op)) fail('not_found',404);
    if(request.method!==(['upload','submit','message','claim','release','attach','notice'].includes(op)?'POST':'GET')) fail('method_not_allowed',405);
    if(op!=='list' && !uuid.test(id)) fail('not_found',404);
    await schema(db);
    const sql=(q,...params)=>db.prepare(q).bind(...params);
    const month=new Date(now+10800000).toISOString().slice(0,7);
    const nickname=String(player.name|| (trainer?'Тренер':'Пловец')).slice(0,72);
    const fields='id,author,style,question,created,answered,parts,mime,month';
    const assignment=trainer?',(SELECT name FROM vip_review_assign WHERE ticket=vip_reviews.id) AS assigned,(SELECT coach=? FROM vip_review_assign WHERE ticket=vip_reviews.id) AS mine':'';
    const who=trainer?[uid]:[];
    const isOwner=trainer&&owner(env,uid);
    const coachName=trainer?(await sql('SELECT * FROM chat_coaches WHERE telegram_id=?',uid).first())?.name||nickname:nickname;
    if(op==='list'){
      await db.batch(['vip_review_media','vip_review_replies'].map(t=>sql('DELETE FROM '+t+' WHERE expires<=?',now)));
      const {results}=await sql('SELECT '+fields+assignment+' FROM vip_reviews WHERE ?=1 OR member=? ORDER BY (answered IS NULL) DESC, CASE WHEN answered IS NULL THEN created ELSE -created END',...who,+trainer,uid).all();
      return {trainer,month,items:results,available:!trainer && !results.some(t=>t.month===month)};
    }
    if(op==='upload'||op==='submit'){
      if(trainer) fail('forbidden',403);
      const existing=await sql('SELECT id FROM vip_reviews WHERE member=? AND month=?',uid,month).first();
      if(existing){
        if(existing.id===id && op==='submit') return {id};
        fail('quota',409);
      }
      const data=await input(request,op==='upload'?530000:8192);
      if(op==='upload'){
        const {part,payload,mime}=data;
        if(!Number.isInteger(part)||part<0||part*size>=limit || !['video/mp4','video/quicktime','video/webm'].includes(mime) ||
          typeof payload!=='string'||!payload.length||payload.length>size*4/3||payload.length%4||/[^A-Za-z0-9+/=]/.test(payload)) fail('invalid_video');
        let raw;
        try{raw=atob(payload);}catch{fail('invalid_video');}
        if(!raw.length||part*size+raw.length>limit) fail('invalid_video');
        if(!part && (mime==='video/webm'?!raw.startsWith('\x1a\x45\xdf\xa3'):raw.slice(4,8)!=='ftyp')) fail('invalid_video');
        if(!part){
          await sql('DELETE FROM vip_review_media WHERE expires<=? OR (member=? AND ticket<>? AND NOT EXISTS(SELECT 1 FROM vip_reviews WHERE id=ticket))',now,uid,id).run();
        }
        // Never allow mutation of a submitted file. Bound total and per-user staging space atomically.
        const written=await sql('INSERT OR REPLACE INTO vip_review_media(member,ticket,part,payload,bytes,mime,expires) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM vip_reviews WHERE id=? OR (member=? AND month=?)) AND (SELECT coalesce(sum(bytes),0) FROM vip_review_media) + ? <= ? AND (SELECT coalesce(sum(bytes),0) FROM vip_review_media WHERE member=? AND (ticket<>? OR part<>?) AND NOT EXISTS(SELECT 1 FROM vip_reviews WHERE id=ticket)) + ? <= ?',
          uid,id,part,payload,raw.length,mime,now+day,id,uid,month,raw.length,200*1024*1024,uid,id,part,raw.length,limit).run();
        if(!written.meta.changes) fail('storage',503);
        return {ok:true};
      }
      if(!Number.isSafeInteger(data.bytes)||data.bytes<=32||data.bytes>limit) fail('invalid_video');
      const finalPart=Math.ceil(data.bytes/size)-1;
      const question=clean(data.question||'',1000);
      if(!['Кроль','Брасс','На спине','Баттерфляй'].includes(data.style)) fail('style');
      const [created]=await db.batch([
        sql('INSERT OR IGNORE INTO vip_reviews(id,member,month,author,style,question,created,parts,mime) SELECT ?,?,?,?,?,?,?,count(*),min(mime) FROM vip_review_media WHERE member=? AND ticket=? AND expires>? HAVING count(*)>0 AND min(part)=0 AND max(part)=count(*)-1 AND min(mime)=max(mime) AND sum(bytes)=? AND sum(bytes)>32 AND sum(bytes)<=? AND sum(CASE WHEN bytes<>? AND part<>? THEN 1 ELSE 0 END)=0 AND max(part)=?',
          id,uid,month,nickname,data.style,question,now,uid,id,now,data.bytes,limit,size,finalPart,finalPart),
        sql('UPDATE vip_review_media SET expires=? WHERE member=? AND ticket=? AND EXISTS(SELECT 1 FROM vip_reviews WHERE id=? AND member=? AND created=?)',now+7*day,uid,id,id,uid,now)
      ]);
      if(!created.meta.changes){
        const saved=await sql('SELECT id FROM vip_reviews WHERE member=? AND month=?',uid,month).first();
        if(saved?.id===id) return {id};
        fail(saved?'quota':'incomplete',409);
      }
      if(ctx) ctx.waitUntil(notify(env,null,uid,true).catch(()=>{}));
      return {id};
    }
    const row=await sql('SELECT member,'+fields+assignment+' FROM vip_reviews WHERE id=? AND (member=? OR ?=1)',...who,id,uid,+trainer).first();
    if(!row) fail('not_found',404);
    const {member,...ticket}=row;
    if(op==='notice'){
      if(web||trainer||uid!==member||uid<=0)fail('forbidden',403);
      const {enabled}=await input(request,128);
      if(typeof enabled!=='boolean')fail('invalid_input');
      if(enabled&&!canNotify(env))fail('notifications_unavailable',503);
      await sql('INSERT INTO vip_review_notice(ticket,enabled) VALUES(?,?) ON CONFLICT(ticket) DO UPDATE SET enabled=excluded.enabled',id,+enabled).run();
      return {enabled};
    }
    if(['claim','release','attach'].includes(op)&&!trainer)fail('forbidden',403);
    if(op==='claim'){
      await sql('INSERT OR IGNORE INTO vip_review_assign(ticket,coach,name,taken) SELECT id,?,?,? FROM vip_reviews WHERE id=? AND answered IS NULL',uid,coachName,now,id).run();
      if(!(await sql('SELECT 1 FROM vip_review_assign WHERE ticket=? AND coach=?',id,uid).first()))fail('taken',409);
      return {ok:true};
    }
    if(op==='release'){
      const change=await sql('DELETE FROM vip_review_assign WHERE ticket=? AND (coach=? OR ?=1) AND EXISTS(SELECT 1 FROM vip_reviews WHERE id=? AND answered IS NULL)',id,uid,+isOwner,id).run();
      if(!change.meta.changes)fail('taken',409);
      return {ok:true};
    }
    if(op==='begin-video'||op==='watch-video'){
      const key=query.get('key');
      if(!uuid.test(key))fail('invalid_reply');
      if(op==='begin-video'){
        if(!trainer || !ticket.mine) fail('take_first',403);
        if(await sql('SELECT 1 FROM vip_review_chat WHERE id=?',key).first()) fail('taken',409);
        return {coach:uid};
      }
      const media=await sql('SELECT r.payload AS file,r.bytes,r.mime,r.expires FROM vip_review_replies r JOIN vip_review_chat c ON c.id=r.msg AND c.ticket=r.ticket AND c.coach=1 AND c.sender=r.coach WHERE r.ticket=? AND r.msg=? AND r.part=-1 AND r.expires>?',id,key,now).first();
      if(!media)fail('video_expired',410);
      return media;
    }
    if(op==='attach'){
      if(!ticket.mine)fail('take_first',409);
      const {key,mime,payload,part}=await input(request,530000);
      const sound=['audio/mp4','audio/webm','audio/ogg','audio/mpeg','audio/wav'].includes(mime);
      const max=sound?8*1024*1024:limit;
      if(!uuid.test(key)||(!sound&&!['video/mp4','video/quicktime','video/webm'].includes(mime))||
        !Number.isInteger(part)||part<0||part*size>=max||typeof payload!=='string'||!payload.length||payload.length>size*4/3||payload.length%4||/[^A-Za-z0-9+/=]/.test(payload))fail('invalid_reply');
      let raw;
      try{raw=atob(payload);}catch{fail('invalid_reply');}
      if(!raw.length||part*size+raw.length>max)fail('invalid_reply');
      if(!part){
        const valid=mime.endsWith('/webm')?raw.startsWith('\x1a\x45\xdf\xa3'):mime==='audio/ogg'?raw.startsWith('OggS'):mime==='audio/mpeg'?raw.startsWith('ID3')||raw.charCodeAt(0)===255:mime==='audio/wav'?raw.startsWith('RIFF')&&raw.slice(8,12)==='WAVE':raw.slice(4,8)==='ftyp';
        if(!valid)fail('invalid_reply');
        await sql('DELETE FROM vip_review_replies WHERE expires<=? OR (ticket=? AND coach=? AND msg<>? AND NOT EXISTS(SELECT 1 FROM vip_review_chat WHERE id=msg))',now,id,uid,key).run();
      }
      const result=await sql(`INSERT OR REPLACE INTO vip_review_replies(ticket,msg,coach,part,payload,bytes,mime,expires)
        SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM vip_review_assign WHERE ticket=? AND coach=?)
        AND NOT EXISTS(SELECT 1 FROM vip_review_chat WHERE id=?)
        AND NOT EXISTS(SELECT 1 FROM vip_review_replies WHERE msg=? AND (ticket<>? OR coach<>? OR mime<>?))
        AND (SELECT coalesce(sum(bytes),0) FROM vip_review_replies)+?<=?`,
        id,key,uid,part,payload,raw.length,mime,now+3600000,id,uid,key,key,id,uid,mime,raw.length,200*1024*1024).run();
      if(!result.meta.changes)fail('storage',503);
      return {ok:true};
    }
    if(op==='media'){
      const key=query.get('key'),part=Number(query.get('part'));
      if(!uuid.test(key)||!Number.isInteger(part)||part<0||part>=Math.ceil(limit/size))fail('not_found',404);
      const result=await sql('SELECT r.payload FROM vip_review_replies r JOIN vip_review_chat c ON c.id=r.msg AND c.ticket=r.ticket AND c.sender=r.coach AND c.coach=1 WHERE r.ticket=? AND r.msg=? AND r.part=? AND r.expires>?',id,key,part,now).first();
      if(!result)fail('video_expired',410);
      return result;
    }
    if(op==='part'){
      const part=Number(query.get('part'));
      if(!Number.isInteger(part)||part<0||part>=row.parts) fail('not_found',404);
      const blob=await sql('SELECT payload FROM vip_review_media WHERE member=? AND ticket=? AND part=? AND expires>?',member,id,part,now).first();
      if(!blob) fail('video_expired',410);
      return blob;
    }
    if(op==='message'){
      const data=await input(request,20000), body=clean(data.text,4000);
      const bytes=data.bytes||0, video=data.receipt;
      if(!uuid.test(data.key)||(!body&&!bytes)||!Number.isSafeInteger(bytes)||bytes<0||bytes>(video?200*1024*1024:limit)||(bytes&&(!trainer||bytes<33)))fail('invalid_message');
      const key=data.key;
      if(await sql('SELECT 1 FROM vip_review_chat WHERE id=? AND sender=? AND ticket=?',key,uid,id).first())return {ok:true};
      if(trainer&&ticket.assigned&&!ticket.mine)fail('taken',409);
      if(bytes&&!ticket.mine)fail('take_first',409);
      // A completed file has one private reference (part -1), never 200 MB of base64 in D1.
      const cmds=[];
      if(video){
        const {file,mime,at,signature}=video;
        if(!trainer||!ticket.mine||bytes<33||!Number.isSafeInteger(at)||at>now+60000||now-at>3600000||
          !['video/mp4','video/quicktime','video/webm'].includes(mime)||typeof file!=='string'||!/^[a-f0-9]{64}$/.test(file)||
          typeof signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(signature))fail('invalid_reply');
        const signed=JSON.stringify(['review-video-v1',id,key,uid,bytes,mime,file,at]);
        const pk=await crypto.subtle.importKey('raw',Uint8Array.from(videoPublicKey.match(/../g),h=>parseInt(h,16)),{name:'Ed25519'},false,['verify']);
        if(!await crypto.subtle.verify('Ed25519',pk,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),new TextEncoder().encode(signed)))fail('invalid_reply');
        cmds.push(sql('INSERT OR IGNORE INTO vip_review_replies(ticket,msg,coach,part,payload,bytes,mime,expires) SELECT ?,?,?,-1,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM vip_review_replies WHERE msg=?) AND NOT EXISTS(SELECT 1 FROM vip_review_chat WHERE id=?) AND EXISTS(SELECT 1 FROM vip_review_assign WHERE ticket=? AND coach=?)',id,key,uid,file,bytes,mime,now+3600000,key,key,id,uid));
      }
      // A legacy text reply claims the ticket in the same transaction. An explicit claim is required for media.
      if(trainer&&!ticket.assigned)cmds.push(sql('INSERT OR IGNORE INTO vip_review_assign(ticket,coach,name,taken) VALUES(?,?,?,?)',id,uid,coachName,now));
      const total=video?1:Math.ceil(bytes/size);
      const insertAt=cmds.length;
      cmds.push(sql(`INSERT OR IGNORE INTO vip_review_chat(id,ticket,sender,coach,name,body,sent)
        SELECT ?,?,?,?,?,?,? WHERE (?=0 OR EXISTS(SELECT 1 FROM vip_review_assign WHERE ticket=? AND coach=?))
        AND ((?=0 AND NOT EXISTS(SELECT 1 FROM vip_review_replies WHERE msg=?)) OR
        (? > 0 AND EXISTS(SELECT 1 FROM vip_review_replies WHERE ticket=? AND msg=? AND coach=? AND expires>? GROUP BY msg
        HAVING count(*)=? AND min(part)=? AND max(part)=? AND sum(bytes)=? AND min(mime)=max(mime) AND sum(CASE WHEN part<>? AND bytes<>? THEN 1 ELSE 0 END)=0)))`,
        key,id,uid,+trainer,coachName,body,now,+trainer,id,uid,bytes,key,bytes,id,key,uid,now,total,video?-1:0,video?-1:total-1,bytes,video?-1:total-1,size));
      if(trainer){
        const saved='EXISTS(SELECT 1 FROM vip_review_chat WHERE id=? AND sender=? AND ticket=? AND coach=1)';
        cmds.push(sql('UPDATE vip_reviews SET answered=? WHERE id=? AND answered IS NULL AND '+saved,now,id,key,uid,id));
        if(bytes)cmds.push(sql('UPDATE vip_review_replies SET expires=? WHERE msg=? AND ticket=? AND coach=? AND '+saved,now+30*day,key,id,uid,key,uid,id));
      }
      const result=await db.batch(cmds);
      if(!result[insertAt].meta.changes){
        if(await sql('SELECT 1 FROM vip_review_chat WHERE id=? AND sender=? AND ticket=?',key,uid,id).first())return {ok:true};
        fail(bytes?'incomplete':'taken',409);
      }
      if(ctx){
        const detail=trainer?{id,key,style:ticket.style,coach:coachName,first:!!result[insertAt+1].meta.changes,hasText:!!body,hasFile:!!bytes}:null;
        ctx.waitUntil(notify(env,trainer?member:null,uid,false,detail).catch(()=>{}));
      }
      return {ok:true};
    }
    const {results}=await sql(`SELECT c.name,c.coach,c.body,c.sent,r.msg AS media,min(r.mime) AS mime,count(r.part) AS parts,min(r.part) AS firstPart,max(r.expires) AS expires,sum(r.bytes) AS bytes
      FROM vip_review_chat c LEFT JOIN vip_review_replies r ON r.msg=c.id AND r.ticket=c.ticket AND r.coach=c.sender AND c.coach=1 AND r.expires>?
      WHERE c.ticket=? GROUP BY c.id ORDER BY c.sent,c.rowid`,now,id).all();
    let notice;
    if(!trainer&&uid>0&&canNotify(env)){
      const opt=await sql('SELECT COALESCE((SELECT enabled FROM vip_review_notice WHERE ticket=?),(SELECT notify_personal FROM chat_preferences WHERE telegram_id=?),0) AS enabled',id,uid).first();
      notice=!!opt?.enabled;
    }
    return {trainer,notice,canRelease:!!(trainer&&!ticket.answered&&(ticket.mine||isOwner)),ticket,messages:results,videoUntil:row.created+7*day};
  };
}
// Only the stats bot may read a minimal, short-lived view of outstanding tickets.
export async function reviewEvents(request,env,now=Date.now()){
  const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  if(request.method!=='POST'||!env.TRIBUTE_WEB_BRIDGE_SECRET)return json({error:'unauthorized'},401);
  const stamp=request.headers.get('X-Review-Time'), sig=request.headers.get('X-Review-Signature')||'';
  if(!/^\d{13}$/.test(stamp)||Math.abs(now-Number(stamp))>90000||!/^[a-f0-9]{64}$/.test(sig))return json({error:'unauthorized'},401);
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(env.TRIBUTE_WEB_BRIDGE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(sig.match(/../g),b=>parseInt(b,16)),enc.encode('vip-review-events/v1:'+stamp)))return json({error:'unauthorized'},401);
  const db=env.CHAT_DB;
  const {results}=await db.prepare('SELECT id,style,created FROM vip_reviews WHERE answered IS NULL AND created BETWEEN ? AND ? ORDER BY created').bind(now-48*3600000,now).all();
  return json({events:results.map(({id,style,created})=>({id,style,created,kind:now-created>=18*3600000?'remind':'new'}))});
}
