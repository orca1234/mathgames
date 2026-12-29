/**
 * 질서와 혼돈(Order and Chaos) AI 및 규칙 모듈
 * 판: 6 x 6, 매 턴 X 또는 O 자유 선택, 같은 기호 5목 시 질서 승
 */

export const SIZE = 6;
export const WIN_K = 5;

const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

// 5목 달성 여부 및 승리 선분
export function checkFiveInRow(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const sym = cell.sym;

      for (const [dr, dc] of DIRS) {
        const er = r + dr * (WIN_K - 1);
        const ec = c + dc * (WIN_K - 1);
        if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;

        let ok = true;
        const line = [];
        for (let s = 0; s < WIN_K; s++) {
          const nr = r + dr * s;
          const nc = c + dc * s;
          const ncCell = board[nr][nc];
          if (!ncCell || ncCell.sym !== sym) {
            ok = false;
            break;
          }
          line.push({ r: nr, c: nc });
        }
        if (ok) return { sym, line };
      }
    }
  }
  return null;
}

// 앞으로 5목 가능성이 하나라도 남았는지 검사
export function canOrderStillWin(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * (WIN_K - 1);
        const ec = c + dc * (WIN_K - 1);
        if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;

        let hasX = false;
        let hasO = false;
        for (let s = 0; s < WIN_K; s++) {
          const cell = board[r + dr * s][c + dc * s];
          if (!cell) continue;
          if (cell.sym === 'X') hasX = true;
          else if (cell.sym === 'O') hasO = true;
        }
        // 한 종류 기호만 있거나 비어 있으면 5목 가능
        if (!(hasX && hasO)) return true;
      }
    }
  }
  return false;
}

function getEmpties(board) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!board[r][c]) list.push({ r, c });
    }
  }
  return list;
}

// 특정 기호의 5칸 창 위협 점수 합산
function evaluateBoardForOrder(board) {
  let score = 0;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of DIRS) {
        const er = r + dr * (WIN_K - 1);
        const ec = c + dc * (WIN_K - 1);
        if (er < 0 || er >= SIZE || ec < 0 || ec >= SIZE) continue;

        let xCount = 0;
        let oCount = 0;
        for (let s = 0; s < WIN_K; s++) {
          const cell = board[r + dr * s][c + dc * s];
          if (!cell) continue;
          if (cell.sym === 'X') xCount++;
          else if (cell.sym === 'O') oCount++;
        }
        if (xCount > 0 && oCount > 0) continue;
        const cnt = xCount || oCount;
        if (cnt === 5) score += 100000;
        else if (cnt === 4) score += 900;
        else if (cnt === 3) score += 90;
        else if (cnt === 2) score += 14;
        else if (cnt === 1) score += 2;
      }
    }
  }
  return score;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function chooseAiMove(board, aiRole, difficulty = 'normal') {
  const empties = getEmpties(board);
  if (empties.length === 0) return null;

  const candidates = [];
  for (const pos of empties) {
    candidates.push({ r: pos.r, c: pos.c, sym: 'X' });
    candidates.push({ r: pos.r, c: pos.c, sym: 'O' });
  }

  if (difficulty === 'easy') {
    return randomPick(candidates);
  }

  // 질서 AI: 즉시 5목 승리 우선
  if (aiRole === 'order') {
    for (const m of candidates) {
      board[m.r][m.c] = { sym: m.sym, role: 'order' };
      const win = checkFiveInRow(board);
      board[m.r][m.c] = null;
      if (win) return m;
    }
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const m of candidates) {
    board[m.r][m.c] = { sym: m.sym, role: aiRole };
    const winNow = checkFiveInRow(board);
    const orderVal = evaluateBoardForOrder(board);

    // 혼돈 AI는 질서의 즉시 5목 가능 수를 가장 크게 피함
    let score = aiRole === 'order' ? orderVal : -orderVal;
    if (aiRole === 'chaos' && winNow) {
      score -= 1000000;
    } else if (aiRole === 'chaos' && !canOrderStillWin(board)) {
      score += 1000000;
    }

    board[m.r][m.c] = null;

    if (difficulty === 'normal') {
      score += (Math.random() - 0.5) * 20;
    } else if (aiRole === 'chaos') {
      // 어려움 혼돈: 상대의 반대 기호 배치로 5칸 창 차단 가산
      const distCenter = Math.abs(m.r - 2.5) + Math.abs(m.c - 2.5);
      score -= distCenter * 1.2;
    } else {
      const distCenter = Math.abs(m.r - 2.5) + Math.abs(m.c - 2.5);
      score -= distCenter * 1.5;
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestMoves = [m];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestMoves.push(m);
    }
  }

  return randomPick(bestMoves);
}
