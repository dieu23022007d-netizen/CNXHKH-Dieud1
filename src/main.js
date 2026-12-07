import { createClient } from '@supabase/supabase-js';
import { Chess } from 'chess.js';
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
function isBlockedNickname(name=''){return String(name).toLocaleLowerCase('vi').includes('trang')}
function offlineAgo(lastSeen){
 if(!lastSeen)return 'không rõ lần cuối';
 const ms=Math.max(0,Date.now()-new Date(lastSeen).getTime());
 const mins=Math.floor(ms/60000);
 if(mins<1)return 'vừa offline';
 if(mins<60)return `${mins} phút trước`;
 const hours=Math.floor(mins/60);
 if(hours<24)return `${hours} giờ trước`;
 const days=Math.floor(hours/24);
 if(days<30)return `${days} ngày trước`;
 const months=Math.floor(days/30);
 if(months<12)return `${months} tháng trước`;
 return `${Math.floor(days/365)} năm trước`;
}
function renderLogin(){
 $('#app').innerHTML=`<div class="login-wrap"><div class="meme-banner"><img src="/anh-dieu.webp" alt="Em xin quỳ xuống lạy anh Diệu một lạy"></div><div class="brand-mark">⚡ CNXHKH · ĐƯỜNG ĐUA 10 ĐIỂM</div><div class="hero"><div class="eyebrow">HỌC CÙNG NHAU · VƯỢT LÊN DẪN ĐẦU</div><h1>Chinh phục<br><span>10 điểm</span></h1><p>1.299 câu trắc nghiệm · 7 chương · Bảng xếp hạng trực tuyến</p><div class="hero-stats"><div><b>1.299</b><small>CÂU HỎI</small></div><div><b>07</b><small>CHƯƠNG</small></div><div><b>10.0</b><small>ĐIỂM MỤC TIÊU</small></div></div></div><form id="join-form" class="join-card"><label for="nickname">Tên hiển thị của m</label><input id="nickname" maxlength="20" minlength="2" placeholder="Ví dụ: Diệu PTIT" autocomplete="nickname" required/><button class="primary full" type="submit">Vào đường đua <span>→</span></button><div class="hint">Không cần email hay mật khẩu. Mỗi biệt danh chỉ được một người sử dụng.</div></form><div class="login-foot">Đua vui, học thật · Tôn trọng nhau · Cùng tiến bộ</div></div>`;
 $('#join-form').addEventListener('submit',join);
}
async function ensureSession(){let {data:{session},error}=await supabase.auth.getSession();if(error)throw error;if(!session){const r=await supabase.auth.signInAnonymously();if(r.error)throw r.error;return r.data.user;}return session.user;}
async function join(e){e.preventDefault();const name=$('#nickname').value.trim();if(name.length<2)return toast('Biệt danh cần ít nhất 2 ký tự.',true);if(isBlockedNickname(name))return toast('Biệt danh có chứa “Trang” không được phép tham gia.',true);const btn=$('button[type=submit]');btn.disabled=true;btn.textContent='Đang kết nối…';try{user=await ensureSession();const {data,error}=await supabase.rpc('register_nickname',{p_nickname:name});if(error)throw error;profile=data;localStorage.setItem('cnx_name',name);renderApp();await refreshLeaderboard();startPresence();}catch(err){toast(err.message||'Không thể tham gia lúc này.',true);btn.disabled=false;btn.innerHTML='Vào đường đua <span>→</span>';}}
function renderApp(){
 $('#app').innerHTML=`<div class="meme-banner app-meme-banner"><img src="/anh-dieu.webp" alt="Em xin quỳ xuống lạy anh Diệu một lạy"></div><header class="topbar"><div><div class="brand-mark">⚡ CNXHKH <span>· ĐƯỜNG ĐUA 10 ĐIỂM</span></div><div class="welcome">Chào mừng, <b id="my-name">${escapeHtml(profile.nickname)}</b></div></div><div class="topbar-actions"><button id="game-toggle" class="game-cta" aria-label="Mở trò chơi giải trí 2048"><span class="game-cta-icon">🎮</span><span class="game-cta-copy"><b>GIẢI TRÍ</b><small>CHƠI 2048 NGAY</small></span><span class="game-cta-spark">✦</span></button><button id="chess-toggle" class="chess-cta"><span>♟</span><b>CỜ VUA</b><small>CHƠI VỚI DIỆU</small></button><button id="leave" class="ghost">Đổi biệt danh</button></div></header><main class="layout"><section class="main-col"><div class="score-grid"><div class="stat-card"><small>CÂU ĐÃ LÀM</small><strong id="answered">${profile.total_answered}</strong><em>trên 1.300</em></div><div class="stat-card"><small>CÂU ĐÚNG</small><strong id="correct">${profile.correct_count}</strong><em>đáp án chính xác</em></div><div class="stat-card highlight"><small>ĐIỂM QUY ĐỔI</small><strong id="score">${points(profile.correct_count)}<i>/10</i></strong><em>mục tiêu 10 điểm</em></div></div><div class="progress-card"><div class="progress-head"><b>Hành trình chinh phục 1.300 câu</b><strong id="percent">${(profile.total_answered/1299*100).toFixed(1)}%</strong></div><div class="progress-track"><div id="progress-fill" style="width:${Math.min(100,profile.total_answered/1299*100)}%"></div></div><div class="progress-foot"><span id="remaining">Còn ${Math.max(0,1299-profile.total_answered)} câu</span><span>Tiến độ tính theo số câu đã trả lời</span></div></div><section class="game-card hidden" id="game-panel"><div class="section-title"><div><div class="eyebrow">GIẢI LAO 5 PHÚT</div><h2>🎮 2048 – Ghép số</h2></div><button id="game-close" class="ghost">Đóng ✕</button></div><p class="game-intro">Vuốt hoặc dùng phím mũi tên để ghép hai ô cùng số. Đạt 2048 để chiến thắng!</p><div class="game-scorebar"><div><small>ĐIỂM</small><b id="game-score">0</b></div><div><small>KỶ LỤC</small><b id="game-best">0</b></div><button id="game-restart" class="primary secondary">Chơi lại ↻</button></div><div id="game-board" class="game-board" role="grid" aria-label="Bàn chơi 2048"></div><p class="game-help">⌨️ Máy tính: phím ↑ ↓ ← → · Điện thoại: vuốt theo hướng muốn đi</p><div id="game-status" class="game-status" aria-live="polite"></div></section><section class="chess-card hidden" id="chess-panel"><div class="section-title"><div><div class="eyebrow">THỬ TÀI CHIẾN THUẬT</div><h2>♟ Cờ vua – Chơi với Diệu</h2></div><button id="chess-close" class="ghost">Đóng ✕</button></div><p class="game-intro">M cầm quân Trắng, Diệu cầm quân Đen. Chọn một quân của m rồi chạm vào ô muốn đi. Xem ai cao tay hơn nhé!</p><div class="chess-topline"><span id="chess-status">Đến lượt m đi</span><span class="chess-level">♛ DIỆU · THỬ THÁCH VIP</span></div><div id="chess-board" class="chess-board" role="grid" aria-label="Bàn cờ vua"></div><div class="chess-actions"><button id="chess-undo" class="primary secondary">↶ Đi lại</button><button id="chess-new" class="primary">Ván mới ↻</button></div><div id="chess-history" class="chess-history">Chưa có nước đi.</div><p class="game-help">Chọn quân Trắng rồi chạm ô được đánh dấu để di chuyển. Diệu sẽ đáp lại sau lượt của m.</p></section><section class="quiz-card" id="quiz-area"><div class="quiz-head"><div><div class="eyebrow">KHU VỰC LUYỆN TẬP</div><h2>Chọn thử thách</h2></div><span class="live-dot">● ONLINE</span></div><div class="controls"><label>Chương<select id="chapter"><option value="all">Tất cả 7 chương</option>${chapterTitles.map(([n,t])=>`<option value="${n}">Chương ${n} · ${escapeHtml(t.split('(')[0])}</option>`).join('')}</select></label><label>Số câu mỗi lượt<select id="limit"><option value="10">10 câu</option><option value="20" selected>20 câu</option><option value="50">50 câu</option><option value="100">100 câu</option><option value="all">Tất cả câu còn lại</option></select></label><label>Thứ tự<select id="order"><option value="sequential">Theo thứ tự</option><option value="random">Ngẫu nhiên</option></select></label><label>Vị trí bắt đầu<input id="start-number" type="number" min="1" value="1" /></label></div><div class="quiz-start-actions"><button id="start" class="primary">Bắt đầu từ câu đã chọn</button><button id="continue" class="primary secondary">Tiếp tục câu chưa làm ↗</button><button id="wrong-only" class="primary wrong-retry">↻ Làm lại câu sai</button></div><div id="question-stage" class="question-stage hidden"></div></section><section class="leader-card"><div class="section-title"><div><div class="eyebrow">CẠNH TRANH LÀNH MẠNH</div><h2>Bảng xếp hạng</h2></div><button id="refresh" class="ghost">↻ Làm mới</button></div><div class="race-board"><div class="race-board-head"><span>🏁 ĐƯỜNG ĐUA TOP 5</span><small>Mỗi câu hoàn thành, xe tiến thêm một đoạn</small></div><div id="race-track" class="race-track"><div class="empty">Đang xếp hàng xuất phát…</div></div></div><div id="leaderboard" class="leader-list"><div class="empty">Đang tải bảng xếp hạng…</div></div></section></section><aside class="side-col"><div class="online-card"><div class="section-title"><div><div class="eyebrow">TRỰC TUYẾN</div><h2>Đang học cùng m</h2></div><span class="online-count" id="online-count">0</span></div><div id="online-list" class="online-list"><div class="empty">Đang kết nối…</div></div><p class="hint">Danh sách cập nhật khi người chơi mở trang và kết nối phòng học.</p></div><div class="tips-card"><div class="tip-icon">🏁</div><h3>Mẹo leo hạng</h3><p>Hãy làm đều mỗi ngày. Điểm trên bảng xếp hạng được tính theo số câu đúng trong tổng ngân hàng 1.300 câu.</p><div class="tip-rule">1 câu đúng ≈ 0,0077 điểm</div></div><div class="rules-card"><b>Luật chơi</b><ul><li>Mỗi câu chỉ tính điểm một lần.</li><li>Trả lời đúng mới tăng điểm.</li><li>Biệt danh phải là duy nhất.</li><li>Điểm được lưu trên máy chủ.</li></ul></div></aside></main><footer>CNXHKH · Học tốt, thi tốt · Dữ liệu câu hỏi từ bộ 1.300 câu ôn tập</footer>`;
 $('#leave').onclick=leave;$('#chess-toggle').onclick=()=>{const panel=$('#chess-panel');panel.classList.remove('hidden');panel.scrollIntoView({behavior:'smooth',block:'start'});};$('#chess-close').onclick=()=>$('#chess-panel').classList.add('hidden');$('#chess-new').onclick=newChessGame;$('#chess-undo').onclick=undoChess;initChess();$('#game-toggle').onclick=()=>{const panel=$('#game-panel');panel.classList.remove('hidden');panel.scrollIntoView({behavior:'smooth',block:'start'});};$('#game-close').onclick=()=>$('#game-panel').classList.add('hidden');$('#game-restart').onclick=reset2048;init2048();$('#start').onclick=()=>startQuiz('chosen');$('#continue').onclick=()=>startQuiz('resume');$('#wrong-only').onclick=()=>startQuiz('wrong');$('#refresh').onclick=refreshLeaderboard;
}
let board2048=[],score2048=0,best2048=Number(localStorage.getItem('cnx_2048_best')||0),gameOver2048=false,won2048=false,touchStart2048=null;
function init2048(){best2048=Number(localStorage.getItem('cnx_2048_best')||0);$('#game-best').textContent=best2048;reset2048();if(!window.__cnx2048Keys){window.addEventListener('keydown',handle2048Key);window.__cnx2048Keys=true;}const board=$('#game-board');board.addEventListener('touchstart',e=>{const t=e.changedTouches[0];touchStart2048=[t.clientX,t.clientY];},{passive:true});board.addEventListener('touchend',e=>{if(!touchStart2048)return;const t=e.changedTouches[0],dx=t.clientX-touchStart2048[0],dy=t.clientY-touchStart2048[1];touchStart2048=null;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;move2048(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up'));},{passive:true});}
function reset2048(){board2048=Array(16).fill(0);score2048=0;gameOver2048=false;won2048=false;spawn2048();spawn2048();render2048();}
function spawn2048(){const empty=[];board2048.forEach((v,i)=>{if(!v)empty.push(i)});if(!empty.length)return;const i=empty[Math.floor(Math.random()*empty.length)];board2048[i]=Math.random()<.9?2:4;}
function render2048(){const el=$('#game-board');if(!el)return;$('#game-score').textContent=score2048;$('#game-best').textContent=best2048;el.innerHTML=board2048.map((v,i)=>{const cls=v?('tile-'+Math.min(v,2048)):'tile-empty';return `<div class="game-tile ${cls}" role="gridcell" aria-label="${v||'trống'}">${v||''}</div>`;}).join('');const status=$('#game-status');status.textContent=won2048?'🎉 Tuyệt! M đã ghép được 2048. Có thể chơi tiếp hoặc tạo ván mới.':gameOver2048?'Hết nước đi rồi! Bấm Chơi lại để thử lần nữa.':'';}
function move2048(direction){if(gameOver2048)return;const before=board2048.join(',');let next=Array(16).fill(0),gain=0;for(let line=0;line<4;line++){let ids=[];for(let k=0;k<4;k++){const r=direction==='up'?k:direction==='down'?3-k:line,c=direction==='left'?k:direction==='right'?3-k:line;ids.push(r*4+c);}const vals=ids.map(i=>board2048[i]).filter(Boolean),merged=[];for(let i=0;i<vals.length;i++){if(vals[i]===vals[i+1]){const v=vals[i]*2;merged.push(v);gain+=v;i++;}else merged.push(vals[i]);}ids.forEach((id,i)=>next[id]=merged[i]||0);}if(next.join(',')===before)return;board2048=next;score2048+=gain;if(score2048>best2048){best2048=score2048;localStorage.setItem('cnx_2048_best',String(best2048));}spawn2048();if(!won2048&&board2048.includes(2048))won2048=true;gameOver2048=!board2048.some(v=>!v)&&!board2048.some((v,i)=>i%4<3&&v===board2048[i+1]||i<12&&v===board2048[i+4]);render2048();}
function handle2048Key(e){if($('#game-panel')?.classList.contains('hidden'))return;const keys={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};if(keys[e.key]){e.preventDefault();move2048(keys[e.key]);}}

/* Chess vs local tactical AI */
let chessGame=new Chess(),chessSelected=null,chessThinking=false,chessHistory=[];
const chessGlyph={wk:'♔',wq:'♕',wr:'♖',wb:'♗',wn:'♘',wp:'♙',bk:'♚',bq:'♛',br:'♜',bb:'♝',bn:'♞',bp:'♟︎'};
const chessValue={p:100,n:320,b:335,r:500,q:900,k:20000};
function chessEvaluate(g){
 if(g.isCheckmate())return g.turn()==='b'?-100000:100000;
 if(g.isDraw())return 0;
 let score=0;const board=g.board();
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=board[r][c];if(!p)continue;const sign=p.color==='b'?1:-1,center=3.5-(Math.abs(3.5-r)+Math.abs(3.5-c))/2;let val=chessValue[p.type];if(p.type==='n'||p.type==='b')val+=center*9;if(p.type==='p')val+=(p.color==='b'?6-r:r-1)*5;score+=sign*val;}
 return score;
}
function chessSearch(g,depth,alpha,beta,ply=0){
 if(g.isCheckmate())return g.turn()==='b'?100000-ply:-100000+ply;
 if(g.isDraw())return 0;
 if(depth<=0)return chessEvaluate(g);
 const maximizing=g.turn()==='b',moves=g.moves({verbose:true}).sort((a,b)=>(b.captured?chessValue[b.captured]:0)+(b.promotion?800:0)-((a.captured?chessValue[a.captured]:0)+(a.promotion?800:0)));
 if(maximizing){let best=-Infinity;for(const m of moves){g.move(m);const v=chessSearch(g,depth-1,alpha,beta,ply+1);g.undo();best=Math.max(best,v);alpha=Math.max(alpha,best);if(beta<=alpha)break;}return best;}
 let best=Infinity;for(const m of moves){g.move(m);const v=chessSearch(g,depth-1,alpha,beta,ply+1);g.undo();best=Math.min(best,v);beta=Math.min(beta,best);if(beta<=alpha)break;}return best;
}
function chessBestMove(){
 const moves=chessGame.moves({verbose:true});if(!moves.length)return null;
 let best=-Infinity,choices=[];for(const m of moves){chessGame.move(m);const score=chessSearch(chessGame,2,-Infinity,Infinity,1);chessGame.undo();if(score>best){best=score;choices=[m];}else if(score===best)choices.push(m);}
 return choices[Math.floor(Math.random()*choices.length)];
}
function chessStatus(){
 const el=$('#chess-status');if(!el)return;
 if(chessGame.isCheckmate())el.textContent=chessGame.turn()==='w'?'Diệu thắng ván này!':'M thắng Diệu rồi! 🎉';
 else if(chessGame.isDraw())el.textContent='Ván cờ hòa.';
 else if(chessThinking)el.textContent='Diệu đang suy nghĩ nước đi…';
 else el.textContent=(chessGame.turn()==='w'?'Đến lượt m đi':'Đến lượt Diệu')+(chessGame.isCheck()?' · CHIẾU!':'');
}
function renderChess(){
 const boardEl=$('#chess-board');if(!boardEl)return;const board=chessGame.board(),last=chessGame.history({verbose:true}).slice(-1)[0],legal=chessSelected?chessGame.moves({square:chessSelected,verbose:true}):[];
 const destinations=new Set(legal.map(m=>m.to));
 boardEl.innerHTML=board.flatMap((row,r)=>row.map((p,c)=>{const square='abcdefgh'[c]+(8-r),dark=(r+c)%2===1,selected=square===chessSelected,lastMove=last&&(square===last.from||square===last.to);return '<button type="button" class="chess-square '+(dark?'dark':'light')+(selected?' selected':'')+(lastMove?' last-move':'')+(destinations.has(square)?' can-move':'')+'" data-square="'+square+'" aria-label="'+square+' '+(p?(p.color==='w'?'Trắng ':'Đen ')+p.type:'trống')+'">'+(p?'<span class="'+(p.color==='w'?'white-piece':'black-piece')+'">'+chessGlyph[p.color+p.type]+'</span>':'')+(c===0?'<i>'+(8-r)+'</i>':'')+(r===7?'<em>'+'abcdefgh'[c]+'</em>':'')+'</button>';})).join('');
 boardEl.onclick=e=>{const square=e.target.closest('.chess-square');if(square)clickChessSquare(square.dataset.square);};
 const hist=chessGame.history();$('#chess-history').textContent=hist.length?hist.map((m,i)=>(i%2===0?Math.floor(i/2+1)+'. ':'')+m).join('  '):'Chưa có nước đi.';
 chessStatus();
}
function clickChessSquare(sq){
 if(chessThinking||chessGame.isGameOver()||chessGame.turn()!=='w')return;
 const piece=chessGame.get(sq);
 if(chessSelected){
  const legal=chessGame.moves({square:chessSelected,verbose:true});
  const target=legal.find(m=>m.to===sq);
  if(target){
   try{
    chessGame.move({from:chessSelected,to:sq,promotion:'q'});
    chessSelected=null;renderChess();
    if(!chessGame.isGameOver()){
     chessThinking=true;chessStatus();
     setTimeout(()=>{
      try{const reply=chessBestMove();if(reply)chessGame.move(reply);}
      catch(err){console.error('Lỗi nước đi của Diệu:',err);}
      chessThinking=false;renderChess();
     },180);
    }
    return;
   }catch(err){console.error('Nước đi không hợp lệ:',err);}
  }
 }
 chessSelected=piece&&piece.color==='w'?sq:null;
 renderChess();
}
function newChessGame(){chessGame=new Chess();chessSelected=null;chessThinking=false;renderChess();}
function undoChess(){if(chessThinking)return;if(chessGame.history().length){chessGame.undo();if(chessGame.turn()==='b'&&chessGame.history().length)chessGame.undo();chessSelected=null;renderChess();}}
function initChess(){renderChess();}

async function leave(){await supabase.auth.signOut();localStorage.removeItem('cnx_name');if(presenceChannel)await supabase.removeChannel(presenceChannel);renderLogin();}
async function refreshLeaderboard(){
 const pageSize=1000;let all=[],from=0;
 while(true){
  const {data,error}=await supabase.from('profiles').select('id,nickname,total_answered,correct_count,last_seen').order('correct_count',{ascending:false}).order('total_answered',{ascending:false}).range(from,from+pageSize-1);
  if(error){console.error(error);return;}
  all=all.concat((data||[]).filter(p=>!isBlockedNickname(p.nickname)));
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
   const status=active?'ĐANG ĐUA':`OFFLINE · ${offlineAgo(p.last_seen)}`;
   return `<div class="duck-lane ${lane} ${active?'racer-online':'racer-resting'}">
    <div class="duck-lane-info"><div class="duck-player"><span class="duck-rank">${['🥇','🥈','🥉','4️⃣','5️⃣'][i]}</span><b>${escapeHtml(p.nickname)}${p.id===user.id?' · BẠN':''}</b></div><div class="duck-status"><i></i>${status} · ${p.total_answered}/1.299</div></div>
    <div class="duck-river"><div class="river-ripple"></div><div class="river-progress" style="width:${pct}%"></div><span class="duck-racer" style="left:${pct}%">${duck}<small>${escapeHtml((p.nickname||'?').slice(0,1).toUpperCase())}</small></span><span class="duck-finish">🏁</span></div>
   </div>`;
  }).join('')+'<div class="race-legend"><span>🦆 Đang online: tiếp tục bơi</span><span>💤 Offline: nghỉ tại chỗ</span></div>';
 }
 el.innerHTML=state.leaderboard.map((p,i)=>`<div class="leader-row ${p.id===user.id?'mine':''}"><div class="rank ${i<3?'top-rank':''}">${i===0?'🥇':i===1?'🥈':i===2?'🥉':String(i+1).padStart(2,'0')}</div><div class="leader-name"><b>${escapeHtml(p.nickname)} ${p.id===user.id?'<small>BẠN</small>':''}</b><span>${p.correct_count} đúng · ${p.total_answered} đã làm · ${onlineIds.has(p.id)?'Đang đua':`Offline · ${offlineAgo(p.last_seen)}`}</span></div><div class="leader-score"><b>${points(p.correct_count)}</b><small>/10</small></div></div>`).join('');
}
function startPresence(){
 presenceChannel=supabase.channel('cnxkhh-study-room',{config:{presence:{key:user.id}}});
 presenceChannel.on('presence',{event:'sync'},()=>{renderPresence();renderLeaderboard();}).subscribe(async status=>{if(status==='SUBSCRIBED'){await presenceChannel.track({user_id:user.id,nickname:profile.nickname,online_at:new Date().toISOString()});renderPresence();}});
 const pulse=async()=>{if(document.visibilityState==='visible'){await supabase.rpc('touch_presence');if(presenceChannel)await presenceChannel.track({user_id:user.id,nickname:profile.nickname,online_at:new Date().toISOString()});renderLeaderboard();}};
 presenceTimer=setInterval(pulse,45000);setInterval(()=>{if(document.visibilityState==='visible')refreshLeaderboard();},60000);document.addEventListener('visibilitychange',pulse);
 supabase.channel('leaderboard-changes').on('postgres_changes',{event:'*',schema:'public',table:'profiles'},refreshLeaderboard).subscribe();
}
function renderPresence(){const el=$('#online-list');if(!el||!presenceChannel)return;const raw=presenceChannel.presenceState();const unique=new Map();Object.values(raw).flat().forEach(p=>{if(p.user_id&&!isBlockedNickname(p.nickname))unique.set(p.user_id,p.nickname)});state.online=[...unique.entries()].map(([id,nickname])=>({id,nickname}));$('#online-count').textContent=state.online.length;renderLeaderboard();el.innerHTML=state.online.length?state.online.map(p=>`<div class="online-person"><span class="avatar">${escapeHtml((p.nickname||'?').slice(0,1).toUpperCase())}</span><b>${escapeHtml(p.nickname)}</b>${p.id===user.id?'<small>m</small>':''}<i></i></div>`).join(''):'<div class="empty">Chưa có ai online khác.</div>';}
async function startQuiz(mode='chosen'){const ch=$('#chapter').value,lim=$('#limit').value,order=$('#order').value,startAt=Math.max(1,Number($('#start-number').value)||1);currentChapter=ch;const buttons=[$('#start'),$('#continue'),$('#wrong-only')];buttons.forEach(b=>b.disabled=true);try{let arr=ch==='all'?[...questions]:questions.filter(q=>q.chapter===Number(ch));const {data,error}=await supabase.rpc('get_my_answered_questions',{p_chapter:ch==='all'?null:Number(ch)});if(error)throw error;const done=new Set(Array.isArray(data)?data:[]);if(mode==='wrong'){const {data:wrongData,error:wrongError}=await supabase.rpc('get_my_wrong_questions',{p_chapter:ch==='all'?null:Number(ch)});if(wrongError)throw wrongError;const wrong=new Set(Array.isArray(wrongData)?wrongData:[]);arr=arr.filter(q=>wrong.has(q.id));replayQuestionIds=new Set(arr.map(q=>q.id));}else if(mode==='resume'){arr=arr.filter(q=>!done.has(q.id));replayQuestionIds=new Set();}else{arr=arr.filter(q=>q.number>=startAt);replayQuestionIds=new Set(arr.filter(q=>done.has(q.id)).map(q=>q.id));}if(order==='random'&&mode!=='resume')arr.sort(()=>Math.random()-.5);if(lim!=='all')arr=arr.slice(0,Number(lim));if(!arr.length){toast(mode==='resume'?'Chương này đã làm hết câu hỏi chưa trả lời. M có thể bắt đầu lại từ câu 1.':mode==='wrong'?'Không có câu sai trong phạm vi đã chọn. Tuyệt vời!':'Không còn câu hỏi từ vị trí này.',true);return;}currentList=arr;currentIndex=0;answeredThisRun=new Set();$('#question-stage').classList.remove('hidden');$('.quiz-start-actions').classList.add('hidden');renderQuestion();}catch(err){toast('Không tải được tiến độ: '+(err.message||'Lỗi kết nối'),true);}finally{buttons.forEach(b=>b.disabled=false);}}
function renderQuestion(){const q=currentList[currentIndex],stage=$('#question-stage');if(!q){stage.innerHTML='<div class="complete"><div class="complete-icon">🏆</div><h2>Hoàn thành lượt luyện tập!</h2><p>Tiến độ đã được lưu. M có thể tiếp tục ở câu chưa làm hoặc quay lại câu đầu.</p><button id="again" class="primary">Quay lại chọn câu</button></div>';$('#again').onclick=()=>{stage.classList.add('hidden');$('.quiz-start-actions').classList.remove('hidden');};return;}
 stage.innerHTML=`<div class="q-meta"><span>CHƯƠNG ${q.chapter} · CÂU GỐC ${q.number}</span><b>${currentIndex+1}/${currentList.length}</b></div><div class="mini-track"><div style="width:${currentIndex/currentList.length*100}%"></div></div><h3 class="question-text">${escapeHtml(q.question)}</h3><div class="options">${Object.entries(q.options).map(([k,v])=>`<button class="option" data-option="${k}"><span>${k}</span>${escapeHtml(v)}</button>`).join('')}</div><div id="answer-feedback"></div><div class="question-actions"><button id="quit" class="ghost">Kết thúc lượt</button><button id="next" class="primary" disabled>${currentIndex===currentList.length-1?'Hoàn thành':'Câu tiếp theo →'}</button></div>`;
 stage.querySelectorAll('.option').forEach(b=>b.onclick=()=>answer(q,b.dataset.option));$('#next').onclick=()=>{currentIndex++;renderQuestion();};$('#quit').onclick=()=>{stage.classList.add('hidden');$('.quiz-start-actions').classList.remove('hidden');};
}
function answerPhrase(q,right){return (right||[]).map(k=>q.options?.[k]||'').filter(Boolean).join(' / ');}
function memoryTip(q,right){
 const answer=answerPhrase(q,right).replace(/[.。;；]+$/,'').trim();
 const question=String(q.question||'').replace(/[?？]+$/,'').trim();
 const shortAnswer=answer.length>150?answer.slice(0,147)+'…':answer;
 const clue=(question.match(/(?:theo|của|là|gồm|bao gồm|đặc điểm|nội dung|vai trò|nguyên nhân|điều kiện|mục tiêu|bản chất|chức năng|khái niệm)\\s+.{0,55}/i)||[question.slice(0,65)])[0].trim();
 return `Nhớ theo cặp: “${clue}” → “${shortAnswer}”. Khi gặp lại câu hỏi cùng từ khóa, hãy liên hệ trực tiếp với cụm đáp án này.`;
}
function fallbackExplanation(q,right){
 const answer=answerPhrase(q,right);
 const labels=(right||[]).join(', ');
 return `Câu hỏi đang yêu cầu xác định nội dung phù hợp với “${String(q.question||'').replace(/[?？]+$/,'')}”. Trong các lựa chọn, phương án ${labels} nêu đúng nội dung cần tìm: “${answer}”. Hãy chú ý phân biệt cụm từ khóa trong câu hỏi với các phương án chỉ gần nghĩa hoặc nói về nội dung khác.`;
}
async function answer(q,choice){const buttons=[...document.querySelectorAll('.option')];buttons.forEach(b=>b.disabled=true);const feedback=$('#answer-feedback');feedback.innerHTML='<div class="feedback pending">Đang chấm bài…</div>';try{const replay=replayQuestionIds.has(q.id);const {data,error}=await supabase.rpc(replay?'check_answer':'submit_answer',{p_question_id:q.id,p_selected_option:choice});if(error)throw error;const result=data;const right=result.correct_options||[];const selected=choice;const correct=result.is_correct;celebrateAnswer(correct);answeredThisRun.add(q.id);buttons.forEach(b=>{const k=b.dataset.option;if(right.includes(k))b.classList.add('correct');if(k===selected&&!correct)b.classList.add('incorrect');});const theory=(q.explain||[]).map((x,i)=>`<div class="theory ${i>0?'learning-note':''}"><small>${escapeHtml(x.source||'Tài liệu ôn tập')}${x.page?` · trang ${x.page}`:''}</small><p>${escapeHtml(x.text)}</p></div>`).join('');const explanation=theory||`<div class="theory"><small>Giải thích theo nội dung câu hỏi và đáp án trong bộ 1.300 câu</small><p>${escapeHtml(fallbackExplanation(q,right))}</p></div>`;const tip=memoryTip(q,right);feedback.innerHTML=`<div class="feedback ${correct?'good':'bad'}"><b>${replay?'🔁 Luyện lại — kết quả lượt này không thay đổi điểm cũ. ':''}${correct?'✓ Chính xác!':'✕ Chưa chính xác.'}</b><p>Đáp án đúng: <strong>${right.join(', ')}</strong></p><div class="learning-heading">📖 Vì sao đáp án này đúng?</div>${explanation}<div class="memory-tip"><b>🧠 MẸO NHỚ</b><p>${escapeHtml(tip)}</p></div></div>`;$('#next').disabled=false;if(!replay){profile.total_answered=result.total_answered;profile.correct_count=result.correct_count;updateStats();refreshLeaderboard();}}catch(err){buttons.forEach(b=>b.disabled=false);feedback.innerHTML=`<div class="feedback bad">Không gửi được đáp án: ${escapeHtml(err.message)}. Kiểm tra kết nối rồi thử lại.</div>`;}}
function celebrateAnswer(correct){
 // Tài khoản có biệt danh tuấn không hiển thị hiệu ứng.
 if(String(profile?.nickname||'').trim()==='tuấn')return;
 const old=document.querySelector('.answer-celebration');if(old)old.remove();
 const layer=document.createElement('div');layer.className='answer-celebration '+(correct?'celebrate-win':'celebrate-lose');
 if(!correct){const msg=document.createElement('div');msg.className='wrong-message';msg.textContent='NGU VL 😭';layer.appendChild(msg);document.body.appendChild(layer);setTimeout(()=>layer.remove(),900);return;}
 const canvas=document.createElement('canvas');canvas.className='firework-canvas';layer.appendChild(canvas);document.body.appendChild(layer);
 const ctx=canvas.getContext('2d',{alpha:true});let w=0,h=0,raf=0,alive=true,last=0;
 // Giới hạn độ phân giải canvas để giảm tải GPU/CPU trên máy yếu.
 const resize=()=>{w=innerWidth;h=innerHeight;canvas.width=Math.max(1,Math.floor(w));canvas.height=Math.max(1,Math.floor(h));};
 resize();
 const particles=[];
 const bursts=[{t:0,x:.32,y:.38,n:28},{t:230,x:.69,y:.31,n:32},{t:460,x:.51,y:.42,n:38}];
 const fired=new Set(),started=performance.now();
 function burst(b){for(let i=0;i<b.n;i++){const angle=Math.random()*Math.PI*2,speed=1.4+Math.random()*3.1;particles.push({x:b.x*w,y:b.y*h,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,age:0,life:35+Math.random()*20,r:1+Math.random()*1.5,hue:[38,44,50,55,18,28][Math.floor(Math.random()*6)]});}}
 function frame(now){
  if(!alive)return;
  const elapsed=now-started,step=last?Math.min(1.8,(now-last)/16.67):1;last=now;
  ctx.clearRect(0,0,w,h);
  bursts.forEach((b,i)=>{if(elapsed>=b.t&&!fired.has(i)){fired.add(i);burst(b);}});
  ctx.globalCompositeOperation='lighter';
  for(let i=particles.length-1;i>=0;i--){
   const p=particles[i];p.age+=step;p.x+=p.vx*step;p.y+=p.vy*step;p.vx*=Math.pow(.975,step);p.vy=(p.vy+.035)*Math.pow(.975,step);
   const alpha=Math.max(0,1-p.age/p.life);
   if(alpha<=0){particles.splice(i,1);continue;}
   ctx.globalAlpha=alpha;ctx.fillStyle='hsl('+p.hue+',100%,65%)';ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();
  }
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  if(elapsed<1550||particles.length)raf=requestAnimationFrame(frame);else cleanup();
 }
 function cleanup(){if(!alive)return;alive=false;cancelAnimationFrame(raf);layer.remove();}
 raf=requestAnimationFrame(frame);
 setTimeout(cleanup,1800);
}
function updateStats(){if(!profile)return;$('#answered').textContent=profile.total_answered;$('#correct').textContent=profile.correct_count;$('#score').innerHTML=`${points(profile.correct_count)}<i>/10</i>`;$('#percent').textContent=(profile.total_answered/1299*100).toFixed(1)+'%';$('#progress-fill').style.width=Math.min(100,profile.total_answered/1299*100)+'%';$('#remaining').textContent=`Còn ${Math.max(0,1299-profile.total_answered)} câu`;}
async function boot(){if(!configured){renderLogin();$('#app').insertAdjacentHTML('beforeend',`<div class="setup-banner"><b>Chưa kết nối cơ sở dữ liệu.</b> Làm theo file README để cấu hình Supabase rồi chạy lại trang.</div>`);return;}supabase=createClient(supabaseUrl,supabaseKey);try{const {data:{session}}=await supabase.auth.getSession();if(session?.user){user=session.user;const {data,error}=await supabase.from('profiles').select('*').eq('id',user.id).maybeSingle();if(!error&&data){if(isBlockedNickname(data.nickname)){await supabase.auth.signOut();localStorage.removeItem('cnx_name');renderLogin();toast('Tài khoản có biệt danh chứa “Trang” không được phép tham gia.',true);return;}profile=data;renderApp();refreshLeaderboard();startPresence();return;}}}catch(e){console.warn(e)}renderLogin();}
boot();
