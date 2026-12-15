// The same service is bundled into Pages and the web portal.
export function createReviewService({check, owner, input, ChatError, notify}) {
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
      ]).then(()=>db.batch([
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
    if(!['list','thread','part','upload','submit','message'].includes(op)) fail('not_found',404);
    if(request.method!==(['upload','submit','message'].includes(op)?'POST':'GET')) fail('method_not_allowed',405);
    if(op!=='list' && !uuid.test(id)) fail('not_found',404);
    await schema(db);
    const sql=(q,...params)=>db.prepare(q).bind(...params);
    const month=new Date(now+10800000).toISOString().slice(0,7);
    const nickname=String(player.name|| (trainer?'Тренер':'Пловец')).slice(0,72);
    const fields='id,author,style,question,created,answered,parts,mime,month';
    if(op==='list'){
      await db.prepare('DELETE FROM vip_review_media WHERE expires<=?').bind(now).run();
      const {results}=await sql('SELECT '+fields+' FROM vip_reviews WHERE ?=1 OR member=? ORDER BY (answered IS NULL) DESC, CASE WHEN answered IS NULL THEN created ELSE -created END',+trainer,uid).all();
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
    const row=await sql('SELECT member,'+fields+' FROM vip_reviews WHERE id=? AND (member=? OR ?=1)',id,uid,+trainer).first();
    if(!row) fail('not_found',404);
    const {member,...ticket}=row;
    if(op==='part'){
      const part=Number(query.get('part'));
      if(!Number.isInteger(part)||part<0||part>=row.parts) fail('not_found',404);
      const blob=await sql('SELECT payload FROM vip_review_media WHERE member=? AND ticket=? AND part=? AND expires>?',member,id,part,now).first();
      if(!blob) fail('video_expired',410);
      return blob;
    }
    if(op==='message'){
      const data=await input(request,20000), body=clean(data.text,4000);
      if(!body||!uuid.test(data.key)) fail('invalid_message');
      const commands=[sql('INSERT OR IGNORE INTO vip_review_chat(id,ticket,sender,coach,name,body,sent) VALUES(?,?,?,?,?,?,?)',data.key,id,uid,+trainer,nickname,body,now)];
      if(trainer) commands.push(sql('UPDATE vip_reviews SET answered=? WHERE id=? AND answered IS NULL AND EXISTS(SELECT 1 FROM vip_review_chat WHERE id=? AND sender=? AND ticket=?)',now,id,data.key,uid,id));
      const [sent]=await db.batch(commands);
      if(sent.meta.changes && ctx) ctx.waitUntil(notify(env,trainer?member:null,uid,false).catch(()=>{}));
      return {ok:true};
    }
    const {results}=await sql('SELECT name,coach,body,sent FROM vip_review_chat WHERE ticket=? ORDER BY sent,rowid',id).all();
    return {trainer,ticket,messages:results,videoUntil:row.created+7*day};
  };
}
