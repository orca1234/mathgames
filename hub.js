/**
 * 게임 허브 카테고리 전환 모듈
 * 카테고리 5종 -> 하위 게임 목록
 */

const RAINBOW_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'purple'];

const CATEGORIES = {
  spatial: {
    tag: 'SPATIAL GAMES',
    title: '공간 게임',
    sub: '6종 플레이 가능',
    games: [
      { id: 'dandelion', title: '민들레', badge: 'red', href: 'dandelion/index.html' },
      { id: 'dotsandboxes', title: '점과 상자', badge: 'blue', href: 'dotsandboxes/index.html' },
      { id: 'grapes', title: '포도송이', badge: 'green', href: 'grapes/index.html' },
      { id: 'tictactoe', title: '틱택토', badge: 'green', href: 'tictactoe/index.html' },
      { id: 'neutron', title: '중성자', badge: 'blue', href: 'neutron/index.html' },
      { id: 'orderchaos', title: '질서와 혼돈', badge: 'green', href: 'orderchaos/index.html' },
    ],
  },
  number: {
    tag: 'NUMBER GAMES',
    title: '숫자 게임',
    sub: '4종 플레이 가능',
    games: [
      { id: 'sequencium', title: '수연', badge: 'brown', href: 'sequencium/index.html' },
      { id: 'prophecies', title: '예언', badge: 'purple', href: 'prophecies/index.html' },
      { id: 'blackhole', title: '블랙홀', badge: 'purple', href: 'blackhole/index.html' },
      { id: 'chopsticks', title: '젓가락', badge: 'purple', href: 'chopsticks/index.html' },
    ],
  },
  combination: {
    tag: 'COMBINATION GAMES',
    title: '조합 게임',
    sub: '4종 플레이 가능',
    games: [
      { id: 'teeko', title: '티코', badge: 'blue', href: 'teeko/index.html' },
      { id: 'neighbors', title: '이웃', badge: 'blue', href: 'neighbors/index.html' },
      { id: 'corners', title: '꼭짓점', badge: 'blue', href: 'corners/index.html' },
      { id: 'amazons', title: '아마존', badge: 'blue', href: 'amazons/index.html' },
    ],
  },
  risk: {
    tag: 'RISK & REWARD GAMES',
    title: '위험과 보상 게임',
    sub: '추후 추가 예정',
    games: [],
  },
  info: {
    tag: 'INFORMATION GAMES',
    title: '정보 게임',
    sub: '추후 추가 예정',
    games: [],
  },
};

const btnBack = document.getElementById('btn-back-categories');
const hubTag = document.getElementById('hub-tag');
const hubTitle = document.getElementById('hub-title');
const hubSub = document.getElementById('hub-sub');
const categoryView = document.getElementById('category-view');
const gamesView = document.getElementById('games-view');
const gamesGrid = document.getElementById('games-grid');

function showCategories(updateHash = true) {
  btnBack.classList.add('hidden');
  hubTag.textContent = 'MATH GAMES';
  hubTitle.textContent = '게임 카테고리 선택';
  hubSub.textContent = '카테고리 클릭 후 게임 선택';
  categoryView.classList.remove('hidden');
  gamesView.classList.add('hidden');
  if (updateHash && window.location.hash) {
    history.pushState({ cat: null }, '', window.location.pathname);
  }
}

function showCategory(catKey, updateHash = true) {
  const cat = CATEGORIES[catKey];
  if (!cat) {
    showCategories(false);
    return;
  }

  btnBack.classList.remove('hidden');
  hubTag.textContent = cat.tag;
  hubTitle.textContent = cat.title;
  hubSub.textContent = cat.sub;
  categoryView.classList.add('hidden');
  gamesView.classList.remove('hidden');

  gamesGrid.innerHTML = '';
  if (cat.games.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-slot full-span';
    empty.textContent = '추후 게임 추가 예정';
    gamesGrid.appendChild(empty);
  } else {
    cat.games.forEach((g, idx) => {
      const color = RAINBOW_COLORS[idx % RAINBOW_COLORS.length];
      const card = document.createElement('a');
      card.href = g.href;
      card.className = `game-card ${color}`;
      card.id = `card-${g.id}`;

      const top = document.createElement('div');
      top.className = 'card-top';
      const badge = document.createElement('span');
      badge.className = `badge ${color}`;
      badge.textContent = 'PLAY';
      top.appendChild(badge);

      const title = document.createElement('h2');
      title.textContent = g.title;

      const bottom = document.createElement('div');
      bottom.className = 'card-bottom';
      const action = document.createElement('span');
      action.className = `action ${color}`;
      action.innerHTML = '플레이 &rarr;';
      bottom.appendChild(action);

      card.appendChild(top);
      card.appendChild(title);
      card.appendChild(bottom);
      gamesGrid.appendChild(card);
    });
  }

  if (updateHash && window.location.hash !== `#${catKey}`) {
    history.pushState({ cat: catKey }, '', `#${catKey}`);
  }
}

document.querySelectorAll('.category-card').forEach((btn) => {
  btn.addEventListener('click', () => {
    showCategory(btn.dataset.cat);
  });
});

btnBack.addEventListener('click', () => {
  if (history.state && history.state.cat) {
    history.back();
  } else {
    showCategories(true);
  }
});

window.addEventListener('popstate', () => {
  const key = window.location.hash.replace('#', '');
  if (CATEGORIES[key]) showCategory(key, false);
  else showCategories(false);
});

// 초기 해시 복원
const initialKey = window.location.hash.replace('#', '');
if (CATEGORIES[initialKey]) {
  showCategory(initialKey, false);
}
