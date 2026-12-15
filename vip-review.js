(() => {
  let cleanup;
  const esc = text => String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const when = ms => new Date(ms).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
  const errors = {
    taken:'Заявку уже взял другой тренер или по ней уже ответили. Обновите список.',
    take_first:'Сначала возьмите заявку в работу.',
    session_expired:'Срок загрузки истёк. Нажмите «Отправить» ещё раз.',
    invalid_reply:'Выберите аудио до 8 МБ (M4A, MP3, OGG, WAV, WebM) или видео до 200 МБ (MP4, MOV, WebM).',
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
    async function api(op,id='',body,part,key){
      const headers={};
      const endpoint=web?'/v1/client/review':'https://swim-island-chats.pages.dev/v1/chats/review';
      if(!web){
        const auth=window.Telegram?.WebApp?.initData;
        if(!auth)throw Error('telegram_auth_required');
        headers.Authorization='tma '+auth;
      }
      if(body)headers['Content-Type']='application/json';
      const params=new URLSearchParams({op,id});
      if(key)params.set('key',key);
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
        (items.map(t=>'<a class="panel vip-ticket" href="#review/'+t.id+'"><strong>'+esc(t.style)+(trainer?' · '+esc(t.author):'')+'</strong>'+(trainer?'<span class="review-owner">№ '+esc(t.id.slice(0,6).toUpperCase())+' · '+(t.assigned?(t.mine?'Ваша заявка':esc(t.assigned)):t.answered?'Завершено':'Свободна')+'</span>':'')+'<span>'+when(t.created)+' · '+(trainer&&t.answered?'Ответ отправлен':status(t))+'</span></a>').join('')||'<p class="muted">'+(trainer?'Заявок пока нет.':'Здесь вы увидите свои заявки и ответы тренера.')+'</p>')+'</div>');
    }
    function form(){
      paint(heading('Видео для тренера','Новый разбор')+
        '<form class="review-form"><div class="panel review-form-panel"><div class="review-step-label"><span>1</span><h2>Выберите стиль</h2></div><div class="review-style-options">'+
        styles.map(s=>'<label class="review-style-option"><input type="radio" name="style" required value="'+s+'"><span>'+s+'</span></label>').join('')+
        '</div><div class="review-step-label"><span>2</span><h2>Добавьте видео</h2></div><label class="review-upload"><strong>Одно видео до 20 МБ</strong><span>MP4, MOV или WebM</span><span class="btn secondary">Выбрать файл</span><input type="file" name="video" accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm"></label><div id="preview"></div>'+
        '<div class="review-step-label"><span>3</span><h2>Вопрос тренеру (по желанию)</h2></div><textarea class="review-textarea" name="question" maxlength="1000" rows="3" aria-label="Вопрос тренеру" placeholder="Например, почему я теряю скорость после вдоха?"></textarea>'+
        '<p class="muted">В течение 7 дней видео сможете посмотреть только вы и тренеры клуба. Ответы тренера в аудио и видео доступны 30 дней. Видеоразбор можно скачать. Текст переписки сохранится. Загружайте только те записи, которыми вы вправе делиться.</p><p role="status"></p><button class="btn review-full-btn">Отправить на разбор</button></div></form>');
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
      const urls=new Set();
      let recorder,stream,stopTimer,pending,busy=false,key=crypto.randomUUID(),last=-1;
      const stopMic=()=>{clearTimeout(stopTimer);stream?.getTracks().forEach(track=>track.stop());stream=null;};
      ctrl.signal.addEventListener('abort',()=>{if(recorder?.state==='recording')recorder.stop();stopMic();urls.forEach(u=>URL.revokeObjectURL(u));},{once:true});
      const blobUrl=file=>{const u=URL.createObjectURL(file);urls.add(u);return u;};
      paint(heading(t.style,trainer?t.author:'Личный разбор')+
        '<div class="review-chat-layout"><aside class="review-chat-sidebar"><div class="panel review-chat-video"><div id="clip">'+(Date.now()<data.videoUntil?'<button type="button" class="btn secondary">Посмотреть видео</button><p class="muted">Видео доступно до '+when(data.videoUntil)+'</p>':errors.video_expired)+'</div><p id="deadline">'+status(t)+'</p><div id="assignment"></div></div></aside>'+
        '<div class="panel review-chat-panel"><div class="review-chat-panel-head"><strong>Чат по разбору техники</strong></div><div class="vip-messages" role="log"></div>'+
        '<form class="vip-compose"><textarea maxlength="4000" class="review-textarea" rows="3" aria-label="Сообщение" placeholder="'+(trainer?'Комментарий к видео или текстовый ответ':'Напишите тренеру')+'"></textarea>'+
        (trainer?'<div class="review-tools"><button type="button" class="btn secondary" id="record">Записать голосовое</button><button type="button" class="btn secondary" id="pick">Прикрепить видео или аудио</button><input id="attachment" type="file" hidden accept="audio/mp4,audio/webm,audio/ogg,audio/mpeg,audio/wav,video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm,.m4a,.mp3,.ogg,.wav"></div><small>Можно отправить только видео, без текста. Видео до 200 МБ, аудио до 8 МБ. Запись с микрофона до 5 минут. Файл доступен 30 дней.</small><div id="attachment-preview"></div>':'')+
        '<button class="btn" type="submit">Отправить</button></form><p id="review-status" role="status"></p></div></div>');
      if(!trainer && typeof data.notice==='boolean'){
        const panel=document.createElement('section');
        panel.className='panel review-chat-video';
        panel.style.marginBlock='12px';
        const note=document.createElement('p'), toggle=document.createElement(web?'a':'button');
        const feedback=document.createElement('p'),help=document.createElement('a');
        feedback.setAttribute('role','status');
        help.href='https://t.me/SwimIslandVIPBot?start=notify';
        help.target='_blank';help.rel='noopener noreferrer';help.textContent='Открыть VIP-бота';help.hidden=true;
        toggle.className='btn secondary';
        toggle.style.whiteSpace='normal';
        panel.append(note,toggle,feedback,help);
        let enabled=data.notice;
        const sync=()=>{
          note.textContent=enabled?'Уведомления об ответах по этому разбору включены.':t.answered?'Получать новые ответы тренера в Telegram?':'Видео отправлено. Сообщить в Telegram, когда тренер ответит?';
          toggle.textContent=web?'Настроить в Telegram':enabled?'Отключить для этого разбора':'Уведомить меня в Telegram';
        };
        sync();
        if(web){
          toggle.href='https://t.me/SwimIslandVIPBot?startapp=review_'+t.id;
          toggle.target='_blank';toggle.rel='noopener noreferrer';
        }else{
          toggle.type='button';
          toggle.onclick=async()=>{
            const next=!enabled;
            toggle.disabled=true;feedback.textContent='';help.hidden=true;
            try{
              const tg=window.Telegram?.WebApp;
              if(next&&!tg?.initDataUnsafe?.user?.allows_write_to_pm){
                if(!tg?.requestWriteAccess||tg.isVersionAtLeast?.('6.9')===false){
                  feedback.textContent='Откройте VIP-бота, нажмите «Старт» и снова откройте разбор в Telegram.';
                  help.hidden=false;return;
                }
                const granted=await new Promise((resolve,reject)=>{
                  const timeout=setTimeout(()=>reject(Error('permission')),45000);
                  tg.requestWriteAccess(ok=>{clearTimeout(timeout);resolve(ok===true)});
                });
                if(!granted){
                  feedback.textContent='Уведомления выключены. Ответ можно посмотреть в этом чате.';
                  help.hidden=false;return;
                }
              }
              if(!active())return;
              const saved=await api('notice',t.id,{enabled:next});
              enabled=saved.enabled;sync();
            }catch{
              feedback.textContent='Не удалось изменить настройку. Попробуйте ещё раз. Ответ останется в чате.';
            }finally{toggle.disabled=false}
          };
        }
        if(t.answered) $('.review-chat-layout').after(panel);
        else $('.review-chat-layout').before(panel);
      }
      if(!trainer&&t.answered)requestAnimationFrame(()=>{
        if(!active())return;
        const top=$('.review-chat-panel').getBoundingClientRect().top;
        const header=document.querySelector('body>header')?.offsetHeight||0;
        if(top>innerHeight*.32)window.scrollBy({top:Math.max(0,top-header-12),behavior:'instant'});
      });
      const box=$('.vip-messages'), f=$('.vip-compose'), input=f.querySelector('textarea'), msg=$('#review-status'), btn=f.querySelector('[type=submit]');
      function controls(){
        const recording=recorder?.state==='recording';
        input.disabled=busy;btn.disabled=busy||recording;
        if(trainer){
          $('#pick').disabled=busy||recording;
          $('#record').disabled=busy;
          const remove=$('#remove-file');if(remove)remove.disabled=busy||recording;
          const action=$('#assignment button');if(action)action.disabled=busy||recording;
        }
      }
      function assign(fresh){
        if(!trainer)return;
        const a=$('#assignment'), row=fresh.ticket;
        f.hidden=!!(row.assigned&&!row.mine)||(!row.assigned&&!row.answered);
        if(f.hidden&&recorder?.state==='recording')recorder.stop();
        a.innerHTML='<p>'+esc(row.assigned?(row.mine?(row.answered?'Вы ведёте этот разбор':'Вы взяли заявку в работу'):'Тренер · '+row.assigned):row.answered?'Разбор завершён':'Заявка свободна')+'</p>'+
          (!row.answered&&(!row.assigned||fresh.canRelease)?'<button type="button" class="btn '+(row.assigned?'secondary':'')+'">'+(row.assigned?'Вернуть в очередь':'Взять в работу')+'</button>':'');
        const action=a.querySelector('button');
        if(action)action.onclick=async()=>{
          busy=true;controls();msg.textContent='';
          try{
            await api(row.assigned?'release':'claim',sub,{});
            if(row.assigned){clearAttachment();input.value='';}
          }catch(e){msg.textContent=errorText(e);}
          finally{await refresh();busy=false;controls();}
        };
        controls();
      }
      const vault='https://vip.swimisland.ru/v1/review-video/';
      async function postVideo(action,params,chunk,token){
        const headers={};
        if(token)headers.Authorization='Bearer '+token;
        else if(!web){
          const init=window.Telegram?.WebApp?.initData;
          if(!init)throw Error('telegram_auth_required');
          headers.Authorization='tma '+init;
        }
        let failure;
        for(let i=0;i<3;i++){
          if(!active())throw Error('cancelled');
          try{
            const r=await fetch(vault+action+'?'+new URLSearchParams(params),{
              method:'POST',headers,body:chunk,cache:'no-store',signal:ctrl.signal,redirect:'error',
              credentials:web?'same-origin':'omit',referrerPolicy:'strict-origin'
            });
            const json=await r.json();
            if(r.ok)return json;
            failure=Error(json.error);
            if(r.status<500&&json.error!=='busy'||r.status===507)break;
          }catch(e){failure=e;}
          if(i<2)await new Promise(r=>setTimeout(r,500*(i+1)));
        }
        throw failure;
      }
      async function uploadVideo(media,messageId){
        msg.textContent='Готовим загрузку видео…';
        const start=await postVideo('start',{key:messageId,id:sub,mime:media.mime,bytes:media.blob.size});
        if(start.receipt)return start.receipt;
        const done=new Set(start.parts),step=start.chunk,total=Math.ceil(media.blob.size/step);
        let cursor=0,receipt,failure;
        async function send(){
          while(cursor<total&&!failure&&active()){
            const n=cursor++;
            if(done.has(n))continue;
            try{
              const response=await postVideo('part',{n},media.blob.slice(n*step,(n+1)*step),start.token);
              if(response.receipt)receipt=response.receipt;
              done.add(n);
              msg.textContent='Загружаем видео · '+Math.floor(100*done.size/total)+' %';
            }catch(e){failure=e;}
          }
        }
        await Promise.all(Array.from({length:4},()=>send()));
        if(failure||!receipt)throw failure||Error('incomplete');
        msg.textContent='Отправляем разбор…';
        return receipt;
      }
      function movie(holder,item){
        holder.className='review-film';
        holder.innerHTML='<div class="film-stage"><video playsinline preload="metadata" aria-label="Видеоразбор тренера"></video><button type="button" class="film-play" aria-label="Смотреть видеоответ">▶</button></div><div class="film-meta"></div><a class="btn secondary film-save">Скачать разбор</a><div class="film-info" role="status"></div>';
        const player=holder.querySelector('video'), play=holder.querySelector('button'), link=holder.querySelector('a');
        const info=holder.querySelector('.film-info'), meta=holder.querySelector('.film-meta');
        let until=0,loading=false,savedURL='',timerId,attempted=false;
        const filename='Swim-Island-review.'+({'video/mp4':'mp4','video/quicktime':'mov','video/webm':'webm'}[item.mime]||'mp4');
        const details=()=>{meta.textContent=(Number.isFinite(player.duration)?Math.floor(player.duration/60)+':'+String(Math.floor(player.duration%60)).padStart(2,'0')+' · ':'')+(item.bytes?Math.max(.1,item.bytes/1048576).toLocaleString('ru-RU',{maximumFractionDigits:1})+' МБ · ':'')+(item.expires?'Доступно до '+when(item.expires):'Видеоответ');};
        details();
        function expire(){
          clearTimeout(timerId);player.pause();player.removeAttribute('src');player.load();
          holder.textContent='Срок доступа к видео истёк.';
        }
        async function load(){
          if(loading||!active())return;
          if(item.expires<=Date.now())return expire();
          loading=true;info.textContent='Открываем видео…';play.disabled=true;
          try{
            const position=player.currentTime||0;
            let source;
            if(item.firstPart===-1){
              const data=await postVideo('access',{id:sub,key:item.media});
              source=vault+'watch?token='+data.token;
              savedURL=vault+'download?token='+data.token;
              until=data.until;
            }else{
              const chunks=[];
              for(let i=0;i<item.parts;i++){
                const data=await api('media',sub,undefined,i,item.media);
                chunks.push(Uint8Array.from(atob(data.payload),c=>c.charCodeAt(0)));
              }
              source=savedURL=blobUrl(new Blob(chunks,{type:item.mime}));until=item.expires||Infinity;
            }
            if(!active())return;
            player.src=source+'#t='+Math.max(.05,position);
            link.href=savedURL;link.download=filename;link.rel='noreferrer';link.referrerPolicy='no-referrer';
            info.textContent='';
          }catch(e){info.textContent=errorText(e)+' Нажмите ▶, чтобы повторить.';until=0;}
          finally{loading=false;play.disabled=false;}
        }
        player.onloadedmetadata=()=>{details();player.classList.toggle('portrait',player.videoHeight>player.videoWidth);};
        player.onloadeddata=()=>{if(player.paused&&player.currentTime<.04&&player.duration>.1)player.currentTime=.05;};
        player.onplay=()=>{player.controls=true;play.hidden=true;info.textContent='';};
        player.onpause=()=>{play.hidden=false;};
        player.onerror=()=>{
          if(!active()||!holder.isConnected)return;
          if(until<Date.now()&&!attempted){attempted=true;load();return;}
          info.textContent='Если видео не открывается, скачайте разбор на устройство.';
        };
        play.onclick=async()=>{
          if(until<Date.now()+5000)await load();
          if(!active()||!until)return;
          try{await player.play();}catch{info.textContent='Нажмите кнопку воспроизведения в плеере или скачайте видео.';}
        };
        link.onclick=async e=>{
          if(loading||Date.now()+10000>=until){
            e.preventDefault();await load();if(until>Date.now())info.textContent='Нажмите «Скачать разбор» ещё раз.';return;
          }
          const tg=window.Telegram?.WebApp;
          if(!web&&savedURL.startsWith('https:')&&typeof tg?.downloadFile==='function'&&tg.isVersionAtLeast?.('8.0')){
            try{tg.downloadFile({url:savedURL,file_name:filename});e.preventDefault();}catch{}
          }else if(!web&&savedURL.startsWith('https:')&&tg?.openLink){
            try{tg.openLink(savedURL);e.preventDefault();}catch{}
          }
        };
        const check=()=>{
          if(!active())return;
          if(item.expires<=Date.now())return expire();
          if(!document.hidden&&until&&until<Date.now()+60000&&player.paused)load();
          timerId=setTimeout(check,Math.min(60000,Math.max(1000,(item.expires||Infinity)-Date.now())));
        };
        ctrl.signal.addEventListener('abort',()=>{clearTimeout(timerId);player.pause();player.removeAttribute('src');player.load();},{once:true});
        load();check();
      }
      function playButton(play,container,item){
        play.onclick=async()=>{
          play.disabled=true;
          try{
            const chunks=[];
            for(let i=0;i<item.parts;i++){
              play.textContent='Загружаем · '+Math.floor(100*i/item.parts)+' %';
              const {payload}=await api(item.media?'media':'part',sub,undefined,i,item.media);
              chunks.push(Uint8Array.from(atob(payload),c=>c.charCodeAt(0)));
            }
            if(!active())return;
            const player=document.createElement(item.mime.startsWith('audio/')?'audio':'video');
            player.controls=true;player.playsInline=true;player.src=blobUrl(new Blob(chunks,{type:item.mime}));
            player.onerror=()=>{container.textContent='Формат не поддерживается на этом устройстве.';};
            container.replaceChildren(player);
          }catch(e){msg.textContent=errorText(e);play.textContent='Повторить';play.disabled=false;}
        };
      }
      function update(fresh){
        if(!active())return;
        if(fresh.messages.length<last)return;
        $('#deadline').textContent=trainer&&fresh.ticket.answered?'Ответ отправлен':status(fresh.ticket);
        assign(fresh);
        if(fresh.messages.length===last)return;
        const entries=[{coach:0,name:t.author,body:t.question||'Видео отправлено на разбор',sent:t.created},...fresh.messages];
        for(const m of entries.slice(last+1)){
          const bubble=document.createElement('div');
          bubble.className='vip-bubble'+(!!m.coach===trainer?' mine':'');
          bubble.innerHTML='<strong>'+esc(m.name)+(m.coach?' · тренер':'')+'</strong><p>'+esc(m.body||(!m.media?'Срок доступа к файлу истёк.':''))+'</p><small>'+when(m.sent)+'</small>';
          if(m.media&&m.mime?.startsWith('video/')){
            const holder=document.createElement('div');
            bubble.append(holder);movie(holder,m);
          }else if(m.media){
            const holder=document.createElement('div'),play=document.createElement('button');
            play.type='button';play.className='btn secondary';
            play.textContent=m.mime.startsWith('audio/')?'Прослушать ответ':'Смотреть видеоответ';
            holder.append(play);bubble.append(holder);playButton(play,holder,m);
          }
          box.append(bubble);
        }
        last=fresh.messages.length;
        box.scrollTop=box.scrollHeight;
      }
      let generation=0;
      const refresh=async()=>{const n=++generation;try{const fresh=await api('thread',sub);if(n===generation)update(fresh);}catch(e){if(!active())return;if(errors[e.message]){cleanup();window.VipReview(root,route,hash,web);}else msg.textContent='Не удалось обновить чат.';}};
      const preview=$('#attachment-preview'), file=$('#attachment');
      function clearAttachment(){
        if(pending){URL.revokeObjectURL(pending.url);urls.delete(pending.url);}
        pending=null;key=crypto.randomUUID();
        if(preview){preview.replaceChildren();file.value='';}
      }
      function attach(blob){
        clearAttachment();
        const ext=blob.name?.split('.').pop()?.toLowerCase();
        const mime=({'audio/x-m4a':'audio/mp4','audio/x-wav':'audio/wav','audio/mp3':'audio/mpeg'})[blob.type]||blob.type.split(';')[0]||({mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm',m4a:'audio/mp4',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav'})[ext];
        const sound=mime?.startsWith('audio/');
        if(!['audio/mp4','audio/ogg','audio/mpeg','audio/wav','audio/webm','video/quicktime','video/mp4','video/webm'].includes(mime)||blob.size<33||blob.size>(sound?8:200)*1048576){msg.textContent=errors.invalid_reply;return;}
        pending={blob,mime,url:blobUrl(blob)};
        preview.innerHTML=(sound?'<audio controls src="'+pending.url+'"></audio>':screen(pending.url))+'<button type="button" id="remove-file" class="btn secondary">Убрать файл</button>';
        $('#remove-file').onclick=()=>{clearAttachment();msg.textContent='';};
        msg.textContent='Проверьте запись и нажмите «Отправить».';
      }
      if(trainer){
        $('#pick').onclick=()=>file.click();
        file.onchange=()=>{if(file.files[0])attach(file.files[0]);};
        const rec=$('#record');
        rec.onclick=async()=>{
          if(recorder?.state==='recording'){recorder.stop();return;}
          busy=true;controls();
          try{
            if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error();
            stream=await navigator.mediaDevices.getUserMedia({audio:true});
            if(!active()||f.hidden){stopMic();return;}
            const type=['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported(x));
            if(!type)throw Error();
            const r=recorder=new MediaRecorder(stream,{mimeType:type,audioBitsPerSecond:96000}),chunks=[];
            let failed=false;
            r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
            r.onerror=()=>{failed=true;stopMic();msg.textContent='Не удалось записать звук. Прикрепите файл.';};
            r.onstop=()=>{stopMic();if(!active())return;rec.textContent='Записать голосовое';if(!failed&&!f.hidden)attach(new Blob(chunks,{type:r.mimeType||type}));controls();};
            r.start();rec.textContent='Остановить запись';msg.textContent='Идёт запись голоса…';
            stopTimer=setTimeout(()=>{if(r.state==='recording')r.stop();},300000);
          }catch{stopMic();msg.textContent='Микрофон недоступен. Разрешите запись или прикрепите готовое аудио.';}
          finally{busy=false;if(active())controls();}
        };
      }
      update(data);
      timer=setInterval(()=>{if(!document.hidden&&!busy)refresh();},20000);
      input.oninput=()=>{if(!pending)key=crypto.randomUUID();};
      f.onsubmit=async e=>{
        e.preventDefault();if(f.hidden||busy||recorder?.state==='recording'||(!input.value.trim()&&!pending))return;
        busy=true;controls();const media=pending;
        try{
          let receipt;
          if(media?.mime.startsWith('video/')){
            receipt=await uploadVideo(media,key);
          }else if(media){
            const step=384*1024;
            for(let i=0;i<media.blob.size;i+=step){
              msg.textContent='Загрузка · '+Math.floor(100*i/media.blob.size)+' %';
              const bytes=new Uint8Array(await media.blob.slice(i,i+step).arrayBuffer());
              let raw='';for(let j=0;j<bytes.length;j+=8192)raw+=String.fromCharCode(...bytes.subarray(j,j+8192));
              await api('attach',sub,{key,mime:media.mime,part:i/step,payload:btoa(raw)});
            }
          }
          await api('message',sub,{text:input.value,key,bytes:media?.blob.size||0,receipt});
          clearAttachment();input.value='';msg.textContent='';
          await refresh();
        }catch(e){msg.textContent=errorText(e);if(['taken','take_first'].includes(e.message))await refresh();}
        finally{busy=false;if(active())controls();}
      };
      const clip=$('#clip'),play=clip.querySelector('button');if(play)playButton(play,clip,t);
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

