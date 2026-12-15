(() => {
  let cleanup;
  const esc = text => String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const when = ms => new Date(ms).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const errors = {
    telegram_auth_required:'Откройте приложение из VIP-канала в Telegram, чтобы мы могли проверить подписку.',
    web_auth_required:'Войдите в личный кабинет ещё раз.',
    paid_only:'Разбор открывается после первой оплаты VIP и доступен, пока действует подписка.',
    trial:'Во время пробного периода можно смотреть уроки и выбирать тренировки. Разбор техники откроется после первой оплаты VIP.',
    vip_unavailable:'Не удалось проверить подписку VIP. Попробуйте чуть позже.',
    quota:'Вы уже отправили видео в этом месяце. Чат с тренером находится в разделе «Мои разборы».',
    storage:'Сейчас загрузить видео не получится. Попробуйте позже или напишите нам в разделе «Сервис».',
    invalid_video:'Выберите видео MP4, MOV или WebM размером до 20 МБ.',
    incomplete:'Загрузка прервалась. Отправьте видео ещё раз.',
    not_found:'Не удалось открыть разбор. Проверьте, что вы вошли в нужный аккаунт.',
    video_expired:'Видео больше недоступно. Переписка с тренером сохранилась.'
  };
  const errorText=e=>errors[e.message]||'Не удалось загрузить данные. Попробуйте ещё раз.';
  const heading=(title,tag='Плавательный остров VIP')=>'<div class="page-head"><div><div class="eyebrow">'+tag+'</div><h1>'+esc(title)+'</h1></div></div>';
  const status=t=>t.answered?'Ответ получен':(t.created+86400000<Date.now()?'Ответ задерживается':'Ответ до '+when(t.created+86400000));
  const styles=['Кроль','Брасс','На спине','Баттерфляй'];
  const screen=(url)=>'<video controls playsinline preload="metadata" src="'+url+'"></video>';
  const conditions='Раз в месяц можно отправить одно видео. Для каждого разбора выберите один стиль плавания. Тренер ответит в личном чате в течение 24 часов.';
  window.VipReview=(root,route,hash,web)=>{
    cleanup?.();
    if(route!=='review') return;
    const sub=hash.split('/')[1]||'';
    const ctrl=new AbortController();
    const active=()=>!ctrl.signal.aborted;
    let timer,url;
    function revoke(){ if(url)URL.revokeObjectURL(url); url=null; }
    cleanup=()=>{ctrl.abort();clearInterval(timer);revoke();};
    const $=sel=>root.querySelector(sel);
    const paint=html=>{
      if(!active())return;
      root.innerHTML='<nav class="review-original-breadcrumb"><a href="'+(sub?'#review':'#home')+'">‹ '+(sub?'К разборам':'На главную')+'</a></nav><section class="review-page">'+html+'</section>';
    };
    async function api(op,id='',body,part){
      const headers={};
      const endpoint=web?'/v1/client/review':'https://swim-island-chats.pages.dev/v1/chats/review';
      if(!web){
        const auth=window.Telegram?.WebApp?.initData;
        if(!auth)throw Error('telegram_auth_required');
        headers.Authorization='tma '+auth;
      }
      if(body)headers['Content-Type']='application/json';
      const params=new URLSearchParams({op,id});
      if(part!==undefined)params.set('part',part);
      const r=await fetch(endpoint+'?'+params,{headers,method:body?'POST':'GET',body:JSON.stringify(body),cache:'no-store',signal:ctrl.signal});
      const data=await r.json();
      if(!r.ok)throw Error(data.error);
      return data;
    }
    function failure(e){
      if(!active())return;
      paint(heading('Разбор техники')+'<article class="panel first-review-guide"><p>'+errorText(e)+'</p><p class="muted">'+conditions+'</p>'+
        (['trial','paid_only'].includes(e.message)?'<a class="btn" href="#s7">Перейти в «Сервис»</a>':'<button type="button" class="btn" id="retry-review">Повторить</button>')+'</article>');
      $('#retry-review')?.addEventListener('click',()=>window.VipReview(root,route,hash,web));
    }
    function list({items,available,trainer,month:dataMonth}){
      const current=items.find(t=>!t.answered);
      const [year,month]=(dataMonth || new Date(Date.now()+10800000).toISOString().slice(0,7)).split('-').map(Number);
      const renewal=when(Date.UTC(year,month,1,-3));
      paint(heading(trainer?'Очередь разборов':'Разбор техники',trainer?'Кабинет тренера':'Обратная связь от тренера')+
        (trainer?'<p>Ждут ответа · '+items.filter(t=>!t.answered).length+'</p>':
        '<div class="review-overview-grid"><article class="panel review-quota-card"><div class="review-card-top"><span class="pill">Доступно</span><span class="review-quota-number">'+(available?'1':'0')+'<small> / 1</small></span></div><h2>'+(available?'Ваш разбор на этот месяц':'Видео уже отправлено')+'</h2><p class="muted">'+conditions+'</p>'+
        (available?'<a class="btn review-full-btn" href="#review/new">Отправить видео</a>':'<p>Следующее видео можно отправить с '+renewal+'.</p>'+(current?'<a class="btn" href="#review/'+current.id+'">Открыть чат</a>':''))+
        '</article><article class="panel first-review-guide"><span class="eyebrow">Как всё проходит</span><h2>От съёмки до ответа</h2><ol><li><b>Снимите несколько гребков</b><span>Снимайте сбоку, чтобы пловца было видно целиком.</span></li><li><b>Выберите стиль</b><span>Укажите, каким стилем плывёте на видео. Можно добавить вопрос тренеру.</span></li><li><b>Получите ответ в чате</b><span>Если что-то останется непонятным, задайте вопрос в том же чате.</span></li></ol></article></div>')+
        '<div class="review-section-head"><h2>'+(trainer?'Заявки':'Мои разборы')+'</h2></div><div class="review-history">'+
        (items.map(t=>'<a class="panel vip-ticket" href="#review/'+t.id+'"><strong>'+esc(t.style)+(trainer?' · '+esc(t.author):'')+'</strong><span>'+when(t.created)+' · '+status(t)+'</span></a>').join('')||'<p class="muted">'+(trainer?'Заявок пока нет.':'Здесь вы увидите свои заявки и ответы тренера.')+'</p>')+'</div>');
    }
    function form(){
      paint(heading('Видео для тренера','Новый разбор')+
        '<form class="review-form"><div class="panel review-form-panel"><div class="review-step-label"><span>1</span><h2>Выберите стиль</h2></div><div class="review-style-options">'+
        styles.map(s=>'<label class="review-style-option"><input type="radio" name="style" required value="'+s+'"><span>'+s+'</span></label>').join('')+
        '</div><div class="review-step-label"><span>2</span><h2>Добавьте видео</h2></div><label class="review-upload"><strong>Одно видео до 20 МБ</strong><span>MP4, MOV или WebM</span><span class="btn secondary">Выбрать файл</span><input type="file" name="video" accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm"></label><div id="preview"></div>'+
        '<div class="review-step-label"><span>3</span><h2>Вопрос тренеру (по желанию)</h2></div><textarea class="review-textarea" name="question" maxlength="1000" rows="3" aria-label="Вопрос тренеру" placeholder="Например, почему я теряю скорость после вдоха?"></textarea>'+
        '<p class="muted">В течение 7 дней видео сможете посмотреть только вы и тренеры клуба. Переписка сохранится. Загружайте только те записи, которыми вы вправе делиться.</p><p role="status"></p><button class="btn review-full-btn">Отправить на разбор</button></div></form>');
      const f=$('form.review-form'), file=f.elements.video, button=f.querySelector('button'), msg=f.querySelector('[role=status]');
      let id;
      let mime,ready=false;
      file.onchange=()=>{
        revoke();ready=false;id=crypto.randomUUID();
        $('#preview').replaceChildren();msg.textContent='';
        const v=file.files[0];if(!v)return;
        mime=v.type||({mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'})[v.name.split('.').pop().toLowerCase()];
        if(!['video/mp4','video/quicktime','video/webm'].includes(mime)||v.size>20971520||v.size<=32){msg.textContent=errors.invalid_video;return;}
        url=URL.createObjectURL(v);
        $('#preview').innerHTML=screen(url);
        const video=$('#preview video');
        video.onloadedmetadata=()=>{ready=video.videoWidth>0;msg.textContent=ready?'':errors.invalid_video;};
        video.onerror=()=>{ready=false;msg.textContent=errors.invalid_video;};
      };
      f.onsubmit=async e=>{
        e.preventDefault();
        if(!ready){msg.textContent=errors.invalid_video;return;}
        const data=new FormData(f), video=data.get('video'), step=384*1024;
        for(const c of f.elements)c.disabled=true;
        try{
          for(let offset=0;offset<video.size;offset+=step){
            msg.textContent='Загружаем видео · '+Math.floor(100*offset/video.size)+' %';
            const bytes=new Uint8Array(await video.slice(offset,offset+step).arrayBuffer());
            let raw='';
            for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
            await api('upload',id,{mime,part:offset/step,payload:btoa(raw)});
          }
          msg.textContent='Передаём тренеру…';
          await api('submit',id,{style:data.get('style'),question:data.get('question'),bytes:video.size});
          if(active())location.replace('#review/'+id);
        }catch(e){msg.textContent=errorText(e);for(const c of f.elements)c.disabled=false;}
      };
    }
    function thread(data){
      const {ticket:t,trainer}=data;
      paint(heading(t.style,trainer?esc(t.author):'Личный разбор')+
        '<div class="review-chat-layout"><aside class="review-chat-sidebar"><div class="panel review-chat-video"><div id="clip">'+(Date.now()<data.videoUntil?'<button type="button" class="btn secondary">Посмотреть видео</button><p class="muted">Видео доступно до '+when(data.videoUntil)+'</p>':errors.video_expired)+'</div><p id="deadline">'+status(t)+'</p></div></aside>'+
        '<div class="panel review-chat-panel"><div class="review-chat-panel-head"><strong>Чат по разбору техники</strong></div><div class="vip-messages" role="log"></div>'+
        '<form class="vip-compose"><textarea required maxlength="4000" class="review-textarea" rows="3" aria-label="Сообщение" placeholder="'+(trainer?'Напишите рекомендации пловцу':'Напишите тренеру')+'"></textarea><p role="status"></p><button class="btn">Отправить</button></form></div></div>');
      const box=$('.vip-messages'), f=$('.vip-compose'), input=f.querySelector('textarea'), msg=f.querySelector('[role=status]'), btn=f.querySelector('button');
      let last=-1, key=crypto.randomUUID();
      function update(fresh){
        if(!active()||fresh.messages.length<=last)return;
        last=fresh.messages.length;
        $('#deadline').textContent=status(fresh.ticket);
        box.innerHTML=[{coach:0,name:t.author,body:t.question||'Видео отправлено на разбор',sent:t.created},...fresh.messages].map(m=>
          '<div class="vip-bubble'+(!!m.coach===trainer?' mine':'')+'"><strong>'+esc(m.name)+(m.coach?' · тренер':'')+'</strong><p>'+esc(m.body)+'</p><small>'+when(m.sent)+'</small></div>').join('');
        box.scrollTop=box.scrollHeight;
      }
      update(data);
      const refresh=async()=>{try{update(await api('thread',sub));}catch(e){if(errors[e.message]){cleanup();window.VipReview(root,route,hash,web);}else msg.textContent='Не удалось обновить чат.';}};
      timer=setInterval(()=>{if(!document.hidden)refresh();},20000);
      input.oninput=()=>{key=crypto.randomUUID();};
      f.onsubmit=async e=>{
        e.preventDefault();if(!input.value.trim())return;
        btn.disabled=input.disabled=true;
        try{
          await api('message',sub,{text:input.value,key});
          key=crypto.randomUUID();input.value='';msg.textContent='';
          await refresh();
        }catch(e){msg.textContent=errorText(e);}
        finally{btn.disabled=input.disabled=false;}
      };
      const clip=$('#clip'), play=clip.querySelector('button');
      if(play)play.onclick=async()=>{
        play.disabled=true;
        try{
          const buffers=[];
          for(let part=0;part<t.parts;part++){
            play.textContent='Загружаем · '+Math.floor(100*part/t.parts)+' %';
            const {payload}=await api('part',sub,undefined,part);
            buffers.push(Uint8Array.from(atob(payload),c=>c.charCodeAt(0)));
          }
          if(!active())return;
          url=URL.createObjectURL(new Blob(buffers,{type:t.mime}));
          clip.innerHTML=screen(url);
        }catch(e){play.disabled=false;play.textContent=errorText(e);}
      };
    }
    paint('<p role="status">Открываем разборы…</p>');
    (async()=>{
      if(sub && sub!=='new'){
        const data=await api('thread',sub);
        if(active())thread(data);
      }else{
        const data=await api('list');
        if(!active())return;
        if(sub==='new' && data.available)form();else list(data);
      }
    })().catch(failure);
  };
})();

