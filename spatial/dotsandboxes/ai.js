/**
 * 점과 상자 AI 모듈
 * 난이도: easy(무작위) / normal(안전 선 우선) / hard(최소 체인 손실)
 */

export function getEdgeKey(type, r, c) {
  return `${type}:${r}:${c}`;
}

export function getAllEdges(dotCount) {
  const edges = [];
  const boxCount = dotCount - 1;
  // 가로 변
  for (let r = 0; r < dotCount; r++) {
    for (let c = 0; c < boxCount; c++) {
      edges.push({ type: 'h', r, c, key: getEdgeKey('h', r, c) });
    }
  }
  // 세로 변
  for (let r = 0; r < boxCount; r++) {
    for (let c = 0; c < dotCount; c++) {
      edges.push({ type: 'v', r, c, key: getEdgeKey('v', r, c) });
    }
  }
  return edges;
}

export function getAdjacentBoxes(edge, boxCount) {
  const list = [];
  if (edge.type === 'h') {
    if (edge.r > 0) list.push({ r: edge.r - 1, c: edge.c });
    if (edge.r < boxCount) list.push({ r: edge.r, c: edge.c });
  } else {
    if (edge.c > 0) list.push({ r: edge.r, c: edge.c - 1 });
    if (edge.c < boxCount) list.push({ r: edge.r, c: edge.c });
  }
  return list;
}

export function countBoxSides(drawnEdges, r, c) {
  let count = 0;
  if (drawnEdges.has(getEdgeKey('h', r, c))) count++;
  if (drawnEdges.has(getEdgeKey('h', r + 1, c))) count++;
  if (drawnEdges.has(getEdgeKey('v', r, c))) count++;
  if (drawnEdges.has(getEdgeKey('v', r, c + 1))) count++;
  return count;
}

function getBoxEdges(r, c) {
  return [
    { type: 'h', r, c, key: getEdgeKey('h', r, c) },
    { type: 'h', r: r + 1, c, key: getEdgeKey('h', r + 1, c) },
    { type: 'v', r, c, key: getEdgeKey('v', r, c) },
    { type: 'v', r, c: c + 1, key: getEdgeKey('v', r, c + 1) },
  ];
}

// 특정 변을 그렸을 때 즉시 완성되는 상자 수
function countCompletingBoxes(drawnEdges, edge, boxCount) {
  let completed = 0;
  const boxes = getAdjacentBoxes(edge, boxCount);
  for (const b of boxes) {
    if (countBoxSides(drawnEdges, b.r, b.c) === 3) {
      completed++;
    }
  }
  return completed;
}

// 특정 변을 그렸을 때 상대에게 3변 상자를 주는지 여부
function givesThreeSidedBox(drawnEdges, edge, boxCount) {
  const boxes = getAdjacentBoxes(edge, boxCount);
  for (const b of boxes) {
    if (countBoxSides(drawnEdges, b.r, b.c) === 2) {
      return true;
    }
  }
  return false;
}

// 특정 변 선택 시 상대가 연쇄로 먹을 수 있는 예상 상자 수 추정
function simulateChainLoss(drawnEdges, startEdge, boxCount) {
  const sim = new Set(drawnEdges);
  sim.add(startEdge.key);
  let taken = 0;

  while (true) {
    let found = null;
    for (let r = 0; r < boxCount && !found; r++) {
      for (let c = 0; c < boxCount && !found; c++) {
        if (countBoxSides(sim, r, c) === 3) {
          const open = getBoxEdges(r, c).find((e) => !sim.has(e.key));
          if (open) found = open;
        }
      }
    }
    if (!found) break;
    const gain = countCompletingBoxes(sim, found, boxCount);
    sim.add(found.key);
    taken += gain;
  }

  return taken;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function chooseAiMove(drawnEdges, dotCount, difficulty = 'normal') {
  const boxCount = dotCount - 1;
  const available = getAllEdges(dotCount).filter((e) => !drawnEdges.has(e.key));
  if (available.length === 0) return null;

  // 1순위: 즉시 완성 가능한 상자
  const scoringMoves = available
    .map((e) => ({ edge: e, gain: countCompletingBoxes(drawnEdges, e, boxCount) }))
    .filter((m) => m.gain > 0)
    .sort((a, b) => b.gain - a.gain);

  if (scoringMoves.length > 0) {
    const topGain = scoringMoves[0].gain;
    const topMoves = scoringMoves.filter((m) => m.gain === topGain).map((m) => m.edge);
    return randomPick(topMoves);
  }

  // 쉬움: 무작위 선택
  if (difficulty === 'easy') {
    return randomPick(available);
  }

  // 2순위: 상대에게 3변 상자를 주지 않는 안전한 선
  const safeMoves = available.filter((e) => !givesThreeSidedBox(drawnEdges, e, boxCount));
  if (safeMoves.length > 0) {
    return randomPick(safeMoves);
  }

  // 보통: 안전한 선이 없으면 무작위
  if (difficulty === 'normal') {
    return randomPick(available);
  }

  // 어려움: 최소 체인 손실 선 선택
  let minLoss = Infinity;
  let bestMoves = [];
  for (const edge of available) {
    const loss = simulateChainLoss(drawnEdges, edge, boxCount);
    if (loss < minLoss) {
      minLoss = loss;
      bestMoves = [edge];
    } else if (loss === minLoss) {
      bestMoves.push(edge);
    }
  }

  return randomPick(bestMoves);
}
