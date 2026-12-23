(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 240, H = 208, SCALE = 3; // 3 倍超采样，高清渲染
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;

  // ---------- 输入 ----------
  const KEYS = ['up','down','left','right','a','b','start','select'];
  const input = {}, pressed = {};
  KEYS.forEach(k => { input[k] = false; pressed[k] = false; });

  const KEYMAP = {
    ArrowUp:'up', KeyW:'up', ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right',
    KeyZ:'a', Space:'a', KeyJ:'a', KeyK:'b', KeyX:'b', ShiftLeft:'b', ShiftRight:'b',
    Enter:'start', Escape:'select', Backspace:'select'
  };

  function keyDown(k){
    if (!KEYS.includes(k)) return;
    if (!input[k]) pressed[k] = true;
    input[k] = true;
  }
  function keyUp(k){ if (KEYS.includes(k)) input[k] = false; }

  window.addEventListener('keydown', e => {
    const k = KEYMAP[e.code];
    if (k){ e.preventDefault(); keyDown(k); }
  });
  window.addEventListener('keyup', e => {
    const k = KEYMAP[e.code];
    if (k){ e.preventDefault(); keyUp(k); }
  });
  window.addEventListener('blur', () => KEYS.forEach(k => input[k] = false));

  // 触屏 D-pad：根据触点位置判断方向
  const dpad = document.getElementById('dpad');
  const activeDpadPointers = new Map();
  function updateDpad(){
    const dirs = new Set();
    activeDpadPointers.forEach(p => dirs.add(p));
    KEYS.slice(0,4).forEach(k => {
      const on = dirs.has(k);
      if (on && !input[k]) pressed[k] = true;
      input[k] = on;
    });
    dpad.classList.toggle('pressed', dirs.size > 0);
  }
  function dpadDir(e){
    const r = dpad.getBoundingClientRect();
    const dx = (e.clientX - r.left) / r.width - .5;
    const dy = (e.clientY - r.top) / r.height - .5;
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }
  dpad.addEventListener('pointerdown', e => {
    e.preventDefault();
    dpad.setPointerCapture(e.pointerId);
    activeDpadPointers.set(e.pointerId, dpadDir(e));
    updateDpad();
  });
  dpad.addEventListener('pointermove', e => {
    if (!activeDpadPointers.has(e.pointerId)) return;
    activeDpadPointers.set(e.pointerId, dpadDir(e));
    updateDpad();
  });
  const endDpad = e => { activeDpadPointers.delete(e.pointerId); updateDpad(); };
  dpad.addEventListener('pointerup', endDpad);
  dpad.addEventListener('pointercancel', endDpad);

  document.querySelectorAll('[data-key]').forEach(btn => {
    const k = btn.dataset.key;
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      keyDown(k);
      btn.classList.add('hit');
      if (k === 'a' || k === 'b') document.querySelector('.ab').classList.add('pressed');
    });
    const up = e => {
      e.preventDefault();
      keyUp(k);
      btn.classList.remove('hit');
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  });

  // 点击屏幕菜单项
  canvas.addEventListener('pointerdown', e => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W;
    const y = (e.clientY - r.top) / r.height * H;
    if (mode === 'menu'){
      for (let i = 0; i < MENU.length; i++){
        const top = 54 + i * 44;
        if (y >= top && y < top + 40 && x > 12 && x < W - 12){
          menuIndex = i;
          snd('tick', 620, .05, .05);
          startGame(i);
          return;
        }
      }
    } else if (mode === 'gameover'){
      startGame(current);
    } else if (mode === 'paused'){
      mode = 'playing';
    }
  });

  // ---------- 音效 ----------
  let audioCtx = null, soundOn = true;
  function snd(type, freq = 440, dur = .08, vol = .06, slide = 0){
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime;
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type === 'noise' ? 'sawtooth' : 'square';
      o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(.0008, t + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + .01);
    } catch(e){}
  }
  document.getElementById('soundBtn').addEventListener('click', function(){
    soundOn = !soundOn;
    this.textContent = '音效：' + (soundOn ? '开' : '关');
    this.classList.toggle('on', soundOn);
    if (soundOn) snd('tick', 700, .06);
  });
  document.getElementById('themeBtn').addEventListener('click', function(){
    const on = document.getElementById('bezel').classList.toggle('lcd');
    this.textContent = on ? '彩色屏幕' : '复古绿屏';
    this.classList.toggle('on', on);
    snd('tick', 520, .05);
  });

  // ---------- 8-bit 背景音乐：每款游戏专属旋律、速度与音色 ----------
  let musicOn = true, musicTrack = null, musicStep = 0, musicTimer = 0;
  const TRACKS = {
    // 菜单：舒缓柔和的待机曲（三角波主音，慢速，无鼓）
    menu: {
      step:.19, leadWave:'triangle', leadVol:.034, bassVol:.022, drum:0,
      lead:[523,0,0,587, 659,0,587,0, 523,0,440,0, 392,0,0,0,
            440,0,0,523, 587,0,523,0, 494,0,392,0, 523,0,0,0],
      bass:[262,0,0,0, 196,0,0,0, 220,0,0,0, 196,0,0,0,
            175,0,0,0, 196,0,0,0, 147,0,0,0, 131,0,0,0]
    },
    // 贪吃蛇：G 大调跳跳曲（高音区快速方波，活泼跳跃，无鼓）
    snake: {
      step:.12, leadWave:'square', leadVol:.028, bassVol:.02, drum:0,
      lead:[784,0,659,784, 880,0,784,659, 587,659,784,0, 659,0,587,0,
            784,0,659,784, 988,0,880,784, 659,784,880,0, 784,0,0,0],
      bass:[196,0,196,0, 220,0,220,0, 196,0,196,0, 147,0,147,0,
            196,0,196,0, 247,0,247,0, 165,0,165,0, 196,0,196,0]
    },
    // 俄罗斯方块：A 小调断奏摇摆（中音区，四分底鼓，顿挫感强）
    tetris: {
      step:.155, leadWave:'square', leadVol:.027, bassVol:.02, drum:1,
      lead:[659,0,587,523, 587,0,659,784, 659,0,587,523, 440,0,523,0,
            659,0,587,523, 587,0,784,659, 587,523,440,523, 587,0,0,0],
      bass:[165,0,165,0, 175,0,175,0, 147,0,147,0, 165,0,196,0,
            165,0,165,0, 175,0,175,0, 220,0,196,0, 165,0,0,0]
    },
    // 打飞机：急促进行曲（锯齿波主音 + 密集低音 + 底鼓军鼓）
    plane: {
      step:.105, leadWave:'sawtooth', leadVol:.023, bassVol:.024, drum:2,
      lead:[523,523,659,784, 880,0,784,659, 587,587,698,880, 988,0,880,784,
            523,659,784,1047, 988,880,784,659, 587,698,880,988, 1047,0,880,0],
      bass:[131,131,131,131, 196,196,196,196, 147,147,147,147, 220,220,220,220,
            131,131,131,131, 196,196,196,196, 165,165,165,165, 196,196,196,196]
    }
  };
  function ensureAudio(){
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch(e){ return null; }
  }
  window.addEventListener('keydown', ensureAudio, {capture:true});
  window.addEventListener('pointerdown', ensureAudio, {capture:true});
  function tone(freq, dur, vol, type='square'){
    const ac = ensureAudio();
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + .008);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + dur + .02);
  }
  function kick(){
    const ac = ensureAudio();
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + .09);
    g.gain.setValueAtTime(.038, t);
    g.gain.exponentialRampToValueAtTime(.0008, t + .1);
    o.connect(g); g.connect(ac.destination);
    o.start(t); o.stop(t + .11);
  }
  let noiseBuf = null;
  function snare(){
    const ac = ensureAudio();
    if (!ac || ac.state !== 'running') return;
    if (!noiseBuf){
      noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate*.08), ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i=0;i<d.length;i++) d[i] = Math.random()*2-1;
    }
    const t = ac.currentTime;
    const src = ac.createBufferSource(); src.buffer = noiseBuf;
    const g = ac.createGain();
    g.gain.setValueAtTime(.024, t);
    g.gain.exponentialRampToValueAtTime(.0008, t + .07);
    src.connect(g); g.connect(ac.destination);
    src.start(t); src.stop(t + .08);
  }
  function setMusic(track){
    if (musicTrack === track) return;
    const prev = musicTrack;
    musicTrack = track; musicStep = 0;
    musicTimer = track ? TRACKS[track].step : 0;
    canvas.dataset.track = track || '';
    if (track && prev && prev !== track) snd('tick', 880, .05, .03, 220);
  }
  function currentTrack(){
    if (mode === 'menu') return 'menu';
    if (mode === 'playing') return ['snake','tetris','plane'][current];
    return null;
  }
  function musicTick(dt){
    if (!musicOn || !musicTrack || mode === 'paused') return;
    const tr = TRACKS[musicTrack];
    musicTimer += dt;
    while (musicTimer >= tr.step){
      musicTimer -= tr.step;
      const s = musicStep % tr.lead.length;
      if (tr.lead[s]) tone(tr.lead[s], tr.step*.85, tr.leadVol, tr.leadWave);
      if (tr.bass[s]) tone(tr.bass[s], tr.step*.92, tr.bassVol, 'triangle');
      if (tr.drum === 1 && s % 4 === 0) kick();
      if (tr.drum === 2){
        if (s % 2 === 0) kick();
        if (s % 4 === 2) snare();
      }
      musicStep++;
    }
  }
  document.getElementById('musicBtn').addEventListener('click', function(){
    musicOn = !musicOn;
    this.textContent = '音乐：' + (musicOn ? '开' : '关');
    this.classList.toggle('on', musicOn);
    ensureAudio();
    setMusic(musicOn ? currentTrack() : null);
    if (musicOn) snd('tick', 640, .05, .04);
  });

  // ---------- 震动与画面反馈 ----------
  let shake = 0;
  function vibrate(pattern){
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch(e){}
  }
  function gameOverFeedback(){
    vibrate([80, 45, 130, 45, 220]);
    shake = 8;
    snd('noise', 260, .28, .07, -190);
    snd('noise', 180, .45, .055, -130);
  }

  // ---------- 存档 ----------
  function loadBest(i){
    try { return parseInt(localStorage.getItem('pocket8_best_' + i) || '0', 10) || 0; }
    catch(e){ return 0; }
  }
  function saveBest(i, v){
    try { localStorage.setItem('pocket8_best_' + i, String(v)); } catch(e){}
  }

  // ---------- 公共绘制 ----------
  const C = {
    bg:'#0e1524', panel:'#161f33', line:'#24304a', text:'#e8eefc',
    dim:'#7e8dab', hi:'#ffd866', accent:'#5ce1c6', red:'#ff5c7a',
    green:'#7ce67a', blue:'#5fb4ff', purple:'#b388ff'
  };
  function rect(x,y,w,h,color){ ctx.fillStyle = color; ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h)); }
  function text(s,x,y,size=10,color=C.text,align='left'){
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px ui-monospace,"DejaVu Sans Mono","PingFang SC","Microsoft YaHei",monospace`;
    ctx.textAlign = align; ctx.textBaseline = 'top';
    ctx.fillText(s, Math.round(x), Math.round(y));
  }
  function hud(score, best, extra){
    rect(0,0,W,18,C.panel);
    rect(0,17,W,1,C.line);
    text('SCORE ' + String(score).padStart(5,'0'), 6, 4, 9, C.hi);
    if (extra) text(extra, W/2, 4, 9, C.accent, 'center');
    text('HI ' + String(best).padStart(5,'0'), W - 6, 4, 9, C.dim, 'right');
  }
  function overlay(title, sub, blink){
    rect(0, 0, W, H, 'rgba(8,12,22,.78)');
    const boxW = 192, boxH = 82, bx = (W-boxW)/2, by = (H-boxH)/2;
    rect(bx, by, boxW, boxH, C.panel);
    rect(bx, by, boxW, 2, C.accent);
    rect(bx, by+boxH-2, boxW, 2, C.accent);
    if (!blink || Math.floor(performance.now()/450)%2===0)
      text(title, W/2, by+16, 20, C.red, 'center');
    text(sub, W/2, by+50, 9, C.text, 'center');
  }

  // ---------- 游戏 1：贪吃蛇 ----------
  const snakeGame = {
    name:'贪吃蛇', en:'SNAKE', score:0,
    cell:8, ox:8, oy:24, cols:28, rows:22,
    init(){
      this.score = 0;
      this.snake = [{x:6,y:11},{x:5,y:11},{x:4,y:11}];
      this.dir = {x:1,y:0};
      this.queue = [];
      this.step = .135;
      this.timer = 0;
      this.food = this.newFood();
      this.dead = false;
    },
    newFood(){
      const occ = new Set(this.snake.map(s => s.x + ',' + s.y));
      const free = [];
      for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++)
        if (!occ.has(x + ',' + y)) free.push({x,y});
      return free.length ? free[Math.floor(Math.random()*free.length)] : {x:0,y:0};
    },
    update(dt){
      const want = [];
      if (pressed.up) want.push({x:0,y:-1});
      if (pressed.down) want.push({x:0,y:1});
      if (pressed.left) want.push({x:-1,y:0});
      if (pressed.right) want.push({x:1,y:0});
      for (const d of want){
        const last = this.queue.length ? this.queue[this.queue.length-1] : this.dir;
        if (this.queue.length < 2 && !(d.x === -last.x && d.y === -last.y) && !(d.x === last.x && d.y === last.y))
          this.queue.push(d);
      }
      this.timer += dt;
      while (this.timer >= this.step){
        this.timer -= this.step;
        if (this.queue.length) this.dir = this.queue.shift();
        const head = this.snake[0];
        const nx = head.x + this.dir.x, ny = head.y + this.dir.y;
        const eating = nx === this.food.x && ny === this.food.y;
        const body = eating ? this.snake : this.snake.slice(0, -1);
        if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows || body.some(s => s.x === nx && s.y === ny)){
          this.dead = true; snd('noise', 180, .35, .08, -140); return;
        }
        this.snake.unshift({x:nx, y:ny});
        if (eating){
          this.score += 10;
          this.step = Math.max(.062, this.step - .0025);
          this.food = this.newFood();
          snd('square', 660, .07, .06, 260);
          if (this.snake.length >= this.cols * this.rows){ this.dead = true; return; }
        } else {
          this.snake.pop();
        }
      }
    },
    draw(){
      rect(0,0,W,H,C.bg);
      const {ox, oy, cell, cols, rows} = this;
      rect(ox-2, oy-2, cols*cell+4, rows*cell+4, '#131d30');
      // 点阵背景
      ctx.fillStyle = '#1c2a42';
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++)
        ctx.fillRect(ox + x*cell + 3, oy + y*cell + 3, 2, 2);
      // 食物
      const pulse = Math.floor(performance.now()/180)%2;
      const fx = ox + this.food.x*cell, fy = oy + this.food.y*cell;
      rect(fx+1, fy+1, 6, 6, pulse ? '#ff6b8b' : '#ffd166');
      rect(fx+2, fy+2, 2, 2, '#fff4c2');
      // 蛇
      this.snake.forEach((s, i) => {
        const x = ox + s.x*cell, y = oy + s.y*cell;
        const col = i === 0 ? '#9bff9b' : (i % 2 ? '#52c96b' : '#6ce07f');
        rect(x+1, y+1, 6, 6, col);
        if (i === 0){
          rect(x+1, y+1, 6, 2, '#d8ffd8');
          const ex = this.dir.x, ey = this.dir.y;
          const e1 = ex ? [x + (ex>0?5:1), y+2] : [x+2, y + (ey>0?5:1)];
          const e2 = ex ? [x + (ex>0?5:1), y+5] : [x+5, y + (ey>0?5:1)];
          rect(e1[0], e1[1], ex?1:2, ey?1:2, '#0e1524');
          rect(e2[0], e2[1], ex?1:2, ey?1:2, '#0e1524');
        }
      });
      hud(this.score, loadBest(0), 'LEN ' + this.snake.length);
    }
  };

  // ---------- 游戏 2：俄罗斯方块 ----------
  const SHAPES = [
    [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    [[1,1],[1,1]],
    [[0,1,0],[1,1,1],[0,0,0]],
    [[0,1,1],[1,1,0],[0,0,0]],
    [[1,1,0],[0,1,1],[0,0,0]],
    [[1,0,0],[1,1,1],[0,0,0]],
    [[0,0,1],[1,1,1],[0,0,0]]
  ];
  const PCOLORS = ['#5ce1c6','#ffd866','#c792ff','#7ce67a','#ff5c7a','#5fb4ff','#ff9e64'];
  function rotateM(m){
    const n = m.length, out = Array.from({length:n}, () => Array(n).fill(0));
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) out[x][n-1-y] = m[y][x];
    return out;
  }
  const tetrisGame = {
    name:'俄罗斯方块', en:'TETRIS', score:0,
    cols:10, rows:20, cell:10, bx:126, by:4,
    init(){
      this.score = 0; this.lines = 0; this.level = 1;
      this.board = Array.from({length:this.rows}, () => Array(this.cols).fill(-1));
      this.next = Math.floor(Math.random()*SHAPES.length);
      this.timer = 0; this.dropCd = 0; this.dead = false;
      this.moveCd = 0; this.moveDir = 0;
      this.spawn();
    },
    spawn(){
      const t = this.next;
      this.next = Math.floor(Math.random()*SHAPES.length);
      this.shape = SHAPES[t].map(r => r.slice());
      this.color = PCOLORS[t];
      this.px = Math.floor((this.cols - this.shape[0].length)/2);
      this.py = 0;
      if (this.collide(this.shape, this.px, this.py)){ this.dead = true; snd('noise',160,.4,.08,-120); }
    },
    collide(m, px, py){
      for (let y=0;y<m.length;y++) for (let x=0;x<m[y].length;x++){
        if (!m[y][x]) continue;
        const gx = px+x, gy = py+y;
        if (gx < 0 || gx >= this.cols || gy >= this.rows) return true;
        if (gy >= 0 && this.board[gy][gx] !== -1) return true;
      }
      return false;
    },
    tryRotate(){
      const m = rotateM(this.shape);
      for (const [dx,dy] of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1]]){
        if (!this.collide(m, this.px+dx, this.py+dy)){
          this.shape = m; this.px += dx; this.py += dy;
          snd('square', 420, .04, .035); return;
        }
      }
    },
    lock(){
      for (let y=0;y<this.shape.length;y++) for (let x=0;x<this.shape[y].length;x++){
        if (!this.shape[y][x]) continue;
        const gy = this.py+y, gx = this.px+x;
        if (gy < 0){ this.dead = true; snd('noise',150,.4,.08,-110); return; }
        this.board[gy][gx] = this.color;
      }
      let cleared = 0;
      for (let y = this.rows-1; y >= 0; y--){
        if (this.board[y].every(c => c !== -1)){
          this.board.splice(y,1);
          this.board.unshift(Array(this.cols).fill(-1));
          cleared++; y++;
        }
      }
      if (cleared){
        this.score += [0,100,300,500,800][cleared] * this.level;
        this.lines += cleared;
        this.level = Math.floor(this.lines/10) + 1;
        snd('square', 520 + cleared*120, .16, .07, 260);
      } else snd('square', 210, .04, .04);
      this.spawn();
    },
    update(dt){
      const interval = Math.max(.075, .68 - (this.level-1)*.055);
      this.dropCd -= dt;
      const holdDir = (input.right?1:0) - (input.left?1:0);
      if (pressed.left || pressed.right){
        const dx = pressed.left ? -1 : 1;
        if (!this.collide(this.shape, this.px+dx, this.py)){ this.px += dx; snd('tick',260,.02,.025); }
        this.moveDir = holdDir; this.moveCd = .17;
      } else if (holdDir !== 0 && this.moveDir === holdDir){
        this.moveCd -= dt;
        if (this.moveCd <= 0){
          this.moveCd = .065;
          if (!this.collide(this.shape, this.px+holdDir, this.py)) this.px += holdDir;
        }
      } else {
        this.moveDir = 0;
      }
      if (pressed.up || pressed.a) this.tryRotate();
      if (pressed.b){
        let d = 0;
        while (!this.collide(this.shape, this.px, this.py+1)){ this.py++; d++; }
        this.score += d * 2;
        snd('square', 180, .08, .05, -100);
        this.lock();
        return;
      }
      if (input.down){
        if (this.dropCd <= 0){
          if (!this.collide(this.shape, this.px, this.py+1)){ this.py++; this.score += 1; }
          else this.lock();
          this.dropCd = .045;
        }
      } else {
        this.timer += dt;
        if (this.timer >= interval){
          this.timer = 0;
          if (!this.collide(this.shape, this.px, this.py+1)) this.py++;
          else this.lock();
        }
      }
    },
    draw(){
      rect(0,0,W,H,C.bg);
      // 左侧信息面板
      rect(6, 22, 110, 182, C.panel);
      text('NEXT', 14, 28, 9, C.dim);
      rect(14, 44, 58, 44, '#101829');
      const nm = SHAPES[this.next];
      const nsize = 9;
      const nw = nm[0].length*nsize, nh = nm.length*nsize;
      const nx0 = 14 + (58-nw)/2, ny0 = 44 + (44-nh)/2;
      nm.forEach((row,y) => row.forEach((v,x) => {
        if (v) rect(nx0+x*nsize, ny0+y*nsize, nsize-1, nsize-1, PCOLORS[this.next]);
      }));
      text('LEVEL ' + this.level, 14, 98, 10, C.accent);
      text('LINES ' + String(this.lines).padStart(3,'0'), 14, 116, 10, C.text);
      text('SOFT  +1', 14, 139, 9, C.dim);
      text('A / ↑ 旋转', 14, 155, 9, C.dim);
      text('B  硬降落', 14, 171, 9, C.dim);
      // 棋盘
      const {bx,by,cell,cols,rows} = this;
      rect(bx-2, by-2, cols*cell+4, rows*cell+4, '#131d30');
      ctx.fillStyle = '#1a253a';
      for (let r=0;r<rows;r++) for (let c=0;c<cols;c++)
        ctx.fillRect(bx+c*cell+4, by+r*cell+4, 2, 2);
      // 已锁定
      for (let r=0;r<rows;r++) for (let c=0;c<cols;c++){
        const col = this.board[r][c];
        if (col !== -1) this.block(bx+c*cell, by+r*cell, col);
      }
      // 幽灵落点
      let gy = this.py;
      while (!this.collide(this.shape, this.px, gy+1)) gy++;
      if (gy !== this.py){
        this.shape.forEach((row,y) => row.forEach((v,x) => {
          if (v && gy+y >= 0) rect(bx+(this.px+x)*cell+1, by+(gy+y)*cell+1, cell-2, cell-2, 'rgba(255,255,255,.12)');
        }));
      }
      // 当前方块
      this.shape.forEach((row,y) => row.forEach((v,x) => {
        if (v && this.py+y >= 0) this.block(bx+(this.px+x)*cell, by+(this.py+y)*cell, this.color);
      }));
      hud(this.score, loadBest(1), 'LV ' + this.level);
    },
    block(x,y,col){
      const s = this.cell;
      rect(x+1,y+1,s-2,s-2,col);
      rect(x+1,y+1,s-2,2,'rgba(255,255,255,.4)');
      rect(x+1,y+s-3,s-2,2,'rgba(0,0,0,.22)');
    }
  };

  // ---------- 游戏 3：打飞机 ----------
  const planeGame = {
    name:'打飞机', en:'SKY FIGHTER', score:0,
    init(){
      this.score = 0; this.wave = 1; this.time = 0;
      this.player = {x:W/2, y:178, hp:3, inv:0, powerCd:0};
      this.bullets = []; this.enemyBullets = []; this.enemies = []; this.parts = [];
      this.stars = Array.from({length:45}, () => ({x:Math.random()*W, y:Math.random()*H, s:Math.random()*.8+.4}));
      this.spawnCd = .8; this.fireCd = 0; this.dead = false;
    },
    boom(x,y,color,count=10){
      for (let i=0;i<count;i++){
        const a = Math.random()*Math.PI*2, sp = 25 + Math.random()*90;
        this.parts.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:.25+Math.random()*.35,max:.6,color});
      }
    },
    update(dt){
      this.time += dt;
      const p = this.player;
      const spd = 130;
      let dx = (input.right?1:0) - (input.left?1:0);
      let dy = (input.down?1:0) - (input.up?1:0);
      if (dx && dy){ dx *= .707; dy *= .707; }
      p.x = Math.max(8, Math.min(W-8, p.x + dx*spd*dt));
      p.y = Math.max(26, Math.min(H-12, p.y + dy*spd*dt));
      if (p.inv > 0) p.inv -= dt;
      if (p.powerCd > 0) p.powerCd -= dt;

      // 自动主炮
      this.fireCd -= dt;
      if (this.fireCd <= 0){
        this.bullets.push({x:p.x, y:p.y-9, vx:0, vy:-260});
        this.fireCd = .16;
      }
      // A 键三向散射
      if (input.a && p.powerCd <= 0){
        p.powerCd = 1.1;
        [-1,0,1].forEach(a => this.bullets.push({x:p.x, y:p.y-8, vx:a*95, vy:-240}));
        snd('square', 760, .09, .045, -320);
      }

      // 敌机生成
      this.wave = 1 + Math.floor(this.time/25);
      this.spawnCd -= dt;
      if (this.spawnCd <= 0){
        const type = Math.random() < Math.min(.15 + this.wave*.05, .45) ? (Math.random()<.4?2:1) : 0;
        const e = {type, x: 18 + Math.random()*(W-36), y:-12, t:0,
          hp: type===0?1:type===1?2:5,
          vy: type===0? 52+Math.random()*38+this.wave*5 : type===1? 60+this.wave*4 : 36+this.wave*3,
          fire: .6+Math.random()*1.2, baseX:0};
        if (type === 1) e.baseX = e.x;
        this.enemies.push(e);
        this.spawnCd = Math.max(.32, .92 - this.wave*.08) * (.7 + Math.random()*.6);
      }

      // 子弹
      for (let i=this.bullets.length-1;i>=0;i--){
        const b = this.bullets[i];
        b.x += b.vx*dt; b.y += b.vy*dt;
        if (b.y < -10 || b.x < -10 || b.x > W+10) this.bullets.splice(i,1);
      }
      for (let i=this.enemyBullets.length-1;i>=0;i--){
        const b = this.enemyBullets[i];
        b.x += b.vx*dt; b.y += b.vy*dt;
        if (b.y > H+10 || b.x < -10 || b.x > W+10) this.enemyBullets.splice(i,1);
        else if (p.inv <= 0 && Math.abs(b.x-p.x)<7 && Math.abs(b.y-p.y)<7){
          this.enemyBullets.splice(i,1); this.hurt();
        }
      }
      // 敌机
      for (let i=this.enemies.length-1;i>=0;i--){
        const e = this.enemies[i];
        e.t += dt; e.y += e.vy*dt;
        if (e.type === 1) e.x = e.baseX + Math.sin(e.t*4)*48;
        if (e.type >= 1 || (e.type === 0 && Math.random()<.004)){
          e.fire -= dt;
          if (e.fire <= 0 && e.y > 10 && e.y < H-40){
            if (e.type === 2){
              this.enemyBullets.push({x:e.x-5,y:e.y+8,vx:-35,vy:105});
              this.enemyBullets.push({x:e.x+5,y:e.y+8,vx:35,vy:105});
            } else this.enemyBullets.push({x:e.x,y:e.y+8,vx:0,vy:110});
            e.fire = e.type === 2 ? 1.1 : 1.7;
          }
        }
        // 被子弹击中
        let killed = false;
        for (let j=this.bullets.length-1;j>=0;j--){
          const b = this.bullets[j];
          if (Math.abs(b.x-e.x) < (e.type===2?11:8) && Math.abs(b.y-e.y) < (e.type===2?10:8)){
            this.bullets.splice(j,1); e.hp--;
            this.boom(b.x,b.y,'#ffe28a',3);
            if (e.hp <= 0){
              this.score += e.type===0?100:e.type===1?150:400;
              this.boom(e.x,e.y, e.type===2?'#ff9e64':'#ff5c7a', e.type===2?22:12);
              snd('noise', 260, .16, .055, -180);
              this.enemies.splice(i,1); killed = true;
            } else snd('tick', 340, .04, .03);
            break;
          }
        }
        if (killed) continue;
        // 撞玩家或飞出
        if (e.y > H+16) this.enemies.splice(i,1);
        else if (p.inv <= 0 && Math.abs(e.x-p.x)<11 && Math.abs(e.y-p.y)<11){
          this.boom(e.x,e.y,'#ff5c7a',14);
          this.enemies.splice(i,1);
          this.hurt();
        }
      }
      // 粒子
      for (let i=this.parts.length-1;i>=0;i--){
        const q = this.parts[i];
        q.x += q.vx*dt; q.y += q.vy*dt; q.life -= dt;
        if (q.life <= 0) this.parts.splice(i,1);
      }
      // 星星
      this.stars.forEach(s => { s.y += (14+s.s*36)*dt; if (s.y > H){ s.y = -2; s.x = Math.random()*W; } });
    },
    hurt(){
      const p = this.player;
      p.hp--; p.inv = 1.6;
      this.boom(p.x,p.y,'#ffd166',18);
      snd('noise', 140, .3, .09, -100);
      if (p.hp <= 0){ this.dead = true; this.boom(p.x,p.y,'#ff5c7a',30); }
      else { vibrate(35); shake = 3; }
    },
    draw(){
      rect(0,0,W,H,C.bg);
      // 滚动地面线
      const off = (this.time*36)%24;
      for (let y = -24 + off; y < H; y += 24) rect(0, y, W, 1, '#162238');
      this.stars.forEach(s => rect(s.x, s.y, s.s*2, s.s*2, '#4a5e86'));
      // 粒子
      this.parts.forEach(q => rect(q.x, q.y, 2, 2, q.color));
      // 子弹
      this.bullets.forEach(b => rect(b.x-1, b.y-3, 2, 6, '#ffe27a'));
      this.enemyBullets.forEach(b => rect(b.x-1, b.y-3, 3, 6, '#ff6b8b'));
      // 敌机
      this.enemies.forEach(e => {
        if (e.type === 0){
          rect(e.x-7,e.y-3,14,6,'#ff6b8b');
          rect(e.x-3,e.y-6,6,4,'#ff98ad');
          rect(e.x-9,e.y+2,4,3,'#c93f5c'); rect(e.x+5,e.y+2,4,3,'#c93f5c');
        } else if (e.type === 1){
          rect(e.x-8,e.y-6,16,10,'#c792ff');
          rect(e.x-4,e.y-9,8,4,'#e4ccff');
          rect(e.x-12,e.y+1,5,4,'#8a5cc7'); rect(e.x+7,e.y+1,5,4,'#8a5cc7');
        } else {
          rect(e.x-12,e.y-8,24,14,'#ff9e64');
          rect(e.x-6,e.y-12,12,5,'#ffd1a8');
          rect(e.x-15,e.y+2,6,5,'#c96a3a'); rect(e.x+9,e.y+2,6,5,'#c96a3a');
          rect(e.x-4,e.y-4,8,5,'#5ce1c6');
        }
      });
      // 玩家
      const p = this.player;
      if (p.inv <= 0 || Math.floor(performance.now()/90)%2===0){
        rect(p.x-2,p.y-10,4,12,'#e8eefc');
        rect(p.x-8,p.y-2,16,7,'#5ce1c6');
        rect(p.x-12,p.y+2,6,5,'#2ca8c9'); rect(p.x+6,p.y+2,6,5,'#2ca8c9');
        rect(p.x-4,p.y-5,8,6,'#5fb4ff');
        rect(p.x-1,p.y+5,2,4,'#ffd866');
      }
      // 武器能量条
      const ratio = 1 - Math.max(0,p.powerCd)/1.1;
      rect(6, 200, 76, 4, '#24304a');
      rect(6, 200, 76*ratio, 4, ratio>=1 ? C.hi : C.accent);
      text('A 散射', 88, 195, 9, C.dim);
      hud(this.score, loadBest(2), 'WAVE ' + this.wave + '  ' + '♥'.repeat(Math.max(0,p.hp)));
    }
  };

  // ---------- 系统状态 ----------
  const MENU = [snakeGame, tetrisGame, planeGame];
  let mode = 'menu', menuIndex = 0, current = 0;
  const ICONS = ['snake','tetris','plane'];

  function drawIcon(type, x, y, sel){
    const col = sel ? C.hi : C.accent;
    ctx.save(); ctx.translate(x, y);
    if (type === 'snake'){
      rect(0,10,8,8,col); rect(8,10,8,8,col); rect(16,10,8,8,col);
      rect(16,2,8,8,col); rect(24,2,8,8,col);
      rect(28,3,2,2,C.bg);
      rect(36,18,5,5,'#ff6b8b');
    } else if (type === 'tetris'){
      rect(0,8,8,8,col); rect(8,8,8,8,col); rect(16,8,8,8,col);
      rect(8,0,8,8,col); rect(24,14,8,8,C.purple); rect(32,14,8,8,C.purple);
      rect(24,22,8,8,C.purple); rect(32,22,8,8,C.purple);
    } else {
      rect(18,0,4,12,col);
      rect(8,10,24,8,col);
      rect(0,16,8,6,'#5fb4ff'); rect(32,16,8,6,'#5fb4ff');
      rect(16,18,4,8,'#ffd866');
    }
    ctx.restore();
  }
  function drawMenu(){
    rect(0,0,W,H,C.bg);
    // 标题
    rect(0,0,W,42,'#151f33');
    rect(0,41,W,1,C.accent);
    text('POCKET·8', W/2, 8, 20, C.hi, 'center');
    text('SELECT A GAME', W/2, 30, 9, C.dim, 'center');
    MENU.forEach((g, i) => {
      const top = 54 + i*44;
      const sel = i === menuIndex;
      rect(12, top, W-24, 38, sel ? '#1f2c47' : '#141c2d');
      if (sel){
        rect(12, top, 3, 38, C.hi);
        rect(W-15, top, 3, 38, C.hi);
      }
      drawIcon(ICONS[i], 22, top+6, sel);
      text(g.name, 76, top+5, 12, sel ? C.hi : C.text);
      text('HI ' + String(loadBest(i)).padStart(5,'0'), W-20, top+8, 9, sel ? C.accent : C.dim, 'right');
      text(g.en + '  ♪ ' + ['GROOVE','BLOCK BEAT','SKY MARCH'][i], 76, top+23, 8, C.dim);
    });
    const blink = Math.floor(performance.now()/500)%2;
    text(blink ? '▶ A / START 开始游戏' : '  A / START 开始游戏', W/2, 192, 9, C.hi, 'center');
  }

  function startGame(i){
    current = i;
    MENU[i].init();
    mode = 'playing';
    setMusic(currentTrack());
    snd('square', 520, .07, .05, 240);
  }
  function gotoMenu(){
    mode = 'menu';
    menuIndex = current;
    setMusic(currentTrack());
    snd('tick', 330, .06, .04);
  }

  // ---------- 主循环 ----------
  let last = performance.now();
  function frame(now){
    let dt = (now - last)/1000;
    last = now;
    if (dt > .1) dt = .1;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(SCALE,0,0,SCALE,0,0);
    if (shake > 0){
      ctx.translate((Math.random()-.5)*shake*2, (Math.random()-.5)*shake*2);
      shake = Math.max(0, shake - dt*26);
    }
    musicTick(dt);

    if (mode === 'menu'){
      if (pressed.up){ menuIndex = (menuIndex + MENU.length - 1) % MENU.length; snd('tick', 500, .04, .04); }
      if (pressed.down){ menuIndex = (menuIndex + 1) % MENU.length; snd('tick', 500, .04, .04); }
      if (pressed.a || pressed.start) startGame(menuIndex);
      drawMenu();
    } else {
      const g = MENU[current];
      if (mode === 'playing'){
        if (pressed.start){ mode = 'paused'; snd('tick', 360, .05, .04); }
        else if (pressed.select){ gotoMenu(); }
        else {
          g.update(dt);
          if (g.dead){
            mode = 'gameover';
            setMusic(null);
            gameOverFeedback();
            const b = loadBest(current);
            if (g.score > b){ saveBest(current, g.score); }
          }
        }
      } else if (mode === 'paused'){
        if (pressed.start) mode = 'playing';
        else if (pressed.select) gotoMenu();
      } else if (mode === 'gameover'){
        if (pressed.a || pressed.start) startGame(current);
        else if (pressed.select) gotoMenu();
      }
      g.draw();
      if (mode === 'paused') overlay('PAUSED', 'START 继续 · SELECT 返回', false);
      if (mode === 'gameover') overlay('GAME OVER', 'SCORE ' + g.score + '  ·  A 重来 / SELECT 菜单', true);
    }

    KEYS.forEach(k => pressed[k] = false);
    requestAnimationFrame(frame);
  }
  setMusic('menu');
  requestAnimationFrame(frame);

  // ---------- 自适应缩放 ----------
  function fit(){
    const s = Math.min(window.innerWidth/422, (window.innerHeight-20)/700, 1.2);
    document.getElementById('stage').style.transform = 'scale(' + Math.max(.45, s) + ')';
  }
  window.addEventListener('resize', fit);
  fit();
})();
