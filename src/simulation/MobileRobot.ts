import { GridMap } from './GridMap.js';
import { clamp, dist2, lerp, moveLinear, wrapAngle, type GridCell } from './math.js';

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

/**
 * Encapsulates the differential-drive Autonomous Mobile Robot (AMR),
 * handling smooth velocity profiling, corner look-ahead, docking heading,
 * LiDAR turret rotation, and motion breadcrumbs.
 */
export class MobileRobot {
  public static readonly LENGTH = 1.1;
  public static readonly WIDTH = 0.8;
  public static readonly MAX_SPEED = 3.2;
  public static readonly LIDAR_RAYS = 36;
  public static readonly LIDAR_RANGE = 5.0;

  private static readonly ACCEL = 6.2;
  private static readonly DECEL = 7.6;

  public x: number;
  public y: number;
  public heading = -Math.PI / 2;
  public speed = 0;
  public prevSpeed = 0;
  public braking = false;
  public dockHeading: number | null = -Math.PI / 2;
  public path: GridCell[] = [];
  public goalCell: GridCell;
  public driving = false;
  public carrying = false;
  public routeMetres = 0;
  public targetSquare: GridCell;
  public hasFocus = false;
  public lidarAngle = 0;
  public trail: TrailPoint[] = [];

  private trailAccum = 0;

  public constructor(private readonly map: GridMap) {
    this.x = map.parkCell.x + 0.5;
    this.y = map.parkCell.y + 0.5;
    this.goalCell = { x: map.parkCell.x, y: map.parkCell.y };
    this.targetSquare = { x: map.handoffCell.x, y: map.handoffCell.y };
  }

  public sendTo(
    cell: GridCell,
    reducedMotion: boolean,
    preferredHeading?: number
  ): boolean {
    const safeGoal = this.map.findNearestFreeCell(cell.x + 0.5, cell.y + 0.5);
    const startCell = this.map.findNearestFreeCell(this.x, this.y);
    const path = this.map.planPath(startCell, safeGoal);

    if (!path) {
      return false;
    }

    this.goalCell = safeGoal;
    this.dockHeading = this.resolveDockHeading(safeGoal, preferredHeading);

    const worldPoints = [
      { x: this.x, y: this.y },
      ...path.slice(1).map((node) => ({ x: node.x + 0.5, y: node.y + 0.5 })),
    ];
    this.routeMetres = this.map.routeLength(worldPoints);

    if (reducedMotion) {
      this.x = safeGoal.x + 0.5;
      this.y = safeGoal.y + 0.5;
      this.path = [];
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

    this.path = path.slice(1);
    this.driving = this.path.length > 0;
    return true;
  }

  public update(dt: number): void {
    this.prevSpeed = this.speed;

    if (this.driving && this.path.length > 0) {
      this.updateDriving(dt);
    } else {
      this.updateDocked(dt);
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].life -= dt * 0.65;
      if (this.trail[i].life <= 0) {
        this.trail.splice(i, 1);
      }
    }

    this.lidarAngle += (0.52 + (this.speed / MobileRobot.MAX_SPEED) * 3.1) * dt;
  }

  private resolveDockHeading(goal: GridCell, preferred?: number): number | null {
    if (typeof preferred === 'number') {
      return preferred;
    }

    if (goal.x === this.map.handoffCell.x && goal.y === this.map.handoffCell.y) {
      return 0;
    }

    if (goal.x === this.map.pickCell.x && goal.y === this.map.pickCell.y) {
      return -Math.PI / 2;
    }

    if (goal.x === this.map.parkCell.x && goal.y === this.map.parkCell.y) {
      return -Math.PI / 2;
    }

    return null;
  }

  private updateDriving(dt: number): void {
    const nextCell = this.path[0];
    const tx = nextCell.x + 0.5;
    const ty = nextCell.y + 0.5;
    const isFinalWaypoint = this.path.length === 1;

    let remaining = dist2(this.x, this.y, tx, ty);
    for (let i = 1; i < this.path.length; i++) {
      remaining += dist2(
        this.path[i - 1].x + 0.5,
        this.path[i - 1].y + 0.5,
        this.path[i].x + 0.5,
        this.path[i].y + 0.5
      );
    }

    let aimX = tx;
    let aimY = ty;
    const distToNext = dist2(this.x, this.y, tx, ty);

    if (!isFinalWaypoint && distToNext < 0.42) {
      const after = this.path[1];
      const blend = clamp((0.42 - distToNext) / 0.42, 0, 0.55);
      aimX = lerp(tx, after.x + 0.5, blend);
      aimY = lerp(ty, after.y + 0.5, blend);
    }

    const dx = aimX - this.x;
    const dy = aimY - this.y;
    const distAim = Math.hypot(dx, dy);

    let alignFactor = 1.0;

    if (distAim > 1e-4) {
      const desiredHeading = Math.atan2(dy, dx);
      const diff = wrapAngle(desiredHeading - this.heading);
      const maxTurn = (this.speed > 1.2 ? 5.6 : 7.2) * dt;
      this.heading = wrapAngle(this.heading + clamp(diff, -maxTurn, maxTurn));
      alignFactor = clamp(0.28 + 0.72 * Math.max(0, Math.cos(diff)), 0.28, 1.0);
    }

    let turnSlowdown = 1.0;

    if (!isFinalWaypoint) {
      const a1 = Math.atan2(ty - this.y, tx - this.x);
      const nextAfter = this.path[1];
      const a2 = Math.atan2(nextAfter.y + 0.5 - ty, nextAfter.x + 0.5 - tx);
      const cornerAngle = Math.abs(wrapAngle(a2 - a1));

      if (cornerAngle > 0.35 && distToNext < 0.85) {
        turnSlowdown = lerp(1.0, 0.58, clamp(cornerAngle / (Math.PI * 0.65), 0, 1));
      }
    }

    const brakeCap = Math.sqrt(2 * MobileRobot.DECEL * Math.max(0.02, remaining));
    const targetSpeed = Math.min(MobileRobot.MAX_SPEED * alignFactor * turnSlowdown, brakeCap);
    const accelRate = targetSpeed >= this.speed ? MobileRobot.ACCEL : MobileRobot.DECEL;

    this.speed = moveLinear(this.speed, targetSpeed, accelRate, dt);
    this.braking = targetSpeed < this.prevSpeed - 0.08 && this.speed > 0.2;

    const step = this.speed * dt;
    const rawDist = Math.hypot(tx - this.x, ty - this.y);

    if (!isFinalWaypoint && rawDist <= Math.max(step, 0.22)) {
      this.path.shift();
    } else if (isFinalWaypoint && rawDist <= Math.max(step, 0.02)) {
      this.x = tx;
      this.y = ty;
      this.path.shift();
      this.driving = false;
      this.speed = 0;
      this.braking = false;
    } else if (distAim > 1e-4) {
      const advance = Math.min(step, rawDist);
      this.x += (dx / distAim) * advance;
      this.y += (dy / distAim) * advance;
    }

    this.trailAccum += step;
    if (this.trailAccum >= 0.34) {
      this.trailAccum = 0;
      this.trail.push({ x: this.x, y: this.y, life: 1.0 });
      if (this.trail.length > 14) {
        this.trail.shift();
      }
    }
  }

  private updateDocked(dt: number): void {
    this.speed = moveLinear(this.speed, 0, MobileRobot.DECEL, dt);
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
