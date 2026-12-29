/**
 * 심(Sim) 규칙 및 AI 모듈
 * 6개 점(0~5), 총 15개 간선, 파랑('player') vs 빨강('ai')
 * 자동 승패 판정 없음 — 수동 SIM 선언 검증 함수만 제공
 */

export const NUM_DOTS = 6;

export function edgeKey(a, b) {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function getAllEdges() {
  const list = [];
  for (let i = 0; i < NUM_DOTS; i++) {
    for (let j = i + 1; j < NUM_DOTS; j++) {
      list.push({ a: i, b: j, key: edgeKey(i, j) });
    }
  }
  return list;
}

export function getAvailableEdges(edges) {
  return getAllEdges().filter((e) => !edges.has(e.key));
}

// 지목한 3점이 단색 삼각형인지 확인 (반환: 'player' | 'ai' | null)
export function checkTriangleColor(edges, a, b, c) {
  const c1 = edges.get(edgeKey(a, b));
  const c2 = edges.get(edgeKey(b, c));
  const c3 = edges.get(edgeKey(a, c));
  if (!c1 || !c2 || !c3) return null;
  if (c1 === c2 && c2 === c3) return c1;
  return null;
}

// 현재 판에 존재하는 단색 삼각형 1개 탐색 (AI SIM 선언용)
export function findAnyTriangle(edges) {
  for (let a = 0; a < NUM_DOTS; a++) {
    for (let b = a + 1; b < NUM_DOTS; b++) {
      for (let c = b + 1; c < NUM_DOTS; c++) {
        const owner = checkTriangleColor(edges, a, b, c);
        if (owner) return { dots: [a, b, c], owner };
      }
    }
  }
  return null;
}

function createsTriangleFor(edges, a, b, owner) {
  for (let c = 0; c < NUM_DOTS; c++) {
    if (c === a || c === b) continue;
    if (edges.get(edgeKey(a, c)) === owner && edges.get(edgeKey(b, c)) === owner) {
      return true;
    }
  }
  return false;
}

export function shouldAiCallSim(edges, difficulty = 'normal') {
  const tri = findAnyTriangle(edges);
  if (!tri) return null;

  if (difficulty === 'easy') {
    return Math.random() < 0.5 ? tri : null;
  }
  if (difficulty === 'normal') {
    return Math.random() < 0.8 ? tri : null;
  }
  return tri;
}

export function chooseAiEdge(edges, difficulty = 'normal') {
  const avail = getAvailableEdges(edges);
  if (avail.length === 0) return null;

  if (difficulty === 'easy') {
    return avail[Math.floor(Math.random() * avail.length)];
  }

  const safe = avail.filter((e) => !createsTriangleFor(edges, e.a, e.b, 'ai'));
  const pool = safe.length > 0 ? safe : avail;

  if (difficulty === 'normal') {
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // 어려움: 자기 삼각형 회피 + 상대에게 안전한 간선을 많이 남기지 않는 간선 선호
  let best = pool[0];
  let bestScore = -Infinity;
  for (const e of pool) {
    edges.set(e.key, 'ai');
    const rest = getAvailableEdges(edges);
    const oppSafe = rest.filter((re) => !createsTriangleFor(edges, re.a, re.b, 'player')).length;
    const blocksPlayer = createsTriangleFor(edges, e.a, e.b, 'player') ? 2.5 : 0;
    edges.delete(e.key);

    const score = -oppSafe * 1.4 + blocksPlayer + Math.random() * 0.4;
    if (score > bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}
