/**
 * 아마존(Amazons) 규칙 및 AI 모듈
 * 판: 8 x 8, 각자 3개 아마존, 퀸 이동 + 불화살 파괴
 */

export const SIZE = 8;

const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

// 책 원본 초기 배치: AI(남색) 상단, 플레이어(하늘색) 하단
export function createInitialBoard() {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  board[0][3] = 'ai';
  board[1][7] = 'ai';
  board[2][0] = 'ai';

  board[5][7] = 'player';
  board[6][0] = 'player';
  board[7][4] = 'player';
  return board;
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function getPieces(board, owner) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === owner) list.push({ r, c });
    }
  }
  return list;
}

// 퀸 방식 8방위 이동/발사 가능 칸 목록
export function getQueenTargets(board, r, c) {
  const list = [];
  for (const [dr, dc] of DIRS_8) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc) && board[nr][nc] === null) {
      list.push({ r: nr, c: nc });
      nr += dr;
      nc += dc;
    }
  }
  return list;
}

export function countMobility(board, owner) {
  let total = 0;
  for (const p of getPieces(board, owner)) {
    total += getQueenTargets(board, p.r, p.c).length;
  }
  return total;
}

export function hasAnyMove(board, owner) {
  for (const p of getPieces(board, owner)) {
    if (getQueenTargets(board, p.r, p.c).length > 0) return true;
  }
  return false;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function chooseAiTurn(board, difficulty = 'normal') {
  const pieces = getPieces(board, 'ai');
  const candidates = [];

  for (const p of pieces) {
    const dests = getQueenTargets(board, p.r, p.c);
    for (const d of dests) {
      const next = cloneBoard(board);
      next[p.r][p.c] = null;
      next[d.r][d.c] = 'ai';
      const shots = getQueenTargets(next, d.r, d.c);
      for (const s of shots) {
        candidates.push({ from: p, to: d, arrow: s });
      }
    }
  }

  if (candidates.length === 0) return null;

  if (difficulty === 'easy') {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // 후보가 많을 때 샘플링하여 빠른 반응 보장
  let pool = candidates;
  const maxEval = difficulty === 'hard' ? 220 : 120;
  if (pool.length > maxEval) {
    pool = [];
    const used = new Set();
    while (pool.length < maxEval) {
      const idx = Math.floor(Math.random() * candidates.length);
      if (used.has(idx)) continue;
      used.add(idx);
      pool.push(candidates[idx]);
    }
  }

  let best = pool[0];
  let bestScore = -Infinity;

  for (const mv of pool) {
    const sim = cloneBoard(board);
    sim[mv.from.r][mv.from.c] = null;
    sim[mv.to.r][mv.to.c] = 'ai';
    sim[mv.arrow.r][mv.arrow.c] = 'burned';

    const aiMob = countMobility(sim, 'ai');
    const plMob = countMobility(sim, 'player');

    let score;
    if (plMob === 0) {
      score = 100000;
    } else if (difficulty === 'hard') {
      score = aiMob - plMob * 1.35 + (Math.random() - 0.5) * 0.4;
    } else {
      score = aiMob * 0.9 - plMob * 0.65 + (Math.random() - 0.5) * 2.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }

  return best;
}
