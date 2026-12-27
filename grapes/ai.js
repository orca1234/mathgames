/**
 * 포도송이(Bunch of Grapes) AI 및 송이 생성 모듈
 * 책 원본 규모: 약 48~52알, 불규칙한 유기적 배치
 */

// 책 원본 느낌의 역삼각형 포도송이 생성 (줄별 개수: 7,7,6,6,5,5,4,4,3,2,1 = 50알)
export function generateGrapeCluster() {
  const rowCounts = [7, 7, 6, 6, 5, 5, 4, 4, 3, 2, 1];
  const nodes = [];
  const baseY = 34;
  const rowGap = 33;
  const colGap = 39;
  const centerX = 210;

  let id = 0;
  for (let r = 0; r < rowCounts.length; r++) {
    const count = rowCounts[r];
    const rowWidth = (count - 1) * colGap;
    const startX = centerX - rowWidth / 2;
    const stagger = r % 2 === 1 ? 5 : -5;

    for (let c = 0; c < count; c++) {
      // 살짝 불규칙한 위치·크기 변화 (책 일러스트 느낌)
      const jitterX = (Math.random() - 0.5) * 9;
      const jitterY = (Math.random() - 0.5) * 6;
      const radius = 16.5 + (Math.random() - 0.5) * 4.5;
      const rx = radius * (0.94 + Math.random() * 0.14);
      const ry = radius * (0.92 + Math.random() * 0.16);
      const rot = (Math.random() - 0.5) * 28;

      nodes.push({
        id: id++,
        row: r,
        col: c,
        x: startX + c * colGap + stagger * 0.6 + jitterX,
        y: baseY + r * rowGap + jitterY,
        rx,
        ry,
        rot,
        neighbors: [],
        owner: null, // null | 'player' | 'ai'
        consumed: false,
      });
    }
  }

  // 경계 인접 관계 자동 계산 (겹치거나 맞닿은 알 연결)
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const rowDiff = Math.abs(a.row - b.row);
      if (rowDiff > 1) continue;

      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const maxTouch = Math.max(a.rx, a.ry) + Math.max(b.rx, b.ry) + 14;
      if (dist <= maxTouch) {
        a.neighbors.push(b.id);
        b.neighbors.push(a.id);
      }
    }
  }

  // 고립 노드 방지 (혹시 연결이 0개면 가장 가까운 노드와 연결)
  for (const node of nodes) {
    if (node.neighbors.length === 0) {
      let closest = null;
      let minDist = Infinity;
      for (const other of nodes) {
        if (other.id === node.id) continue;
        const d = Math.hypot(node.x - other.x, node.y - other.y);
        if (d < minDist) {
          minDist = d;
          closest = other;
        }
      }
      if (closest) {
        node.neighbors.push(closest.id);
        closest.neighbors.push(node.id);
      }
    }
  }

  return nodes;
}

export function getAvailableNeighbors(nodes, nodeId, occupiedIds) {
  const node = nodes[nodeId];
  if (!node) return [];
  return node.neighbors.filter((nid) => {
    const n = nodes[nid];
    return n && !n.consumed && !occupiedIds.has(nid);
  });
}

// 특정 시작점 기준 도달 가능 영역 크기 (BFS)
function countReachable(nodes, startId, blockedSet, limit = 50) {
  const seen = new Set([startId]);
  const queue = [startId];
  let count = 0;

  while (queue.length > 0 && count < limit) {
    const curr = queue.shift();
    count++;
    for (const nid of nodes[curr].neighbors) {
      if (seen.has(nid) || blockedSet.has(nid) || nodes[nid].consumed) continue;
      seen.add(nid);
      queue.push(nid);
    }
  }
  return count;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// AI 시작 포도알 선택
export function chooseAiStartNode(nodes, playerStartId, difficulty = 'normal') {
  const candidates = nodes.filter((n) => n.id !== playerStartId);
  if (candidates.length === 0) return null;

  if (difficulty === 'easy') {
    return randomPick(candidates).id;
  }

  let bestScore = -Infinity;
  let bestIds = [];
  for (const n of candidates) {
    const degree = n.neighbors.length;
    const distFromPlayer = playerStartId !== null
      ? Math.hypot(n.x - nodes[playerStartId].x, n.y - nodes[playerStartId].y)
      : 100;
    const score = degree * 3 + Math.min(distFromPlayer, 180) * 0.04;
    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestIds = [n.id];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestIds.push(n.id);
    }
  }
  return randomPick(bestIds);
}

// AI 이동 포도알 선택
export function chooseAiMove(nodes, aiPos, playerPos, difficulty = 'normal') {
  const occupied = new Set([aiPos, playerPos]);
  const moves = getAvailableNeighbors(nodes, aiPos, occupied);
  if (moves.length === 0) return null;

  if (difficulty === 'easy') {
    return randomPick(moves);
  }

  let bestScore = -Infinity;
  let bestIds = [];

  for (const nextId of moves) {
    const blocked = new Set([aiPos, playerPos]);
    const mySpace = countReachable(nodes, nextId, blocked, 50);
    const myDeg = getAvailableNeighbors(nodes, nextId, blocked).length;

    let score = mySpace * 2.2 + myDeg * 3.0;

    if (difficulty === 'hard') {
      const oppBlocked = new Set([aiPos, nextId]);
      const oppSpace = countReachable(nodes, playerPos, oppBlocked, 50);
      const oppDeg = getAvailableNeighbors(nodes, playerPos, oppBlocked).length;
      score += (mySpace - oppSpace) * 1.4 - oppDeg * 2.2;
      if (oppDeg === 0) score += 10000;
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestIds = [nextId];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestIds.push(nextId);
    }
  }

  return randomPick(bestIds);
}
