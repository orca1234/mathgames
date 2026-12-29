/**
 * 고양이와 개(Cats and Dogs / Snort) 규칙 및 AI 모듈
 * 판: 7 x 7, 고양이('X')와 개('O')는 대각선 포함 8방위 인접 금지
 */

export const SIZE = 7;

const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

export function createBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function canPlace(board, r, c, species) {
  if (!inBounds(r, c) || board[r][c] !== null) return false;
  const opp = species === 'X' ? 'O' : 'X';
  for (const [dr, dc] of DIRS_8) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc) && board[nr][nc] === opp) return false;
  }
  return true;
}

export function getValidMoves(board, species) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (canPlace(board, r, c, species)) list.push({ r, c });
    }
  }
  return list;
}

export function chooseAiMove(board, aiSpecies, difficulty = 'normal') {
  const moves = getValidMoves(board, aiSpecies);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const opp = aiSpecies === 'X' ? 'O' : 'X';
  let best = moves[0];
  let bestScore = -Infinity;

  for (const mv of moves) {
    board[mv.r][mv.c] = aiSpecies;
    const myMoves = getValidMoves(board, aiSpecies).length;
    const oppMoves = getValidMoves(board, opp).length;
    board[mv.r][mv.c] = null;

    let score;
    if (oppMoves === 0) {
      score = 100000;
    } else if (difficulty === 'hard') {
      score = myMoves * 1.4 - oppMoves * 1.7 + (Math.random() - 0.5) * 0.4;
    } else {
      score = myMoves - oppMoves * 1.05 + (Math.random() - 0.5) * 2.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }

  return best;
}
