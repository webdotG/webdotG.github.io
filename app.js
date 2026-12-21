// Keeps the original behaviour: constant gentle flow, mouse leaves a fading
// trail, a smoothed "light" follows the cursor, clicks send a ripple pulse.
// The canvas is a fixed, pointer-events:none layer behind the page content.
(function(){
  const canvas = document.getElementById('bg');
  if(!canvas) return;

  const english = document.documentElement.lang === 'en';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function setMotionEnabled(enabled){
    document.documentElement.dataset.motion = enabled ? 'on' : 'off';
    window.dispatchEvent(new Event('portfolio-motion-change'));
  }

  const gl = canvas.getContext('webgl', { antialias:false, alpha:false, premultipliedAlpha:false, preserveDrawingBuffer:true });
  if(!gl){
    canvas.style.background = '#0a0b10';
    setMotionEnabled(false);
    return;
  }

  const TRAIL_MAX = 24, RIPPLE_MAX = 6;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  function sh(type, src){
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vsrc, fsrc){
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsrc));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsrc));
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const progs = window.SHADERS.map(s => {
    const prog = program(window.VERT, s.frag);
    const u = {};
    ['u_res','u_time','u_mouse','u_pointer','u_energy','u_trail','u_trailLen','u_ripple','u_rippleLen']
      .forEach(n => u[n] = gl.getUniformLocation(prog, n));
    return { prog, u };
  });

  let current = 0;
  let W = 0, H = 0;
  let clockOrigin = performance.now();
  let frameId, lastFrame;
  let paused = false;
  const pausedFrames = new Map();
  const animationTime = now => (now-clockOrigin)/1000;

  let mx = -1e4, my = -1e4, smx = 0, smy = 0, energy = 0;
  let lastMoveX = 0, lastMoveY = 0, lastMoveT = performance.now();

  const trail = [], ripples = [];
  const trailBuf  = new Float32Array(TRAIL_MAX*3);
  const rippleBuf = new Float32Array(RIPPLE_MAX*3);

  function resize(w = Math.floor(innerWidth * DPR), h = Math.floor(innerHeight * DPR)){
    if(w===W && h===H) return;
    W=w; H=h; canvas.width=w; canvas.height=h;
    gl.viewport(0,0,w,h);
  }

  function toGL(cx, cy){ return [cx*DPR, (innerHeight - cy)*DPR]; }
  function onMove(cx, cy){
    if(paused) return;
    const [gx, gy] = toGL(cx, cy);
    mx = gx; my = gy;
    const now = performance.now();
    const dt = Math.max(now - lastMoveT, 1)/1000;
    const sp = Math.hypot(gx-lastMoveX, gy-lastMoveY)/dt;
    energy = Math.min(1, energy + Math.min(sp/(H*2.2), 0.18));
    lastMoveX=gx; lastMoveY=gy; lastMoveT=now;
    const last = trail[trail.length-1];
    if(!last || Math.hypot(gx-last.x, gy-last.y) > 0.012*H){
      trail.push({ x:gx, y:gy, t:animationTime(now) });
      if(trail.length > TRAIL_MAX) trail.shift();
    }
  }
  function onDown(cx, cy){
    const [gx, gy] = toGL(cx, cy);
    ripples.push({ x:gx, y:gy, t:animationTime(performance.now()) });
    if(ripples.length > RIPPLE_MAX) ripples.shift();
    energy = Math.min(1, energy + 0.55);
  }

  window.addEventListener('pointermove', e => onMove(e.clientX, e.clientY), { passive:true });
  // window.addEventListener('pointerdown', e => {
  //   if(e.target.closest('a, button, input, textarea, label, .no-ripple')) return;
  //   onDown(e.clientX, e.clientY);
  // }, { passive:true });
// ---- Мобильный импульс: двойной тап ----
let lastTapTime = 0;
let tapTimeout = null;
let isMobileDoubleTap = false;

function isMobile() {
  return window.innerWidth <= 600;
}

window.addEventListener('pointerdown', e => {
  if(paused) return;
  if (e.target.closest('a, button, input, textarea, label, .no-ripple')) return;
  
  if (isMobile()) {
    const now = performance.now();
    const delta = now - lastTapTime;
    lastTapTime = now;
    
    if (delta <= 300 && delta > 0) {
      // Двойной тап!
      if (tapTimeout) {
        clearTimeout(tapTimeout);
        tapTimeout = null;
      }
      onDown(e.clientX, e.clientY);
      isMobileDoubleTap = true;
    } else {
      // Первый тап — ждём второй
      isMobileDoubleTap = false;
      if (tapTimeout) {
        clearTimeout(tapTimeout);
        tapTimeout = null;
      }
      tapTimeout = setTimeout(() => {
        // Второго тапа не было — ничего не делаем
        tapTimeout = null;
      }, 300);
    }
  } else {
    // Десктоп: сразу
    onDown(e.clientX, e.clientY);
  }
}, { passive:true });

// Сброс при убирании пальца (на случай, если таймер ещё висит)
window.addEventListener('pointerup', () => {
  // Не сбрасываем lastTapTime, чтобы double-tap работал корректно
}, { passive:true });

  function render(){
    resize();
    const time = animationTime(performance.now());
    if(mx < -1e3){ smx = W*0.5; smy = H*0.5; }
    smx += (mx - smx)*0.08;
    smy += (my - smy)*0.08;
    energy *= 0.965;

    while(trail.length && time - trail[0].t > 1.2) trail.shift();
    const tc = Math.min(trail.length, TRAIL_MAX);
    for(let i=0;i<tc;i++){ const p = trail[trail.length - tc + i]; trailBuf[i*3]=p.x; trailBuf[i*3+1]=p.y; trailBuf[i*3+2]=p.t; }
    while(ripples.length && time - ripples[0].t > 2.5) ripples.shift();
    const rc = Math.min(ripples.length, RIPPLE_MAX);
    for(let i=0;i<rc;i++){ const r = ripples[ripples.length - rc + i]; rippleBuf[i*3]=r.x; rippleBuf[i*3+1]=r.y; rippleBuf[i*3+2]=r.t; }

    drawFrame({
      shader:current, width:W, height:H, time, mx, my, smx, smy, energy,
      trailData:trailBuf, trailCount:tc, rippleData:rippleBuf, rippleCount:rc
    });
    frameId = requestAnimationFrame(render);
  }

  function drawFrame(frame){
    const { prog, u } = progs[frame.shader];
    gl.useProgram(prog);
    gl.uniform2f(u.u_res, frame.width, frame.height);
    gl.uniform1f(u.u_time, frame.time);
    gl.uniform2f(u.u_mouse, frame.mx<-1e3? frame.width*0.5 : frame.mx, frame.my<-1e3? frame.height*0.5 : frame.my);
    gl.uniform2f(u.u_pointer, frame.smx, frame.smy);
    gl.uniform1f(u.u_energy, frame.energy);
    gl.uniform3fv(u.u_trail, frame.trailData);
    gl.uniform1i(u.u_trailLen, frame.trailCount);
    gl.uniform3fv(u.u_ripple, frame.rippleData);
    gl.uniform1i(u.u_rippleLen, frame.rippleCount);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    lastFrame = frame;
  }

  function drawPausedTheme(){
    const previous = pausedFrames.get(lastFrame.shader);
    const snapshot = pausedFrames.get(current) ?? { ...previous, shader:current };
    pausedFrames.set(current, snapshot);
    resize(snapshot.width, snapshot.height);
    drawFrame(snapshot);
  }

  function restorePoints(points, data, count){
    points.length = 0;
    for(let i=0; i<count; i++){
      const offset = i*3;
      points.push({ x:data[offset], y:data[offset+1], t:data[offset+2] });
    }
  }

  // ---- optional background switcher (any [data-bg-cycle] button) ----
  const cycleBtn = document.querySelector('[data-bg-cycle]');
  const labelEl  = document.querySelector('[data-bg-label]');
  function setLabel(){
    const shader = window.SHADERS[current];
    if(labelEl) labelEl.textContent = shader.name;
    if(cycleBtn) cycleBtn.setAttribute('aria-label', (english ? 'Theme: ' : 'Сменить фон. Текущий фон: ') + shader.name);
    const hint = document.getElementById('wpHint');
    if(hint) hint.textContent = shader.hint;
  }
  function select(i){
    current = ((i % progs.length) + progs.length) % progs.length;
    if(paused && current !== lastFrame.shader) drawPausedTheme();
    setLabel();
    try { localStorage.setItem('portfolio.bg', String(current)); } catch(e){}
  }
  if(cycleBtn){
    cycleBtn.hidden = false;
    cycleBtn.addEventListener('click', () => select(current + 1));
    cycleBtn.addEventListener('keydown', e => {
      if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const n = Number(e.key);
      if(Number.isInteger(n) && n>=1 && n<=progs.length) select(n-1);
    });
  }

  let saved = 0;
  try { saved = parseInt(localStorage.getItem('portfolio.bg')||'0', 10) || 0; } catch(e){}
  if(saved<0 || saved>=progs.length) saved = 0;

  const playbackBtn = document.querySelector('[data-bg-playback]');
  function setPaused(nextPaused){
    if(paused === nextPaused) return;
    const now = performance.now();
    paused = nextPaused;
    if(paused){
      lastTapTime = 0;
      cancelAnimationFrame(frameId);
      pausedFrames.set(lastFrame.shader, {
        ...lastFrame,
        trailData:lastFrame.trailData.slice(),
        rippleData:lastFrame.rippleData.slice()
      });
      if(current !== lastFrame.shader){
        drawPausedTheme();
      }
    } else {
      const frame = pausedFrames.get(current);
      clockOrigin = now - frame.time*1000;
      ({ mx, my, smx, smy, energy } = frame);
      restorePoints(trail, frame.trailData, frame.trailCount);
      restorePoints(ripples, frame.rippleData, frame.rippleCount);
      lastMoveX = mx < -1e3 ? 0 : mx;
      lastMoveY = my < -1e3 ? 0 : my;
      lastMoveT = now;
      frameId = requestAnimationFrame(render);
    }

    setMotionEnabled(!paused);
    if(playbackBtn){
      playbackBtn.querySelector('[data-bg-pause-icon]').toggleAttribute('hidden', paused);
      playbackBtn.querySelector('[data-bg-play-icon]').toggleAttribute('hidden', !paused);
      const pauseLabel = english ? 'Pause animation' : 'Приостановить анимацию и эффекты фона';
      const playLabel = english ? 'Play animation' : 'Продолжить анимацию и эффекты фона';
      playbackBtn.setAttribute('aria-label', paused ? playLabel : pauseLabel);
    }
  }

  resize();
  select(saved);
  render();
  if(reducedMotion.matches) setPaused(true);
  else setMotionEnabled(true);

  reducedMotion.addEventListener('change', e => {
    if(e.matches) setPaused(true);
  });

  if(playbackBtn){
    playbackBtn.hidden = false;
    playbackBtn.addEventListener('click', () => setPaused(!paused));
  }
})();

(function(){
  const backToTop = document.querySelector('[data-back-to-top]');
  if(backToTop){
    function updateBackToTop(){
      backToTop.hidden = window.scrollY < window.innerHeight * 0.75;
    }

    backToTop.addEventListener('click', e => {
      if(e.defaultPrevented || e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

      e.preventDefault();
      if(window.location.hash){
        window.history.pushState(window.history.state, '', window.location.pathname + window.location.search);
      }
      document.getElementById('top').focus({ preventScroll:true });
      window.scrollTo(0, 0);
    });

    window.addEventListener('scroll', updateBackToTop, { passive:true });
    window.addEventListener('resize', updateBackToTop);
    window.addEventListener('pageshow', updateBackToTop);
    updateBackToTop();
  }

  const menuButton = document.querySelector('[data-nav-menu]');
  if(!menuButton) return;

  const menu = document.getElementById(menuButton.getAttribute('aria-controls'));
  if(!menu) return;
  menuButton.hidden = false;
  menuButton.closest('nav').setAttribute('data-menu-ready', '');
  const mobile = window.matchMedia('(max-width: 900px)');
  const menuIsOpen = () => menuButton.getAttribute('aria-expanded') === 'true';
  const closeMenu = () => menuButton.setAttribute('aria-expanded', 'false');

  menuButton.addEventListener('click', () => {
    menuButton.setAttribute('aria-expanded', String(!menuIsOpen()));
  });
  document.addEventListener('click', e => {
    if(menuIsOpen() && !menuButton.contains(e.target) &&
        (!menu.contains(e.target) || e.target.closest('a'))){
      closeMenu();
    }
  });
  document.addEventListener('keydown', e => {
    if(e.key === 'Escape' && menuIsOpen()){
      closeMenu();
      menuButton.focus();
    }
  });
  mobile.addEventListener('change', closeMenu);
})();
