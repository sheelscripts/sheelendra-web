/**
 * Warehouse work-cell simulation for the home page: a grid map, a kinematic
 * arm, a mobile robot, a canvas renderer, and the WarehouseFloor component
 * that wires them to the page. Only WarehouseFloor is exported.
 */
import { Component } from './site.js';

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function lerp(start, end, t) {
  return start + (end - start) * t;
}

function easeOutCubic(t) {
  const inverse = 1 - clamp(t, 0, 1);
  return 1 - inverse * inverse * inverse;
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function wrapAngle(angle) {
  let wrapped = angle;

  while (wrapped > Math.PI) {
    wrapped -= Math.PI * 2;
  }

  while (wrapped < -Math.PI) {
    wrapped += Math.PI * 2;
  }

  return wrapped;
}

function dist2(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function pathLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += dist2(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
  }
  return length;
}

function moveLinear(current, target, speed, dt) {
  const delta = target - current;
  const step = speed * dt;
  return Math.abs(delta) <= step ? target : current + (delta > 0 ? step : -step);
}

/**
 * Encapsulates the 20x14 warehouse occupancy map, A* path planning,
 * and ray-casting queries used by the AMR LiDAR sensor.
 */
class GridMap {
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
  // Nav2 keepout zone: the walkway behind the inbound conveyor. Open floor to
  // the LiDAR, but robots are never routed or sent there.
  keepout = { x0: 9, x1: 19, y0: 0, y1: 0 };

  /** True where a robot may be sent: free floor outside the keepout zone. */
  isNavigable(cx, cy) {
    const k = this.keepout;
    return !this.isBlocked(cx, cy) && !(cx >= k.x0 && cx <= k.x1 && cy >= k.y0 && cy <= k.y1);
  }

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

    if (this.isNavigable(startX, startY)) {
      return { x: startX, y: startY };
    }

    let bestCell = null;
    let bestDist = Infinity;

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        if (!this.isNavigable(x, y)) {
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
}

/**
 * Nav2-style costmap and global planner on a 0.25 m grid.
 *
 * Static layer: shelves, conveyors and the arm fence from GridMap are lethal.
 * Inflation layer: cost falls off with distance d from the nearest obstacle,
 * using Nav2's formula 252 * e^(-scaling * (d - robot radius)), out to the
 * inflation radius. A* weighs each step by that cost (like Smac 2D's travel
 * cost multiplier), so plans keep to the middle of aisles; Nav2's simple
 * smoother then rounds the grid corners.
 */
class Costmap {
  static RESOLUTION = 0.25;
  static ROBOT_RADIUS = 0.42;
  static INFLATION_RADIUS = 1.0;
  static #COST_SCALING = 3.0;
  static #TRAVEL_MULTIPLIER = 2.0;
  static INSCRIBED = 253;
  static #LETHAL = 254;

  cols;
  rows;
  /** Cost 0-254 per cell; 253 and up is in collision for the robot's centre. */
  cost;
  /** Distance in metres from each cell centre to the nearest obstacle. */
  clearance;

  /** @param {GridMap} map */
  constructor(map) {
    const res = Costmap.RESOLUTION;
    this.cols = Math.round(map.cols / res);
    this.rows = Math.round(map.rows / res);
    this.cost = new Uint8Array(this.cols * this.rows);
    this.clearance = new Float32Array(this.cols * this.rows);

    // Anything off the map counts as an obstacle, like the map's walls.
    const isObstacle = (cx, cy) =>
      cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows || map.isBlocked(Math.floor(cx * res), Math.floor(cy * res));
    const reach = Math.ceil(Costmap.INFLATION_RADIUS / res);

    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        let nearest = Infinity;
        for (let oy = -reach; oy <= reach; oy++) {
          for (let ox = -reach; ox <= reach; ox++) {
            if (isObstacle(cx + ox, cy + oy)) {
              nearest = Math.min(nearest, Math.hypot(ox, oy) * res);
            }
          }
        }

        const i = cy * this.cols + cx;
        this.clearance[i] = nearest;
        this.cost[i] =
          nearest === 0 || !map.isNavigable(Math.floor(cx * res), Math.floor(cy * res)) ? Costmap.#LETHAL
          : nearest <= Costmap.ROBOT_RADIUS ? Costmap.INSCRIBED
          : nearest > Costmap.INFLATION_RADIUS ? 0
          : Math.floor(252 * Math.exp(-Costmap.#COST_SCALING * (nearest - Costmap.ROBOT_RADIUS)));
      }
    }
  }

  #index(x, y) {
    const cx = clamp(Math.floor(x / Costmap.RESOLUTION), 0, this.cols - 1);
    const cy = clamp(Math.floor(y / Costmap.RESOLUTION), 0, this.rows - 1);
    return cy * this.cols + cx;
  }

  clearanceAt(x, y) {
    return this.clearance[this.#index(x, y)];
  }

  /**
   * Plans from one world point to another. Returns smoothed world points,
   * starting at `from` and ending exactly on `to`, or null if unreachable.
   */
  plan(from, to) {
    const { cols } = this;
    const res = Costmap.RESOLUTION;
    const start = this.#index(from.x, from.y);
    const goal = this.#index(to.x, to.y);
    if (this.cost[goal] >= Costmap.INSCRIBED) {
      return null;
    }

    const gx = goal % cols;
    const gy = Math.floor(goal / cols);
    const heuristic = (i) => {
      const dx = Math.abs((i % cols) - gx);
      const dy = Math.abs(Math.floor(i / cols) - gy);
      return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) * res;
    };

    const g = new Float64Array(this.cost.length).fill(Infinity);
    const cameFrom = new Int32Array(this.cost.length).fill(-1);
    const open = new Set([start]);
    const f = new Map([[start, heuristic(start)]]);
    g[start] = 0;

    while (open.size > 0) {
      let current = -1;
      for (const i of open) {
        if (current === -1 || f.get(i) < f.get(current)) current = i;
      }
      if (current === goal) {
        return this.#smooth(this.#trace(cameFrom, goal, from, to));
      }
      open.delete(current);

      const x = current % cols;
      const y = Math.floor(current / cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          const next = ny * cols + nx;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= cols || ny >= this.rows || this.cost[next] >= Costmap.INSCRIBED) {
            continue;
          }

          const step = Math.hypot(dx, dy) * res * (1 + (Costmap.#TRAVEL_MULTIPLIER * this.cost[next]) / 252);
          if (g[current] + step < g[next]) {
            g[next] = g[current] + step;
            cameFrom[next] = current;
            f.set(next, g[next] + heuristic(next));
            open.add(next);
          }
        }
      }
    }
    return null;
  }

  #trace(cameFrom, goal, from, to) {
    const res = Costmap.RESOLUTION;
    const points = [];
    for (let i = goal; i !== -1; i = cameFrom[i]) {
      points.push({ x: ((i % this.cols) + 0.5) * res, y: (Math.floor(i / this.cols) + 0.5) * res });
    }
    points.reverse();
    points[0] = { ...from };
    points[points.length - 1] = { ...to };
    return points;
  }

  /** Nav2 simple_smoother: pull each point toward its neighbours, never into collision. */
  #smooth(points) {
    const smooth = points.map((p) => ({ ...p }));
    for (let pass = 0; pass < 60; pass++) {
      for (let i = 1; i < smooth.length - 1; i++) {
        const p = smooth[i];
        const x = p.x + 0.2 * (points[i].x - p.x) + 0.3 * (smooth[i - 1].x + smooth[i + 1].x - 2 * p.x);
        const y = p.y + 0.2 * (points[i].y - p.y) + 0.3 * (smooth[i - 1].y + smooth[i + 1].y - 2 * p.y);
        if (this.cost[this.#index(x, y)] < Costmap.INSCRIBED) {
          p.x = x;
          p.y = y;
        }
      }
    }
    return smooth;
  }
}

/**
 * Encapsulates a two-link planar robotic arm with law-of-cosines IK,
 * trapezoidal velocity profiling, and pick-and-place state logic.
 */
class KinematicArm {
  base = { x: 16, y: 8.5 };
  l1 = 2.1;
  l2 = 1.9;
  maxReach = this.l1 + this.l2;
  minReach = Math.abs(this.l1 - this.l2);

  static PARCEL_SIZE = 0.46;

  static #SHOULDER_VMAX = 1.8;
  static #SHOULDER_AMAX = 4.0;
  static #ELBOW_VMAX = 2.8;
  static #ELBOW_AMAX = 8.0;
  static #HOLD_ACCEL_SCALE = 0.6;
  static #GRIP_Z_SPEED = 2.4;
  static #GRIP_C_SPEED = 3.0;

  j1;
  j2;

  target = { x: 13.8, y: 8.5 };
  z = 1;
  grip = 0;
  holding = false;
  phase = 'IDLE';
  pointer = null;
  contactPulse = 0;

  constructor() {
    const initial = this.solveIK(this.target.x, this.target.y);
    this.j1 = { pos: initial.q1, vel: 0 };
    this.j2 = { pos: initial.q2, vel: 0 };
  }

  /** Solves two-link IK using the law of cosines on a fixed elbow branch (q2 >= 0). */
  solveIK(tx, ty) {
    const dx = tx - this.base.x;
    const dy = ty - this.base.y;
    const distance = Math.hypot(dx, dy);
    const radius = clamp(distance, this.minReach + 1e-4, this.maxReach - 1e-4);

    const cosQ2 = clamp(
      (radius * radius - this.l1 * this.l1 - this.l2 * this.l2) / (2 * this.l1 * this.l2),
      -1,
      1,
    );
    const q2 = Math.acos(cosQ2);
    const k1 = this.l1 + this.l2 * Math.cos(q2);
    const k2 = this.l2 * Math.sin(q2);
    const q1 = Math.atan2(dy, dx) - Math.atan2(k2, k1);

    return { q1: wrapAngle(q1), q2 };
  }

  solveFK(q1 = this.j1.pos, q2 = this.j2.pos) {
    const elbowX = this.base.x + this.l1 * Math.cos(q1);
    const elbowY = this.base.y + this.l1 * Math.sin(q1);
    const wristAngle = q1 + q2;
    const tipX = elbowX + this.l2 * Math.cos(wristAngle);
    const tipY = elbowY + this.l2 * Math.sin(wristAngle);
    const elbowAngle = Math.atan2(tipY - elbowY, tipX - elbowX);

    return {
      elbow: { x: elbowX, y: elbowY },
      tip: { x: tipX, y: tipY },
      wristAngle,
      elbowAngle,
    };
  }

  /** Computes compact parallel-jaw geometry that stays slim while idling and hugs the parcel. */
  computeGripperGeometry() {
    const engagingParcel =
      this.holding ||
      this.phase === 'APPROACH_PICK' ||
      this.phase === 'LOWER_PICK' ||
      this.phase === 'CLOSE_PICK' ||
      this.phase === 'LIFT_PICK' ||
      this.phase === 'APPROACH_DROP' ||
      this.phase === 'LOWER_DROP' ||
      this.phase === 'OPEN_DROP';

    const liftScale = 1 + 0.22 * this.z;
    const heldSize = KinematicArm.PARCEL_SIZE * liftScale;
    const halfHeld = heldSize * 0.5;

    const backX = engagingParcel ? -(halfHeld + 0.055) : -0.18;
    const frontX = engagingParcel ? halfHeld * 0.72 : 0.14;
    const padThick = 0.02;
    const jawInner = engagingParcel
      ? halfHeld + (1 - this.grip) * 0.045 + 0.004
      : 0.155 + (1 - this.grip) * 0.03;
    const fingerY = jawInner + padThick + 0.012;
    const drawL2 = Math.max(0.4, this.l2 + backX);
    const padLen = engagingParcel ? Math.min(0.2, heldSize * 0.42) : 0.12;
    const padCenter = engagingParcel ? 0 : -0.02;

    return {
      engagingParcel,
      heldSize,
      backX,
      frontX,
      padThick,
      jawInner,
      fingerY,
      drawL2,
      padLen,
      padCenter,
    };
  }

  abortActivePick() {
    if (
      this.phase === 'APPROACH_PICK' ||
      this.phase === 'LOWER_PICK' ||
      this.phase === 'CLOSE_PICK'
    ) {
      this.phase = 'LIFT_ABORT';
    }
  }

  update(params) {
    const {
      dt,
      time,
      reducedMotion,
      robotPresentForPick,
      handoffPoint,
      outboundDrop,
      onPickComplete,
      onDropComplete,
    } = params;

    if (this.contactPulse > 0) {
      this.contactPulse = Math.max(0, this.contactPulse - dt * 4.5);
    }

    if (
      (this.phase === 'APPROACH_PICK' ||
        this.phase === 'LOWER_PICK' ||
        this.phase === 'CLOSE_PICK') &&
      !robotPresentForPick
    ) {
      this.phase = 'LIFT_ABORT';
    }

    let targetAngles;

    switch (this.phase) {
      case 'APPROACH_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.#GRIP_C_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.#isSettled(targetAngles) && this.z >= 0.99 && this.grip <= 0.01) {
          this.phase = 'LOWER_PICK';
        }
        break;

      case 'LOWER_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.z = moveLinear(this.z, 0, KinematicArm.#GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z <= 0.01) {
          this.phase = 'CLOSE_PICK';
        }
        break;

      case 'CLOSE_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.grip = moveLinear(this.grip, 1, KinematicArm.#GRIP_C_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.grip >= 0.99) {
          onPickComplete();
          this.holding = true;
          this.contactPulse = 1.0;
          this.phase = 'LIFT_PICK';
        }
        break;

      case 'LIFT_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'APPROACH_DROP';
        }
        break;

      case 'LIFT_ABORT':
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.#GRIP_C_SPEED, dt);
        this.holding = false;
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'IDLE';
        }
        break;

      case 'APPROACH_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.#isSettled(targetAngles)) {
          this.phase = 'LOWER_DROP';
        }
        break;

      case 'LOWER_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.z = moveLinear(this.z, 0, KinematicArm.#GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z <= 0.01) {
          this.phase = 'OPEN_DROP';
        }
        break;

      case 'OPEN_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.grip = moveLinear(this.grip, 0, KinematicArm.#GRIP_C_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.grip <= 0.01) {
          if (this.holding) {
            onDropComplete();
            this.holding = false;
            this.contactPulse = 1.0;
          }
          this.phase = 'LIFT_DROP';
        }
        break;

      case 'LIFT_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'IDLE';
        }
        break;

      default:
        this.z = moveLinear(this.z, 1, KinematicArm.#GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.#GRIP_C_SPEED, dt);
        this.#updateIdleTarget(time, reducedMotion);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        break;
    }

    if (reducedMotion) {
      this.j1.pos = targetAngles.q1;
      this.j1.vel = 0;
      this.j2.pos = targetAngles.q2;
      this.j2.vel = 0;
      return;
    }

    const accelScale = this.holding ? KinematicArm.#HOLD_ACCEL_SCALE : 1.0;
    this.#stepTrapezoid(
      this.j1,
      targetAngles.q1,
      KinematicArm.#SHOULDER_VMAX,
      KinematicArm.#SHOULDER_AMAX * accelScale,
      dt,
    );
    this.#stepTrapezoid(
      this.j2,
      targetAngles.q2,
      KinematicArm.#ELBOW_VMAX,
      KinematicArm.#ELBOW_AMAX * accelScale,
      dt,
    );
  }

  isReachable(point) {
    const distance = dist2(this.base.x, this.base.y, point.x, point.y);
    return distance >= this.minReach && distance <= this.maxReach;
  }

  #updateIdleTarget(time, reducedMotion) {
    if (this.pointer && this.isReachable(this.pointer)) {
      this.target = { x: this.pointer.x, y: this.pointer.y };
      return;
    }

    if (!reducedMotion) {
      this.target = {
        x: 14.35 + Math.sin(time * 0.55) * 0.55,
        y: 8.5 + Math.cos(time * 0.42) * 0.8,
      };
    }
  }

  #isSettled(targetAngles) {
    const err1 = Math.abs(wrapAngle(targetAngles.q1 - this.j1.pos));
    const err2 = Math.abs(wrapAngle(targetAngles.q2 - this.j2.pos));

    return (
      err1 < 0.02 && err2 < 0.02 && Math.abs(this.j1.vel) < 0.08 && Math.abs(this.j2.vel) < 0.08
    );
  }

  #stepTrapezoid(joint, target, vmax, amax, dt) {
    const err = wrapAngle(target - joint.pos);
    const dir = err >= 0 ? 1 : -1;
    const desiredSpeed = Math.min(vmax, Math.sqrt(2 * amax * Math.abs(err)));
    const desiredVel = dir * desiredSpeed;
    const dv = desiredVel - joint.vel;
    const maxDv = amax * dt;

    joint.vel = Math.abs(dv) <= maxDv ? desiredVel : joint.vel + (dv > 0 ? 1 : -1) * maxDv;
    joint.pos = wrapAngle(joint.pos + joint.vel * dt);

    if (Math.abs(wrapAngle(target - joint.pos)) < 0.002 && Math.abs(joint.vel) < 0.025) {
      joint.pos = wrapAngle(target);
      joint.vel = 0;
    }
  }
}

/**
 * The differential-drive AMR. It follows the costmap's global plan with
 * Nav2's Regulated Pure Pursuit controller: steer for a lookahead point on
 * the path, rotate in place when facing away from it, and slow down for tight
 * turns, nearby obstacles and the goal. Acceleration limits play the part of
 * Nav2's velocity smoother. Also owns the LiDAR turret and motion trail.
 */
class MobileRobot {
  static LENGTH = 1.1;
  static WIDTH = 0.8;
  static MAX_SPEED = 3.2;
  static LIDAR_RAYS = 36;
  static LIDAR_RANGE = 5.0;

  static #ACCEL = 6.2;
  static #DECEL = 7.6;
  static #MAX_TURN_RATE = 3.6;
  // Regulated Pure Pursuit parameters (names follow Nav2's).
  static #LOOKAHEAD_TIME = 0.6;
  static #MIN_LOOKAHEAD = 0.3;
  static #MAX_LOOKAHEAD = 1.3;
  static #ROTATE_TO_HEADING_MIN_ANGLE = 0.8;
  static #REGULATED_MIN_RADIUS = 1.2;
  static #COST_SCALING_DIST = 1.0;
  static #GOAL_TOLERANCE = 0.05;

  x;
  y;
  heading = -Math.PI / 2;
  speed = 0;
  prevSpeed = 0;
  braking = false;
  dockHeading = -Math.PI / 2;
  /** Global plan in world metres; the controller prunes it as it drives. */
  path = [];
  /** Pure-pursuit lookahead point, or null when not driving. */
  carrot = null;
  goalCell;
  driving = false;
  carrying = false;
  routeMetres = 0;
  targetSquare;
  hasFocus = false;
  lidarAngle = 0;
  trail = [];

  #trailAccum = 0;

  #map;
  #costmap;

  /**
   * @param {GridMap} map
   * @param {Costmap} costmap
   */
  constructor(map, costmap) {
    this.#map = map;
    this.#costmap = costmap;
    this.x = map.parkCell.x + 0.5;
    this.y = map.parkCell.y + 0.5;
    this.goalCell = { x: map.parkCell.x, y: map.parkCell.y };
    this.targetSquare = { x: map.handoffCell.x, y: map.handoffCell.y };
  }

  sendTo(cell, reducedMotion, preferredHeading) {
    const safeGoal = this.#map.findNearestFreeCell(cell.x + 0.5, cell.y + 0.5);
    const path = this.#costmap.plan({ x: this.x, y: this.y }, { x: safeGoal.x + 0.5, y: safeGoal.y + 0.5 });

    if (!path) {
      return false;
    }

    this.goalCell = safeGoal;
    this.dockHeading = this.#resolveDockHeading(safeGoal, preferredHeading);
    this.routeMetres = pathLength(path);

    if (reducedMotion) {
      this.x = safeGoal.x + 0.5;
      this.y = safeGoal.y + 0.5;
      this.path = [];
      this.carrot = null;
      this.speed = 0;
      this.braking = false;
      this.driving = false;
      this.trail = [];
      this.heading =
        this.dockHeading !== null
          ? this.dockHeading
          : Math.round(this.heading / (Math.PI / 2)) * (Math.PI / 2);
      return true;
    }

    this.path = path;
    this.driving = path.length > 1;
    return true;
  }

  update(dt) {
    this.prevSpeed = this.speed;

    if (this.driving) {
      this.#updateDriving(dt);
    } else {
      this.#updateDocked(dt);
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt * 0.65;
      if (this.trail[i].life <= 0) {
        this.trail.splice(i, 1);
      }
    }

    this.lidarAngle += (0.52 + (this.speed / MobileRobot.MAX_SPEED) * 3.1) * dt;
  }

  #resolveDockHeading(goal, preferred) {
    if (typeof preferred === 'number') {
      return preferred;
    }

    if (goal.x === this.#map.handoffCell.x && goal.y === this.#map.handoffCell.y) {
      return 0;
    }

    if (goal.x === this.#map.pickCell.x && goal.y === this.#map.pickCell.y) {
      return -Math.PI / 2;
    }

    if (goal.x === this.#map.parkCell.x && goal.y === this.#map.parkCell.y) {
      return -Math.PI / 2;
    }

    return null;
  }

  #updateDriving(dt) {
    const R = MobileRobot;
    const path = this.path;

    // Drop the part of the plan already behind the robot.
    let closest = 0;
    for (let i = 1; i < Math.min(path.length, 12); i++) {
      if (dist2(this.x, this.y, path[i].x, path[i].y) < dist2(this.x, this.y, path[closest].x, path[closest].y)) {
        closest = i;
      }
    }
    path.splice(0, closest);

    const goal = path.at(-1);
    if (dist2(this.x, this.y, goal.x, goal.y) < R.#GOAL_TOLERANCE) {
      Object.assign(this, { x: goal.x, y: goal.y, path: [], carrot: null, driving: false, speed: 0, braking: false });
      return;
    }

    // The carrot: the first plan point a speed-scaled lookahead away.
    const lookahead = clamp(this.speed * R.#LOOKAHEAD_TIME, R.#MIN_LOOKAHEAD, R.#MAX_LOOKAHEAD);
    this.carrot = path.find((p) => dist2(this.x, this.y, p.x, p.y) >= lookahead) ?? goal;

    // The carrot in the robot's own frame (x ahead, y to the left).
    const dx = this.carrot.x - this.x;
    const dy = this.carrot.y - this.y;
    const ahead = dx * Math.cos(this.heading) + dy * Math.sin(this.heading);
    const left = -dx * Math.sin(this.heading) + dy * Math.cos(this.heading);
    const curvature = (2 * left) / (ahead * ahead + left * left);
    const rotateFirst = Math.abs(Math.atan2(left, ahead)) > R.#ROTATE_TO_HEADING_MIN_ANGLE;

    let targetSpeed = 0;
    if (!rotateFirst) {
      const radius = 1 / Math.abs(curvature);
      const clearance = this.#costmap.clearanceAt(this.x, this.y);
      targetSpeed =
        R.MAX_SPEED *
        Math.min(1, radius / R.#REGULATED_MIN_RADIUS) *
        clamp(clearance / R.#COST_SCALING_DIST, 0.2, 1);
      targetSpeed = Math.min(targetSpeed, Math.sqrt(2 * R.#DECEL * pathLength([{ x: this.x, y: this.y }, ...path])));
    }

    this.speed = moveLinear(this.speed, targetSpeed, targetSpeed >= this.speed ? R.#ACCEL : R.#DECEL, dt);
    this.braking = targetSpeed < this.prevSpeed - 0.08 && this.speed > 0.2;

    // Differential drive: turn rate is speed times curvature, or a spin in place.
    const turnRate = rotateFirst ? Math.sign(left) * R.#MAX_TURN_RATE : this.speed * curvature;
    this.heading = wrapAngle(this.heading + clamp(turnRate, -R.#MAX_TURN_RATE, R.#MAX_TURN_RATE) * dt);
    this.x += Math.cos(this.heading) * this.speed * dt;
    this.y += Math.sin(this.heading) * this.speed * dt;

    this.#trailAccum += this.speed * dt;
    if (this.#trailAccum >= 0.34) {
      this.#trailAccum = 0;
      this.trail.push({ x: this.x, y: this.y, life: 1.0 });
      if (this.trail.length > 14) {
        this.trail.shift();
      }
    }
  }

  #updateDocked(dt) {
    this.speed = moveLinear(this.speed, 0, MobileRobot.#DECEL, dt);
    this.braking = false;

    const targetHeading =
      this.dockHeading !== null
        ? this.dockHeading
        : Math.round(this.heading / (Math.PI / 2)) * (Math.PI / 2);

    const diff = wrapAngle(targetHeading - this.heading);
    const turnStep = 6.2 * dt;
    this.heading =
      Math.abs(diff) <= turnStep
        ? targetHeading
        : wrapAngle(this.heading + (diff > 0 ? turnStep : -turnStep));
  }
}

/**
 * Pure Canvas 2D renderer for the warehouse work cell.
 * Reads live CSS custom properties every frame so theme wipes stay crisp.
 */
class WarehouseRenderer {
  #ctx;
  #map;
  #costmap;
  #robot;
  #arm;
  /** The inflation layer as an image, tinted for the current theme. */
  #halo = { color: '', canvas: null };

  constructor(ctx, map, costmap, robot, arm) {
    this.#ctx = ctx;
    this.#map = map;
    this.#costmap = costmap;
    this.#robot = robot;
    this.#arm = arm;
  }

  render(state) {
    const c = this.#readPalette();
    const { view } = state;
    const px = 1 / view.scale;

    this.#ctx.save();
    this.#ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

    this.#drawFloorSurface(c, view);

    this.#ctx.translate(view.offsetX, view.offsetY);
    this.#ctx.scale(view.scale, view.scale);

    this.#drawMapFrameAndMarkings(c, px);
    this.#drawParkingBays(c, px);
    this.#drawShelves(c, px);
    this.#drawInboundConveyor(
      c,
      px,
      state.beltOffset,
      !!(state.inboundParcel && state.inboundParcel.waiting),
    );
    this.#drawOutboundConveyor(c, px, state.beltOffset);
    this.#drawCellFence(c, px);
    this.#drawInflation(c);

    const slidingInbound = !!(state.inboundParcel && state.isPicking && state.pickSlide > 0);
    if (state.inboundParcel && !slidingInbound) {
      this.#drawParcel(
        state.inboundParcel.x,
        state.inboundParcel.y,
        KinematicArm.PARCEL_SIZE,
        view.scale,
        c,
        0,
        state.inboundParcel.angle,
        0,
      );
    }

    for (const box of state.outboundParcels) {
      this.#drawParcel(
        box.x,
        box.y,
        KinematicArm.PARCEL_SIZE,
        view.scale,
        c,
        0,
        box.angle,
        box.dropSettle,
      );
    }

    this.#drawTrail(c);
    this.#drawRipple(c, px, state.ripple);
    this.#drawLidar(c, px);
    this.#drawPlannedRoute(c, px, state.time);
    this.#drawTargetSquare(c, px);
    this.#drawRobotChassis(c, px);

    // Draw the sliding inbound parcel AFTER the AMR chassis so it lands cleanly above the deck.
    if (slidingInbound && state.inboundParcel) {
      const t = easeInOutQuad(state.pickSlide);
      const sx = lerp(state.inboundParcel.x, this.#robot.x, t);
      const sy = lerp(state.inboundParcel.y, this.#robot.y, t);
      const sz = Math.sin(t * Math.PI) * 0.55;
      const sa = lerp(state.inboundParcel.angle, 0, t);
      this.#drawParcel(sx, sy, KinematicArm.PARCEL_SIZE, view.scale, c, sz, sa, 0);
    }

    if (this.#robot.carrying) {
      this.#drawParcel(
        this.#robot.x,
        this.#robot.y,
        KinematicArm.PARCEL_SIZE,
        view.scale,
        c,
        0.06,
        0,
        0,
      );
    }

    this.#drawArm(c, view.scale, px);

    this.#ctx.restore();
  }

  #drawFloorSurface(c, view) {
    const ctx = this.#ctx;
    ctx.fillStyle = c.surface;
    ctx.fillRect(0, 0, view.width, view.height);

    const startCol = Math.floor(-view.offsetX / view.scale) - 1;
    const endCol = Math.ceil((view.width - view.offsetX) / view.scale) + 1;
    const startRow = Math.floor(-view.offsetY / view.scale) - 1;
    const endRow = Math.ceil((view.height - view.offsetY) / view.scale) + 1;

    ctx.save();
    ctx.strokeStyle = c.border;
    ctx.globalAlpha = c.isDark ? 0.24 : 0.28;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let jc = startCol; jc <= endCol; jc++) {
      if (jc % 4 === 0) {
        const jx = view.offsetX + jc * view.scale;
        ctx.moveTo(jx, 0);
        ctx.lineTo(jx, view.height);
      }
    }

    for (let jr = startRow; jr <= endRow; jr++) {
      if (jr % 4 === 0) {
        const jy = view.offsetY + jr * view.scale;
        ctx.moveTo(0, jy);
        ctx.lineTo(view.width, jy);
      }
    }

    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = c.border;
    for (let gy = startRow; gy <= endRow; gy++) {
      const py = view.offsetY + gy * view.scale;
      for (let gx = startCol; gx <= endCol; gx++) {
        const pxCoord = view.offsetX + gx * view.scale;
        ctx.fillRect(pxCoord - 1, py - 1, 2, 2);
      }
    }
  }

  #drawMapFrameAndMarkings(c, px) {
    const ctx = this.#ctx;

    ctx.strokeStyle = c.border;
    ctx.lineWidth = px;
    ctx.strokeRect(0, 0, this.#map.cols, this.#map.rows);

    ctx.save();
    ctx.strokeStyle = c.border;
    ctx.globalAlpha = c.isDark ? 0.45 : 0.55;
    ctx.lineWidth = px;
    ctx.setLineDash([0.35, 0.28]);
    ctx.beginPath();
    ctx.moveTo(9.5, 11.9);
    ctx.lineTo(9.5, 2.5);
    ctx.moveTo(9.5, 8.5);
    ctx.lineTo(12.0, 8.5);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = px;
    ctx.strokeRect(this.#map.handoffCell.x + 0.14, this.#map.handoffCell.y + 0.14, 0.72, 0.72);
    ctx.beginPath();
    ctx.arc(this.#map.handoffPoint.x, this.#map.handoffPoint.y, 0.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      this.#map.fence.x0,
      this.#map.fence.y0,
      this.#map.fence.x1 - this.#map.fence.x0 + 1,
      this.#map.fence.y1 - this.#map.fence.y0 + 1,
    );
    ctx.clip();
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = px;
    ctx.setLineDash([0.16, 0.16]);
    ctx.beginPath();
    ctx.arc(this.#arm.base.x, this.#arm.base.y, this.#arm.maxReach, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(this.#arm.base.x, this.#arm.base.y, this.#arm.minReach + 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  #drawParkingBays(c, px) {
    const ctx = this.#ctx;
    const bays = [this.#map.parkCell, this.#map.parkCellSecondary];

    bays.forEach((bay, index) => {
      ctx.save();
      ctx.fillStyle = c.bg;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(bay.x + 0.06, bay.y + 0.06, 0.88, 0.88);
      ctx.restore();

      if (index === 0) {
        ctx.fillStyle = c.accent;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(bay.x + 0.24, bay.y + 0.89, 0.2, 0.05);
        ctx.fillRect(bay.x + 0.56, bay.y + 0.89, 0.2, 0.05);
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1.3 * px;
      ctx.beginPath();
      ctx.moveTo(bay.x, bay.y);
      ctx.lineTo(bay.x, bay.y + 1);
      ctx.lineTo(bay.x + 1, bay.y + 1);
      ctx.lineTo(bay.x + 1, bay.y);
      ctx.stroke();
    });

    ctx.fillStyle = c.muted;
    ctx.font = '500 0.4px "IBM Plex Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', this.#map.parkCell.x + 0.5, this.#map.parkCell.y + 0.5);
  }

  #drawShelves(c, px) {
    const ctx = this.#ctx;
    const width = this.#map.shelfXMax - this.#map.shelfXMin + 1;

    this.#map.shelfRows.forEach((sy, rowIndex) => {
      ctx.save();
      ctx.fillStyle = c.shadow;
      ctx.globalAlpha = c.shadowAlpha * 0.72;
      ctx.fillRect(this.#map.shelfXMin + 0.08, sy + 0.1, width, 1);
      ctx.restore();

      ctx.fillStyle = c.bg;
      ctx.fillRect(this.#map.shelfXMin, sy, width, 1);

      for (let bi = 0; bi < width; bi++) {
        if (!this.#map.shelfBoxes[rowIndex][bi]) {
          continue;
        }

        const cellX = this.#map.shelfXMin + bi;
        ctx.save();
        ctx.fillStyle = c.surface;
        ctx.fillRect(cellX + 0.11, sy + 0.12, 0.78, 0.76);
        ctx.strokeStyle = c.border;
        ctx.lineWidth = 0.85 * px;
        ctx.strokeRect(cellX + 0.11, sy + 0.12, 0.78, 0.76);
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(cellX + 0.14, sy + 0.5);
        ctx.lineTo(cellX + 0.86, sy + 0.5);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1.1 * px;
      ctx.strokeRect(this.#map.shelfXMin, sy, width, 1);

      ctx.beginPath();
      for (let rx = this.#map.shelfXMin + 1; rx <= this.#map.shelfXMax; rx++) {
        ctx.moveTo(rx, sy);
        ctx.lineTo(rx, sy + 1);
      }
      ctx.stroke();

      ctx.fillStyle = c.muted;
      ctx.globalAlpha = 0.55;
      const post = 0.085;
      for (let postX = this.#map.shelfXMin; postX <= this.#map.shelfXMax + 1; postX += 2) {
        ctx.fillRect(postX - post / 2, sy - post / 2, post, post);
        ctx.fillRect(postX - post / 2, sy + 1 - post / 2, post, post);
      }
      ctx.globalAlpha = 1;
    });
  }

  #drawInboundConveyor(c, px, beltOffset, photoBlocked) {
    const ctx = this.#ctx;
    const x = this.#map.inboundXMin;
    const y = this.#map.inboundRow;
    const w = this.#map.inboundXMax - this.#map.inboundXMin + 1;

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.7;
    ctx.fillRect(x + 0.06, y + 0.09, w, 1);
    ctx.restore();

    ctx.fillStyle = c.bg;
    ctx.fillRect(x, y, w, 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, 1);
    ctx.clip();

    for (let rx = x - 0.5; rx <= x + w + 0.5; rx += 0.5) {
      const rollerX = rx - beltOffset;
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1.2 * px;
      ctx.beginPath();
      ctx.moveTo(rollerX, y + 0.1);
      ctx.lineTo(rollerX, y + 0.9);
      ctx.stroke();

      ctx.strokeStyle = c.highlight;
      ctx.globalAlpha = c.isDark ? 0.12 : 0.35;
      ctx.lineWidth = 0.8 * px;
      ctx.beginPath();
      ctx.moveTo(rollerX + 0.03, y + 0.12);
      ctx.lineTo(rollerX + 0.03, y + 0.88);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    this.#drawChevron(x + 2.5, y + 0.5, -1, 0, 0.22, px, c, 0.28);
    this.#drawChevron(x + 6.0, y + 0.5, -1, 0, 0.22, px, c, 0.28);
    this.#drawChevron(x + 9.2, y + 0.5, -1, 0, 0.22, px, c, 0.28);
    ctx.restore();

    ctx.fillStyle = c.border;
    ctx.fillRect(x, y, w, 0.075);
    ctx.fillRect(x, y + 0.925, w, 0.075);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = px;
    ctx.strokeRect(x, y, w, 1);

    ctx.fillStyle = c.text;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x, y + 0.1, 0.07, 0.8);
    ctx.globalAlpha = 1;

    // Live photo-eye sensor marking the waiting stop.
    ctx.fillStyle = c.text;
    ctx.fillRect(this.#map.inboundStopX - 0.06, y - 0.05, 0.12, 0.09);
    ctx.fillRect(this.#map.inboundStopX - 0.06, y + 0.96, 0.12, 0.09);

    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.globalAlpha = photoBlocked ? 0.85 : 0.18;
    ctx.lineWidth = px;
    ctx.setLineDash([0.08, 0.08]);
    ctx.beginPath();
    ctx.moveTo(this.#map.inboundStopX, y + 0.05);
    ctx.lineTo(this.#map.inboundStopX, y + 0.95);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = photoBlocked ? c.accent : c.muted;
    ctx.beginPath();
    ctx.arc(this.#map.inboundStopX, y + 1.005, 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawOutboundConveyor(c, px, beltOffset) {
    const ctx = this.#ctx;
    const x = this.#map.outboundCol;
    const y = this.#map.outboundYMin;
    const h = this.#map.outboundYMax - this.#map.outboundYMin + 1;

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.7;
    ctx.fillRect(x + 0.07, y + 0.08, 1, h);
    ctx.restore();

    ctx.fillStyle = c.bg;
    ctx.fillRect(x, y, 1, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, 1, h);
    ctx.clip();

    for (let ry = y - 0.5; ry <= y + h + 0.5; ry += 0.5) {
      const rollerY = ry + beltOffset;
      ctx.strokeStyle = c.border;
      ctx.lineWidth = 1.2 * px;
      ctx.beginPath();
      ctx.moveTo(x + 0.1, rollerY);
      ctx.lineTo(x + 0.9, rollerY);
      ctx.stroke();

      ctx.strokeStyle = c.highlight;
      ctx.globalAlpha = c.isDark ? 0.12 : 0.35;
      ctx.lineWidth = 0.8 * px;
      ctx.beginPath();
      ctx.moveTo(x + 0.12, rollerY - 0.03);
      ctx.lineTo(x + 0.88, rollerY - 0.03);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    this.#drawChevron(x + 0.5, y + 2.0, 0, 1, 0.22, px, c, 0.28);
    this.#drawChevron(x + 0.5, y + 5.5, 0, 1, 0.22, px, c, 0.28);
    this.#drawChevron(x + 0.5, y + 9.0, 0, 1, 0.22, px, c, 0.28);
    ctx.restore();

    ctx.fillStyle = c.border;
    ctx.fillRect(x, y, 0.075, h);
    ctx.fillRect(x + 0.925, y, 0.075, h);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = px;
    ctx.strokeRect(x, y, 1, h);
  }

  #drawCellFence(c, px) {
    const ctx = this.#ctx;
    const fx0 = this.#map.fence.x0;
    const fx1 = this.#map.fence.x1 + 1;
    const fy0 = this.#map.fence.y0;
    const fy1 = this.#map.fence.y1 + 1;

    ctx.save();
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 1.25 * px;
    ctx.setLineDash([0.18, 0.14]);
    ctx.beginPath();
    ctx.moveTo(fx0, fy0);
    ctx.lineTo(fx0, 8);
    ctx.moveTo(fx0, 9);
    ctx.lineTo(fx0, fy1);
    ctx.lineTo(fx1, fy1);
    ctx.lineTo(fx1, fy0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    const posts = [
      [fx0, fy0],
      [fx1, fy0],
      [fx1, fy1],
      [fx0, fy1],
      [fx0, 8],
      [fx0, 9],
    ];

    ctx.fillStyle = c.muted;
    for (const [postX, postY] of posts) {
      ctx.beginPath();
      ctx.arc(postX, postY, 0.07, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = c.accent;
    ctx.globalAlpha = 0.65;
    ctx.fillRect(fx0 - 0.03, 7.98, 0.06, 0.1);
    ctx.fillRect(fx0 - 0.03, 8.92, 0.06, 0.1);
    ctx.globalAlpha = 1;
  }

  #drawTrail(c) {
    if (this.#robot.trail.length === 0) {
      return;
    }

    const ctx = this.#ctx;
    ctx.fillStyle = c.accent;

    for (const point of this.#robot.trail) {
      ctx.globalAlpha = point.life * 0.22;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  #drawRipple(c, px, ripple) {
    if (!ripple) {
      return;
    }

    const ctx = this.#ctx;
    const progress = easeOutCubic(ripple.age / 0.48);

    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.globalAlpha = (1 - progress) * 0.7;
    ctx.lineWidth = 1.4 * px;
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, 0.14 + progress * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  #drawLidar(c, px) {
    const ctx = this.#ctx;
    const lidarX = this.#robot.x + Math.cos(this.#robot.heading) * 0.2;
    const lidarY = this.#robot.y + Math.sin(this.#robot.heading) * 0.2;
    const hits = [];

    const fanSpan = 0.75;
    const fanSlices = 8;

    for (let i = 0; i < fanSlices; i++) {
      const a0 = this.#robot.lidarAngle - (i + 1) * (fanSpan / fanSlices);
      const a1 = this.#robot.lidarAngle - i * (fanSpan / fanSlices);
      const midHit = this.#map.castRay(lidarX, lidarY, (a0 + a1) * 0.5, MobileRobot.LIDAR_RANGE);

      ctx.save();
      ctx.fillStyle = c.muted;
      ctx.globalAlpha = (1 - i / fanSlices) * (c.isDark ? 0.07 : 0.055);
      ctx.beginPath();
      ctx.moveTo(lidarX, lidarY);
      ctx.arc(lidarX, lidarY, midHit.dist, a0, a1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = px;
    ctx.beginPath();

    for (let i = 0; i < MobileRobot.LIDAR_RAYS; i++) {
      const angle = this.#robot.lidarAngle + (i * Math.PI * 2) / MobileRobot.LIDAR_RAYS;
      const result = this.#map.castRay(lidarX, lidarY, angle, MobileRobot.LIDAR_RANGE);
      ctx.moveTo(lidarX, lidarY);
      ctx.lineTo(result.x, result.y);
      if (result.hit) {
        hits.push(result);
      }
    }

    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = c.accent;
    const dotR = 1.65 * px;
    for (const hit of hits) {
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The costmap's inflation layer, like RViz: a halo that fades with cost. */
  #drawInflation(c) {
    if (this.#halo.color !== c.muted) {
      const { cols, rows, cost } = this.#costmap;
      const canvas = document.createElement('canvas');
      canvas.width = cols;
      canvas.height = rows;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(cols, rows);
      cost.forEach((value, i) => {
        image.data[i * 4 + 3] = value >= Costmap.INSCRIBED ? 0 : value;
      });
      ctx.putImageData(image, 0, 0);
      // Keep the cost as alpha, take the colour from the theme.
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = c.muted;
      ctx.fillRect(0, 0, cols, rows);
      this.#halo = { color: c.muted, canvas };
    }

    const ctx = this.#ctx;
    ctx.save();
    ctx.globalAlpha = c.isDark ? 0.16 : 0.12;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.#halo.canvas, 0, 0, this.#map.cols, this.#map.rows);
    ctx.restore();
  }

  /** Global plan (dashed), goal reticle, and the pure-pursuit carrot. */
  #drawPlannedRoute(c, px, time) {
    const { path, carrot, goalCell } = this.#robot;
    if (path.length === 0) {
      return;
    }

    const ctx = this.#ctx;
    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.45 * px;
    ctx.setLineDash([0.2, 0.16]);
    ctx.lineDashOffset = -(time * 0.9);
    ctx.beginPath();
    ctx.moveTo(this.#robot.x, this.#robot.y);
    for (const point of path) {
      ctx.lineTo(point.x, point.y);
    }
    ctx.stroke();
    ctx.restore();

    if (carrot) {
      ctx.save();
      ctx.strokeStyle = c.accent;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = px;
      ctx.beginPath();
      ctx.moveTo(this.#robot.x, this.#robot.y);
      ctx.lineTo(carrot.x, carrot.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = c.accent;
      ctx.beginPath();
      ctx.arc(carrot.x, carrot.y, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const gx = goalCell.x + 0.5;
    const gy = goalCell.y + 0.5;
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.25 * px;
    ctx.beginPath();
    ctx.arc(gx, gy, 0.24, 0, Math.PI * 2);
    ctx.moveTo(gx - 0.34, gy);
    ctx.lineTo(gx - 0.12, gy);
    ctx.moveTo(gx + 0.12, gy);
    ctx.lineTo(gx + 0.34, gy);
    ctx.moveTo(gx, gy - 0.34);
    ctx.lineTo(gx, gy - 0.12);
    ctx.moveTo(gx, gy + 0.12);
    ctx.lineTo(gx, gy + 0.34);
    ctx.stroke();
  }

  #drawTargetSquare(c, px) {
    if (!this.#robot.hasFocus) {
      return;
    }

    const ctx = this.#ctx;
    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.3 * px;
    ctx.setLineDash([0.14, 0.1]);
    ctx.strokeRect(
      this.#robot.targetSquare.x + 0.08,
      this.#robot.targetSquare.y + 0.08,
      0.84,
      0.84,
    );
    ctx.restore();
  }

  #drawRobotChassis(c, px) {
    const ctx = this.#ctx;
    const len = MobileRobot.LENGTH;
    const wid = MobileRobot.WIDTH;

    ctx.save();
    ctx.translate(this.#robot.x, this.#robot.y);
    ctx.rotate(this.#robot.heading);

    ctx.save();
    ctx.translate(0.06, 0.07);
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha;
    this.#traceRoundedRect(-len / 2, -wid / 2, len, wid, 0.12);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = c.muted;
    ctx.fillRect(-0.18, -wid / 2 - 0.045, 0.36, 0.06);
    ctx.fillRect(-0.18, wid / 2 - 0.015, 0.36, 0.06);

    ctx.fillStyle = c.text;
    this.#traceRoundedRect(-len / 2, -wid / 2, len, wid, 0.12);
    ctx.fill();

    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = px;
    this.#traceRoundedRect(-len / 2 + 0.1, -wid / 2 + 0.09, len - 0.2, wid - 0.18, 0.07);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.bg;
    ctx.fillRect(len / 2 - 0.13, -0.22, 0.065, 0.44);

    ctx.fillStyle = this.#robot.braking ? c.accent : c.muted;
    ctx.globalAlpha = this.#robot.braking ? 0.95 : 0.4;
    ctx.fillRect(-len / 2 + 0.04, -0.2, 0.04, 0.4);
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = px;
    ctx.beginPath();
    ctx.arc(0.2, 0, 0.145, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const localLidar = this.#robot.lidarAngle - this.#robot.heading;
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(0.2 + Math.cos(localLidar) * 0.08, Math.sin(localLidar) * 0.08, 0.032, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  #drawArm(c, scale, px) {
    const ctx = this.#ctx;
    const fk = this.#arm.solveFK();
    const grip = this.#arm.computeGripperGeometry();
    const base = this.#arm.base;

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha;
    ctx.beginPath();
    ctx.arc(base.x + 0.08, base.y + 0.09, 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.border;
    ctx.lineWidth = 1.25 * px;
    ctx.beginPath();
    ctx.arc(base.x, base.y, 0.54, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = px;
    ctx.beginPath();
    ctx.arc(base.x, base.y, 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.muted;
    for (let i = 0; i < 6; i++) {
      const boltAngle = (i * Math.PI) / 3 + 0.25;
      ctx.beginPath();
      ctx.arc(
        base.x + Math.cos(boltAngle) * 0.45,
        base.y + Math.sin(boltAngle) * 0.45,
        0.036,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Flexing quadratic Bezier cable harness along upper arm.
    const midX = (base.x + fk.elbow.x) * 0.5;
    const midY = (base.y + fk.elbow.y) * 0.5;
    const perpX = -(fk.elbow.y - base.y) / this.#arm.l1;
    const perpY = (fk.elbow.x - base.x) / this.#arm.l1;
    const bow = 0.34;

    ctx.save();
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 0.055;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(base.x + perpX * 0.16, base.y + perpY * 0.16);
    ctx.quadraticCurveTo(
      midX + perpX * bow,
      midY + perpY * bow,
      fk.elbow.x + perpX * 0.14,
      fk.elbow.y + perpY * 0.14,
    );
    ctx.stroke();
    ctx.restore();

    const shadowOff1 = 0.11;
    const shadowOff2 = 0.13 + 0.08 * this.#arm.z;

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.8;
    ctx.translate(base.x + shadowOff1, base.y + shadowOff1);
    ctx.rotate(this.#arm.j1.pos);
    this.#traceTaperedLink(this.#arm.l1, 0.22, 0.17);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.7;
    ctx.translate(fk.elbow.x + shadowOff2, fk.elbow.y + shadowOff2);
    ctx.rotate(fk.elbowAngle);
    this.#traceTaperedLink(grip.drawL2, 0.155, 0.105);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(this.#arm.j1.pos);
    ctx.fillStyle = c.text;
    this.#traceTaperedLink(this.#arm.l1, 0.22, 0.165);
    ctx.fill();
    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.26;
    ctx.lineWidth = 0.055;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.42, 0);
    ctx.lineTo(this.#arm.l1 - 0.36, 0);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(fk.elbow.x, fk.elbow.y);
    ctx.rotate(fk.elbowAngle);
    ctx.fillStyle = c.text;
    this.#traceTaperedLink(grip.drawL2, 0.155, 0.105);
    ctx.fill();
    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.26;
    ctx.lineWidth = 0.04;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.32, 0);
    ctx.lineTo(Math.max(0.4, grip.drawL2 - 0.24), 0);
    ctx.stroke();
    ctx.restore();

    this.#drawServoCap(base.x, base.y, 0.25, 0.09, 1.45 * px, c);
    this.#drawServoCap(fk.elbow.x, fk.elbow.y, 0.195, 0.068, 1.4 * px, c);

    if (this.#arm.holding) {
      this.#drawParcel(
        fk.tip.x,
        fk.tip.y,
        KinematicArm.PARCEL_SIZE,
        scale,
        c,
        this.#arm.z,
        fk.wristAngle,
        this.#arm.contactPulse * 0.5,
      );
    }

    ctx.save();
    ctx.translate(fk.tip.x, fk.tip.y);
    ctx.rotate(fk.wristAngle);

    ctx.save();
    ctx.translate(0.04 + 0.07 * this.#arm.z, 0.04 + 0.07 * this.#arm.z);
    ctx.strokeStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.55;
    ctx.lineWidth = 0.042;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(grip.backX, -grip.fingerY);
    ctx.lineTo(grip.backX, grip.fingerY);
    ctx.moveTo(grip.backX, -grip.fingerY);
    ctx.lineTo(grip.frontX, -grip.fingerY);
    ctx.moveTo(grip.backX, grip.fingerY);
    ctx.lineTo(grip.frontX, grip.fingerY);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = c.accent;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(grip.backX, -grip.fingerY);
    ctx.lineTo(grip.backX, grip.fingerY);
    ctx.stroke();

    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(grip.backX, -grip.fingerY);
    ctx.lineTo(grip.frontX, -grip.fingerY);
    ctx.moveTo(grip.backX, grip.fingerY);
    ctx.lineTo(grip.frontX, grip.fingerY);
    ctx.stroke();

    ctx.fillStyle = c.text;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(
      grip.padCenter - grip.padLen * 0.5,
      -grip.jawInner - grip.padThick,
      grip.padLen,
      grip.padThick,
    );
    ctx.fillRect(grip.padCenter - grip.padLen * 0.5, grip.jawInner, grip.padLen, grip.padThick);
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.25 * px;
    ctx.beginPath();
    ctx.arc(grip.backX, 0, 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(grip.backX, 0, 0.028, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  #drawServoCap(x, y, outerR, innerR, strokeWidth, c) {
    const ctx = this.#ctx;
    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.text;
    ctx.lineWidth = strokeWidth;
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = c.text;
    ctx.beginPath();
    ctx.arc(x, y, innerR, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawParcel(x, y, size, scale, c, liftZ, angle, settlePulse) {
    const ctx = this.#ctx;
    const s = size * (1 + 0.22 * liftZ) * (1 - 0.03 * settlePulse);
    const offset = 0.04 + 0.2 * liftZ;

    ctx.save();
    ctx.translate(x + offset, y + offset);
    ctx.rotate(angle);
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * (1 - 0.35 * liftZ);
    this.#traceRoundedRect(-s / 2, -s / 2, s, s, 0.035);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = c.accent;
    this.#traceRoundedRect(-s / 2, -s / 2, s, s, 0.035);
    ctx.fill();

    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(0.8 / scale, 0.015);
    ctx.stroke();

    ctx.fillStyle = c.bg;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(-s / 2 + 0.02, -s * 0.11, s - 0.04, s * 0.22);

    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 0.8 / scale;
    ctx.beginPath();
    ctx.moveTo(-s / 2 + 0.02, 0);
    ctx.lineTo(s / 2 - 0.02, 0);
    ctx.stroke();

    ctx.fillStyle = c.text;
    ctx.globalAlpha = 0.38;
    ctx.fillRect(s * 0.1, -s * 0.36, s * 0.28, s * 0.18);

    ctx.strokeStyle = c.highlight;
    ctx.globalAlpha = c.isDark ? 0.28 : 0.25;
    ctx.lineWidth = 0.9 / scale;
    ctx.beginPath();
    ctx.moveTo(-s / 2 + 0.03, s / 2 - 0.04);
    ctx.lineTo(-s / 2 + 0.03, -s / 2 + 0.03);
    ctx.lineTo(s / 2 - 0.04, -s / 2 + 0.03);
    ctx.stroke();

    ctx.restore();
  }

  #drawChevron(cx, cy, dirX, dirY, size, px, c, alpha) {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.atan2(dirY, dirX));
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.1 * px;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-size * 0.5, -size * 0.65);
    ctx.lineTo(size * 0.45, 0);
    ctx.lineTo(-size * 0.5, size * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  #traceRoundedRect(x, y, w, h, r) {
    const ctx = this.#ctx;
    const radius = Math.min(r, w / 2, h / 2);

    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  #traceTaperedLink(len, rStart, rEnd) {
    const ctx = this.#ctx;
    ctx.beginPath();
    ctx.arc(0, 0, rStart, Math.PI * 0.5, Math.PI * 1.5);
    ctx.lineTo(len, -rEnd);
    ctx.arc(len, 0, rEnd, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
  }

  #readPalette() {
    const styles = getComputedStyle(document.documentElement);
    const read = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;

    const bg = read('--bg', '#0A110D');
    const surface = read('--surface', '#17251E');
    const text = read('--text', '#EAE8DF');
    const muted = read('--muted', '#9DACA2');
    const accent = read('--accent', '#D6B87A');
    const border = read('--border', '#304538');
    const isDark = this.#parseLuminance(bg) < 0.45;

    return {
      bg,
      surface,
      text,
      muted,
      accent,
      border,
      isDark,
      shadow: isDark ? bg : text,
      shadowAlpha: isDark ? 0.52 : 0.11,
      highlight: isDark ? text : bg,
    };
  }

  #parseLuminance(color) {
    const hex = color.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      let raw = hex[1];
      if (raw.length === 3) {
        raw = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
      }
      const r = parseInt(raw.slice(0, 2), 16) / 255;
      const g = parseInt(raw.slice(2, 4), 16) / 255;
      const b = parseInt(raw.slice(4, 6), 16) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    const rgb = color.match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rgb) {
      return (
        0.2126 * (parseFloat(rgb[1]) / 255) +
        0.7152 * (parseFloat(rgb[2]) / 255) +
        0.0722 * (parseFloat(rgb[3]) / 255)
      );
    }

    return 0.5;
  }
}

/**
 * Interactive top-down warehouse work cell.
 *
 * Enhances the <figure data-component="warehouse-floor"> markup: composes
 * GridMap, MobileRobot, KinematicArm and WarehouseRenderer, runs the job
 * state machine, and handles pointer and keyboard goals.
 */
export class WarehouseFloor extends Component {
  static #BELT_SPEED = 1.6;
  static #MANUAL_COOLDOWN = 6.0;
  static #checksCompleted = false;

  #map = new GridMap();
  #costmap = new Costmap(this.#map);
  #robot = new MobileRobot(this.#map, this.#costmap);
  #arm = new KinematicArm();

  #renderer;
  #frameEl;
  #canvasEl;
  #statusEl;
  #metaEl;

  #reducedMotion = false;

  #view = { width: 1, height: 1, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 };
  #rafId = null;
  #lastTimestamp = 0;
  #isVisible = true;
  #isDestroyed = false;

  #time = 0;
  #beltOffset = 0;
  #ripple = null;

  #jobState = 'WAIT_PARCEL';
  #jobTimer = 0;
  #pickSlide = 0;
  #manualCooldown = 0;
  #manualActive = false;

  #inboundParcel = null;
  #outboundParcels = [];
  #lastReadoutKey = '';

  /** @param {HTMLElement} root */
  constructor(root) {
    super(root);

    this.#frameEl = root.querySelector('.floor-frame');
    this.#canvasEl = root.querySelector('canvas');
    this.#statusEl = root.querySelector('[data-ref="status"]');
    this.#metaEl = root.querySelector('[data-ref="meta"]');

    const ctx = this.#canvasEl?.getContext('2d');
    if (!ctx || !this.#frameEl) {
      return;
    }

    if (!WarehouseFloor.#checksCompleted) {
      this.#runSelfChecks();
      WarehouseFloor.#checksCompleted = true;
    }

    this.#renderer = new WarehouseRenderer(ctx, this.#map, this.#costmap, this.#robot, this.#arm);

    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.#reducedMotion = reduceMotion.matches;
    this.listen(reduceMotion, 'change', (event) => {
      this.#reducedMotion = event.matches;
      if (this.#reducedMotion) {
        this.#setReadout('Reduced motion');
      }
    });

    if (!this.#reducedMotion) {
      this.#spawnInboundParcel(14.0);
    }

    this.#bindInteractions(this.#canvasEl);
    this.#observe(this.#frameEl);

    this.#setReadout(this.#reducedMotion ? 'Ready' : 'Waiting for a parcel');
    this.#updateSize();
    this.#startLoop();
  }

  destroy() {
    this.#isDestroyed = true;
    this.#stopLoop();
    super.destroy();
  }

  /** Resizes the canvas with its frame and pauses the loop while off-screen. */
  #observe(frame) {
    const resizeObserver = new ResizeObserver(() => this.#updateSize());
    resizeObserver.observe(frame);

    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        this.#isVisible = Boolean(entry?.isIntersecting);
        if (this.#isVisible) {
          this.#startLoop();
        } else {
          this.#stopLoop();
        }
      },
      { threshold: 0.02 },
    );
    visibilityObserver.observe(frame);

    this.signal.addEventListener('abort', () => {
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
    });
  }

  #bindInteractions(canvas) {
    this.listen(canvas, 'pointerdown', (event) => {
      const point = this.#clientToCell(event.clientX, event.clientY);
      const target = this.#map.findNearestFreeCell(point.x, point.y);
      this.#dispatchManualGoal(target);
    });

    this.listen(canvas, 'pointermove', (event) => {
      if (event.pointerType === 'touch') {
        return;
      }

      this.#arm.pointer = this.#clientToCell(event.clientX, event.clientY);
    });

    this.listen(canvas, 'pointerleave', () => {
      this.#arm.pointer = null;
    });

    this.listen(canvas, 'focus', () => {
      this.#robot.hasFocus = true;
      this.#draw();
    });

    this.listen(canvas, 'blur', () => {
      this.#robot.hasFocus = false;
      this.#draw();
    });

    this.listen(canvas, 'keydown', (event) => this.#handleKeyDown(event));
  }

  #handleKeyDown(event) {
    let nextX = this.#robot.targetSquare.x;
    let nextY = this.#robot.targetSquare.y;
    let moved = false;

    if (event.key === 'ArrowLeft') {
      nextX = Math.max(0, nextX - 1);
      moved = true;
    } else if (event.key === 'ArrowRight') {
      nextX = Math.min(this.#map.cols - 1, nextX + 1);
      moved = true;
    } else if (event.key === 'ArrowUp') {
      nextY = Math.max(0, nextY - 1);
      moved = true;
    } else if (event.key === 'ArrowDown') {
      nextY = Math.min(this.#map.rows - 1, nextY + 1);
      moved = true;
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.#dispatchManualGoal({ ...this.#robot.targetSquare });
      return;
    }

    if (moved) {
      event.preventDefault();
      this.#robot.targetSquare = { x: nextX, y: nextY };
      this.#draw();
    }
  }

  #dispatchManualGoal(target) {
    this.#robot.targetSquare = target;
    this.#ripple = { x: target.x + 0.5, y: target.y + 0.5, age: 0 };

    if (!this.#robot.sendTo(target, this.#reducedMotion)) {
      return;
    }

    if (this.#reducedMotion) {
      this.#jobState = 'MANUAL_HOLD';
      this.#manualActive = true;
      this.#manualCooldown = WarehouseFloor.#MANUAL_COOLDOWN;
      this.#setReadout('Holding position');
      this.#draw();
      return;
    }

    this.#arm.abortActivePick();
    this.#manualActive = true;
    this.#manualCooldown = WarehouseFloor.#MANUAL_COOLDOWN;
    this.#pickSlide = 0;
    this.#jobState = this.#robot.driving ? 'MANUAL_DRIVE' : 'MANUAL_HOLD';
    this.#setReadout(this.#robot.driving ? 'Driving to target' : 'Holding position');
  }

  #spawnInboundParcel(startX = 19.6) {
    this.#inboundParcel = {
      x: startX,
      y: this.#map.inboundY,
      angle: Math.sin(this.#time * 3.7 + 1.1) * 0.055,
      speed: WarehouseFloor.#BELT_SPEED * 0.85,
      waiting: false,
    };
  }

  #startLoop() {
    if (this.#isDestroyed || this.#rafId !== null) {
      return;
    }

    this.#lastTimestamp = 0;
    this.#rafId = window.requestAnimationFrame((ts) => this.#tick(ts));
  }

  #stopLoop() {
    if (this.#rafId !== null) {
      window.cancelAnimationFrame(this.#rafId);
      this.#rafId = null;
    }
  }

  #tick(timestamp) {
    if (this.#isDestroyed || !this.#isVisible) {
      this.#rafId = null;
      return;
    }

    const dt = this.#lastTimestamp
      ? Math.min((timestamp - this.#lastTimestamp) / 1000, 0.05)
      : 0.016;
    this.#lastTimestamp = timestamp;

    this.#update(dt);
    this.#draw();

    this.#rafId = window.requestAnimationFrame((ts) => this.#tick(ts));
  }

  #update(dt) {
    this.#time += dt;

    if (!this.#reducedMotion) {
      this.#beltOffset = (this.#beltOffset + WarehouseFloor.#BELT_SPEED * dt) % 0.5;
    }

    if (this.#ripple) {
      this.#ripple.age += dt;
      if (this.#ripple.age >= 0.48) {
        this.#ripple = null;
      }
    }

    this.#updateConveyors(dt);
    this.#robot.update(dt);

    if (!this.#reducedMotion) {
      this.#updateJobStateMachine(dt);
    }

    const robotPresentForPick =
      !this.#manualActive &&
      this.#jobState === 'HANDING_OFF' &&
      !this.#robot.driving &&
      this.#robot.carrying &&
      dist2(this.#robot.x, this.#robot.y, this.#map.handoffPoint.x, this.#map.handoffPoint.y) <
        0.18;

    this.#arm.update({
      dt,
      time: this.#time,
      reducedMotion: this.#reducedMotion,
      robotPresentForPick,
      handoffPoint: this.#map.handoffPoint,
      outboundDrop: this.#map.outboundDrop,
      onPickComplete: () => {
        this.#robot.carrying = false;
      },
      onDropComplete: () => {
        this.#outboundParcels.push({
          x: this.#map.outboundDrop.x,
          y: this.#map.outboundDrop.y,
          angle: 0,
          speed: 0.15,
          dropSettle: 1.0,
        });
      },
    });
  }

  #updateConveyors(dt) {
    if (this.#inboundParcel && !this.#inboundParcel.waiting) {
      this.#inboundParcel.speed = moveLinear(
        this.#inboundParcel.speed,
        WarehouseFloor.#BELT_SPEED,
        4.0,
        dt,
      );

      const distToStop = this.#inboundParcel.x - this.#map.inboundStopX;
      if (distToStop < 0.45) {
        const cap = Math.max(0.35, Math.sqrt(2 * 3.8 * Math.max(0, distToStop)));
        this.#inboundParcel.speed = Math.min(this.#inboundParcel.speed, cap);
      }

      this.#inboundParcel.x -= this.#inboundParcel.speed * dt;

      if (this.#inboundParcel.x <= this.#map.inboundStopX) {
        this.#inboundParcel.x = this.#map.inboundStopX;
        this.#inboundParcel.speed = 0;
        this.#inboundParcel.waiting = true;
      }
    }

    for (let i = this.#outboundParcels.length - 1; i >= 0; i--) {
      const box = this.#outboundParcels[i];
      box.speed = moveLinear(box.speed, WarehouseFloor.#BELT_SPEED, 3.2, dt);
      box.y += box.speed * dt;
      box.angle = moveLinear(box.angle, 0.03 * Math.sin(i * 2.1 + 0.5), 0.12, dt);

      if (box.dropSettle > 0) {
        box.dropSettle = Math.max(0, box.dropSettle - dt * 5.0);
      }

      if (box.y > this.#map.rows + 0.8) {
        this.#outboundParcels.splice(i, 1);
      }
    }
  }

  #updateJobStateMachine(dt) {
    if (this.#manualActive) {
      if (this.#jobState === 'MANUAL_DRIVE' && !this.#robot.driving) {
        this.#jobState = 'MANUAL_HOLD';
        this.#manualCooldown = WarehouseFloor.#MANUAL_COOLDOWN;
        this.#setReadout('Holding position');
      } else if (this.#jobState === 'MANUAL_HOLD') {
        this.#manualCooldown -= dt;
        this.#setReadout('Holding position');

        if (this.#manualCooldown <= 0) {
          this.#manualActive = false;

          if (this.#robot.carrying) {
            this.#jobState = 'TO_HANDOFF';
            this.#robot.sendTo(this.#map.handoffCell, this.#reducedMotion, 0);
            this.#setReadout('Bringing it to the arm');
          } else {
            this.#jobState = 'TO_PARK';
            this.#robot.sendTo(this.#map.parkCell, this.#reducedMotion, -Math.PI / 2);
            this.#setReadout('Parking');
          }
        }
      }

      return;
    }

    switch (this.#jobState) {
      case 'WAIT_PARCEL':
        this.#setReadout('Waiting for a parcel');
        if (this.#inboundParcel && this.#inboundParcel.waiting && !this.#robot.carrying) {
          this.#jobState = 'TO_CONVEYOR';
          this.#robot.sendTo(this.#map.pickCell, this.#reducedMotion, -Math.PI / 2);
          this.#setReadout('Driving to the conveyor');
        }
        break;

      case 'TO_CONVEYOR':
        this.#setReadout('Driving to the conveyor');
        if (!this.#robot.driving) {
          this.#jobState = 'PICKING';
          this.#jobTimer = 1.0;
          this.#pickSlide = 0;
          this.#setReadout('Picking a parcel');
        }
        break;

      case 'PICKING':
        this.#setReadout('Picking a parcel');
        this.#jobTimer -= dt;
        this.#pickSlide = clamp((1.0 - this.#jobTimer) / 0.72, 0, 1);

        if (this.#jobTimer <= 0) {
          if (this.#inboundParcel && this.#inboundParcel.waiting) {
            this.#inboundParcel = null;
            this.#robot.carrying = true;
            this.#pickSlide = 0;
            this.#jobState = 'TO_HANDOFF';
            this.#robot.sendTo(this.#map.handoffCell, this.#reducedMotion, 0);
            this.#setReadout('Bringing it to the arm');
          } else {
            this.#pickSlide = 0;
            this.#jobState = 'WAIT_PARCEL';
          }
        }
        break;

      case 'TO_HANDOFF':
        this.#setReadout('Bringing it to the arm');
        if (!this.#robot.driving) {
          this.#jobState = 'HANDING_OFF';
          this.#setReadout('Handing off');
        }
        break;

      case 'HANDING_OFF': {
        this.#setReadout('Handing off');
        const atHandoff =
          dist2(this.#robot.x, this.#robot.y, this.#map.handoffPoint.x, this.#map.handoffPoint.y) <
            0.12 && !this.#robot.driving;

        if (atHandoff && this.#robot.carrying && this.#arm.phase === 'IDLE') {
          this.#arm.phase = 'APPROACH_PICK';
        }

        if (!this.#robot.carrying && this.#arm.phase !== 'LIFT_PICK') {
          this.#jobState = 'TO_PARK';
          this.#robot.sendTo(this.#map.parkCell, this.#reducedMotion, -Math.PI / 2);
          this.#setReadout('Parking');
          if (!this.#inboundParcel) {
            this.#spawnInboundParcel();
          }
        }
        break;
      }

      case 'TO_PARK':
        this.#setReadout('Parking');
        if (!this.#robot.driving) {
          this.#jobState = 'PARKED';
          this.#jobTimer = 2.5;
          this.#setReadout('Parked');
        }
        break;

      case 'PARKED':
        this.#setReadout('Parked');
        this.#jobTimer -= dt;
        if (this.#jobTimer <= 0) {
          if (!this.#inboundParcel) {
            this.#spawnInboundParcel();
          }
          this.#jobState = 'WAIT_PARCEL';
        }
        break;

      default:
        break;
    }
  }

  #draw() {
    this.#renderer?.render({
      view: this.#view,
      time: this.#time,
      beltOffset: this.#beltOffset,
      ripple: this.#ripple,
      inboundParcel: this.#inboundParcel,
      outboundParcels: this.#outboundParcels,
      pickSlide: this.#pickSlide,
      isPicking: this.#jobState === 'PICKING',
    });
  }

  #updateSize() {
    if (!this.#frameEl || !this.#canvasEl) {
      return;
    }

    const rect = this.#frameEl.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.#canvasEl.width = Math.round(width * dpr);
    this.#canvasEl.height = Math.round(height * dpr);

    const scale = Math.min(width / this.#map.cols, height / this.#map.rows);
    this.#view = {
      width,
      height,
      dpr,
      scale,
      offsetX: (width - this.#map.cols * scale) * 0.5,
      offsetY: (height - this.#map.rows * scale) * 0.5,
    };

    this.#draw();
  }

  #clientToCell(clientX, clientY) {
    const rect = this.#canvasEl.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.#view.offsetX) / this.#view.scale,
      y: (clientY - rect.top - this.#view.offsetY) / this.#view.scale,
    };
  }

  #setReadout(statusText) {
    if (!this.#statusEl || !this.#metaEl) {
      return;
    }

    const goalText = `(${this.#robot.goalCell.x}, ${this.#robot.goalCell.y})`;
    const lenText = `${this.#robot.routeMetres.toFixed(1)} m`;
    const key = `${statusText}|${goalText}|${lenText}`;

    if (key === this.#lastReadoutKey) {
      return;
    }

    this.#lastReadoutKey = key;
    this.#statusEl.textContent = statusText;
    this.#metaEl.textContent = `Goal ${goalText} · Route ${lenText}`;
  }

  #runSelfChecks() {
    const centre = (cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 });
    const pickPath = this.#costmap.plan(centre(this.#map.parkCell), centre(this.#map.pickCell));
    const handoffPath = this.#costmap.plan(centre(this.#map.parkCell), centre(this.#map.handoffCell));

    console.assert(
      Boolean(pickPath && pickPath.length > 0),
      'WarehouseFloor: pick spot must be reachable from parking bay',
    );
    console.assert(
      Boolean(handoffPath && handoffPath.length > 0),
      'WarehouseFloor: handoff spot must be reachable from parking bay',
    );

    const dHand = dist2(
      this.#arm.base.x,
      this.#arm.base.y,
      this.#map.handoffPoint.x,
      this.#map.handoffPoint.y,
    );
    const dOut = dist2(
      this.#arm.base.x,
      this.#arm.base.y,
      this.#map.outboundDrop.x,
      this.#map.outboundDrop.y,
    );

    console.assert(
      dHand >= this.#arm.minReach && dHand <= this.#arm.maxReach,
      'WarehouseFloor: arm must reach handoff point',
    );
    console.assert(
      dOut >= this.#arm.minReach && dOut <= this.#arm.maxReach,
      'WarehouseFloor: arm must reach outbound belt',
    );

    const testPoints = [
      this.#map.handoffPoint,
      this.#map.outboundDrop,
      { x: 15.2, y: 6.4 },
      { x: 17.8, y: 10.2 },
    ];

    testPoints.forEach((pt, index) => {
      const ik = this.#arm.solveIK(pt.x, pt.y);
      const fk = this.#arm.solveFK(ik.q1, ik.q2);
      const err = dist2(pt.x, pt.y, fk.tip.x, fk.tip.y);
      console.assert(err < 1e-3, `WarehouseFloor: IK->FK mismatch at point ${index} (err=${err})`);
    });
  }
}
