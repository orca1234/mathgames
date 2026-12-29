/**
 * 전환점(Turning Points) 규칙 및 AI 모듈
 * 방향: 0=위(AI 득점), 1=오른쪽(중립), 2=아래(내 득점), 3=왼쪽(중립)
 */

export const DIR_VECS = [
  [-1, 0], // 0: up
  [0, 1],  // 1: right
  [1, 0],  // 2: down
  [0, -1], // 3: left
];

export function createBoard(size) {
  return Array.from({ length: size }, () => new Array(size).fill(null));
}

function inBounds(size, r, c) {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function cloneBoard(board) {
  return board.map((row) => row.map((v) => (v === null ? null : { dir: v.dir })));
}

export function getEmptyCells(board) {
  const size = board.length;
  const list = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] === null) list.push({ r, c });
    }
  }
  return list;
}

export function countScores(board) {
  const size = board.length;
  let player = 0;
  let ai = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      if (cell.dir === 2) player++;
      else if (cell.dir === 0) ai++;
    }
  }
  return { player, ai };
}

// 배치 및 시계방향 90도 연쇄 회전 실행 (단계 기록 반환)
export function applyPlacement(board, r, c, dir) {
  const size = board.length;
  board[r][c] = { dir };
  const steps = [];

  let curR = r;
  let curC = c;
  const maxSteps = size * size * 8;

  for (let i = 0; i < maxSteps; i++) {
    const curDir = board[curR][curC].dir;
    const [dr, dc] = DIR_VECS[curDir];
    const nr = curR + dr;
    const nc = curC + dc;
    if (!inBounds(size, nr, nc) || board[nr][nc] === null) break;

    board[nr][nc].dir = (board[nr][nc].dir + 1) % 4;
    steps.push({ r: nr, c: nc, dir: board[nr][nc].dir });
    curR = nr;
    curC = nc;
  }

  return steps;
}

export function chooseAiMove(board, difficulty = 'normal') {
  const empties = getEmptyCells(board);
  if (empties.length === 0) return null;

  if (difficulty === 'easy') {
    const pick = empties[Math.floor(Math.random() * empties.length)];
    return { r: pick.r, c: pick.c, dir: Math.floor(Math.random() * 4) };
  }

  let best = null;
  let bestScore = -Infinity;

  for (const pt of empties) {
    for (let dir = 0; dir < 4; dir++) {
      const sim = cloneBoard(board);
      const steps = applyPlacement(sim, pt.r, pt.c, dir);
      const { player, ai } = countScores(sim);

      let score = (ai - player) * 12;
      if (dir === 0) score += 2.2;
      if (difficulty === 'hard') {
        score += steps.length * 0.4;
      } else {
        score += (Math.random() - 0.5) * 8;
      }

      if (score > bestScore) {
        bestScore = score;
        best = { r: pt.r, c: pt.c, dir };
      }
    }
  }

  return best;
}
