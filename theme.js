/**
 * 공통 테마 전환 스크립트 (라이트 / 다크 / 시스템)
 */
(function () {
  const STORAGE_KEY = 'mathgames_theme';
  const mq = window.matchMedia('(prefers-color-scheme: dark)');

  function getSavedMode() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      if (val === 'light' || val === 'dark' || val === 'system') return val;
    } catch {}
    return 'system';
  }

  function resolveTheme(mode) {
    if (mode === 'system') {
      return mq.matches ? 'dark' : 'light';
    }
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

  function setMode(mode) {
    const prevResolved = document.documentElement.getAttribute('data-theme') || resolveTheme(getSavedMode());
    const nextResolved = resolveTheme(mode);

    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {}

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (
      prevResolved === nextResolved ||
      reduceMotion ||
      typeof document.startViewTransition !== 'function'
    ) {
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

    const transition = document.startViewTransition(() => {
      applyTheme(mode);
    });

    transition.finished.finally(() => {
      root.classList.remove('vt-to-dark', 'vt-to-light');
    });
  }

  // 초기 페인트 전 즉시 적용
  applyTheme(getSavedMode());

  mq.addEventListener('change', () => {
    if (getSavedMode() === 'system') {
      applyTheme('system');
    }
  });

  function mountSwitcher() {
    if (document.getElementById('theme-switcher')) return;
    const bar = document.createElement('div');
    bar.id = 'theme-switcher';
    bar.className = 'theme-switcher';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', '테마 선택');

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

    document.body.appendChild(bar);
  }

  function mountRulesIntro() {
    const panelRules = document.getElementById('panel-rules');
    const sourceCard = panelRules ? panelRules.querySelector('.rules-card') : null;
    if (!sourceCard || document.getElementById('rules-intro-overlay')) return;

    const isMpRoom = new URLSearchParams(window.location.search).has('room');
    const overlay = document.createElement('div');
    overlay.id = 'rules-intro-overlay';
    overlay.className = 'rules-intro-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '게임 규칙 안내');

    const card = document.createElement('div');
    card.className = 'rules-intro-card';

    const head = document.createElement('div');
    head.className = 'rules-intro-head';
    head.innerHTML = `
      <div>
        <span class="rules-intro-tag">게임 시작 전 규칙</span>
        <h2 class="rules-intro-title">${document.querySelector('h1')?.textContent || '게임 규칙'}</h2>
      </div>
      <button type="button" class="rules-intro-skip" data-act="skip">건너뛰기</button>
    `;

    const body = document.createElement('div');
    body.className = 'rules-intro-body';
    const cloned = sourceCard.cloneNode(true);
    // 중복 id 제거
    cloned.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    body.appendChild(cloned);

    const foot = document.createElement('div');
    foot.className = 'rules-intro-foot';
    foot.innerHTML = `
      <button type="button" class="rules-intro-btn ghost" data-act="skip">규칙 건너뛰기</button>
      <button type="button" class="rules-intro-btn primary" data-act="start">${isMpRoom ? '확인 · 경기 설정으로' : '확인 · 게임 시작'}</button>
    `;

    const closeIntro = () => overlay.remove();
    overlay.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="skip"]') || e.target.closest('[data-act="start"]')) {
        closeIntro();
      }
    });

    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(foot);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
  }

  function initDom() {
    mountSwitcher();
    mountRulesIntro();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDom);
  } else {
    initDom();
  }
})();
