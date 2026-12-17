import {duration,shareText} from './core.js';
const app=document.querySelector('#app'), key='nothing-session', heartbeatKey='nothing-session-heartbeat';
let lastShownResult=null;
let session=null,timer=null,wake=null,ending=false,starting=false,latest=null,conservativeEnd=false;
let heartbeatInterval=5000,heartbeatRetryCount=0,heartbeatBusy=false;
let finishRetryCount=0, waitingForRetry=false;
const homeURL=()=>location.origin+'/';
const EXTENSION_BRIDGE='nothing-game-background-heartbeat-v1';
function notifyBackground(type,id,interval){
 try{window.postMessage({source:EXTENSION_BRIDGE,type,id,interval},location.origin)}catch{}
}
const api=async(action,body)=>{
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),15000);
 try{
  const r=await fetch('/api/'+action,{signal:controller.signal,...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),keepalive:action==='finish'})});
  let data;try{data=await r.json()}catch{throw Error('現在、通信できません。時間をおいてお試しください。')}
  if(!r.ok)throw Object.assign(Error(data.error||'通信できません。'),{status:r.status});return data;
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('通信を確認できませんでした。');throw e}
 finally{clearTimeout(timeout)}
};
function button(id,fn){const el=document.getElementById(id);if(el)el.onclick=fn}
function message(s){const el=document.querySelector('.message');if(el)el.textContent=s}
function saveSession(id,interval){
 try{localStorage.setItem(key,id);localStorage.setItem(heartbeatKey,String(interval))}catch{}
 try{sessionStorage.setItem(key,id)}catch{}
}
function loadSession(){
 try{
  let id=localStorage.getItem(key);
  if(id)return id;
  try{id=sessionStorage.getItem(key);if(id){localStorage.setItem(key,id);return id}}catch{}
 }catch{
  try{return sessionStorage.getItem(key)}catch{}
 }
 return null;
}
function loadHeartbeatInterval(){
 try{const n=Number(localStorage.getItem(heartbeatKey));if(Number.isFinite(n)&&n>=1000)return n}catch{}
 return 5000;
}
function clearSavedSession(){
 try{localStorage.removeItem(key);localStorage.removeItem(heartbeatKey)}catch{}
 try{sessionStorage.removeItem(key)}catch{}
}
function home(){
 latest=null;
 app.innerHTML='<section class="home"><h1>何も起きないゲーム</h1><p>本当に、何も起きません。</p><p>画面を閉じても、戻ってきたら続きから再接続します。</p><div class="stack"><button id="start">はじめる</button><button id="ranking">ランキングを見る</button></div><p class="message" role="status"></p></section><footer class="foot"><a href="/terms.html">利用規約・プライバシーポリシー</a></footer>';
 button('start',start);button('ranking',ranking);
}
function showPlay(countText='人数を確認しています...'){
 app.innerHTML='<section class="play"><p id="count"></p><p>何も起きません。</p><p class="message" role="status"></p><button id="end">もうやめる</button></section>';
 const count=document.getElementById('count');if(count)count.textContent=countText;
 button('end',()=>finish(false));
}
function scheduleHeartbeat(id,delay){
 clearTimeout(timer);
 timer=setTimeout(()=>heartbeat(id),Math.max(1000,delay));
}
async function requestWakeLock(){
 if(!navigator.wakeLock||document.hidden||!session||ending||wake)return;
 try{
  const lock=await navigator.wakeLock.request('screen');
  if(session&&!ending&&!document.hidden){wake=lock;lock.addEventListener?.('release',()=>{if(wake===lock)wake=null})}
  else await lock.release();
 }catch{}
}
async function heartbeat(id=session){
 if(!id||session!==id||ending||heartbeatBusy)return;
 clearTimeout(timer);timer=null;heartbeatBusy=true;
 try{
  const d=await api('heartbeat',{id});
  if(session!==id||ending)return;
  const count=document.getElementById('count');
  if(count&&Number.isFinite(d.count))count.textContent='現在、'+d.count+'人が何もしていません。';
  heartbeatRetryCount=0;message('');
  scheduleHeartbeat(id,heartbeatInterval);
 }catch(e){
  if(session!==id||ending)return;
  const delay=Math.min(60000,3000*2**Math.min(heartbeatRetryCount++,4));
  message('接続できません。プレイは終了せず、再接続を試みています。');
  scheduleHeartbeat(id,delay);
 }finally{heartbeatBusy=false}
}
async function start(){
 if(starting||session)return;
 starting=true;conservativeEnd=false;finishRetryCount=0;waitingForRetry=false;heartbeatRetryCount=0;
 const startButton=document.getElementById('start');if(startButton)startButton.disabled=true;
 try{
  const data=await api('start',lastShownResult?{previousResultId:lastShownResult}:{});
  lastShownResult=null;session=data.id;
  heartbeatInterval=Number.isFinite(data.heartbeat)&&data.heartbeat>=1000?data.heartbeat:5000;
  saveSession(session,heartbeatInterval);
  notifyBackground('start',session,heartbeatInterval);
  showPlay('現在、'+data.count+'人が何もしていません。');
  scheduleHeartbeat(session,heartbeatInterval);
  requestWakeLock();
 }catch(e){home();message(e.message)}finally{starting=false}
}
async function finish(conservative=false){
 if(!session||ending)return;
 ending=true;conservativeEnd=conservativeEnd||conservative;const id=session;
 notifyBackground('stop',id);
 clearTimeout(timer);timer=null;wake?.release().catch(()=>{});wake=null;
 try{
  latest=await api('finish',{id,conservative:conservativeEnd});
  clearSavedSession();session=null;result(latest);if(!document.hidden)lastShownResult=id;
 }catch(e){
  waitingForRetry=true;
  app.innerHTML='<section class="home"><h1>記録の確認</h1><p class="message" role="status"></p><button id="retry">再確認</button></section>';
  const retry=document.getElementById('retry');
  const transient=e.status===undefined||e.status===429||e.status>=500;
  const base=Math.min(4000,800*2**Math.min(finishRetryCount++,3));
  const delay=transient?base+Math.floor(Math.random()*1200):0;
  if(delay){
   retry.disabled=true;message('少し待つと、同じプレイの記録を再確認できます。');
   setTimeout(()=>{if(session===id&&document.getElementById('retry')===retry){retry.disabled=false;message(e.message)}},delay);
  }else message(e.message);
  button('retry',()=>{if(retry.disabled||!waitingForRetry||session!==id)return;waitingForRetry=false;retry.disabled=true;return finish(true)});
 }finally{ending=false}
}
function result(d){
 app.innerHTML='<h1>結果</h1><div>今回の待機時間</div><div class="time"></div><p class="comment"></p><dl></dl><div class="stack"><button id="share">Xで結果を共有する</button><button id="native">結果画像を共有する</button><button id="start">もう一度遊ぶ</button><button id="ranking">ランキングを見る</button><button id="home">トップページへ戻る</button></div><p class="message" role="status"></p>';
 app.querySelector('.time').textContent=duration(d.ms);app.querySelector('.comment').textContent=d.comment;
 for(const [label,value] of [['今回の世界順位相当',d.rank+'位相当'],['自己ベスト',duration(d.best)],['世界順位（自己ベスト）',d.world+'位'],['本日順位（本日ベスト）',d.today===null?'—':d.today+'位'],['世界上位割合（自己ベスト）',d.percent.toFixed(2)+'%'],['累計参加者数',d.total+'人']]){
  const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;row.append(dt,dd);app.querySelector('dl').append(row);
 }
 button('share',()=>window.open('https://x.com/intent/tweet?text='+encodeURIComponent(shareText(d.ms,d.rank,homeURL())),'_blank','noopener,noreferrer'));
 const native=document.getElementById('native');
 native.disabled=true;
 image(d).then(file=>{
  native.disabled=false;
  native.onclick=async()=>{try{if(!navigator.canShare?.({files:[file]}))return message('この端末では画像共有が利用できません。スクリーンショットを撮るか、Xで結果を共有してください。');await navigator.share({files:[file],text:shareText(d.ms,d.rank,homeURL())})}catch(e){if(e.name!=='AbortError')message('画像共有ができませんでした。スクリーンショットを撮るか、Xで結果を共有してください。')}};
 }).catch(()=>message('結果画像を生成できませんでした。'));
 button('start',start);button('ranking',ranking);button('home',home);
}
async function image(d){
 const c=document.createElement('canvas');c.width=1200;c.height=630;const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,630);ctx.fillStyle='#111';ctx.textAlign='center';
 for(const [t,y,size] of [['何も起きないゲーム',95,44],[duration(d.ms),225,80],['今回の世界順位：'+d.rank+'位相当',330,42],[d.comment,440,36],[homeURL(),570,26]]){ctx.font=size+'px sans-serif';ctx.fillText(t,600,y,1100)}
 const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));if(!blob)throw Error();return new File([blob],'nothing-game.png',{type:'image/png'});
}
async function ranking(){
 app.innerHTML='<h1>ランキング</h1><div class="tabs"><button id="world" aria-pressed="true">世界</button><button id="today" aria-pressed="false">本日</button></div><p class="message" role="status">読み込み中</p><table><thead><tr><th>順位</th><th>待機時間</th></tr></thead><tbody></tbody></table><button id="back">戻る</button>';
 button('back',()=>latest?result(latest):home());
 try{const d=await api('ranking');if(!document.getElementById('world'))return;
  function draw(k){document.getElementById('world').setAttribute('aria-pressed',k==='world');document.getElementById('today').setAttribute('aria-pressed',k==='today');app.querySelector('tbody').replaceChildren(...d[k].map(r=>{const tr=document.createElement('tr');for(const v of [r.rank+'位',duration(r.ms)]){const td=document.createElement('td');td.textContent=v;tr.append(td)}return tr}));message(d[k].length?'':'まだ記録はありません。')}
  button('world',()=>draw('world'));button('today',()=>draw('today'));draw('world');
 }catch(e){message(e.message)}
}
document.addEventListener('visibilitychange',()=>{
 if(!session)return;
 if(document.hidden){wake?.release().catch(()=>{});wake=null;return;}
 requestWakeLock();heartbeat(session);
});
window.addEventListener('offline',()=>{if(session)message('オフラインです。接続が戻ると自動で再接続します。')});
window.addEventListener('online',()=>{if(session)heartbeat(session)});
home();
session=loadSession();
if(session){
 heartbeatInterval=loadHeartbeatInterval();
 notifyBackground('start',session,heartbeatInterval);
 showPlay('保存されたプレイを再開しています...');
 heartbeat(session);
}
