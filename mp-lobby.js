/**
 * 공통 멀티플레이 시작 전 설정 모달
 * 선후공 결정 / 판 크기 조절 / 방장 시작 동기화
 */

function ensureMultiplayerCss() {
  if (document.querySelector('link[data-mp-css="1"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '../../multiplayer.css?v=4';
  link.dataset.mpCss = '1';
  document.head.appendChild(link);
}

export function pickFirstTurnId(room) {
  if (!room) return null;
  if (room.orderMode === 'first') return room.p1Id;
  if (room.orderMode === 'second') return room.p2Id;
  return Math.random() < 0.5 ? room.p1Id : room.p2Id;
}

export function createMpLobby({
  gameTitle = '친구 대전',
  sizes = null,
  defaultSize = null,
  onUpdateSettings,
  onStart,
}) {
  ensureMultiplayerCss();

  const overlay = document.createElement('div');
  overlay.className = 'mp-lobby-overlay hidden';
  overlay.innerHTML = `
    <div class="mp-lobby-card" role="dialog" aria-modal="true" aria-label="경기 설정">
      <div class="mp-lobby-head">
        <div>
          <h3 class="mp-lobby-title">경기 설정</h3>
          <div class="mp-lobby-sub"></div>
        </div>
        <span class="mp-lobby-badge">시작 대기</span>
      </div>

      <div class="mp-lobby-players">
        <div class="mp-lobby-player host">
          <span class="mp-lobby-role">방장</span>
          <strong class="mp-lobby-p1">-</strong>
        </div>
        <div class="mp-lobby-player guest">
          <span class="mp-lobby-role">상대</span>
          <strong class="mp-lobby-p2">-</strong>
        </div>
      </div>

      <div class="mp-lobby-group">
        <div class="mp-lobby-label">선후공 선택</div>
        <div class="mp-lobby-row" data-role="order-row">
          <button type="button" class="mp-lobby-chip" data-order="random">랜덤</button>
          <button type="button" class="mp-lobby-chip" data-order="first">방장 선공</button>
          <button type="button" class="mp-lobby-chip" data-order="second">상대 선공</button>
        </div>
      </div>

      <div class="mp-lobby-group" data-role="size-group">
        <div class="mp-lobby-label">판 크기 선택</div>
        <div class="mp-lobby-row wrap" data-role="size-row"></div>
      </div>

      <button type="button" class="mp-lobby-start" data-role="start-btn">게임 시작</button>
      <div class="mp-lobby-hint" data-role="hint">방장 설정 변경 시 상대 화면 즉시 반영</div>
    </div>
  `;
  document.body.appendChild(overlay);

  const subEl = overlay.querySelector('.mp-lobby-sub');
  const p1El = overlay.querySelector('.mp-lobby-p1');
  const p2El = overlay.querySelector('.mp-lobby-p2');
  const orderRow = overlay.querySelector('[data-role="order-row"]');
  const sizeGroup = overlay.querySelector('[data-role="size-group"]');
  const sizeRow = overlay.querySelector('[data-role="size-row"]');
  const startBtn = overlay.querySelector('[data-role="start-btn"]');
  const hintEl = overlay.querySelector('[data-role="hint"]');

  subEl.textContent = `${gameTitle} · 친구 대전`;

  let currentRoom = null;
  let currentUid = null;
  let isHost = false;

  if (Array.isArray(sizes) && sizes.length > 0) {
    sizeGroup.classList.remove('hidden');
    sizeRow.innerHTML = sizes
      .map((s) => `<button type="button" class="mp-lobby-chip" data-size="${s.val}">${s.label}</button>`)
      .join('');
  } else {
    sizeGroup.classList.add('hidden');
  }

  orderRow.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-order]');
    if (!btn || !isHost || !currentRoom) return;
    const nextOrder = btn.dataset.order;
    if (onUpdateSettings) onUpdateSettings({ orderMode: nextOrder });
  });

  sizeRow.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-size]');
    if (!btn || !isHost || !currentRoom) return;
    const nextSize = Number(btn.dataset.size);
    if (onUpdateSettings) onUpdateSettings({ pendingSize: nextSize });
  });

  startBtn.addEventListener('click', () => {
    if (!isHost || !currentRoom) return;
    if (onStart) onStart(currentRoom);
  });

  function sync(room, myUid) {
    currentRoom = room;
    currentUid = myUid;

    if (!room || room.phase !== 'setup') {
      overlay.classList.add('hidden');
      return;
    }

    overlay.classList.remove('hidden');
    isHost = room.p1Id === myUid;

    p1El.textContent = room.p1Name || '방장';
    p2El.textContent = room.p2Name || '입장 대기';

    const activeOrder = room.orderMode || 'random';
    orderRow.querySelectorAll('button[data-order]').forEach((btn) => {
      const val = btn.dataset.order;
      btn.classList.toggle('active', val === activeOrder);
      btn.disabled = !isHost;
      if (val === 'first') btn.textContent = isHost ? '나 선공' : `${room.p1Name || '방장'} 선공`;
      if (val === 'second') btn.textContent = isHost ? '상대 선공' : '나 선공';
    });

    if (Array.isArray(sizes) && sizes.length > 0) {
      const activeSize = Number(room.pendingSize ?? defaultSize ?? sizes[0].val);
      sizeRow.querySelectorAll('button[data-size]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.size) === activeSize);
        btn.disabled = !isHost;
      });
    }

    if (isHost) {
      startBtn.disabled = false;
      startBtn.textContent = '게임 시작';
      hintEl.textContent = '선후공 및 판 크기 설정 후 시작 버튼 클릭';
    } else {
      startBtn.disabled = true;
      startBtn.textContent = '방장 시작 대기...';
      hintEl.textContent = '방장 설정 변경 시 화면 즉시 반영';
    }
  }

  function destroy() {
    overlay.remove();
  }

  return { sync, destroy };
}
