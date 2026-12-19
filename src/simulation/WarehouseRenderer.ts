import { GridMap, type RayHit } from './GridMap.js';
import { KinematicArm } from './KinematicArm.js';
import { MobileRobot } from './MobileRobot.js';
import { easeInOutQuad, easeOutCubic, lerp, type RippleEffect } from './math.js';

export interface InboundParcel {
  x: number;
  y: number;
  angle: number;
  speed: number;
  waiting: boolean;
}

export interface OutboundParcel {
  x: number;
  y: number;
  angle: number;
  speed: number;
  dropSettle: number;
}

export interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

interface Palette {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  isDark: boolean;
  shadow: string;
  shadowAlpha: number;
  highlight: string;
}

export interface RenderFrameState {
  readonly view: ViewportMetrics;
  readonly time: number;
  readonly beltOffset: number;
  readonly ripple: RippleEffect | null;
  readonly inboundParcel: InboundParcel | null;
  readonly outboundParcels: readonly OutboundParcel[];
  readonly pickSlide: number;
  readonly isPicking: boolean;
}

/**
 * Pure Canvas 2D renderer for the warehouse work cell.
 * Reads live CSS custom properties every frame so theme wipes stay crisp.
 */
export class WarehouseRenderer {
  public constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly map: GridMap,
    private readonly robot: MobileRobot,
    private readonly arm: KinematicArm
  ) {}

  public render(state: RenderFrameState): void {
    const c = this.readPalette();
    const { view } = state;
    const px = 1 / view.scale;

    this.ctx.save();
    this.ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);

    this.drawFloorSurface(c, view);

    this.ctx.translate(view.offsetX, view.offsetY);
    this.ctx.scale(view.scale, view.scale);

    this.drawMapFrameAndMarkings(c, px);
    this.drawParkingBays(c, px);
    this.drawShelves(c, px);
    this.drawInboundConveyor(c, px, state.beltOffset, !!(state.inboundParcel && state.inboundParcel.waiting));
    this.drawOutboundConveyor(c, px, state.beltOffset);
    this.drawCellFence(c, px);

    const slidingInbound = !!(state.inboundParcel && state.isPicking && state.pickSlide > 0);
    if (state.inboundParcel && !slidingInbound) {
      this.drawParcel(state.inboundParcel.x, state.inboundParcel.y, KinematicArm.PARCEL_SIZE, view.scale, c, 0, state.inboundParcel.angle, 0);
    }

    for (const box of state.outboundParcels) {
      this.drawParcel(box.x, box.y, KinematicArm.PARCEL_SIZE, view.scale, c, 0, box.angle, box.dropSettle);
    }

    this.drawTrail(c);
    this.drawRipple(c, px, state.ripple);
    this.drawLidar(c, px);
    this.drawPlannedRoute(c, px, state.time);
    this.drawTargetSquare(c, px);
    this.drawRobotChassis(c, px);

    // Draw the sliding inbound parcel AFTER the AMR chassis so it lands cleanly above the deck.
    if (slidingInbound && state.inboundParcel) {
      const t = easeInOutQuad(state.pickSlide);
      const sx = lerp(state.inboundParcel.x, this.robot.x, t);
      const sy = lerp(state.inboundParcel.y, this.robot.y, t);
      const sz = Math.sin(t * Math.PI) * 0.55;
      const sa = lerp(state.inboundParcel.angle, 0, t);
      this.drawParcel(sx, sy, KinematicArm.PARCEL_SIZE, view.scale, c, sz, sa, 0);
    }

    if (this.robot.carrying) {
      this.drawParcel(this.robot.x, this.robot.y, KinematicArm.PARCEL_SIZE, view.scale, c, 0.06, 0, 0);
    }

    this.drawArm(c, view.scale, px);

    this.ctx.restore();
  }

  private drawFloorSurface(c: Palette, view: ViewportMetrics): void {
    const ctx = this.ctx;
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

  private drawMapFrameAndMarkings(c: Palette, px: number): void {
    const ctx = this.ctx;

    ctx.strokeStyle = c.border;
    ctx.lineWidth = px;
    ctx.strokeRect(0, 0, this.map.cols, this.map.rows);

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
    ctx.strokeRect(this.map.handoffCell.x + 0.14, this.map.handoffCell.y + 0.14, 0.72, 0.72);
    ctx.beginPath();
    ctx.arc(this.map.handoffPoint.x, this.map.handoffPoint.y, 0.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      this.map.fence.x0,
      this.map.fence.y0,
      this.map.fence.x1 - this.map.fence.x0 + 1,
      this.map.fence.y1 - this.map.fence.y0 + 1
    );
    ctx.clip();
    ctx.strokeStyle = c.muted;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = px;
    ctx.setLineDash([0.16, 0.16]);
    ctx.beginPath();
    ctx.arc(this.arm.base.x, this.arm.base.y, this.arm.maxReach, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(this.arm.base.x, this.arm.base.y, this.arm.minReach + 0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawParkingBays(c: Palette, px: number): void {
    const ctx = this.ctx;
    const bays = [this.map.parkCell, this.map.parkCellSecondary];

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
    ctx.font = '500 0.42px Newsreader, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', this.map.parkCell.x + 0.5, this.map.parkCell.y + 0.5);
  }

  private drawShelves(c: Palette, px: number): void {
    const ctx = this.ctx;
    const width = this.map.shelfXMax - this.map.shelfXMin + 1;

    this.map.shelfRows.forEach((sy, rowIndex) => {
      ctx.save();
      ctx.fillStyle = c.shadow;
      ctx.globalAlpha = c.shadowAlpha * 0.72;
      ctx.fillRect(this.map.shelfXMin + 0.08, sy + 0.1, width, 1);
      ctx.restore();

      ctx.fillStyle = c.bg;
      ctx.fillRect(this.map.shelfXMin, sy, width, 1);

      for (let bi = 0; bi < width; bi++) {
        if (!this.map.shelfBoxes[rowIndex][bi]) {
          continue;
        }

        const cellX = this.map.shelfXMin + bi;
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
      ctx.strokeRect(this.map.shelfXMin, sy, width, 1);

      ctx.beginPath();
      for (let rx = this.map.shelfXMin + 1; rx <= this.map.shelfXMax; rx++) {
        ctx.moveTo(rx, sy);
        ctx.lineTo(rx, sy + 1);
      }
      ctx.stroke();

      ctx.fillStyle = c.muted;
      ctx.globalAlpha = 0.55;
      const post = 0.085;
      for (let postX = this.map.shelfXMin; postX <= this.map.shelfXMax + 1; postX += 2) {
        ctx.fillRect(postX - post / 2, sy - post / 2, post, post);
        ctx.fillRect(postX - post / 2, sy + 1 - post / 2, post, post);
      }
      ctx.globalAlpha = 1;
    });
  }

  private drawInboundConveyor(c: Palette, px: number, beltOffset: number, photoBlocked: boolean): void {
    const ctx = this.ctx;
    const x = this.map.inboundXMin;
    const y = this.map.inboundRow;
    const w = this.map.inboundXMax - this.map.inboundXMin + 1;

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

    this.drawChevron(x + 2.5, y + 0.5, -1, 0, 0.22, px, c, 0.28);
    this.drawChevron(x + 6.0, y + 0.5, -1, 0, 0.22, px, c, 0.28);
    this.drawChevron(x + 9.2, y + 0.5, -1, 0, 0.22, px, c, 0.28);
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
    ctx.fillRect(this.map.inboundStopX - 0.06, y - 0.05, 0.12, 0.09);
    ctx.fillRect(this.map.inboundStopX - 0.06, y + 0.96, 0.12, 0.09);

    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.globalAlpha = photoBlocked ? 0.85 : 0.18;
    ctx.lineWidth = px;
    ctx.setLineDash([0.08, 0.08]);
    ctx.beginPath();
    ctx.moveTo(this.map.inboundStopX, y + 0.05);
    ctx.lineTo(this.map.inboundStopX, y + 0.95);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = photoBlocked ? c.accent : c.muted;
    ctx.beginPath();
    ctx.arc(this.map.inboundStopX, y + 1.005, 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawOutboundConveyor(c: Palette, px: number, beltOffset: number): void {
    const ctx = this.ctx;
    const x = this.map.outboundCol;
    const y = this.map.outboundYMin;
    const h = this.map.outboundYMax - this.map.outboundYMin + 1;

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

    this.drawChevron(x + 0.5, y + 2.0, 0, 1, 0.22, px, c, 0.28);
    this.drawChevron(x + 0.5, y + 5.5, 0, 1, 0.22, px, c, 0.28);
    this.drawChevron(x + 0.5, y + 9.0, 0, 1, 0.22, px, c, 0.28);
    ctx.restore();

    ctx.fillStyle = c.border;
    ctx.fillRect(x, y, 0.075, h);
    ctx.fillRect(x + 0.925, y, 0.075, h);
    ctx.strokeStyle = c.border;
    ctx.lineWidth = px;
    ctx.strokeRect(x, y, 1, h);
  }

  private drawCellFence(c: Palette, px: number): void {
    const ctx = this.ctx;
    const fx0 = this.map.fence.x0;
    const fx1 = this.map.fence.x1 + 1;
    const fy0 = this.map.fence.y0;
    const fy1 = this.map.fence.y1 + 1;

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

    const posts: ReadonlyArray<readonly [number, number]> = [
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

  private drawTrail(c: Palette): void {
    if (this.robot.trail.length === 0) {
      return;
    }

    const ctx = this.ctx;
    ctx.fillStyle = c.accent;

    for (const point of this.robot.trail) {
      ctx.globalAlpha = point.life * 0.22;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 0.045, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  private drawRipple(c: Palette, px: number, ripple: RippleEffect | null): void {
    if (!ripple) {
      return;
    }

    const ctx = this.ctx;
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

  private drawLidar(c: Palette, px: number): void {
    const ctx = this.ctx;
    const lidarX = this.robot.x + Math.cos(this.robot.heading) * 0.2;
    const lidarY = this.robot.y + Math.sin(this.robot.heading) * 0.2;
    const hits: RayHit[] = [];

    const fanSpan = 0.75;
    const fanSlices = 8;

    for (let i = 0; i < fanSlices; i++) {
      const a0 = this.robot.lidarAngle - (i + 1) * (fanSpan / fanSlices);
      const a1 = this.robot.lidarAngle - i * (fanSpan / fanSlices);
      const midHit = this.map.castRay(lidarX, lidarY, (a0 + a1) * 0.5, MobileRobot.LIDAR_RANGE);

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
      const angle = this.robot.lidarAngle + (i * Math.PI * 2) / MobileRobot.LIDAR_RAYS;
      const result = this.map.castRay(lidarX, lidarY, angle, MobileRobot.LIDAR_RANGE);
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

  private drawPlannedRoute(c: Palette, px: number, time: number): void {
    if (this.robot.path.length === 0) {
      return;
    }

    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.45 * px;
    ctx.setLineDash([0.2, 0.16]);
    ctx.lineDashOffset = -(time * 0.9);
    ctx.beginPath();
    ctx.moveTo(this.robot.x, this.robot.y);
    for (const node of this.robot.path) {
      ctx.lineTo(node.x + 0.5, node.y + 0.5);
    }
    ctx.stroke();
    ctx.restore();

    const gx = this.robot.goalCell.x + 0.5;
    const gy = this.robot.goalCell.y + 0.5;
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

  private drawTargetSquare(c: Palette, px: number): void {
    if (!this.robot.hasFocus) {
      return;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.3 * px;
    ctx.setLineDash([0.14, 0.1]);
    ctx.strokeRect(
      this.robot.targetSquare.x + 0.08,
      this.robot.targetSquare.y + 0.08,
      0.84,
      0.84
    );
    ctx.restore();
  }

  private drawRobotChassis(c: Palette, px: number): void {
    const ctx = this.ctx;
    const len = MobileRobot.LENGTH;
    const wid = MobileRobot.WIDTH;

    ctx.save();
    ctx.translate(this.robot.x, this.robot.y);
    ctx.rotate(this.robot.heading);

    ctx.save();
    ctx.translate(0.06, 0.07);
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha;
    this.traceRoundedRect(-len / 2, -wid / 2, len, wid, 0.12);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = c.muted;
    ctx.fillRect(-0.18, -wid / 2 - 0.045, 0.36, 0.06);
    ctx.fillRect(-0.18, wid / 2 - 0.015, 0.36, 0.06);

    ctx.fillStyle = c.text;
    this.traceRoundedRect(-len / 2, -wid / 2, len, wid, 0.12);
    ctx.fill();

    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = px;
    this.traceRoundedRect(-len / 2 + 0.1, -wid / 2 + 0.09, len - 0.2, wid - 0.18, 0.07);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.bg;
    ctx.fillRect(len / 2 - 0.13, -0.22, 0.065, 0.44);

    ctx.fillStyle = this.robot.braking ? c.accent : c.muted;
    ctx.globalAlpha = this.robot.braking ? 0.95 : 0.4;
    ctx.fillRect(-len / 2 + 0.04, -0.2, 0.04, 0.4);
    ctx.globalAlpha = 1;

    ctx.fillStyle = c.bg;
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = px;
    ctx.beginPath();
    ctx.arc(0.2, 0, 0.145, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const localLidar = this.robot.lidarAngle - this.robot.heading;
    ctx.fillStyle = c.accent;
    ctx.beginPath();
    ctx.arc(0.2 + Math.cos(localLidar) * 0.08, Math.sin(localLidar) * 0.08, 0.032, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawArm(c: Palette, scale: number, px: number): void {
    const ctx = this.ctx;
    const fk = this.arm.solveFK();
    const grip = this.arm.computeGripperGeometry();
    const base = this.arm.base;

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
      ctx.arc(base.x + Math.cos(boltAngle) * 0.45, base.y + Math.sin(boltAngle) * 0.45, 0.036, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flexing quadratic Bezier cable harness along upper arm.
    const midX = (base.x + fk.elbow.x) * 0.5;
    const midY = (base.y + fk.elbow.y) * 0.5;
    const perpX = -(fk.elbow.y - base.y) / this.arm.l1;
    const perpY = (fk.elbow.x - base.x) / this.arm.l1;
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
      fk.elbow.y + perpY * 0.14
    );
    ctx.stroke();
    ctx.restore();

    const shadowOff1 = 0.11;
    const shadowOff2 = 0.13 + 0.08 * this.arm.z;

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.8;
    ctx.translate(base.x + shadowOff1, base.y + shadowOff1);
    ctx.rotate(this.arm.j1.pos);
    this.traceTaperedLink(this.arm.l1, 0.22, 0.17);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * 0.7;
    ctx.translate(fk.elbow.x + shadowOff2, fk.elbow.y + shadowOff2);
    ctx.rotate(fk.elbowAngle);
    this.traceTaperedLink(grip.drawL2, 0.155, 0.105);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(base.x, base.y);
    ctx.rotate(this.arm.j1.pos);
    ctx.fillStyle = c.text;
    this.traceTaperedLink(this.arm.l1, 0.22, 0.165);
    ctx.fill();
    ctx.strokeStyle = c.bg;
    ctx.globalAlpha = 0.26;
    ctx.lineWidth = 0.055;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.42, 0);
    ctx.lineTo(this.arm.l1 - 0.36, 0);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(fk.elbow.x, fk.elbow.y);
    ctx.rotate(fk.elbowAngle);
    ctx.fillStyle = c.text;
    this.traceTaperedLink(grip.drawL2, 0.155, 0.105);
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

    this.drawServoCap(base.x, base.y, 0.25, 0.09, 1.45 * px, c);
    this.drawServoCap(fk.elbow.x, fk.elbow.y, 0.195, 0.068, 1.4 * px, c);

    if (this.arm.holding) {
      this.drawParcel(
        fk.tip.x,
        fk.tip.y,
        KinematicArm.PARCEL_SIZE,
        scale,
        c,
        this.arm.z,
        fk.wristAngle,
        this.arm.contactPulse * 0.5
      );
    }

    ctx.save();
    ctx.translate(fk.tip.x, fk.tip.y);
    ctx.rotate(fk.wristAngle);

    ctx.save();
    ctx.translate(0.04 + 0.07 * this.arm.z, 0.04 + 0.07 * this.arm.z);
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
    ctx.fillRect(grip.padCenter - grip.padLen * 0.5, -grip.jawInner - grip.padThick, grip.padLen, grip.padThick);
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

  private drawServoCap(
    x: number,
    y: number,
    outerR: number,
    innerR: number,
    strokeWidth: number,
    c: Palette
  ): void {
    const ctx = this.ctx;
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

  private drawParcel(
    x: number,
    y: number,
    size: number,
    scale: number,
    c: Palette,
    liftZ: number,
    angle: number,
    settlePulse: number
  ): void {
    const ctx = this.ctx;
    const s = size * (1 + 0.22 * liftZ) * (1 - 0.03 * settlePulse);
    const offset = 0.04 + 0.2 * liftZ;

    ctx.save();
    ctx.translate(x + offset, y + offset);
    ctx.rotate(angle);
    ctx.fillStyle = c.shadow;
    ctx.globalAlpha = c.shadowAlpha * (1 - 0.35 * liftZ);
    this.traceRoundedRect(-s / 2, -s / 2, s, s, 0.035);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = c.accent;
    this.traceRoundedRect(-s / 2, -s / 2, s, s, 0.035);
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

  private drawChevron(
    cx: number,
    cy: number,
    dirX: number,
    dirY: number,
    size: number,
    px: number,
    c: Palette,
    alpha: number
  ): void {
    const ctx = this.ctx;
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

  private traceRoundedRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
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

  private traceTaperedLink(len: number, rStart: number, rEnd: number): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(0, 0, rStart, Math.PI * 0.5, Math.PI * 1.5);
    ctx.lineTo(len, -rEnd);
    ctx.arc(len, 0, rEnd, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.closePath();
  }

  private readPalette(): Palette {
    const styles = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string): string =>
      styles.getPropertyValue(name).trim() || fallback;

    const bg = read('--bg', '#0A0A09');
    const surface = read('--surface', '#141412');
    const text = read('--text', '#F5F1E8');
    const muted = read('--muted', '#908C82');
    const accent = read('--accent', '#E07A47');
    const border = read('--border', '#2A2924');
    const isDark = this.parseLuminance(bg) < 0.45;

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

  private parseLuminance(color: string): number {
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
