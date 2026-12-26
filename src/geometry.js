/**
 * 纯几何与网格工具（零浏览器依赖，可供 Node.js 校验脚本直接导入）。
 */

/**
 * 将局部坐标按顺时针旋转 90° × rot 次，并归一化到 (0, 0) 起。
 *
 * @param {Array<[number, number]>} cells 物件局部格坐标列表
 * @param {number} rot 顺时针旋转次数（自动取模 4）
 * @returns {Array<[number, number]>} 归一化后的局部格坐标列表
 */
export function rotateCells(cells, rot) {
  const r = ((rot % 4) + 4) % 4;
  const transformed = cells.map(([x, y]) => {
    let nx = x;
    let ny = y;
    for (let i = 0; i < r; i++) {
      const tx = -ny;
      const ty = nx;
      nx = tx;
      ny = ty;
    }
    return [nx, ny];
  });

  let minX = Infinity;
  let minY = Infinity;
  for (const [x, y] of transformed) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
  }
  return transformed.map(([x, y]) => [x - minX, y - minY]);
}

/**
 * 计算形状包围盒尺寸（以格子为单位）。
 *
 * @param {Array<[number, number]>} cells 归一化后的局部格坐标
 * @returns {{ w: number, h: number }} 宽高格数
 */
export function getShapeSize(cells) {
  let maxX = 0;
  let maxY = 0;
  for (const [x, y] of cells) {
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { w: maxX + 1, h: maxY + 1 };
}

/**
 * 生成形状的规范化签名（排序后序列化），用于无视坐标顺序的等价比较。
 *
 * @param {Array<[number, number]>} cells 归一化后的局部格坐标
 * @returns {string} 规范化坐标签名
 */
export function canonicalizeCells(cells) {
  const sorted = [...cells].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return sorted.map(([x, y]) => `${x},${y}`).join("|");
}

/**
 * 判定同一形状在两个旋转角下是否完全同形（处理 90° / 180° 旋转对称物件）。
 *
 * @param {Array<[number, number]>} cells 物件局部格坐标
 * @param {number} rotA 旋转角 A
 * @param {number} rotB 旋转角 B
 * @returns {boolean} 两个角度旋转后的占用格是否完全一致
 */
export function areShapesEquivalent(cells, rotA, rotB) {
  return canonicalizeCells(rotateCells(cells, rotA)) === canonicalizeCells(rotateCells(cells, rotB));
}

/**
 * 判定两组网格坐标是否存在四邻接关系（曼哈顿距离等于 1）。
 *
 * @param {Array<[number, number]>} cellsA 坐标组 A
 * @param {Array<[number, number]>} cellsB 坐标组 B
 * @returns {boolean} 是否相邻
 */
export function areCellsAdjacent(cellsA, cellsB) {
  for (const [ax, ay] of cellsA) {
    for (const [bx, by] of cellsB) {
      if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) return true;
    }
  }
  return false;
}
