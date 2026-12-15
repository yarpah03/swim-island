(()=>{
// Decorative elements only. Draw once at the target size; no animation loop.
function winterScene(root, route){
  let backdrop=document.querySelector('.pine-backdrop');
  if(!backdrop){
    backdrop=document.createElement('canvas');
    backdrop.className='pine-backdrop';backdrop.setAttribute('aria-hidden','true');
    document.body.prepend(backdrop);
    let id;
    const update=()=>{cancelAnimationFrame(id);id=requestAnimationFrame(()=>draw(backdrop,false));};
    new ResizeObserver(update).observe(backdrop);
    draw(backdrop,false);
  }
  if(route!=='home')return;
  const title=root.querySelector('.club-cover');
  if(!title)return;
  title.querySelector('h1').textContent=new Date().getMonth()===0?'С Новым годом!':'С наступающим!';
  title.querySelector('.compact-welcome')?.remove();
  const trim=document.createElement('canvas');
  trim.className='pine-trim';trim.setAttribute('aria-hidden','true');title.append(trim);
  draw(trim,true);
}
function draw(el,trim){
  const w=el.clientWidth,h=el.clientHeight;
  if(!w||!h)return;
  const d=Math.min(devicePixelRatio||1,2);
  el.width=Math.round(w*d);el.height=Math.round(h*d);
  const c=el.getContext('2d');c.scale(d,d);
  let seed=trim?982:427;
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
  function disc(x,y,r,fill){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=fill;c.fill();}
  function halo(x,y,r,colour){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,colour);g.addColorStop(1,'transparent');disc(x,y,r,g);}
  function light(x,y,k){
    halo(x,y,k*17,'rgba(255,154,40,.5)');halo(x,y,6*k,'#ffb840');
    disc(x,y,k*1.65,'#fffada');
  }
  function line(a,b,x,y,col,size){
    c.strokeStyle=col;c.lineWidth=size;c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();
  }
  function fir(x,y,len,angle,depth){
    c.save();c.translate(x,y);c.rotate(angle);
    line(0,0,len,0,'#77623a',depth+.6);
    if(depth){
      for(let i=0;i<8;i++){
        const f=.07+i*.11;
        fir(len*f,0,(.58-.4*f)*len,(i%2?-1:1)*(.36+rnd()*.55),depth-1);
      }
    }
    const colours=['#104438','#09352d','#1b5b48','#347661','#4e8d70','#215949'];
    for(let i=0;i<len*2.7;i++){
      const t=rnd(),x=len*t;
      const r=(.35+rnd()*.65)*Math.min(14,len*.48)*(1-.55*t);
      const a=(.32+rnd()*.98)*(rnd()>.5?1:-1);
      const y=r*Math.sin(a),tip=x+r*Math.cos(a);
      line(x,0,tip,y,colours[Math.floor(rnd()*6)],.55+rnd()*.62);
      if(rnd()<.16)line(tip-1,y*.8,tip,y,'#b3d4c38c',.75);
    }c.restore();
  }
  function bauble(x,y,r,red){
    line(x,y-r-15,x,y,'#d0ac68',.8);
    c.fillStyle='#cca562';c.fillRect(x-r*.23,y-r-2,r*.46,4);
    const g=c.createRadialGradient(x-r*.38,y-r*.53,.01,x,y,r);
    (red?['#ffb4a1','#ef4d42','#bf1d2b','#610d1e','#ac4340']:['#fffce2','#fedf92','#cf913a','#855321','#e5b25b']).forEach((v,i)=>g.addColorStop([0,.24,.52,.9,1][i],v));
    disc(x,y,r,g);disc(x-r*.34,y-r*.48,r*.12,'#fff9e0ca');
    for(let i=0;i<26;i++){const a=rnd()*Math.PI*2,k=r*Math.sqrt(rnd());disc(x+Math.cos(a)*k,y+Math.sin(a)*k,.4,'#fff9e066');}
  }
  if(trim){
    c.scale(w/190,h/60);
    fir(194,6,123,3.06,2);fir(155,0,97,2.77,2);
    fir(188,10,71,2.51,1);fir(143,5,111,3.12,1);
    bauble(73,29,8,false);bauble(121,33,13,true);bauble(160,21,9,false);
    for(const [x,y] of [[37,12],[60,17],[99,35],[114,9],[151,40],[182,17],[139,24]])light(x,y,.95);
    return;
  }
  for(let i=0;i<(w*h/990);i++){
    const x=rnd()*w,y=rnd()*h;
    disc(x,y,.32+rnd()**3*1.25,'rgba(228,255,248,'+(.15+rnd()*.56)+')');
    if(i%11===0)halo(x,y,2+rnd()*3,'#ecfff982');
  }
  const big=w>1050;
  for(let side=0;side<2;side++){
    c.save();if(side){c.translate(w,0);c.scale(-1,1);}
    const width=big?Math.min((w-960)/2,270):32;
    for(let i=0;i<6;i++){
      const y=[0,.18,.38,.54,.79,.99][i]*h;
      const len=big?width*(.63+rnd()*.35):65;
      fir(big?-8:-41,y,len,(i%2?-.68:.72)+rnd()*.28,2);
      for(let j=0;j<4;j++)light(rnd()*width*.67,y+(rnd()-.5)*68,.44+rnd()*.56);
    }
    if(big){bauble(width*.39,123,17,true);bauble(width*.23,150,12,false);}
    c.restore();
  }
}


const festive=document.documentElement.dataset.design==='studio'&&new URLSearchParams(location.search).get('season')!=='off';
const flake='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4.5l3 3 3-3M9 19.5l3-3 3 3M4 10.4l4.1-1.1L7 5.2M17 18.8l-1.1-4.1 4.1-1.1M4 13.6l4.1 1.1L7 18.8M17 5.2l-1.1 4.1 4.1 1.1"/></svg>';
const hat='<svg viewBox="0 0 42 36" aria-hidden="true"><path d="M7 25C10 14 18 2 28 3c5 1 7 6 8 12l-7 1c-1-3-2-5-4-5-1 0-2 2-2 4l1 10Z" fill="#bd3f4b"/><path d="M12 23C14 17 19 8 26 6" fill="none" stroke="#d76b6d" stroke-width="2" opacity=".8" stroke-linecap="round"/><path d="M6 24c6-3 13-3 20-1l1 6c-8-2-15-1-21 2Z" fill="#eff5f5"/><path d="M7 28c6-2 12-2 18-1" fill="none" stroke="#c5d8df" stroke-width="1"/><circle cx="35" cy="17" r="5" fill="#f2f7f6"/></svg>';
function decorateHeader(){
 const header=document.querySelector('body>header');if(!header)return;
 if(!header.querySelector('.winter-garland')){
  const garland=document.createElement('span');garland.className='winter-garland';garland.setAttribute('aria-hidden','true');
  garland.innerHTML='<svg class="winter-wire" viewBox="0 0 1000 24" preserveAspectRatio="none" fill="none" aria-hidden="true"><path d="M0 0Q125 19 250 0T500 0T750 0T1000 0" stroke="#63786b" stroke-width="1.2"/></svg>'+[9,24,40,56,73,90].map((x,i)=>`<i class="winter-bulb winter-bulb-${i%3}" style="left:${x}%;--winter-delay:${i*-.7}s;--winter-drop:${[5,2,8,7,3,8][i]}px"></i>`).join('');
  header.append(garland);
 }
 const emblem=header.querySelector('.brand-emblem');
 if(emblem&&!emblem.querySelector('.winter-logo-hat')){const decoration=document.createElement('span');decoration.className='winter-logo-hat';decoration.setAttribute('aria-hidden','true');decoration.innerHTML=hat;emblem.append(decoration);}
}
function applyNewYear(root,route){
 if(!festive)return;
 document.body.dataset.season='newyear';
 const date=new Date(); if(date.getMonth()!==11 && !(date.getMonth()===0 && date.getDate()<15))return;
 decorateHeader();
 const theme=document.querySelector("meta[name=theme-color]");if(theme)theme.content="#041b1c";
 if(route==='home'){
  for(const key of ["s1"]){const card=root.querySelector(`.photo-tile[data-section="${key}"]`);if(card&&!card.querySelector('.winter-card-snow')){card.classList.add('winter-glazed');const snow=document.createElement('span');snow.className='winter-card-snow';snow.setAttribute('aria-hidden','true');snow.innerHTML=flake;card.append(snow);}}
 }
 winterScene(root,route);
}

const mainPhotos={s1:['tile-obuchenie.jpg','Обучение','50% 43%'],s2:['tile-voda.jpg','Тренировки<br>в бассейне','52% 42%'],s3:['tile-susha.jpg','Суша','52% 42%'],game:['tile-igra.jpg','Игра','53% 40%'],s4:['tile-efir.jpg','Прямой эфир','64% 38%'],s7:['tile-eshe.jpg','Сервис','50% 43%'],review:['tile-review.jpg','Разбор техники','54% 37%']};
const learningPhotos={s1_1:['tile-snulya.jpg','Обучение с нуля'],s1_2:['tile-tehnika.jpg','Совершенствование техники'],s1_3:['tile-elementy.jpg','Отработка элементов'],s1_4:['tile-oshibki.jpg','Типичные ошибки']};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function image(src,position='center'){return `<img class="photo-tile-image" src="${src}" alt="" decoding="async" style="object-position:${position}"><span class="photo-tile-shade" aria-hidden="true"></span>`;}
function applyPhotoMenu(root,route){
 if(document.documentElement.dataset.design!=='studio')return;
 if(route==='home'){
  const heading=root.querySelector('.club-cover h1');if(heading)heading.textContent='Главное';
  root.querySelectorAll('.compact-menu-tile').forEach(button=>{
   const key=button.dataset.section;const entry=mainPhotos[key];if(!entry)return;
   button.classList.add('photo-tile');
   button.innerHTML=image(entry[0],entry[2])+`<span class="photo-tile-copy"><b class="compact-menu-label">${entry[1]}</b>${key==='review'?'<span class="compact-review-note">1 видео в месяц<span class="review-dot"> · </span><br class="review-break">ответ за 24 часа</span>':''}</span>`;
   if(key==="review")button.insertAdjacentHTML("beforeend",strokeFrame());
  });
 }
 if(route==='s1')root.querySelectorAll('.studio-learning-card').forEach(button=>{
  const entry=learningPhotos[button.dataset.learningRoute];if(!entry)return;
  const count=button.querySelector('.studio-card-bottom')?.textContent||'';
  button.classList.add('photo-learning-tile');
  button.innerHTML=image(entry[0])+`<span class="photo-learning-copy"><b class="studio-title">${esc(entry[1])}</b><span class="photo-learning-meta">${esc(count)}</span></span>`;
 });
}
function strokeFrame(){
 return '<svg class="stroke-frame" aria-hidden="true" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid meet"><path d="M578 193 L652 117 L735 185" fill="none" stroke="#ffdf77" stroke-width="6" stroke-linecap="round"/><g stroke="#ffdf77" fill="#062c37" stroke-width="4"><circle cx="578" cy="193" r="8"/><circle cx="652" cy="117" r="9"/><circle cx="735" cy="185" r="8"/></g></svg>';
}
window.VipStudio=function(root,route){
  root.classList.add('studio-content');
  root.classList.toggle('compact-menu',route==='home');
  const keyOf=b=>b.getAttribute('onclick')?.match(/go\('([^']+)'\)/)?.[1]||'';
  if(route==='home'){
    root.querySelector('.club-cover').innerHTML='<h1 id="club-title">Главное</h1>';
    root.querySelectorAll('.hm-tile').forEach(button=>{
      const key=keyOf(button);
      button.dataset.section=key;
      button.classList.add('compact-menu-tile','studio-card');
      if(['s1','s2'].includes(key))button.classList.add('studio-card-feature');
      if(key==='review')button.classList.add('studio-card-wide','hm-tile-review');
    });
  }
  root.querySelectorAll('.card').forEach(button=>{
    const key=keyOf(button);
    if(route==='s1' && learningPhotos[key]){
      button.classList.add('studio-card','studio-learning-card');
      button.dataset.learningRoute=key;
      button.querySelector('.meta')?.classList.add('studio-card-bottom');
    }else{
      button.classList.add('studio-folder');
      button.dataset.folderRoute=key;
      if(button.querySelector('.tph'))button.classList.add('studio-folder-photo');
    }
  });
  applyPhotoMenu(root,route);
  applyNewYear(root,route);
};
})();
