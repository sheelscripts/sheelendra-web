import { clamp, dist2 } from './math.js';

/**
 * Encapsulates the 20x14 warehouse occupancy map, A* path planning,
 * and ray-casting queries used by the AMR LiDAR sensor.
 */
export class GridMap {
  cols = 20;
  rows = 14;

  parkCell = { x: 9, y: 12 };
  parkCellSecondary = { x: 11, y: 12 };
  pickCell = { x: 9, y: 2 };
  handoffCell = { x: 12, y: 8 };
  handoffPoint = { x: 12.5, y: 8.5 };
  outboundDrop = { x: 19.5, y: 8.5 };

  inboundStopX = 9.5;
  inboundY = 1.5;
  inboundXMin = 9;
  inboundXMax = 19;
  inboundRow = 1;

  outboundCol = 19;
  outboundYMin = 3;
  outboundYMax = 13;

  shelfRows = [2, 5, 8, 11];
  shelfXMin = 1;
  shelfXMax = 6;
  shelfBoxes = [
    [1, 1, 0, 1, 1, 1],
    [1, 0, 1, 1, 0, 1],
    [0, 1, 1, 1, 1, 0],
    [1, 1, 1, 0, 1, 1],
  ];

  fence = { x0: 13, x1: 18, y0: 6, y1: 10 };

  static #DIRECTIONS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  isBlocked(cx, cy) {
    if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) {
      return true;
    }

    if (cx >= this.shelfXMin && cx <= this.shelfXMax && this.shelfRows.includes(cy)) {
      return true;
    }

    if (cy === this.inboundRow && cx >= this.inboundXMin && cx <= this.inboundXMax) {
      return true;
    }

    if (cx === this.outboundCol && cy >= this.outboundYMin && cy <= this.outboundYMax) {
      return true;
    }

    if (cx >= this.fence.x0 && cx <= this.fence.x1 && cy >= this.fence.y0 && cy <= this.fence.y1) {
      return true;
    }

    return false;
  }

  findNearestFreeCell(worldX, worldY) {
    const startX = clamp(Math.floor(worldX), 0, this.cols - 1);
    const startY = clamp(Math.floor(worldY), 0, this.rows - 1);

    if (!this.isBlocked(startX, startY)) {
      return { x: startX, y: startY };
    }

    let bestCell = null;
    let bestDist = Infinity;

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (this.isBlocked(x, y)) {
          continue;
        }

        const distance = dist2(worldX, worldY, x + 0.5, y + 0.5);

        if (distance < bestDist) {
          bestDist = distance;
          bestCell = { x, y };
        }
      }
    }

    return bestCell ?? { x: this.parkCell.x, y: this.parkCell.y };
  }

  /** Computes an 8-way A* path preventing diagonal corner cutting. */
  planPath(start, goal) {
    if (this.isBlocked(goal.x, goal.y)) {
      return null;
    }

    if (start.x === goal.x && start.y === goal.y) {
      return [{ x: start.x, y: start.y }];
    }

    const total = this.cols * this.rows;
    const keyOf = (x, y) => y * this.cols + x;
    const octile = (ax, ay, bx, by) => {
      const dx = Math.abs(bx - ax);
      const dy = Math.abs(by - ay);
      return dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };

    const gScore = new Float64Array(total).fill(Infinity);
    const fScore = new Float64Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);

    const startKey = keyOf(start.x, start.y);
    const goalKey = keyOf(goal.x, goal.y);

    gScore[startKey] = 0;
    fScore[startKey] = octile(start.x, start.y, goal.x, goal.y);

    const open = [startKey];
    inOpen[startKey] = 1;

    while (open.length > 0) {
      let bestIndex = 0;

      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestIndex]]) {
          bestIndex = i;
        }
      }

      const current = open.splice(bestIndex, 1)[0];
      inOpen[current] = 0;

      if (current === goalKey) {
        return this.#reconstructPath(cameFrom, current);
      }

      closed[current] = 1;
      const cx = current % this.cols;
      const cy = Math.floor(current / this.cols);

      for (const [dx, dy, stepCost] of GridMap.#DIRECTIONS) {
        const nx = cx + dx;
        const ny = cy + dy;

        if (this.isBlocked(nx, ny)) {
          continue;
        }

        if (dx !== 0 && dy !== 0 && (this.isBlocked(cx + dx, cy) || this.isBlocked(cx, cy + dy))) {
          continue;
        }

        const neighborKey = keyOf(nx, ny);

        if (closed[neighborKey]) {
          continue;
        }

        const tentative = gScore[current] + stepCost;

        if (tentative < gScore[neighborKey]) {
          cameFrom[neighborKey] = current;
          gScore[neighborKey] = tentative;
          fScore[neighborKey] = tentative + octile(nx, ny, goal.x, goal.y);

          if (!inOpen[neighborKey]) {
            open.push(neighborKey);
            inOpen[neighborKey] = 1;
          }
        }
      }
    }

    return null;
  }

  routeLength(points) {
    let length = 0;

    for (let i = 1; i < points.length; i++) {
      length += dist2(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
    }

    return length;
  }

  /** Marches a LiDAR ray and refines the obstacle boundary using binary bisection. */
  castRay(originX, originY, angle, maxRange) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const step = 0.05;

    for (let t = step; t <= maxRange; t += step) {
      const rx = originX + dx * t;
      const ry = originY + dy * t;

      if (this.#isWorldBlocked(rx, ry)) {
        let lo = t - step;
        let hi = t;

        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) * 0.5;
          if (this.#isWorldBlocked(originX + dx * mid, originY + dy * mid)) {
            hi = mid;
          } else {
            lo = mid;
          }
        }

        return { x: originX + dx * hi, y: originY + dy * hi, dist: hi, hit: true };
      }
    }

    return {
      x: originX + dx * maxRange,
      y: originY + dy * maxRange,
      dist: maxRange,
      hit: false,
    };
  }

  #isWorldBlocked(x, y) {
    return (
      x < 0 ||
      x >= this.cols ||
      y < 0 ||
      y >= this.rows ||
      this.isBlocked(Math.floor(x), Math.floor(y))
    );
  }

  #reconstructPath(cameFrom, endKey) {
    const path = [];
    let current = endKey;

    while (current !== -1) {
      path.push({ x: current % this.cols, y: Math.floor(current / this.cols) });
      current = cameFrom[current];
    }

    path.reverse();
    return path;
  }
}
