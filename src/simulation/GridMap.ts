import { clamp, dist2, type GridCell, type Point2D } from './math.js';

export interface RayHit {
  x: number;
  y: number;
  dist: number;
  hit: boolean;
}

export interface FenceBounds {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

/**
 * Encapsulates the 20x14 warehouse occupancy map, A* path planning,
 * and ray-casting queries used by the AMR LiDAR sensor.
 */
export class GridMap {
  public readonly cols = 20;
  public readonly rows = 14;

  public readonly parkCell: GridCell = { x: 9, y: 12 };
  public readonly parkCellSecondary: GridCell = { x: 11, y: 12 };
  public readonly pickCell: GridCell = { x: 9, y: 2 };
  public readonly handoffCell: GridCell = { x: 12, y: 8 };
  public readonly handoffPoint: Point2D = { x: 12.5, y: 8.5 };
  public readonly outboundDrop: Point2D = { x: 19.5, y: 8.5 };

  public readonly inboundStopX = 9.5;
  public readonly inboundY = 1.5;
  public readonly inboundXMin = 9;
  public readonly inboundXMax = 19;
  public readonly inboundRow = 1;

  public readonly outboundCol = 19;
  public readonly outboundYMin = 3;
  public readonly outboundYMax = 13;

  public readonly shelfRows: readonly number[] = [2, 5, 8, 11];
  public readonly shelfXMin = 1;
  public readonly shelfXMax = 6;
  public readonly shelfBoxes: readonly (readonly number[])[] = [
    [1, 1, 0, 1, 1, 1],
    [1, 0, 1, 1, 0, 1],
    [0, 1, 1, 1, 1, 0],
    [1, 1, 1, 0, 1, 1],
  ];

  public readonly fence: FenceBounds = { x0: 13, x1: 18, y0: 6, y1: 10 };

  private static readonly DIRECTIONS: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  public isBlocked(cx: number, cy: number): boolean {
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

    if (
      cx >= this.fence.x0 &&
      cx <= this.fence.x1 &&
      cy >= this.fence.y0 &&
      cy <= this.fence.y1
    ) {
      return true;
    }

    return false;
  }

  public findNearestFreeCell(worldX: number, worldY: number): GridCell {
    const startX = clamp(Math.floor(worldX), 0, this.cols - 1);
    const startY = clamp(Math.floor(worldY), 0, this.rows - 1);

    if (!this.isBlocked(startX, startY)) {
      return { x: startX, y: startY };
    }

    let bestCell: GridCell | null = null;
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
  public planPath(start: GridCell, goal: GridCell): GridCell[] | null {
    if (this.isBlocked(goal.x, goal.y)) {
      return null;
    }

    if (start.x === goal.x && start.y === goal.y) {
      return [{ x: start.x, y: start.y }];
    }

    const total = this.cols * this.rows;
    const keyOf = (x: number, y: number): number => y * this.cols + x;
    const octile = (ax: number, ay: number, bx: number, by: number): number => {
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

    const open: number[] = [startKey];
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
        return this.reconstructPath(cameFrom, current);
      }

      closed[current] = 1;
      const cx = current % this.cols;
      const cy = Math.floor(current / this.cols);

      for (const [dx, dy, stepCost] of GridMap.DIRECTIONS) {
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

  public routeLength(points: readonly Point2D[]): number {
    let length = 0;

    for (let i = 1; i < points.length; i++) {
      length += dist2(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
    }

    return length;
  }

  /** Marches a LiDAR ray and refines the obstacle boundary using binary bisection. */
  public castRay(originX: number, originY: number, angle: number, maxRange: number): RayHit {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const step = 0.05;

    for (let t = step; t <= maxRange; t += step) {
      const rx = originX + dx * t;
      const ry = originY + dy * t;

      if (this.isWorldBlocked(rx, ry)) {
        let lo = t - step;
        let hi = t;

        for (let k = 0; k < 5; k++) {
          const mid = (lo + hi) * 0.5;
          if (this.isWorldBlocked(originX + dx * mid, originY + dy * mid)) {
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

  private isWorldBlocked(x: number, y: number): boolean {
    return x < 0 || x >= this.cols || y < 0 || y >= this.rows || this.isBlocked(Math.floor(x), Math.floor(y));
  }

  private reconstructPath(cameFrom: Int32Array, endKey: number): GridCell[] {
    const path: GridCell[] = [];
    let current = endKey;

    while (current !== -1) {
      path.push({ x: current % this.cols, y: Math.floor(current / this.cols) });
      current = cameFrom[current];
    }

    path.reverse();
    return path;
  }
}
