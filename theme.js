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
    const endRadius = Math.hypot(cx, cy);

    const transition = document.startViewTransition(() => {
      applyTheme(mode);
    });

    transition.ready.then(() => {
      const clipPath = toDark
        ? [`circle(0px at ${cx}px ${cy}px)`, `circle(${endRadius}px at ${cx}px ${cy}px)`]
        : [`circle(${endRadius}px at ${cx}px ${cy}px)`, `circle(0px at ${cx}px ${cy}px)`];

      root.animate(
        { clipPath },
        {
          duration: toDark ? 1150 : 880,
          easing: 'cubic-bezier(0.25, 0.9, 0.3, 1)',
          fill: 'forwards',
          pseudoElement: toDark ? '::view-transition-new(root)' : '::view-transition-old(root)',
        }
      );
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSwitcher);
  } else {
    mountSwitcher();
  }
})();
