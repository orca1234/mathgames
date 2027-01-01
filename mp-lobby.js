/**
 * 공통 멀티플레이 시작 전 설정 모달 (무방장 투표 방식)
 * 선공 / 후공 / 랜덤 투표, 무승부 랜덤 결정, 판 크기 양쪽 변경, 뒤로가기
 */

function ensureMultiplayerCss() {
  if (document.querySelector('link[data-mp-css="1"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '../../multiplayer.css?v=5';
  link.dataset.mpCss = '1';
  document.head.appendChild(link);
}

function getCategoryBackHref() {
  const path = window.location.pathname.toLowerCase();
  if (path.includes('/spatial/')) return '../../index.html#spatial';
  if (path.includes('/number/')) return '../../index.html#number';
  if (path.includes('/combination/')) return '../../index.html#combination';
  if (path.includes('/riskandreword/')) return '../../index.html#risk';
  if (path.includes('/information/')) return '../../index.html#info';
  return '../../index.html';
}

export function resolveVoteFirstTurnId(room) {
  if (!room) return null;
  const v1 = room.voteP1 || 'random';
  const v2 = room.voteP2 || 'random';

  // 서로 반대 선택
  if (v1 === 'first' && v2 === 'second') return room.p1Id;
  if (v1 === 'second' && v2 === 'first') return room.p2Id;

  // 한쪽만 랜덤
  if (v1 === 'first' && v2 === 'random') return room.p1Id;
  if (v1 === 'second' && v2 === 'random') return room.p2Id;
  if (v1 === 'random' && v2 === 'first') return room.p2Id;
  if (v1 === 'random' && v2 === 'second') return room.p1Id;

  // 같은 선택(선+선 / 후+후 / 랜+랜) -> 랜덤 추첨
  return Math.random() < 0.5 ? room.p1Id : room.p2Id;
}

// 기존 호환용 별칭
export function pickFirstTurnId(room) {
  return resolveVoteFirstTurnId(room);
}

function voteLabel(v) {
  if (v === 'first') return '선공';
  if (v === 'second') return '후공';
  if (v === 'random') return '랜덤';
  return '대기 중';
}

export function createMpLobby({
  gameTitle = '친구 대전',
  sizes = null,
  defaultSize = null,
  backHref = null,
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
        <span class="mp-lobby-badge" data-role="badge">투표 0/2</span>
      </div>

      <div class="mp-lobby-players">
        <div class="mp-lobby-player" data-role="me-card">
          <span class="mp-lobby-role" data-role="me-name">나</span>
          <strong class="mp-lobby-vote" data-role="me-vote">대기 중</strong>
        </div>
        <div class="mp-lobby-player" data-role="opp-card">
          <span class="mp-lobby-role" data-role="opp-name">상대</span>
          <strong class="mp-lobby-vote" data-role="opp-vote">대기 중</strong>
        </div>
      </div>

      <div class="mp-lobby-group">
        <div class="mp-lobby-label">선후공 투표 (같은 선택은 랜덤)</div>
        <div class="mp-lobby-row" data-role="order-row">
          <button type="button" class="mp-lobby-chip" data-order="first">선공</button>
          <button type="button" class="mp-lobby-chip" data-order="second">후공</button>
          <button type="button" class="mp-lobby-chip" data-order="random">랜덤</button>
        </div>
      </div>

      <div class="mp-lobby-group" data-role="size-group">
        <div class="mp-lobby-label">판 크기 선택 (양쪽 변경 가능)</div>
        <div class="mp-lobby-row wrap" data-role="size-row"></div>
      </div>

      <div class="mp-lobby-actions">
        <button type="button" class="mp-lobby-back" data-role="back-btn">뒤로가기</button>
        <button type="button" class="mp-lobby-start" data-role="start-btn" disabled>투표 대기 중</button>
      </div>
      <div class="mp-lobby-hint" data-role="hint">양쪽 투표 완료 시 게임 자동 시작</div>
    </div>
  `;
  document.body.appendChild(overlay);

  const subEl = overlay.querySelector('.mp-lobby-sub');
  const badgeEl = overlay.querySelector('[data-role="badge"]');
  const meCard = overlay.querySelector('[data-role="me-card"]');
  const oppCard = overlay.querySelector('[data-role="opp-card"]');
  const meNameEl = overlay.querySelector('[data-role="me-name"]');
  const oppNameEl = overlay.querySelector('[data-role="opp-name"]');
  const meVoteEl = overlay.querySelector('[data-role="me-vote"]');
  const oppVoteEl = overlay.querySelector('[data-role="opp-vote"]');
  const orderRow = overlay.querySelector('[data-role="order-row"]');
  const sizeGroup = overlay.querySelector('[data-role="size-group"]');
  const sizeRow = overlay.querySelector('[data-role="size-row"]');
  const backBtn = overlay.querySelector('[data-role="back-btn"]');
  const startBtn = overlay.querySelector('[data-role="start-btn"]');
  const hintEl = overlay.querySelector('[data-role="hint"]');

  subEl.textContent = `${gameTitle} · 친구 대전`;

  let currentRoom = null;
  let currentUid = null;
  let autoStartedKey = null;
  let clearedMyLeftKey = null;
  let leaving = false;

  // 상대 이탈 알림 오버레이
  const leftOverlay = document.createElement('div');
  leftOverlay.className = 'mp-lobby-overlay hidden';
  leftOverlay.innerHTML = `
    <div class="mp-lobby-card" role="dialog" aria-modal="true" aria-label="상대 이탈">
      <div class="mp-lobby-head">
        <div>
          <h3 class="mp-lobby-title">상대가 나갔습니다</h3>
          <div class="mp-lobby-sub">대전 종료 · 목록으로 이동 가능</div>
        </div>
        <span class="mp-lobby-badge">종료</span>
      </div>
      <div class="mp-lobby-actions" style="grid-template-columns: 1fr;">
        <button type="button" class="mp-lobby-start" data-role="left-back-btn">목록으로 돌아가기</button>
      </div>
    </div>
  `;
  document.body.appendChild(leftOverlay);

  leftOverlay.querySelector('[data-role="left-back-btn"]').addEventListener('click', () => {
    window.location.href = backHref || getCategoryBackHref();
  });

  async function markMeLeft() {
    if (leaving || !currentRoom || !currentUid || !onUpdateSettings) return;
    leaving = true;
    const myField = currentRoom.p1Id === currentUid ? 'p1Left' : 'p2Left';
    try {
      await onUpdateSettings({ [myField]: true });
    } catch {}
  }

  // 상단 '목록' 링크 클릭 시 이탈 신호 전송 후 이동
  document.querySelectorAll('a.nav-btn[href*="index.html"]').forEach((link) => {
    link.addEventListener('click', async (e) => {
      if (!currentRoom || !currentUid) return;
      e.preventDefault();
      const target = link.getAttribute('href');
      await markMeLeft();
      window.location.href = target;
    });
  });

  // 탭 닫기 / 새로고침 / 뒤로가기 시 이탈 신호 전송
  window.addEventListener('pagehide', () => {
    if (!leaving && currentRoom && currentUid && onUpdateSettings) {
      const myField = currentRoom.p1Id === currentUid ? 'p1Left' : 'p2Left';
      try {
        onUpdateSettings({ [myField]: true });
      } catch {}
    }
  });

  if (Array.isArray(sizes) && sizes.length > 0) {
    sizeGroup.classList.remove('hidden');
    sizeRow.innerHTML = sizes
      .map((s) => `<button type="button" class="mp-lobby-chip" data-size="${s.val}">${s.label}</button>`)
      .join('');
  } else {
    sizeGroup.classList.add('hidden');
  }

  backBtn.addEventListener('click', async () => {
    await markMeLeft();
    window.location.href = backHref || getCategoryBackHref();
  });

  orderRow.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-order]');
    if (!btn || !currentRoom || !currentUid) return;
    const myField = currentRoom.p1Id === currentUid ? 'voteP1' : 'voteP2';
    if (onUpdateSettings) {
      onUpdateSettings({ [myField]: btn.dataset.order });
    }
  });

  sizeRow.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-size]');
    if (!btn || !currentRoom) return;
    const nextSize = Number(btn.dataset.size);
    if (onUpdateSettings) {
      onUpdateSettings({ pendingSize: nextSize });
    }
  });

  startBtn.addEventListener('click', () => {
    if (!currentRoom || !currentRoom.voteP1 || !currentRoom.voteP2) return;
    if (onStart) onStart(currentRoom);
  });

  function sync(room, myUid) {
    currentRoom = room;
    currentUid = myUid;

    if (!room) {
      overlay.classList.add('hidden');
      leftOverlay.classList.add('hidden');
      autoStartedKey = null;
      return;
    }

    const amP1 = room.p1Id === myUid;
    const myLeft = amP1 ? Boolean(room.p1Left) : Boolean(room.p2Left);
    const oppLeft = amP1 ? Boolean(room.p2Left) : Boolean(room.p1Left);

    // 입장 직후 자신의 이탈 플래그가 남아있으면 해제 (새로고침 복구 포함)
    if (myLeft && clearedMyLeftKey !== room.id && !leaving && onUpdateSettings) {
      clearedMyLeftKey = room.id;
      const myField = amP1 ? 'p1Left' : 'p2Left';
      onUpdateSettings({ [myField]: false });
    }

    // 상대 이탈 감지 -> '상대가 나갔습니다' 창 즉시 표시
    if (oppLeft) {
      overlay.classList.add('hidden');
      leftOverlay.classList.remove('hidden');
      return;
    } else {
      leftOverlay.classList.add('hidden');
    }

    if (room.phase !== 'setup') {
      overlay.classList.add('hidden');
      autoStartedKey = null;
      return;
    }

    overlay.classList.remove('hidden');

    const myVote = amP1 ? room.voteP1 : room.voteP2;
    const oppVote = amP1 ? room.voteP2 : room.voteP1;
    const myName = amP1 ? (room.p1Name || '나') : (room.p2Name || '나');
    const oppName = amP1 ? (room.p2Name || '상대') : (room.p1Name || '상대');

    meNameEl.textContent = `${myName} (나)`;
    oppNameEl.textContent = oppName;
    meVoteEl.textContent = voteLabel(myVote);
    oppVoteEl.textContent = voteLabel(oppVote);
    meCard.classList.toggle('voted', Boolean(myVote));
    oppCard.classList.toggle('voted', Boolean(oppVote));

    const voteCount = (room.voteP1 ? 1 : 0) + (room.voteP2 ? 1 : 0);
    badgeEl.textContent = `투표 ${voteCount}/2`;

    orderRow.querySelectorAll('button[data-order]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.order === myVote);
      btn.disabled = false;
    });

    if (Array.isArray(sizes) && sizes.length > 0) {
      const activeSize = Number(room.pendingSize ?? defaultSize ?? sizes[0].val);
      sizeRow.querySelectorAll('button[data-size]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.size) === activeSize);
        btn.disabled = false;
      });
    }

    if (room.voteP1 && room.voteP2) {
      startBtn.disabled = false;
      startBtn.textContent = '시작 중...';
      hintEl.textContent = '투표 완료 · 순서 판정 후 자동 시작';
      // 양쪽 중복 랜덤 방지를 위해 내부적으로 p1Id 클라이언트가 자동 시작 커밋 수행 (UI는 완전 동일)
      const startKey = `${room.id}_${room.voteP1}_${room.voteP2}_${room.pendingSize ?? ''}`;
      if (amP1 && autoStartedKey !== startKey) {
        autoStartedKey = startKey;
        setTimeout(() => {
          if (currentRoom && currentRoom.phase === 'setup' && currentRoom.voteP1 && currentRoom.voteP2) {
            if (onStart) onStart(currentRoom);
          }
        }, 420);
      }
    } else if (myVote) {
      startBtn.disabled = true;
      startBtn.textContent = '상대 투표 대기';
      hintEl.textContent = '상대가 선/후/랜덤 중 하나를 고르면 자동 시작';
    } else {
      startBtn.disabled = true;
      startBtn.textContent = '선후공 선택 필요';
      hintEl.textContent = '선공 / 후공 / 랜덤 중 하나 선택';
    }
  }

  function destroy() {
    overlay.remove();
    leftOverlay.remove();
  }

  return { sync, destroy };
}
