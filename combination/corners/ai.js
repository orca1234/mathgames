/**
 * 꼭짓점(Corners) 규칙 및 AI 모듈
 * 허용 사각형: 90도 축 정렬 정사각형 + 45도 마름모 정사각형만 허용
 */

export function createBoard(size) {
  return Array.from({ length: size }, () => new Array(size).fill(null));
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

export function countShaded(board, owner) {
  const size = board.length;
  let total = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = board[r][c];
      if (cell && cell.owner === owner && cell.shaded) total++;
    }
  }
  return total;
}

// 보드 크기별 가능한 모든 90도 / 45도 정사각형 후보 반환
export function getAllSquareDefs(size) {
  const defs = [];

  // 1. 90도 축 정렬 정사각형
  for (let s = 1; s < size; s++) {
    for (let r = 0; r + s < size; r++) {
      for (let c = 0; c + s < size; c++) {
        const corners = [
          { r, c },
          { r, c: c + s },
          { r: r + s, c: c + s },
          { r: r + s, c },
        ];
        const fill = [];
        for (let rr = r; rr <= r + s; rr++) {
          for (let cc = c; cc <= c + s; cc++) {
            fill.push({ r: rr, c: cc });
          }
        }
        defs.push({
          id: `90-${r}-${c}-${s}`,
          kind: '90',
          size: s + 1,
          label: `90° ${s + 1}×${s + 1}`,
          corners,
          fill,
        });
      }
    }
  }

  // 2. 45도 마름모 정사각형 (중심 cr,cc, 반지름 d)
  for (let d = 1; d < size; d++) {
    for (let cr = d; cr + d < size; cr++) {
      for (let cc = d; cc + d < size; cc++) {
        const corners = [
          { r: cr - d, c: cc },
          { r: cr, c: cc + d },
          { r: cr + d, c: cc },
          { r: cr, c: cc - d },
        ];
        const fill = [];
        for (let rr = cr - d; rr <= cr + d; rr++) {
          for (let cc2 = cc - d; cc2 <= cc + d; cc2++) {
            if (Math.abs(rr - cr) + Math.abs(cc2 - cc) <= d) {
              fill.push({ r: rr, c: cc2 });
            }
          }
        }
        defs.push({
          id: `45-${cr}-${cc}-${d}`,
          kind: '45',
          size: d,
          label: `45° r=${d}`,
          corners,
          fill,
        });
      }
    }
  }

  return defs;
}

export function getClaimableSquares(board, squareDefs, owner) {
  const result = [];
  for (const sq of squareDefs) {
    let allMine = true;
    let newShaded = 0;
    for (const pt of sq.corners) {
      const cell = board[pt.r][pt.c];
      if (!cell || cell.owner !== owner) {
        allMine = false;
        break;
      }
      if (!cell.shaded) newShaded++;
    }
    if (!allMine || newShaded === 0) continue;

    let emptyInside = 0;
    for (const pt of sq.fill) {
      if (board[pt.r][pt.c] === null) emptyInside++;
    }
    result.push({ ...sq, newShaded, emptyInside });
  }

  // 신규 득점 큰 순, 내부 빈 칸 많은 순
  result.sort((a, b) => b.newShaded - a.newShaded || b.emptyInside - a.emptyInside);
  return result;
}

export function applyClaim(board, sq, owner) {
  let addedPoints = 0;
  let filledDots = 0;

  for (const pt of sq.corners) {
    const cell = board[pt.r][pt.c];
    if (cell && cell.owner === owner && !cell.shaded) {
      cell.shaded = true;
      addedPoints++;
    }
  }

  for (const pt of sq.fill) {
    if (board[pt.r][pt.c] === null) {
      board[pt.r][pt.c] = { owner, shaded: false };
      filledDots++;
    }
  }

  return { addedPoints, filledDots };
}

function squarePotentialAt(board, squareDefs, r, c, owner) {
  const opp = owner === 'player' ? 'ai' : 'player';
  let score = 0;
  for (const sq of squareDefs) {
    let hits = false;
    let mine = 0;
    let blocked = false;
    for (const pt of sq.corners) {
      if (pt.r === r && pt.c === c) hits = true;
      const cell = board[pt.r][pt.c];
      if (!cell) continue;
      if (cell.owner === opp) {
        blocked = true;
        break;
      }
      if (cell.owner === owner) mine++;
    }
    if (!hits || blocked) continue;
    if (mine === 3) score += 90; // 이번 배치로 4꼭짓점 완성
    else if (mine === 2) score += 16;
    else if (mine === 1) score += 3;
    else score += 0.5;
  }
  return score;
}

export function chooseAiAction(board, squareDefs, difficulty = 'normal', claimOnly = false) {
  const claims = getClaimableSquares(board, squareDefs, 'ai');
  const empties = getEmptyCells(board);

  if (claimOnly) {
    if (claims.length === 0) return null;
    if (difficulty === 'easy') {
      return { type: 'claim', sq: claims[Math.floor(Math.random() * claims.length)] };
    }
    return { type: 'claim', sq: claims[0] };
  }

  if (claims.length > 0) {
    if (difficulty === 'easy' && Math.random() < 0.7) {
      return { type: 'claim', sq: claims[Math.floor(Math.random() * claims.length)] };
    }
    if (difficulty === 'normal' || claims[0].newShaded >= 3 || empties.length <= 6) {
      return { type: 'claim', sq: claims[0] };
    }
    if (claims[0].newShaded >= 2 && claims[0].emptyInside >= 1) {
      return { type: 'claim', sq: claims[0] };
    }
  }

  if (empties.length === 0) return null;

  if (difficulty === 'easy') {
    const pick = empties[Math.floor(Math.random() * empties.length)];
    return { type: 'place', r: pick.r, c: pick.c };
  }

  let best = empties[0];
  let bestScore = -Infinity;
  for (const pt of empties) {
    const own = squarePotentialAt(board, squareDefs, pt.r, pt.c, 'ai');
    const block = squarePotentialAt(board, squareDefs, pt.r, pt.c, 'player');
    const score =
      own + block * (difficulty === 'hard' ? 0.95 : 0.45) +
      (difficulty === 'normal' ? (Math.random() - 0.5) * 6 : (Math.random() - 0.5) * 0.5);
    if (score > bestScore) {
      bestScore = score;
      best = pt;
    }
  }
  return { type: 'place', r: best.r, c: best.c };
}
