/**
 * 블랙홀(Black Hole) AI 및 피라미드 모듈
 * 6줄 21개 원, 1~10 순차 배치, 마지막 빈 원 인접 파괴
 */

export const ROWS = 6;
export const MAX_NUM = 10;

export function buildPyramid() {
  const nodes = [];
  const centerX = 210;
  const startY = 48;
  const rowGap = 58;
  const colGap = 64;
  const r = 27;

  let id = 0;
  for (let row = 0; row < ROWS; row++) {
    const count = row + 1;
    const width = (count - 1) * colGap;
    const startX = centerX - width / 2;
    for (let col = 0; col < count; col++) {
      nodes.push({
        id: id++,
        row,
        col,
        x: startX + col * colGap,
        y: startY + row * rowGap,
        r,
        neighbors: [],
        owner: null, // null | 'player' | 'ai'
        value: null,
        destroyed: false,
        isBlackHole: false,
      });
    }
  }

  // 삼각형 인접 관계 연결 (최대 6방향)
  const byCoord = new Map();
  for (const n of nodes) {
    byCoord.set(`${n.row},${n.col}`, n.id);
  }
  const adjOffsets = [
    [-1, -1], [-1, 0],
    [0, -1],           [0, 1],
    [1, 0],  [1, 1],
  ];

  for (const n of nodes) {
    for (const [dr, dc] of adjOffsets) {
      const nid = byCoord.get(`${n.row + dr},${n.col + dc}`);
      if (nid !== undefined) {
        n.neighbors.push(nid);
      }
    }
  }

  return nodes;
}

export function getEmptyNodes(nodes) {
  return nodes.filter((n) => n.owner === null);
}

// 특정 빈 원이 블랙홀이 될 경우 양쪽 예상 손실 합 계산
function lossIfBlackHole(nodes, holeId) {
  let playerLoss = 0;
  let aiLoss = 0;
  for (const nid of nodes[holeId].neighbors) {
    const adj = nodes[nid];
    if (adj.owner === 'player') playerLoss += adj.value || 0;
    else if (adj.owner === 'ai') aiLoss += adj.value || 0;
  }
  return { playerLoss, aiLoss };
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function chooseAiNode(nodes, aiNextVal, difficulty = 'normal') {
  const empties = getEmptyNodes(nodes);
  if (empties.length === 0) return null;

  if (difficulty === 'easy') {
    return randomPick(empties).id;
  }

  let bestScore = -Infinity;
  let bestIds = [];

  for (const cand of empties) {
    // 임시 배치
    cand.owner = 'ai';
    cand.value = aiNextVal;

    // 남은 빈 칸 중 가장 AI에게 불리한 블랙홀 후보를 고려
    const rem = getEmptyNodes(nodes);
    let score = 0;

    if (rem.length === 1) {
      const { playerLoss, aiLoss } = lossIfBlackHole(nodes, rem[0].id);
      score = (playerLoss - aiLoss) * 100;
    } else {
      // 인접한 빈 칸이 적고(안전), 상대 큰 숫자 근처면 유리
      let emptyAdj = 0;
      let playerSumAdj = 0;
      let aiSumAdj = 0;
      for (const nid of cand.neighbors) {
        const adj = nodes[nid];
        if (adj.owner === null) emptyAdj++;
        else if (adj.owner === 'player') playerSumAdj += adj.value || 0;
        else if (adj.owner === 'ai') aiSumAdj += adj.value || 0;
      }

      if (difficulty === 'normal') {
        score = playerSumAdj * 1.6 - aiNextVal * emptyAdj * 0.9 - aiSumAdj * 0.4 + (Math.random() - 0.5) * 3;
      } else {
        // 어려움: 큰 숫자는 빈 칸 적은 곳에, 작은 숫자는 빈 칸 많은 미끼로 활용
        score =
          (aiNextVal >= 6 ? -emptyAdj * aiNextVal * 0.85 : emptyAdj * (5 - aiNextVal) * 0.5) +
          playerSumAdj * 1.9 -
          aiSumAdj * 0.65;
        // 전체 남은 빈 칸 중 최악 블랙홀 손실 보정
        let worstDiff = Infinity;
        for (const hole of rem) {
          const { playerLoss, aiLoss } = lossIfBlackHole(nodes, hole.id);
          const diff = playerLoss - aiLoss;
          if (diff < worstDiff) worstDiff = diff;
        }
        score += worstDiff * 0.55;
      }
    }

    cand.owner = null;
    cand.value = null;

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestIds = [cand.id];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestIds.push(cand.id);
    }
  }

  return randomPick(bestIds);
}
