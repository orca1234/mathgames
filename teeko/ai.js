/**
 * 티코(Teeko) AI 및 승패 판정 모듈
 * 판: 5 x 5, 각자 4개 말, 직선 4목 또는 축 정렬 정사각형(2x2~5x5) 승리
 */

export const SIZE = 5;
export const TOKENS_PER_PLAYER = 4;

export const DIRS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

const LINE_DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function getPlayerTokens(board, owner) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === owner) list.push({ r, c });
    }
  }
  return list;
}

export function getEmptyCells(board) {
  const list = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (!board[r][c]) list.push({ r, c });
    }
  }
  return list;
}

export function getAdjacentEmpty(board, r, c) {
  const list = [];
  for (const [dr, dc] of DIRS_8) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc) && !board[nr][nc]) {
      list.push({ fromR: r, fromC: c, toR: nr, toC: nc });
    }
  }
  return list;
}

export function getAllMoveActions(board, owner) {
  const actions = [];
  for (const t of getPlayerTokens(board, owner)) {
    actions.push(...getAdjacentEmpty(board, t.r, t.c));
  }
  return actions;
}

// 승리 패턴 검사 (직선 4목 또는 2x2~5x5 축 정렬 정사각형)
export function checkTeekoWin(board, owner) {
  // 1. 직선 4목
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== owner) continue;
      for (const [dr, dc] of LINE_DIRS) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (!inBounds(er, ec)) continue;

        let ok = true;
        const cells = [];
        for (let s = 0; s < 4; s++) {
          const nr = r + dr * s;
          const nc = c + dc * s;
          if (board[nr][nc] !== owner) {
            ok = false;
            break;
          }
          cells.push({ r: nr, c: nc });
        }
        if (ok) return { kind: 'line', owner, cells };
      }
    }
  }

  // 2. 2x2 ~ 5x5 축 정렬 정사각형 (기울어진 사각형 제외)
  for (let s = 1; s < SIZE; s++) {
    for (let r = 0; r + s < SIZE; r++) {
      for (let c = 0; c + s < SIZE; c++) {
        if (
          board[r][c] === owner &&
          board[r][c + s] === owner &&
          board[r + s][c] === owner &&
          board[r + s][c + s] === owner
        ) {
          return {
            kind: 'square',
            owner,
            cells: [
              { r, c },
              { r, c: c + s },
              { r: r + s, c: c + s },
              { r: r + s, c },
            ],
            size: s + 1,
          };
        }
      }
    }
  }

  return null;
}

// 특정 플레이어의 모든 4칸 승리 패턴 중 현재 일치 개수 점수
function evaluateOwnerPotential(board, owner) {
  const opp = owner === 'player' ? 'ai' : 'player';
  let score = 0;

  // 직선 패턴
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      for (const [dr, dc] of LINE_DIRS) {
        if (!inBounds(r + dr * 3, c + dc * 3)) continue;
        let mine = 0;
        let blocked = false;
        for (let s = 0; s < 4; s++) {
          const v = board[r + dr * s][c + dc * s];
          if (v === owner) mine++;
          else if (v === opp) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          if (mine === 4) score += 100000;
          else if (mine === 3) score += 260;
          else if (mine === 2) score += 22;
          else if (mine === 1) score += 2;
        }
      }
    }
  }

  // 2x2 ~ 5x5 축 정렬 정사각형 패턴
  for (let s = 1; s < SIZE; s++) {
    for (let r = 0; r + s < SIZE; r++) {
      for (let c = 0; c + s < SIZE; c++) {
        const vals = [
          board[r][c],
          board[r][c + s],
          board[r + s][c],
          board[r + s][c + s],
        ];
        if (vals.includes(opp)) continue;
        const mine = vals.filter((v) => v === owner).length;
        if (mine === 4) score += 100000;
        else if (mine === 3) score += 280;
        else if (mine === 2) score += 24;
        else if (mine === 1) score += 2;
      }
    }
  }

  // 중앙 근접 가산점
  for (const t of getPlayerTokens(board, owner)) {
    const d = Math.abs(t.r - 2) + Math.abs(t.c - 2);
    score += (4 - d) * 3;
  }

  return score;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// 1단계: 배치 AI (배치 단계 즉시 승리 회피)
export function chooseAiPlacement(board, difficulty = 'normal') {
  const empties = getEmptyCells(board);
  if (empties.length === 0) return null;

  // 배치 단계에서 즉시 4목/정사각형 완성 수 제외
  const nonWinning = empties.filter((p) => {
    board[p.r][p.c] = 'ai';
    const win = checkTeekoWin(board, 'ai');
    board[p.r][p.c] = null;
    return !win;
  });
  const pool = nonWinning.length > 0 ? nonWinning : empties;

  if (difficulty === 'easy') return randomPick(pool);

  // 상대 방어 우선 확인
  for (const p of pool) {
    board[p.r][p.c] = 'player';
    const win = checkTeekoWin(board, 'player');
    board[p.r][p.c] = null;
    if (win) return p;
  }

  let bestScore = -Infinity;
  let best = [];
  for (const p of pool) {
    board[p.r][p.c] = 'ai';
    const score =
      evaluateOwnerPotential(board, 'ai') -
      evaluateOwnerPotential(board, 'player') * (difficulty === 'hard' ? 1.05 : 0.75) +
      (difficulty === 'normal' ? (Math.random() - 0.5) * 18 : 0);
    board[p.r][p.c] = null;
    if (score > bestScore + 1e-6) {
      bestScore = score;
      best = [p];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      best.push(p);
    }
  }
  return randomPick(best);
}

// 2단계: 1칸 이동 AI
export function chooseAiMove(board, difficulty = 'normal') {
  const actions = getAllMoveActions(board, 'ai');
  if (actions.length === 0) return null;
  if (difficulty === 'easy') return randomPick(actions);

  // 즉시 승리 확인
  for (const a of actions) {
    board[a.fromR][a.fromC] = null;
    board[a.toR][a.toC] = 'ai';
    const win = checkTeekoWin(board, 'ai');
    board[a.toR][a.toC] = null;
    board[a.fromR][a.fromC] = 'ai';
    if (win) return a;
  }

  let bestScore = -Infinity;
  let best = [];
  for (const a of actions) {
    board[a.fromR][a.fromC] = null;
    board[a.toR][a.toC] = 'ai';

    let score =
      evaluateOwnerPotential(board, 'ai') -
      evaluateOwnerPotential(board, 'player') * (difficulty === 'hard' ? 1.15 : 0.8);

    // 어려움: 상대 다음 턴 즉시 승리 허용 시 큰 감점
    if (difficulty === 'hard') {
      const oppActions = getAllMoveActions(board, 'player');
      for (const oa of oppActions) {
        board[oa.fromR][oa.fromC] = null;
        board[oa.toR][oa.toC] = 'player';
        const oppWin = checkTeekoWin(board, 'player');
        board[oa.toR][oa.toC] = null;
        board[oa.fromR][oa.fromC] = 'player';
        if (oppWin) {
          score -= 50000;
          break;
        }
      }
    } else {
      score += (Math.random() - 0.5) * 18;
    }

    board[a.toR][a.toC] = null;
    board[a.fromR][a.fromC] = 'ai';

    if (score > bestScore + 1e-6) {
      bestScore = score;
      best = [a];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      best.push(a);
    }
  }
  return randomPick(best);
}
