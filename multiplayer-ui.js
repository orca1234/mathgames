/**
 * 허브 상단 로그인 · 친구 · 실시간 초대 팝업 UI 컨트롤러
 */
import {
  acceptFriendRequest,
  createRoomAndInvite,
  findUserByFriendCode,
  getSavedUsername,
  getUserProfile,
  isAdminProfile,
  loginAccount,
  logoutAccount,
  registerAccount,
  removeFriendship,
  resetUserStats,
  respondInvite,
  saveSiteSettings,
  sendFriendRequest,
  setUserBanned,
  setUserPresence,
  subscribeAllUsers,
  subscribeFriendships,
  subscribeIncomingInvites,
  subscribeSiteSettings,
  updateMyFriendCode,
  updateMyNickname,
  updateMyPassword,
  watchAuth,
} from './firebase-auth.js?v=7';

function getTttWinK(n) {
  if (n <= 3) return 3;
  if (n === 4) return 4;
  return 5;
}

// 현재 실시간 멀티플레이 지원 게임 목록 (공간 게임 6종 + 궁극 틱택토)
const MULTI_GAMES = [
  {
    key: 'tictactoe',
    title: '틱택토 (N x N)',
    href: 'spatial/tictactoe/index.html',
    sizes: [3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ val: n, label: `${n}×${n}` })),
    defaultSize: 3,
    initState: (size = 3) => ({
      mode: 'nxn',
      gridN: size,
      winK: getTttWinK(size),
      board: Array(size * size).fill(''),
      moveCount: 0,
      winLine: null,
    }),
  },
  {
    key: 'ultimate_tictactoe',
    title: '궁극 틱택토 (3x3)',
    href: 'spatial/tictactoe/index.html',
    initState: () => ({
      mode: 'ultimate',
      miniBoards: Array.from({ length: 3 }, () =>
        Array.from({ length: 3 }, () =>
          Array.from({ length: 3 }, () => Array(3).fill(null))
        )
      ),
      miniWinners: Array.from({ length: 3 }, () => Array(3).fill(null)),
      moveCount: 0,
      bigWinLine: null,
    }),
  },
  {
    key: 'dotsandboxes',
    title: '점과 상자',
    href: 'spatial/dotsandboxes/index.html',
    sizes: [
      { val: 4, label: '4×4 점' },
      { val: 5, label: '5×5 점' },
      { val: 6, label: '6×6 점' },
    ],
    defaultSize: 6,
    initState: (dotCount = 6) => ({
      dotCount,
      edges: [],
      boxes: Array.from({ length: dotCount - 1 }, () => Array(dotCount - 1).fill(null)),
      lastEdgeKey: null,
    }),
  },
  {
    key: 'dandelion',
    title: '민들레',
    href: 'spatial/dandelion/index.html',
    initState: () => ({
      phase: 'seed', // seed | wind
      turnNum: 1,
      flowers: [],
      seeds: [],
      usedDirs: [],
      lastDir: null,
    }),
  },
  {
    key: 'grapes',
    title: '포도송이',
    href: 'spatial/grapes/index.html',
    initState: () => ({
      seed: Math.floor(Math.random() * 1000000),
      phase: 'place', // place | play
      p1Start: null,
      p2Start: null,
      p1Pos: null,
      p2Pos: null,
      eaten: [],
    }),
  },
  {
    key: 'neutron',
    title: '중성자',
    href: 'spatial/neutron/index.html',
    initState: () => ({
      board: null,
      phase: 'piece', // 첫 턴 piece | 이후 neutron -> piece
      isFirstTurn: true,
    }),
  },
  {
    key: 'orderchaos',
    title: '질서와 혼돈',
    href: 'spatial/orderchaos/index.html',
    initState: () => ({
      board: Array.from({ length: 6 }, () => Array(6).fill(null)),
      winLine: null,
    }),
  },
  // 숫자 게임 4종
  {
    key: 'sequencium',
    title: '수연 (Sequencium)',
    href: 'number/sequencium/index.html',
    sizes: [
      { val: 6, label: '6×6' },
      { val: 7, label: '7×7 (중앙 막힘)' },
      { val: 8, label: '8×8' },
    ],
    defaultSize: 6,
    initState: (gridSize = 6) => ({
      gridSize,
      board: null,
      links: [],
    }),
  },
  {
    key: 'prophecies',
    title: '예언 (Prophecies)',
    href: 'number/prophecies/index.html',
    initState: () => ({
      board: Array.from({ length: 4 }, () => Array(5).fill(null)),
    }),
  },
  {
    key: 'blackhole',
    title: '블랙홀 (Black Hole)',
    href: 'number/blackhole/index.html',
    initState: () => ({
      nodes: null,
      p1Next: 1,
      p2Next: 1,
    }),
  },
  {
    key: 'chopsticks',
    title: '젓가락 (Chopsticks)',
    href: 'number/chopsticks/index.html',
    initState: () => ({
      p1Hands: [1, 1],
      p2Hands: [1, 1],
      moveCount: 0,
      lastMoveText: '시작 상태 1 / 1',
    }),
  },
  // 조합 게임 8종
  {
    key: 'teeko',
    title: '티코 (Teeko)',
    href: 'combination/teeko/index.html',
    initState: () => ({}),
  },
  {
    key: 'neighbors',
    title: '이웃 (Neighbors)',
    href: 'combination/neighbors/index.html',
    initState: () => ({}),
  },
  {
    key: 'corners',
    title: '꼭짓점 (Corners)',
    href: 'combination/corners/index.html',
    defaultSize: 7,
    initState: (size = 7) => ({ size }),
  },
  {
    key: 'amazons',
    title: '아마존 (Amazons)',
    href: 'combination/amazons/index.html',
    initState: () => ({}),
  },
  {
    key: 'turningpoints',
    title: '전환점 (Turning Points)',
    href: 'combination/turningpoints/index.html',
    defaultSize: 4,
    initState: (size = 4) => ({ size }),
  },
  {
    key: 'domineering',
    title: '도미니어링 (Domineering)',
    href: 'combination/domineering/index.html',
    defaultSize: 6,
    initState: (size = 6) => ({ size }),
  },
  {
    key: 'catsdogs',
    title: '고양이와 개 (Cats and Dogs)',
    href: 'combination/catsdogs/index.html',
    initState: () => ({}),
  },
  {
    key: 'sim',
    title: '심 (Sim)',
    href: 'combination/sim/index.html',
    initState: () => ({}),
  },
  // 위험과 보상 3종
  {
    key: 'undercut',
    title: '짤 (Undercut)',
    href: 'riskandreword/undercut/index.html',
    initState: () => ({}),
  },
  {
    key: 'paperboxing',
    title: '종이권투 (Paperboxing)',
    href: 'riskandreword/paperboxing/index.html',
    initState: () => ({}),
  },
  {
    key: 'racetrack',
    title: '경주로 (Racetrack)',
    href: 'riskandreword/racetrack/index.html',
    initState: () => ({}),
  },
  // 정보 게임 3종
  {
    key: 'mastermind',
    title: '숫자야구 (Mastermind)',
    href: 'information/mastermind/index.html',
    initState: () => ({}),
  },
  {
    key: 'lap',
    title: 'LAP',
    href: 'information/lap/index.html',
    initState: () => ({}),
  },
  {
    key: 'battleship',
    title: '배틀쉽 (Battleship)',
    href: 'information/battleship/index.html',
    initState: () => ({}),
  },
];

let currentUser = null;
let myProfile = null;
let friendships = [];
let allUsers = [];
let siteSettings = { noticeEnabled: false, noticeText: '', maintenance: false, maintenanceText: '' };
let unsubFriends = null;
let unsubInvites = null;
let unsubUsers = null;
let adminListRefresh = null;

function createBar() {
  let bar = document.getElementById('mp-bar');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'mp-bar';
  bar.className = 'mp-bar';
  document.body.appendChild(bar);
  return bar;
}

function renderBar() {
  const bar = createBar();
  bar.innerHTML = '';

  if (!currentUser || !myProfile) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mp-pill-btn primary';
    btn.textContent = '로그인 / 가입';
    btn.addEventListener('click', openAuthModal);
    bar.appendChild(btn);
    return;
  }

  const pendingCount = friendships.filter(
    (f) => f.status === 'pending' && f.addresseeId === currentUser.uid
  ).length;

  const friendBtn = document.createElement('button');
  friendBtn.type = 'button';
  friendBtn.className = 'mp-pill-btn';
  friendBtn.innerHTML = pendingCount > 0
    ? `친구 <span class="mp-dot-badge">${pendingCount}</span>`
    : '친구';
  friendBtn.addEventListener('click', openFriendsModal);

  const userBtn = document.createElement('button');
  userBtn.type = 'button';
  userBtn.className = 'mp-pill-btn primary';
  userBtn.textContent = myProfile.nickname || myProfile.username;
  userBtn.title = myProfile.friendCode;
  userBtn.addEventListener('click', openProfileModal);

  const outBtn = document.createElement('button');
  outBtn.type = 'button';
  outBtn.className = 'mp-pill-btn';
  outBtn.textContent = '로그아웃';
  outBtn.addEventListener('click', async () => {
    await logoutAccount();
  });

  if (isAdminProfile(myProfile)) {
    const adminBtn = document.createElement('button');
    adminBtn.type = 'button';
    adminBtn.className = 'mp-pill-btn admin';
    const onlineCnt = allUsers.filter((u) => u.online).length;
    adminBtn.textContent = onlineCnt > 0 ? `관리자 (${onlineCnt})` : '관리자';
    adminBtn.addEventListener('click', openAdminModal);
    bar.appendChild(adminBtn);
  }

  bar.appendChild(friendBtn);
  bar.appendChild(userBtn);
  bar.appendChild(outBtn);
}

function renderSiteBannerAndMaint() {
  let banner = document.getElementById('mp-notice-banner');
  if (siteSettings.noticeEnabled && siteSettings.noticeText) {
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'mp-notice-banner';
      banner.className = 'mp-notice-banner';
      document.body.appendChild(banner);
    }
    banner.textContent = siteSettings.noticeText;
  } else if (banner) {
    banner.remove();
  }

  let maint = document.getElementById('mp-maint-overlay');
  const isBanned = Boolean(myProfile?.banned) && !isAdminProfile(myProfile);
  const blocked = isBanned || (siteSettings.maintenance && !isAdminProfile(myProfile));
  if (blocked) {
    if (!maint) {
      maint = document.createElement('div');
      maint.id = 'mp-maint-overlay';
      maint.className = 'mp-maint-overlay';
      document.body.appendChild(maint);
    }
    if (isBanned) {
      maint.innerHTML = `
        <div class="mp-maint-card">
          <h3>접근 제한</h3>
          <p>관리자에 의해 이용이 제한된 계정입니다.</p>
          <button type="button" class="mp-submit-btn" id="mp-ban-logout" style="margin-top:0.6rem;">로그아웃</button>
        </div>
      `;
      maint.querySelector('#mp-ban-logout').addEventListener('click', () => logoutAccount());
    } else {
      maint.innerHTML = `
        <div class="mp-maint-card">
          <h3>사이트 점검 중</h3>
          <p>${siteSettings.maintenanceText || '잠시 후 다시 이용해 주세요.'}</p>
        </div>
      `;
    }
  } else if (maint) {
    maint.remove();
  }
}

function openAdminModal() {
  if (!isAdminProfile(myProfile)) return;
  closeModals();

  const backdrop = document.createElement('div');
  backdrop.className = 'mp-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      adminListRefresh = null;
      closeModals();
    }
  });

  backdrop.innerHTML = `
    <div class="mp-modal" role="dialog" aria-label="관리자 패널">
      <div class="mp-modal-head">
        <h3>관리자 패널</h3>
        <button type="button" class="mp-close-btn" id="mp-close">닫기</button>
      </div>

      <div class="mp-stat-row">
        <div class="mp-stat-box">
          <span>현재 접속 중</span>
          <strong id="adm-online-cnt">0명</strong>
        </div>
        <div class="mp-stat-box">
          <span>전체 가입 유저</span>
          <strong id="adm-total-cnt">0명</strong>
        </div>
      </div>

      <div class="mp-section">
        <span class="mp-section-title">사이트 공지 / 점검 설정</span>
        <label class="mp-check-row">
          <input type="checkbox" id="adm-notice-on" ${siteSettings.noticeEnabled ? 'checked' : ''} />
          상단 공지 배너 표시
        </label>
        <input id="adm-notice-text" class="mp-input" type="text" placeholder="공지 내용 입력" value="${siteSettings.noticeText || ''}" />
        <label class="mp-check-row">
          <input type="checkbox" id="adm-maint-on" ${siteSettings.maintenance ? 'checked' : ''} />
          점검 모드 켜기 (관리자 제외 차단)
        </label>
        <input id="adm-maint-text" class="mp-input" type="text" placeholder="점검 안내 문구" value="${siteSettings.maintenanceText || ''}" />
        <div class="mp-msg" id="adm-msg"></div>
        <button type="button" class="mp-submit-btn" id="adm-save-site">설정 저장</button>
      </div>

      <div class="mp-section">
        <span class="mp-section-title">플레이어 목록 (실시간)</span>
        <div class="mp-friend-list" id="adm-users-list"></div>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  backdrop.querySelector('#mp-close').addEventListener('click', () => {
    adminListRefresh = null;
    closeModals();
  });

  const msgEl = backdrop.querySelector('#adm-msg');
  backdrop.querySelector('#adm-save-site').addEventListener('click', async () => {
    msgEl.className = 'mp-msg';
    msgEl.textContent = '저장 중...';
    try {
      await saveSiteSettings({
        noticeEnabled: backdrop.querySelector('#adm-notice-on').checked,
        noticeText: backdrop.querySelector('#adm-notice-text').value.trim(),
        maintenance: backdrop.querySelector('#adm-maint-on').checked,
        maintenanceText: backdrop.querySelector('#adm-maint-text').value.trim(),
      });
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = '설정 저장 완료';
    } catch (err) {
      msgEl.textContent = err?.message || '저장 실패 (규칙 확인)';
    }
  });

  function renderAdminUsers() {
    const onlineCnt = allUsers.filter((u) => u.online).length;
    backdrop.querySelector('#adm-online-cnt').textContent = `${onlineCnt}명`;
    backdrop.querySelector('#adm-total-cnt').textContent = `${allUsers.length}명`;

    const listEl = backdrop.querySelector('#adm-users-list');
    listEl.innerHTML = '';
    for (const u of allUsers) {
      const item = document.createElement('div');
      item.className = 'mp-friend-item';
      const isTargetAdmin = isAdminProfile(u);
      const isBanned = Boolean(u.banned);
      item.innerHTML = `
        <div class="mp-friend-info">
          <span>${u.nickname || u.username} <span class="${isBanned ? 'mp-friend-sub' : (u.online ? 'mp-online' : 'mp-friend-sub')}">${isBanned ? '· 차단됨' : (u.online ? '● 접속 중' : '○ 오프라인')}</span></span>
          <span class="mp-friend-sub">${u.username} · ${u.friendCode || ''} · ${u.wins || 0}승 ${u.losses || 0}패</span>
        </div>
        <div class="mp-row-inline">
          ${isTargetAdmin ? '' : `<button type="button" class="mp-btn-sm ${isBanned ? '' : 'danger'}" data-act="ban">${isBanned ? '해제' : '밴'}</button>`}
          <button type="button" class="mp-btn-sm danger" data-act="reset">전적 초기화</button>
        </div>
      `;
      const banBtn = item.querySelector('[data-act="ban"]');
      if (banBtn) {
        banBtn.addEventListener('click', async () => {
          try {
            await setUserBanned(u.id, !isBanned);
            msgEl.className = 'mp-msg ok';
            msgEl.textContent = `${u.nickname || u.username} ${!isBanned ? '차단 완료' : '차단 해제 완료'}`;
          } catch (err) {
            msgEl.className = 'mp-msg';
            msgEl.textContent = err?.message || '처리 실패';
          }
        });
      }
      item.querySelector('[data-act="reset"]').addEventListener('click', async () => {
        try {
          await resetUserStats(u.id);
          msgEl.className = 'mp-msg ok';
          msgEl.textContent = `${u.nickname || u.username} 전적 초기화 완료`;
        } catch (err) {
          msgEl.className = 'mp-msg';
          msgEl.textContent = err?.message || '초기화 실패';
        }
      });
      listEl.appendChild(item);
    }
  }

  adminListRefresh = renderAdminUsers;
  renderAdminUsers();
}

function openProfileModal() {
  if (!currentUser || !myProfile) {
    openAuthModal();
    return;
  }
  closeModals();

  const backdrop = document.createElement('div');
  backdrop.className = 'mp-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModals();
  });

  backdrop.innerHTML = `
    <div class="mp-modal" role="dialog" aria-label="내 정보 수정">
      <div class="mp-modal-head">
        <h3>내 정보 수정</h3>
        <button type="button" class="mp-close-btn" id="mp-close">닫기</button>
      </div>
      <div class="mp-code-card">
        <div>
          <div class="mp-section-title">아이디 / 친구 코드</div>
          <strong>${myProfile.username} · ${myProfile.friendCode}</strong>
        </div>
      </div>
      <div class="mp-section">
        <label class="mp-section-title" for="pf-nick">닉네임 변경</label>
        <div class="mp-row-inline">
          <input id="pf-nick" class="mp-input" type="text" maxlength="16" value="${myProfile.nickname || ''}" />
          <button type="button" class="mp-btn-sm primary" id="pf-nick-save">저장</button>
        </div>
      </div>
      <div class="mp-section">
        <span class="mp-section-title">친구 코드 (중복 불가)</span>
        <div id="pf-code-view" class="mp-row-inline" style="align-items:center;">
          <strong id="pf-code-text" style="flex:1;padding:0.48rem 0.7rem;border-radius:9px;border:1.5px solid #cbd5e1;font-size:0.9rem;letter-spacing:0.04em;">${myProfile.friendCode || ''}</strong>
          <button type="button" class="mp-btn-sm primary" id="pf-code-edit">변경</button>
        </div>
        <div id="pf-code-editor" class="hidden" style="display:flex;flex-direction:column;gap:0.45rem;">
          <input id="pf-code" class="mp-input" type="text" maxlength="12" value="${myProfile.friendCode || ''}" placeholder="영문/숫자/#/_ 3~12자" autocomplete="off" />
          <div class="mp-row-inline" style="justify-content:flex-end;">
            <button type="button" class="mp-btn-sm" id="pf-code-cancel">취소</button>
            <button type="button" class="mp-btn-sm primary" id="pf-code-save" style="background:#059669;border-color:#059669;">완료</button>
          </div>
        </div>
      </div>
      <div class="mp-section">
        <label class="mp-section-title" for="pf-pw">새 비밀번호 (6자 이상)</label>
        <div class="mp-row-inline">
          <input id="pf-pw" class="mp-input" type="password" placeholder="변경 시 입력" />
          <button type="button" class="mp-btn-sm primary" id="pf-pw-save">변경</button>
        </div>
      </div>
      <div class="mp-msg" id="pf-msg"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const modalEl = backdrop.querySelector('.mp-modal');
  modalEl.addEventListener('keydown', (e) => e.stopPropagation());
  modalEl.addEventListener('keyup', (e) => e.stopPropagation());

  const msgEl = backdrop.querySelector('#pf-msg');
  backdrop.querySelector('#mp-close').addEventListener('click', closeModals);

  const codeView = backdrop.querySelector('#pf-code-view');
  const codeEditor = backdrop.querySelector('#pf-code-editor');
  const codeText = backdrop.querySelector('#pf-code-text');
  const codeInput = backdrop.querySelector('#pf-code');
  const codeSaveBtn = backdrop.querySelector('#pf-code-save');

  function setCodeEditMode(editing) {
    codeView.classList.toggle('hidden', editing);
    codeEditor.classList.toggle('hidden', !editing);
    codeEditor.style.display = editing ? 'flex' : 'none';
    if (editing) {
      codeInput.value = myProfile.friendCode || '';
      codeInput.focus();
      codeInput.select();
    }
  }

  backdrop.querySelector('#pf-code-edit').addEventListener('click', () => {
    msgEl.textContent = '';
    setCodeEditMode(true);
  });

  backdrop.querySelector('#pf-code-cancel').addEventListener('click', () => {
    msgEl.textContent = '';
    setCodeEditMode(false);
  });

  backdrop.querySelector('#pf-nick-save').addEventListener('click', async () => {
    msgEl.className = 'mp-msg';
    try {
      myProfile = await updateMyNickname(currentUser.uid, backdrop.querySelector('#pf-nick').value);
      renderBar();
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = '닉네임 변경 완료';
    } catch (err) {
      msgEl.textContent = err?.message || '변경 실패';
    }
  });

  codeSaveBtn.addEventListener('click', async () => {
    msgEl.className = 'mp-msg';
    codeSaveBtn.disabled = true;
    try {
      myProfile = await updateMyFriendCode(currentUser.uid, codeInput.value);
      codeText.textContent = myProfile.friendCode;
      codeInput.value = myProfile.friendCode;
      const codeStrong = backdrop.querySelector('.mp-code-card strong');
      if (codeStrong) codeStrong.textContent = `${myProfile.username} · ${myProfile.friendCode}`;
      renderBar();
      setCodeEditMode(false);
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = '친구 코드 변경 완료';
    } catch (err) {
      msgEl.textContent = err?.message || '변경 실패';
    } finally {
      codeSaveBtn.disabled = false;
    }
  });

  backdrop.querySelector('#pf-pw-save').addEventListener('click', async () => {
    msgEl.className = 'mp-msg';
    try {
      await updateMyPassword(backdrop.querySelector('#pf-pw').value);
      backdrop.querySelector('#pf-pw').value = '';
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = '비밀번호 변경 완료';
    } catch (err) {
      if (err?.code === 'auth/requires-recent-login') {
        msgEl.textContent = '보안상 로그아웃 후 재로그인 필요';
      } else {
        msgEl.textContent = err?.message || '변경 실패';
      }
    }
  });
}

function closeModals() {
  document.querySelectorAll('.mp-backdrop').forEach((el) => el.remove());
}

function openAuthModal() {
  closeModals();
  const savedId = getSavedUsername();

  const backdrop = document.createElement('div');
  backdrop.className = 'mp-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModals();
  });

  backdrop.innerHTML = `
    <div class="mp-modal" role="dialog" aria-label="로그인 및 회원가입">
      <div class="mp-modal-head">
        <h3>계정 로그인</h3>
        <button type="button" class="mp-close-btn" id="mp-close">닫기</button>
      </div>
      <div class="mp-tabs">
        <button type="button" class="mp-tab active" data-tab="login">로그인</button>
        <button type="button" class="mp-tab" data-tab="signup">회원가입</button>
      </div>
      <form class="mp-form" id="mp-auth-form">
        <div class="mp-field">
          <label for="mp-id">아이디 (영문·숫자·_ 3~16자)</label>
          <input id="mp-id" class="mp-input" type="text" autocomplete="username" value="${savedId}" required />
        </div>
        <div class="mp-field" id="mp-nick-wrap" style="display:none;">
          <label for="mp-nick">닉네임 (표시 이름)</label>
          <input id="mp-nick" class="mp-input" type="text" maxlength="16" placeholder="비워두면 아이디 사용" />
        </div>
        <div class="mp-field">
          <label for="mp-pw">비밀번호 (6자 이상)</label>
          <input id="mp-pw" class="mp-input" type="password" autocomplete="current-password" required />
        </div>
        <label class="mp-check-row" id="mp-rem-wrap">
          <input type="checkbox" id="mp-remember" ${savedId ? 'checked' : ''} />
          아이디 기억
        </label>
        <div class="mp-msg" id="mp-auth-msg"></div>
        <button type="submit" class="mp-submit-btn" id="mp-auth-submit">로그인</button>
      </form>
    </div>
  `;

  document.body.appendChild(backdrop);

  let tab = 'login';
  const nickWrap = backdrop.querySelector('#mp-nick-wrap');
  const remWrap = backdrop.querySelector('#mp-rem-wrap');
  const submitBtn = backdrop.querySelector('#mp-auth-submit');
  const msgEl = backdrop.querySelector('#mp-auth-msg');

  backdrop.querySelector('#mp-close').addEventListener('click', closeModals);
  backdrop.querySelectorAll('.mp-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      tab = btn.dataset.tab;
      backdrop.querySelectorAll('.mp-tab').forEach((b) => b.classList.toggle('active', b === btn));
      nickWrap.style.display = tab === 'signup' ? 'flex' : 'none';
      remWrap.style.display = tab === 'login' ? 'flex' : 'none';
      submitBtn.textContent = tab === 'login' ? '로그인' : '가입하기';
      msgEl.textContent = '';
    });
  });

  backdrop.querySelector('#mp-auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const idVal = backdrop.querySelector('#mp-id').value;
    const pwVal = backdrop.querySelector('#mp-pw').value;
    const nickVal = backdrop.querySelector('#mp-nick').value;
    const rem = backdrop.querySelector('#mp-remember').checked;

    submitBtn.disabled = true;
    msgEl.className = 'mp-msg';
    msgEl.textContent = '처리 중...';

    try {
      if (tab === 'login') {
        await loginAccount(idVal, pwVal, rem);
      } else {
        await registerAccount(idVal, pwVal, nickVal);
      }
      closeModals();
    } catch (err) {
      msgEl.textContent = translateAuthError(err);
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function translateAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/email-already-in-use') return '이미 존재하는 아이디';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return '아이디 또는 비밀번호 불일치';
  }
  if (code === 'auth/weak-password') return '비밀번호 6자 이상 필요';
  if (code === 'auth/invalid-api-key') return 'Firebase API 키 확인 필요';
  return err?.message || '오류 발생';
}

async function openFriendsModal() {
  if (!currentUser || !myProfile) {
    openAuthModal();
    return;
  }
  closeModals();

  const backdrop = document.createElement('div');
  backdrop.className = 'mp-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModals();
  });

  backdrop.innerHTML = `
    <div class="mp-modal" role="dialog" aria-label="친구 관리 및 게임 초대">
      <div class="mp-modal-head">
        <h3>친구 목록</h3>
        <button type="button" class="mp-close-btn" id="mp-close">닫기</button>
      </div>

      <div class="mp-code-card">
        <div>
          <div class="mp-section-title">내 친구 코드</div>
          <strong>${myProfile.friendCode}</strong>
        </div>
        <button type="button" class="mp-btn-sm" id="mp-copy-code">복사</button>
      </div>

      <div class="mp-section">
        <span class="mp-section-title">친구 코드로 추가</span>
        <div class="mp-row-inline">
          <input id="mp-search-code" class="mp-input" type="text" placeholder="예: ORCA#4821" />
          <button type="button" class="mp-btn-sm primary" id="mp-add-friend">요청</button>
        </div>
        <div class="mp-msg" id="mp-friend-msg"></div>
      </div>

      <div class="mp-section">
        <span class="mp-section-title">받은 친구 요청</span>
        <div class="mp-friend-list" id="mp-pending-list"></div>
      </div>

      <div class="mp-section">
        <span class="mp-section-title">내 친구 (게임 초대)</span>
        <div class="mp-friend-list" id="mp-accepted-list"></div>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);
  backdrop.querySelector('#mp-close').addEventListener('click', closeModals);

  const msgEl = backdrop.querySelector('#mp-friend-msg');
  backdrop.querySelector('#mp-copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(myProfile.friendCode);
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = '친구 코드 복사 완료';
    } catch {
      msgEl.textContent = '복사 실패';
    }
  });

  backdrop.querySelector('#mp-add-friend').addEventListener('click', async () => {
    const code = backdrop.querySelector('#mp-search-code').value;
    msgEl.className = 'mp-msg';
    msgEl.textContent = '검색 중...';
    try {
      const target = await findUserByFriendCode(code);
      if (!target) {
        msgEl.textContent = '해당 코드 유저 없음';
        return;
      }
      await sendFriendRequest(currentUser.uid, target.id);
      msgEl.className = 'mp-msg ok';
      msgEl.textContent = `${target.nickname}님께 요청 전송 완료`;
      backdrop.querySelector('#mp-search-code').value = '';
    } catch (err) {
      msgEl.textContent = err?.message || '요청 실패';
    }
  });

  const pendingList = backdrop.querySelector('#mp-pending-list');
  const acceptedList = backdrop.querySelector('#mp-accepted-list');

  const pending = friendships.filter((f) => f.status === 'pending' && f.addresseeId === currentUser.uid);
  const accepted = friendships.filter((f) => f.status === 'accepted');

  if (pending.length === 0) {
    pendingList.innerHTML = '<div class="mp-friend-sub">받은 요청 없음</div>';
  } else {
    for (const f of pending) {
      const prof = await getUserProfile(f.requesterId);
      const item = document.createElement('div');
      item.className = 'mp-friend-item';
      item.innerHTML = `
        <div class="mp-friend-info">
          <span>${prof?.nickname || '알 수 없음'}</span>
          <span class="mp-friend-sub">${prof?.friendCode || ''}</span>
        </div>
        <div class="mp-row-inline">
          <button type="button" class="mp-btn-sm primary">수락</button>
          <button type="button" class="mp-btn-sm danger">거절</button>
        </div>
      `;
      const [accBtn, decBtn] = item.querySelectorAll('button');
      accBtn.addEventListener('click', async () => {
        await acceptFriendRequest(f.id);
        openFriendsModal();
      });
      decBtn.addEventListener('click', async () => {
        await removeFriendship(f.id);
        openFriendsModal();
      });
      pendingList.appendChild(item);
    }
  }

  if (accepted.length === 0) {
    acceptedList.innerHTML = '<div class="mp-friend-sub">등록된 친구 없음</div>';
  } else {
    for (const f of accepted) {
      const otherUid = f.requesterId === currentUser.uid ? f.addresseeId : f.requesterId;
      const prof = await getUserProfile(otherUid, true);
      const item = document.createElement('div');
      item.className = 'mp-friend-item';
      const options = MULTI_GAMES.map((g) => `<option value="${g.key}">${g.title}</option>`).join('');
      item.innerHTML = `
        <div class="mp-friend-info">
          <span>${prof?.nickname || '친구'} <span class="${prof?.online ? 'mp-online' : 'mp-friend-sub'}">${prof?.online ? '● 온라인' : '○ 오프라인'}</span></span>
          <span class="mp-friend-sub">${prof?.friendCode || ''} · ${prof?.wins || 0}승 ${prof?.losses || 0}패</span>
        </div>
        <div class="mp-row-inline" style="flex-wrap:wrap;">
          <select class="mp-select mp-game-sel" aria-label="초대 게임 선택">${options}</select>
          <button type="button" class="mp-btn-sm primary">초대</button>
        </div>
      `;
      const gameSel = item.querySelector('.mp-game-sel');
      const invBtn = item.querySelector('button');

      invBtn.addEventListener('click', async () => {
        const gameKey = gameSel.value;
        const g = MULTI_GAMES.find((x) => x.key === gameKey);
        if (!g) return;
        const initSize = g.defaultSize ?? null;
        invBtn.disabled = true;
        msgEl.className = 'mp-msg';
        msgEl.textContent = '초대 방 생성 중...';
        try {
          const { roomId } = await createRoomAndInvite(
            myProfile,
            otherUid,
            g.key,
            g.title,
            g.href,
            g.initState(initSize),
            'random',
            initSize
          );
          window.location.href = `${g.href}?room=${roomId}`;
        } catch (err) {
          msgEl.className = 'mp-msg';
          msgEl.textContent = err?.message || '초대 실패';
          invBtn.disabled = false;
        }
      });
      acceptedList.appendChild(item);
    }
  }
}

function showInviteToast(invite) {
  let toast = document.getElementById(`invite-${invite.id}`);
  if (toast) return;

  toast = document.createElement('div');
  toast.id = `invite-${invite.id}`;
  toast.className = 'mp-toast';
  toast.innerHTML = `
    <div><strong>${invite.fromName}</strong>님의 <strong>${invite.gameTitle}</strong> 초대</div>
    <div class="mp-row-inline">
      <button type="button" class="mp-btn-sm primary">수락 입장</button>
      <button type="button" class="mp-btn-sm danger">거절</button>
    </div>
  `;
  const [accBtn, decBtn] = toast.querySelectorAll('button');
  accBtn.addEventListener('click', async () => {
    await respondInvite(invite.id, true);
    toast.remove();
    window.location.href = `${invite.href}?room=${invite.roomId}`;
  });
  decBtn.addEventListener('click', async () => {
    await respondInvite(invite.id, false);
    toast.remove();
  });
  document.body.appendChild(toast);
}

async function openGameInviteModal(gameId) {
  if (!currentUser || !myProfile) {
    openAuthModal();
    return;
  }

  let selectedKey = gameId;
  const isTtt = gameId === 'tictactoe';
  const baseGame = MULTI_GAMES.find((x) => x.key === selectedKey);
  if (!baseGame) return;

  closeModals();
  const backdrop = document.createElement('div');
  backdrop.className = 'mp-backdrop';
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModals();
  });

  backdrop.innerHTML = `
    <div class="mp-modal" role="dialog" aria-label="친구와 함께하기">
      <div class="mp-modal-head">
        <h3>친구와 함께하기</h3>
        <button type="button" class="mp-close-btn">닫기</button>
      </div>
      <div class="mp-section">
        <div class="mp-section-title" id="mp-gi-title">${baseGame.title}</div>
        ${
          isTtt
            ? `
          <div class="mp-tabs">
            <button type="button" class="mp-tab active" data-key="tictactoe">일반 N×N</button>
            <button type="button" class="mp-tab" data-key="ultimate_tictactoe">궁극 틱택토</button>
          </div>
        `
            : ''
        }
      </div>
      <div class="mp-section">
        <div class="mp-section-title">초대할 친구 선택</div>
        <div class="mp-friend-list" id="mp-gi-list"></div>
      </div>
      <div class="mp-msg" id="mp-gi-msg"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const modal = backdrop.querySelector('.mp-modal');
  modal.querySelector('.mp-close-btn').addEventListener('click', closeModals);
  const titleEl = modal.querySelector('#mp-gi-title');
  const listEl = modal.querySelector('#mp-gi-list');
  const msgEl = modal.querySelector('#mp-gi-msg');

  if (isTtt) {
    modal.querySelectorAll('.mp-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        selectedKey = tab.dataset.key;
        modal.querySelectorAll('.mp-tab').forEach((t) => t.classList.toggle('active', t === tab));
        const g = MULTI_GAMES.find((x) => x.key === selectedKey);
        if (g) titleEl.textContent = g.title;
      });
    });
  }

  const accepted = friendships.filter((f) => f.status === 'accepted');
  if (accepted.length === 0) {
    listEl.innerHTML = `
      <div class="mp-friend-sub">등록된 친구 없음</div>
      <button type="button" class="mp-submit-btn" id="mp-gi-add">친구 추가 열기</button>
    `;
    modal.querySelector('#mp-gi-add').addEventListener('click', () => {
      openFriendsModal();
    });
    return;
  }

  for (const f of accepted) {
    const otherUid = f.requesterId === currentUser.uid ? f.addresseeId : f.requesterId;
    const prof = await getUserProfile(otherUid, true);
    const item = document.createElement('div');
    item.className = 'mp-friend-item';
    item.innerHTML = `
      <div class="mp-friend-info">
        <span>${prof?.nickname || '친구'} <span class="${prof?.online ? 'mp-online' : 'mp-friend-sub'}">${prof?.online ? '● 온라인' : '○ 오프라인'}</span></span>
        <span class="mp-friend-sub">${prof?.friendCode || ''} · ${prof?.wins || 0}승 ${prof?.losses || 0}패</span>
      </div>
      <button type="button" class="mp-btn-sm primary">초대</button>
    `;
    const invBtn = item.querySelector('button');
    invBtn.addEventListener('click', async () => {
      const g = MULTI_GAMES.find((x) => x.key === selectedKey);
      if (!g) return;
      const initSize = g.defaultSize ?? null;
      invBtn.disabled = true;
      msgEl.className = 'mp-msg';
      msgEl.textContent = '초대 방 생성 중...';
      try {
        const { roomId } = await createRoomAndInvite(
          myProfile,
          otherUid,
          g.key,
          g.title,
          g.href,
          g.initState(initSize),
          'random',
          initSize
        );
        window.location.href = `${g.href}?room=${roomId}`;
      } catch (err) {
        msgEl.className = 'mp-msg';
        msgEl.textContent = err?.message || '초대 실패';
        invBtn.disabled = false;
      }
    });
    listEl.appendChild(item);
  }
}

window.openGameInviteModal = openGameInviteModal;

// 전체 방문자 공지/점검 설정 실시간 구독
subscribeSiteSettings((settings) => {
  siteSettings = settings;
  renderSiteBannerAndMaint();
});

document.addEventListener('visibilitychange', () => {
  if (currentUser && document.visibilityState === 'visible') {
    setUserPresence(currentUser.uid, true);
  }
});
window.addEventListener('pagehide', () => {
  if (currentUser) setUserPresence(currentUser.uid, false);
});

watchAuth(async (user) => {
  if (unsubFriends) { unsubFriends(); unsubFriends = null; }
  if (unsubInvites) { unsubInvites(); unsubInvites = null; }
  if (unsubUsers) { unsubUsers(); unsubUsers = null; }
  currentUser = user;
  friendships = [];
  allUsers = [];

  if (!user) {
    myProfile = null;
    renderBar();
    renderSiteBannerAndMaint();
    return;
  }

  myProfile = await getUserProfile(user.uid, true);
  setUserPresence(user.uid, true);
  renderBar();
  renderSiteBannerAndMaint();

  if (isAdminProfile(myProfile)) {
    unsubUsers = subscribeAllUsers((list) => {
      allUsers = list;
      renderBar();
      if (adminListRefresh) adminListRefresh();
    });
  }

  unsubFriends = subscribeFriendships(user.uid, (list) => {
    friendships = list;
    renderBar();
  });

  unsubInvites = subscribeIncomingInvites(user.uid, (invites) => {
    document.querySelectorAll('.mp-toast').forEach((el) => {
      const id = el.id.replace('invite-', '');
      if (!invites.some((iv) => iv.id === id)) el.remove();
    });
    invites.forEach(showInviteToast);
  });
});
