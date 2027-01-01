/**
 * 공통 테마 전환(라이트/다크/시스템), 글꼴 설정, 규칙 스텝 슬라이드, 나만 보는 펜 주석 도구
 */
(function () {
  const THEME_KEY = 'mathgames_theme';
  const FONT_KEY = 'mathgames_font';
  const mq = window.matchMedia('(prefers-color-scheme: dark)');

  function getSavedMode() {
    try {
      const val = localStorage.getItem(THEME_KEY);
      if (val === 'light' || val === 'dark' || val === 'system') return val;
    } catch {}
    return 'system';
  }

  function getSavedFont() {
    try {
      const val = localStorage.getItem(FONT_KEY);
      if (val === 'gmarket' || val === 'pretendard' || val === 'malang' || val === 'system') return val;
    } catch {}
    return 'gmarket';
  }

  function resolveTheme(mode) {
    if (mode === 'system') return mq.matches ? 'dark' : 'light';
    return mode;
  }

  function applyTheme(mode) {
    const resolved = resolveTheme(mode);
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-theme-mode', mode);
    document.querySelectorAll('.theme-sw-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themeMode === mode);
    });
  }

  function applyFont(fontKey) {
    document.documentElement.setAttribute('data-font', fontKey);
    document.querySelectorAll('.font-opt-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.fontKey === fontKey);
    });
  }

  function setMode(mode) {
    const prevResolved = document.documentElement.getAttribute('data-theme') || resolveTheme(getSavedMode());
    const nextResolved = resolveTheme(mode);

    try { localStorage.setItem(THEME_KEY, mode); } catch {}

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prevResolved === nextResolved || reduceMotion || typeof document.startViewTransition !== 'function') {
      applyTheme(mode);
      return;
    }

    const toDark = nextResolved === 'dark';
    const root = document.documentElement;
    root.classList.remove('vt-to-dark', 'vt-to-light');
    root.classList.add(toDark ? 'vt-to-dark' : 'vt-to-light');

    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const endRadius = Math.ceil(Math.hypot(cx, cy));
    root.style.setProperty('--vt-x', `${cx}px`);
    root.style.setProperty('--vt-y', `${cy}px`);
    root.style.setProperty('--vt-r', `${endRadius}px`);

    const transition = document.startViewTransition(() => applyTheme(mode));
    transition.finished.finally(() => {
      root.classList.remove('vt-to-dark', 'vt-to-light');
    });
  }

  function setFont(fontKey) {
    try { localStorage.setItem(FONT_KEY, fontKey); } catch {}
    applyFont(fontKey);
  }

  // 초기 페인트 전 즉시 적용
  applyTheme(getSavedMode());
  applyFont(getSavedFont());

  mq.addEventListener('change', () => {
    if (getSavedMode() === 'system') applyTheme('system');
  });

  // 테마 + 글꼴 설정 바
  function mountSwitcher() {
    if (document.getElementById('theme-switcher')) return;
    const bar = document.createElement('div');
    bar.id = 'theme-switcher';
    bar.className = 'theme-switcher';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '테마 및 글꼴 설정');

    const modes = [
      { key: 'light', label: '라이트' },
      { key: 'dark', label: '다크' },
      { key: 'system', label: '시스템' },
    ];
    const current = getSavedMode();
    modes.forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `theme-sw-btn${current === m.key ? ' active' : ''}`;
      btn.dataset.themeMode = m.key;
      btn.textContent = m.label;
      btn.addEventListener('click', () => setMode(m.key));
      bar.appendChild(btn);
    });

    const fontBtn = document.createElement('button');
    fontBtn.type = 'button';
    fontBtn.className = 'theme-sw-btn font-toggle-btn';
    fontBtn.textContent = '글꼴';
    bar.appendChild(fontBtn);

    const fontPop = document.createElement('div');
    fontPop.id = 'font-popover';
    fontPop.className = 'font-popover hidden';
    const fonts = [
      { key: 'gmarket', label: '지마켓 + 프리텐다드' },
      { key: 'pretendard', label: '프리텐다드 전체' },
      { key: 'malang', label: '한컴 말랑말랑' },
      { key: 'system', label: '시스템 기본' },
    ];
    const curFont = getSavedFont();
    fonts.forEach((f) => {
      const opt = document.createElement('button');
      opt.type = 'button';
      opt.className = `font-opt-btn${curFont === f.key ? ' active' : ''}`;
      opt.dataset.fontKey = f.key;
      opt.textContent = f.label;
      opt.addEventListener('click', () => {
        setFont(f.key);
        fontPop.classList.add('hidden');
      });
      fontPop.appendChild(opt);
    });

    fontBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fontPop.classList.toggle('hidden');
    });
    document.addEventListener('click', (e) => {
      if (!fontPop.contains(e.target) && e.target !== fontBtn) {
        fontPop.classList.add('hidden');
      }
    });

    document.body.appendChild(bar);
    document.body.appendChild(fontPop);
  }

  // 게임 입장 시 규칙 스텝별 슬라이드 모달
  function mountRulesIntro() {
    const panelRules = document.getElementById('panel-rules');
    const sourceCard = panelRules ? panelRules.querySelector('.rules-card') : null;
    if (!sourceCard || document.getElementById('rules-intro-overlay')) return;

    const isMpRoom = new URLSearchParams(window.location.search).has('room');
    const items = Array.from(sourceCard.querySelectorAll('.rule-item'));
    const slides = items.length > 0
      ? items.map((el) => ({
          tag: el.querySelector('.rule-tag')?.textContent || '규칙',
          text: el.querySelector('p')?.innerHTML || el.innerHTML,
        }))
      : [{ tag: '규칙', text: sourceCard.innerHTML }];

    let idx = 0;

    const overlay = document.createElement('div');
    overlay.id = 'rules-intro-overlay';
    overlay.className = 'rules-intro-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '게임 규칙 안내');

    const card = document.createElement('div');
    card.className = 'rules-intro-card';

    card.innerHTML = `
      <div class="rules-intro-head">
        <div>
          <span class="rules-intro-tag" data-role="step-tag">규칙 1 / ${slides.length}</span>
          <h2 class="rules-intro-title">${document.querySelector('h1')?.textContent || '게임 규칙'}</h2>
        </div>
        <button type="button" class="rules-intro-skip" data-act="skip">건너뛰기</button>
      </div>
      <div class="rules-slide-box">
        <span class="rules-slide-label" data-role="slide-label"></span>
        <p class="rules-slide-text" data-role="slide-text"></p>
      </div>
      <div class="rules-dots" data-role="dots"></div>
      <div class="rules-intro-foot">
        <button type="button" class="rules-intro-btn ghost" data-act="prev">이전</button>
        <button type="button" class="rules-intro-btn primary" data-act="next">다음</button>
      </div>
    `;

    const stepTag = card.querySelector('[data-role="step-tag"]');
    const slideLabel = card.querySelector('[data-role="slide-label"]');
    const slideText = card.querySelector('[data-role="slide-text"]');
    const dotsEl = card.querySelector('[data-role="dots"]');
    const prevBtn = card.querySelector('[data-act="prev"]');
    const nextBtn = card.querySelector('[data-act="next"]');

    function renderSlide() {
      const s = slides[idx];
      stepTag.textContent = `규칙 ${idx + 1} / ${slides.length}`;
      slideLabel.textContent = s.tag;
      slideText.innerHTML = s.text;
      prevBtn.disabled = idx === 0;
      const isLast = idx === slides.length - 1;
      nextBtn.textContent = isLast
        ? (isMpRoom ? '확인 · 경기 설정으로' : '확인 · 게임 시작')
        : '다음';

      dotsEl.innerHTML = slides
        .map((_, i) => `<span class="rules-dot${i === idx ? ' active' : ''}" data-dot="${i}"></span>`)
        .join('');
    }

    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="skip"]')) {
        overlay.remove();
        return;
      }
      if (e.target.closest('[data-act="prev"]') && idx > 0) {
        idx -= 1;
        renderSlide();
        return;
      }
      if (e.target.closest('[data-act="next"]')) {
        if (idx < slides.length - 1) {
          idx += 1;
          renderSlide();
        } else {
          overlay.remove();
        }
        return;
      }
      const dot = e.target.closest('[data-dot]');
      if (dot) {
        idx = Number(dot.dataset.dot);
        renderSlide();
      }
    });

    renderSlide();
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  // 나만 보는 로컬 펜 주석 도구 (게임 페이지 전용)
  function mountPenOverlay() {
    if (!document.getElementById('panel-play') || document.getElementById('pen-canvas')) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'pen-canvas';
    canvas.className = 'pen-canvas';
    document.body.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    function resizeCanvas() {
      const ratio = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      let snap = null;
      if (canvas.width > 0 && canvas.height > 0) {
        snap = document.createElement('canvas');
        snap.width = canvas.width;
        snap.height = canvas.height;
        snap.getContext('2d').drawImage(canvas, 0, 0);
      }
      canvas.width = Math.floor(w * ratio);
      canvas.height = Math.floor(h * ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (snap) ctx.drawImage(snap, 0, 0, w, h);
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    let active = false;
    let drawing = false;
    let erasing = false;
    let color = '#dc2626';
    let width = 3;

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.id = 'pen-toggle-btn';
    toggleBtn.className = 'pen-toggle-btn';
    toggleBtn.setAttribute('aria-label', '펜 주석 켜기/끄기');
    toggleBtn.title = '펜 주석';
    toggleBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 20h9"></path>
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
      </svg>
    `;

    // 난이도/옵션 바(.setup-strip) 옆에 배치 (없으면 우측 하단 fallback)
    const setupStrip = document.querySelector('.setup-strip');
    if (setupStrip) {
      toggleBtn.classList.add('inline-in-strip');
      setupStrip.appendChild(toggleBtn);
    } else {
      document.body.appendChild(toggleBtn);
    }

    const toolbar = document.createElement('div');
    toolbar.id = 'pen-toolbar';
    toolbar.className = 'pen-toolbar hidden';
    const colors = ['#0f172a', '#dc2626', '#0284c7', '#16a34a', '#eab308'];
    toolbar.innerHTML = `
      <div class="pen-swatches">
        ${colors.map((c) => `<button type="button" class="pen-swatch${c === color ? ' active' : ''}" data-color="${c}" style="background:${c};" aria-label="펜 색상"></button>`).join('')}
      </div>
      <button type="button" class="pen-tool-btn" data-act="eraser">지우개</button>
      <button type="button" class="pen-tool-btn" data-act="clear">전체 삭제</button>
      <button type="button" class="pen-tool-btn" data-act="close">끄기</button>
    `;
    document.body.appendChild(toolbar);

    function setActive(on) {
      active = on;
      canvas.classList.toggle('active', on);
      toolbar.classList.toggle('hidden', !on);
      toggleBtn.classList.toggle('active', on);
      toggleBtn.setAttribute('aria-pressed', String(on));
    }

    toggleBtn.addEventListener('click', () => setActive(!active));
    toolbar.addEventListener('click', (e) => {
      const sw = e.target.closest('[data-color]');
      if (sw) {
        color = sw.dataset.color;
        erasing = false;
        toolbar.querySelectorAll('.pen-swatch').forEach((b) => b.classList.toggle('active', b === sw));
        toolbar.querySelector('[data-act="eraser"]').classList.remove('active');
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'eraser') {
        erasing = !erasing;
        toolbar.querySelector('[data-act="eraser"]').classList.toggle('active', erasing);
      } else if (act === 'clear') {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      } else if (act === 'close') {
        setActive(false);
      }
    });

    function getPos(e) {
      return { x: e.clientX, y: e.clientY };
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (!active) return;
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (erasing) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = 22;
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || !active) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      ctx.closePath();
    };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);
  }

  function initDom() {
    mountSwitcher();
    mountRulesIntro();
    mountPenOverlay();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDom);
  } else {
    initDom();
  }
})();
