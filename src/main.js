import { createClient } from '@supabase/supabase-js';
import questions from './data/questions.json';
import './style.css';

const $ = (s) => document.querySelector(s);
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const configured = Boolean(supabaseUrl && supabaseKey && !supabaseUrl.includes('YOUR-PROJECT'));
let supabase, user, profile, presenceChannel, presenceTimer, currentList=[], currentIndex=0, answeredThisRun=new Set(), currentChapter='all', replayQuestionIds=new Set();
const chapterTitles = [...new Map(questions.map(q=>[q.chapter,q.chapterTitle])).entries()];
const state = { leaderboard:[], online:[] };

function escapeHtml(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(msg, bad=false){const el=$('#toast');el.textContent=msg;el.className='toast show'+(bad?' bad':'');setTimeout(()=>el.className='toast',3200);}
function points(n){return (Number(n||0)/1299*10).toFixed(2)}
function renderLogin(){
 $('#app').innerHTML=`<div class="login-wrap"><div class="meme-banner"><img src="/anh-dieu.webp" alt="Em xin quỳ xuống lạy anh Diệu một lạy"></div><div class="brand-mark">⚡ CNXHKH · ĐƯỜNG ĐUA 10 ĐIỂM</div><div class="hero"><div class="eyebrow">HỌC CÙNG NHAU · VƯỢT LÊN DẪN ĐẦU</div><h1>Chinh phục<br><span>10 điểm</span></h1><p>1.299 câu trắc nghiệm · 7 chương · Bảng xếp hạng trực tuyến</p><div class="hero-stats"><div><b>1.299</b><small>CÂU HỎI</small></div><div><b>07</b><small>CHƯƠNG</small></div><div><b>10.0</b><small>ĐIỂM MỤC TIÊU</small></div></div></div><form id="join-form" class="join-card"><label for="nickname">Tên hiển thị của m</label><input id="nickname" maxlength="20" minlength="2" placeholder="Ví dụ: Diệu PTIT" autocomplete="nickname" required/><button class="primary full" type="submit">Vào đường đua <span>→</span></button><div class="hint">Không cần email hay mật khẩu. Mỗi biệt danh chỉ được một người sử dụng.</div></form><div class="login-foot">Đua vui, học thật · Tôn trọng nhau · Cùng tiến bộ</div></div>`;
 $('#join-form').addEventListener('submit',join);
}
async function ensureSession(){let {data:{session},error}=await supabase.auth.getSession();if(error)throw error;if(!session){const r=await supabase.auth.signInAnonymously();if(r.error)throw r.error;return r.data.user;}return session.user;}
async function join(e){e.preventDefault();const name=$('#nickname').value.trim();if(name.length<2)return toast('Biệt danh cần ít nhất 2 ký tự.',true);const btn=$('button[type=submit]');btn.disabled=true;btn.textContent='Đang kết nối…';try{user=await ensureSession();const {data,error}=await supabase.rpc('register_nickname',{p_nickname:name});if(error)throw error;profile=data;localStorage.setItem('cnx_name',name);renderApp();await refreshLeaderboard();startPresence();}catch(err){toast(err.message||'Không thể tham gia lúc này.',true);btn.disabled=false;btn.innerHTML='Vào đường đua <span>→</span>';}}
function renderApp(){
 $('#app').innerHTML=`<div class="meme-banner app-meme-banner"><img src="/anh-dieu.webp" alt="Em xin quỳ xuống lạy anh Diệu một lạy"></div><header class="topbar"><div><div class="brand-mark">⚡ CNXHKH <span>· ĐƯỜNG ĐUA 10 ĐIỂM</span></div><div class="welcome">Chào mừng, <b id="my-name">${escapeHtml(profile.nickname)}</b></div></div><button id="leave" class="ghost">Đổi biệt danh</button></header><main class="layout"><section class="main-col"><div class="score-grid"><div class="stat-card"><small>CÂU ĐÃ LÀM</small><strong id="answered">${profile.total_answered}</strong><em>trên 1.300</em></div><div class="stat-card"><small>CÂU ĐÚNG</small><strong id="correct">${profile.correct_count}</strong><em>đáp án chính xác</em></div><div class="stat-card highlight"><small>ĐIỂM QUY ĐỔI</small><strong id="score">${points(profile.correct_count)}<i>/10</i></strong><em>mục tiêu 10 điểm</em></div></div><div class="progress-card"><div class="progress-head"><b>Hành trình chinh phục 1.300 câu</b><strong id="percent">${(profile.total_answered/1299*100).toFixed(1)}%</strong></div><div class="progress-track"><div id="progress-fill" style="width:${Math.min(100,profile.total_answered/1299*100)}%"></div></div><div class="progress-foot"><span id="remaining">Còn ${Math.max(0,1299-profile.total_answered)} câu</span><span>Tiến độ tính theo số câu đã trả lời</span></div></div><section class="quiz-card" id="quiz-area"><div class="quiz-head"><div><div class="eyebrow">KHU VỰC LUYỆN TẬP</div><h2>Chọn thử thách</h2></div><span class="live-dot">● ONLINE</span></div><div class="controls"><label>Chương<select id="chapter"><option value="all">Tất cả 7 chương</option>${chapterTitles.map(([n,t])=>`<option value="${n}">Chương ${n} · ${escapeHtml(t.split('(')[0])}</option>`).join('')}</select></label><label>Số câu mỗi lượt<select id="limit"><option value="10">10 câu</option><option value="20" selected>20 câu</option><option value="50">50 câu</option><option value="100">100 câu</option><option value="all">Tất cả câu còn lại</option></select></label><label>Thứ tự<select id="order"><option value="sequential">Theo thứ tự</option><option value="random">Ngẫu nhiên</option></select></label><label>Vị trí bắt đầu<input id="start-number" type="number" min="1" value="1" /></label></div><div class="quiz-start-actions"><button id="start" class="primary">Bắt đầu từ câu đã chọn</button><button id="continue" class="primary secondary">Tiếp tục câu chưa làm ↗</button><button id="wrong-only" class="primary wrong-retry">↻ Làm lại câu sai</button></div><div id="question-stage" class="question-stage hidden"></div></section><section class="leader-card"><div class="section-title"><div><div class="eyebrow">CẠNH TRANH LÀNH MẠNH</div><h2>Bảng xếp hạng</h2></div><button id="refresh" class="ghost">↻ Làm mới</button></div><div class="race-board"><div class="race-board-head"><span>🏁 ĐƯỜNG ĐUA TOP 5</span><small>Mỗi câu hoàn thành, xe tiến thêm một đoạn</small></div><div id="race-track" class="race-track"><div class="empty">Đang xếp hàng xuất phát…</div></div></div><div id="leaderboard" class="leader-list"><div class="empty">Đang tải bảng xếp hạng…</div></div></section></section><aside class="side-col"><div class="online-card"><div class="section-title"><div><div class="eyebrow">TRỰC TUYẾN</div><h2>Đang học cùng m</h2></div><span class="online-count" id="online-count">0</span></div><div id="online-list" class="online-list"><div class="empty">Đang kết nối…</div></div><p class="hint">Danh sách cập nhật khi người chơi mở trang và kết nối phòng học.</p></div><div class="tips-card"><div class="tip-icon">🏁</div><h3>Mẹo leo hạng</h3><p>Hãy làm đều mỗi ngày. Điểm trên bảng xếp hạng được tính theo số câu đúng trong tổng ngân hàng 1.300 câu.</p><div class="tip-rule">1 câu đúng ≈ 0,0077 điểm</div></div><div class="rules-card"><b>Luật chơi</b><ul><li>Mỗi câu chỉ tính điểm một lần.</li><li>Trả lời đúng mới tăng điểm.</li><li>Biệt danh phải là duy nhất.</li><li>Điểm được lưu trên máy chủ.</li></ul></div></aside></main><footer>CNXHKH · Học tốt, thi tốt · Dữ liệu câu hỏi từ bộ 1.300 câu ôn tập</footer>`;
 $('#leave').onclick=leave;$('#start').onclick=()=>startQuiz('chosen');$('#continue').onclick=()=>startQuiz('resume');$('#wrong-only').onclick=()=>startQuiz('wrong');$('#refresh').onclick=refreshLeaderboard;
}
async function leave(){await supabase.auth.signOut();localStorage.removeItem('cnx_name');if(presenceChannel)await supabase.removeChannel(presenceChannel);renderLogin();}
async function refreshLeaderboard(){
 const pageSize=1000;let all=[],from=0;
 while(true){
  const {data,error}=await supabase.from('profiles').select('id,nickname,total_answered,correct_count').order('correct_count',{ascending:false}).order('total_answered',{ascending:false}).range(from,from+pageSize-1);
  if(error){console.error(error);return;}
  all=all.concat(data||[]);
  if(!data||data.length<pageSize)break;
  from+=pageSize;
 }
 state.leaderboard=all;renderLeaderboard();
}
function renderLeaderboard(){
 const el=$('#leaderboard'),track=$('#race-track');if(!el)return;
 if(!state.leaderboard.length){el.innerHTML='<div class="empty">Chưa có thành tích. Hãy là người đầu tiên nhé!</div>';if(track)track.innerHTML='<div class="empty">Đang chờ tay đua đầu tiên xuất phát…</div>';return;}
 const top=state.leaderboard.slice(0,5);
 const onlineIds=new Set((state.online||[]).map(p=>p.id));
 if(track){
  track.innerHTML=top.map((p,i)=>{
   const active=onlineIds.has(p.id);
   const pct=Math.min(94,Math.max(2,Number(p.total_answered||0)/1299*94));
   const lane=['lane-sun','lane-sky','lane-rose','lane-leaf','lane-violet'][i];
   const duck=['🦆','🐤','🦆','🐥','🦆'][i];
   const status=active?'ĐANG ĐUA':'ĐANG NGHỈ';
   return `<div class="duck-lane ${lane} ${active?'racer-online':'racer-resting'}">
    <div class="duck-lane-info"><div class="duck-player"><span class="duck-rank">${['🥇','🥈','🥉','4️⃣','5️⃣'][i]}</span><b>${escapeHtml(p.nickname)}${p.id===user.id?' · BẠN':''}</b></div><div class="duck-status"><i></i>${status} · ${p.total_answered}/1.299</div></div>
    <div class="duck-river"><div class="river-ripple"></div><div class="river-progress" style="width:${pct}%"></div><span class="duck-racer" style="left:${pct}%">${duck}<small>${escapeHtml((p.nickname||'?').slice(0,1).toUpperCase())}</small></span><span class="duck-finish">🏁</span></div>
   </div>`;
  }).join('')+'<div class="race-legend"><span>🦆 Đang online: tiếp tục bơi</span><span>💤 Offline: nghỉ tại chỗ</span></div>';
 }
 el.innerHTML=state.leaderboard.map((p,i)=>`<div class="leader-row ${p.id===user.id?'mine':''}"><div class="rank ${i<3?'top-rank':''}">${i===0?'🥇':i===1?'🥈':i===2?'🥉':String(i+1).padStart(2,'0')}</div><div class="leader-name"><b>${escapeHtml(p.nickname)} ${p.id===user.id?'<small>BẠN</small>':''}</b><span>${p.correct_count} đúng · ${p.total_answered} đã làm · ${onlineIds.has(p.id)?'Đang đua':'Đang nghỉ'}</span></div><div class="leader-score"><b>${points(p.correct_count)}</b><small>/10</small></div></div>`).join('');
}
function startPresence(){
 presenceChannel=supabase.channel('cnxkhh-study-room',{config:{presence:{key:user.id}}});
 presenceChannel.on('presence',{event:'sync'},()=>{renderPresence();renderLeaderboard();}).subscribe(async status=>{if(status==='SUBSCRIBED'){await presenceChannel.track({user_id:user.id,nickname:profile.nickname,online_at:new Date().toISOString()});renderPresence();}});
 const pulse=async()=>{if(document.visibilityState==='visible'){await supabase.rpc('touch_presence');if(presenceChannel)await presenceChannel.track({user_id:user.id,nickname:profile.nickname,online_at:new Date().toISOString()});renderLeaderboard();}};
 presenceTimer=setInterval(pulse,45000);document.addEventListener('visibilitychange',pulse);
 supabase.channel('leaderboard-changes').on('postgres_changes',{event:'*',schema:'public',table:'profiles'},refreshLeaderboard).subscribe();
}
function renderPresence(){const el=$('#online-list');if(!el||!presenceChannel)return;const raw=presenceChannel.presenceState();const unique=new Map();Object.values(raw).flat().forEach(p=>{if(p.user_id)unique.set(p.user_id,p.nickname)});state.online=[...unique.entries()].map(([id,nickname])=>({id,nickname}));$('#online-count').textContent=state.online.length;renderLeaderboard();el.innerHTML=state.online.length?state.online.map(p=>`<div class="online-person"><span class="avatar">${escapeHtml((p.nickname||'?').slice(0,1).toUpperCase())}</span><b>${escapeHtml(p.nickname)}</b>${p.id===user.id?'<small>m</small>':''}<i></i></div>`).join(''):'<div class="empty">Chưa có ai online khác.</div>';}
async function startQuiz(mode='chosen'){const ch=$('#chapter').value,lim=$('#limit').value,order=$('#order').value,startAt=Math.max(1,Number($('#start-number').value)||1);currentChapter=ch;const buttons=[$('#start'),$('#continue'),$('#wrong-only')];buttons.forEach(b=>b.disabled=true);try{let arr=ch==='all'?[...questions]:questions.filter(q=>q.chapter===Number(ch));const {data,error}=await supabase.rpc('get_my_answered_questions',{p_chapter:ch==='all'?null:Number(ch)});if(error)throw error;const done=new Set(Array.isArray(data)?data:[]);if(mode==='wrong'){const {data:wrongData,error:wrongError}=await supabase.rpc('get_my_wrong_questions',{p_chapter:ch==='all'?null:Number(ch)});if(wrongError)throw wrongError;const wrong=new Set(Array.isArray(wrongData)?wrongData:[]);arr=arr.filter(q=>wrong.has(q.id));replayQuestionIds=new Set(arr.map(q=>q.id));}else if(mode==='resume'){arr=arr.filter(q=>!done.has(q.id));replayQuestionIds=new Set();}else{arr=arr.filter(q=>q.number>=startAt);replayQuestionIds=new Set(arr.filter(q=>done.has(q.id)).map(q=>q.id));}if(order==='random'&&mode!=='resume')arr.sort(()=>Math.random()-.5);if(lim!=='all')arr=arr.slice(0,Number(lim));if(!arr.length){toast(mode==='resume'?'Chương này đã làm hết câu hỏi chưa trả lời. M có thể bắt đầu lại từ câu 1.':mode==='wrong'?'Không có câu sai trong phạm vi đã chọn. Tuyệt vời!':'Không còn câu hỏi từ vị trí này.',true);return;}currentList=arr;currentIndex=0;answeredThisRun=new Set();$('#question-stage').classList.remove('hidden');$('.quiz-start-actions').classList.add('hidden');renderQuestion();}catch(err){toast('Không tải được tiến độ: '+(err.message||'Lỗi kết nối'),true);}finally{buttons.forEach(b=>b.disabled=false);}}
function renderQuestion(){const q=currentList[currentIndex],stage=$('#question-stage');if(!q){stage.innerHTML='<div class="complete"><div class="complete-icon">🏆</div><h2>Hoàn thành lượt luyện tập!</h2><p>Tiến độ đã được lưu. M có thể tiếp tục ở câu chưa làm hoặc quay lại câu đầu.</p><button id="again" class="primary">Quay lại chọn câu</button></div>';$('#again').onclick=()=>{stage.classList.add('hidden');$('.quiz-start-actions').classList.remove('hidden');};return;}
 stage.innerHTML=`<div class="q-meta"><span>CHƯƠNG ${q.chapter} · CÂU GỐC ${q.number}</span><b>${currentIndex+1}/${currentList.length}</b></div><div class="mini-track"><div style="width:${currentIndex/currentList.length*100}%"></div></div><h3 class="question-text">${escapeHtml(q.question)}</h3><div class="options">${Object.entries(q.options).map(([k,v])=>`<button class="option" data-option="${k}"><span>${k}</span>${escapeHtml(v)}</button>`).join('')}</div><div id="answer-feedback"></div><div class="question-actions"><button id="quit" class="ghost">Kết thúc lượt</button><button id="next" class="primary" disabled>${currentIndex===currentList.length-1?'Hoàn thành':'Câu tiếp theo →'}</button></div>`;
 stage.querySelectorAll('.option').forEach(b=>b.onclick=()=>answer(q,b.dataset.option));$('#next').onclick=()=>{currentIndex++;renderQuestion();};$('#quit').onclick=()=>{stage.classList.add('hidden');$('.quiz-start-actions').classList.remove('hidden');};
}
async function answer(q,choice){const buttons=[...document.querySelectorAll('.option')];buttons.forEach(b=>b.disabled=true);const feedback=$('#answer-feedback');feedback.innerHTML='<div class="feedback pending">Đang chấm bài…</div>';try{const replay=replayQuestionIds.has(q.id);const {data,error}=await supabase.rpc(replay?'check_answer':'submit_answer',{p_question_id:q.id,p_selected_option:choice});if(error)throw error;const result=data;const right=result.correct_options||[];const selected=choice;const correct=result.is_correct;celebrateAnswer(correct);answeredThisRun.add(q.id);buttons.forEach(b=>{const k=b.dataset.option;if(right.includes(k))b.classList.add('correct');if(k===selected&&!correct)b.classList.add('incorrect');});const explanation=(q.explain||[]).map((x,i)=>`<div class="theory ${i>0?'learning-note':''}"><small>${escapeHtml(x.source||'Tài liệu ôn tập')}${x.page?` · trang ${x.page}`:''}</small><p>${escapeHtml(x.text)}</p></div>`).join('');feedback.innerHTML=`<div class="feedback ${correct?'good':'bad'}"><b>${replay?'🔁 Luyện lại — kết quả lượt này không thay đổi điểm cũ. ':''}${correct?'✓ Chính xác!':'✕ Chưa chính xác.'}</b><p>Đáp án đúng: <strong>${right.join(', ')}</strong></p>${explanation||'<p>Chưa có đoạn lý thuyết ghép trực tiếp cho câu này trong tài liệu.</p>'}<p class="analysis-note">Hãy đối chiếu khái niệm và các ý trong phần lý thuyết trên với cách diễn đạt của câu hỏi.</p></div>`;$('#next').disabled=false;if(!replay){profile.total_answered=result.total_answered;profile.correct_count=result.correct_count;updateStats();refreshLeaderboard();}}catch(err){buttons.forEach(b=>b.disabled=false);feedback.innerHTML=`<div class="feedback bad">Không gửi được đáp án: ${escapeHtml(err.message)}. Kiểm tra kết nối rồi thử lại.</div>`;}}
function celebrateAnswer(correct){
 const old=document.querySelector('.answer-celebration');if(old)old.remove();
 const layer=document.createElement('div');layer.className='answer-celebration '+(correct?'celebrate-win':'celebrate-lose');
 if(correct){
  const scene=document.createElement('div');scene.className='firework-scene';
  const runner=document.createElement('div');runner.className='firework-runner';
  runner.innerHTML='<svg class="runner-art" viewBox="0 0 220 300" role="img" aria-label="Người chạy mang đuốc châm pháo"><defs><linearGradient id="shirt" x2="0" y2="1"><stop stop-color="#42a5ff"/><stop offset="1" stop-color="#1744a5"/></linearGradient><linearGradient id="pants" x2="0" y2="1"><stop stop-color="#263b70"/><stop offset="1" stop-color="#101b38"/></linearGradient></defs><ellipse cx="112" cy="288" rx="72" ry="9" fill="#000" opacity=".28"/><g class="runner-back-leg"><path d="M105 183 Q88 216 60 235 L30 259 Q18 270 30 279 L77 271 Q91 266 103 251 L139 219Z" fill="url(#pants)" stroke="#0b1735" stroke-width="5"/><path d="M29 258 Q11 261 9 277 Q8 286 24 287 L66 282 Q78 279 77 269 L48 257Z" fill="#f3f5fa" stroke="#14213d" stroke-width="5"/></g><path d="M91 110 Q121 98 146 119 L163 190 Q133 207 91 192 L75 137Z" fill="url(#shirt)" stroke="#102b68" stroke-width="6"/><path d="M94 187 Q124 180 158 193 L147 239 Q126 253 103 239 L80 215Z" fill="url(#pants)" stroke="#0b1735" stroke-width="5"/><g class="runner-front-leg"><path d="M108 226 Q133 240 150 251 L179 260 Q193 268 183 280 L143 283 Q128 282 116 270 L87 251Z" fill="url(#pants)" stroke="#0b1735" stroke-width="5"/><path d="M174 258 Q195 252 207 265 Q214 277 199 284 L161 289 Q146 289 145 278 L155 264Z" fill="#fff" stroke="#14213d" stroke-width="5"/></g><path d="M91 120 Q72 132 61 156 L48 174 Q41 185 52 191 Q64 196 72 181 L103 151Z" fill="#e8a77f" stroke="#8c4d37" stroke-width="5"/><g class="runner-arm"><path d="M137 126 Q153 104 168 82 L178 57 Q181 43 192 47 Q203 51 198 66 L190 103 Q183 127 160 150Z" fill="#e8a77f" stroke="#8c4d37" stroke-width="5"/><path d="M185 57 L181 30 L188 9 L195 29 L203 10 L205 36 L212 23 L211 48 L199 62Z" fill="#ff9e22" stroke="#ffe9a2" stroke-width="3"/></g><path d="M91 117 Q76 100 83 83 Q91 66 115 67 Q139 69 143 91 Q146 111 126 123Z" fill="#e8a77f" stroke="#8c4d37" stroke-width="5"/><path d="M80 91 Q77 59 108 51 Q140 45 150 72 L141 83 Q120 68 96 87 L88 105Z" fill="#202a42"/><circle cx="124" cy="91" r="4" fill="#1a2438"/><path d="M128 104 Q138 108 144 101" fill="none" stroke="#8c4d37" stroke-width="3" stroke-linecap="round"/></svg>';
  scene.appendChild(runner);
  const torch=document.createElement('div');torch.className='firework-torch';torch.textContent='🔥';scene.appendChild(torch);
  const fuse=document.createElement('div');fuse.className='firework-fuse';scene.appendChild(fuse);
  const fuseSpark=document.createElement('div');fuseSpark.className='firework-fuse-spark';scene.appendChild(fuseSpark);
  const rocket=document.createElement('div');rocket.className='firework-rocket';rocket.innerHTML='<span></span>';scene.appendChild(rocket);
  const burst=document.createElement('div');burst.className='egg-burst';
  const reach=Math.min(window.innerWidth,window.innerHeight)*.43;
  // Irregular chrysanthemum-style burst: varied angles, lengths and fine trails.
  let angle=0;
  for(let n=0;n<78;n++){
   angle+=(Math.PI*2/78)*(0.72+Math.random()*.56);
   const ray=document.createElement('i');ray.className='egg-ray';
   ray.style.setProperty('--angle',(angle*180/Math.PI)+'deg');
   ray.style.setProperty('--reach',(reach*(.48+Math.random()*.52))+'px');
   ray.style.setProperty('--ray-delay',(2.68+Math.random()*.24)+'s');
   ray.style.setProperty('--ray-width',(1.1+Math.random()*2.1)+'px');
   ray.style.setProperty('--ray-alpha',(.58+Math.random()*.38));
   burst.appendChild(ray);
  }
  for(let n=0;n<38;n++){
   const star=document.createElement('b');star.className='egg-star';
   const a=Math.random()*Math.PI*2,radius=reach*(.28+Math.random()*.7);
   star.style.setProperty('--sx',Math.cos(a)*radius+'px');star.style.setProperty('--sy',Math.sin(a)*radius+'px');
   star.style.setProperty('--star-delay',(2.82+Math.random()*.65)+'s');burst.appendChild(star);
  }
  const heart=document.createElement('div');heart.className='egg-core';burst.appendChild(heart);scene.appendChild(burst);
  const msg=document.createElement('div');msg.className='celebration-message';msg.textContent='🎉 CHÍNH XÁC! QUÁ ĐỈNH! 🎆';scene.appendChild(msg);
  layer.appendChild(scene);
 }else{
  const msg=document.createElement('div');msg.className='wrong-message';msg.textContent='NGU VL 😭';layer.appendChild(msg);
 }
 document.body.appendChild(layer);setTimeout(()=>layer.remove(),correct?7200:1300);
}
function updateStats(){if(!profile)return;$('#answered').textContent=profile.total_answered;$('#correct').textContent=profile.correct_count;$('#score').innerHTML=`${points(profile.correct_count)}<i>/10</i>`;$('#percent').textContent=(profile.total_answered/1299*100).toFixed(1)+'%';$('#progress-fill').style.width=Math.min(100,profile.total_answered/1299*100)+'%';$('#remaining').textContent=`Còn ${Math.max(0,1299-profile.total_answered)} câu`;}
async function boot(){if(!configured){renderLogin();$('#app').insertAdjacentHTML('beforeend',`<div class="setup-banner"><b>Chưa kết nối cơ sở dữ liệu.</b> Làm theo file README để cấu hình Supabase rồi chạy lại trang.</div>`);return;}supabase=createClient(supabaseUrl,supabaseKey);try{const {data:{session}}=await supabase.auth.getSession();if(session?.user){user=session.user;const {data,error}=await supabase.from('profiles').select('*').eq('id',user.id).maybeSingle();if(!error&&data){profile=data;renderApp();refreshLeaderboard();startPresence();return;}}}catch(e){console.warn(e)}renderLogin();}
boot();
