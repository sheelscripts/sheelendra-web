import { Component, createElement } from '../core/Component.js';
import { GridMap } from './GridMap.js';
import { KinematicArm } from './KinematicArm.js';
import { MobileRobot } from './MobileRobot.js';
import {
  WarehouseRenderer,
  type InboundParcel,
  type OutboundParcel,
  type ViewportMetrics,
} from './WarehouseRenderer.js';
import { clamp, dist2, moveLinear, type GridCell, type Point2D, type RippleEffect } from './math.js';

type JobState =
  | 'WAIT_PARCEL'
  | 'TO_CONVEYOR'
  | 'PICKING'
  | 'TO_HANDOFF'
  | 'HANDING_OFF'
  | 'TO_PARK'
  | 'PARKED'
  | 'MANUAL_DRIVE'
  | 'MANUAL_HOLD';

/**
 * Interactive top-down warehouse work cell component.
 *
 * Composes GridMap, MobileRobot, KinematicArm, and WarehouseRenderer,
 * coordinating the job loop, pointer/keyboard dispatch, and observers.
 */
export class WarehouseFloorComponent extends Component<HTMLDivElement> {
  private static readonly BELT_SPEED = 1.6;
  private static readonly MANUAL_COOLDOWN = 6.0;
  private static checksCompleted = false;

  private readonly map = new GridMap();
  private readonly robot = new MobileRobot(this.map);
  private readonly arm = new KinematicArm();

  private renderer: WarehouseRenderer | null = null;
  private frameEl: HTMLDivElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private statusEl: HTMLSpanElement | null = null;
  private metaEl: HTMLSpanElement | null = null;

  private reduceMotionMQ: MediaQueryList | null = null;
  private reducedMotion = false;
  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;

  private view: ViewportMetrics = { width: 1, height: 1, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 };
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private isVisible = true;
  private isDestroyed = false;

  private time = 0;
  private beltOffset = 0;
  private ripple: RippleEffect | null = null;

  private jobState: JobState = 'WAIT_PARCEL';
  private jobTimer = 0;
  private pickSlide = 0;
  private manualCooldown = 0;
  private manualActive = false;

  private inboundParcel: InboundParcel | null = null;
  private outboundParcels: OutboundParcel[] = [];
  private lastReadoutKey = '';

  public constructor() {
    super();

    if (!WarehouseFloorComponent.checksCompleted) {
      this.runSelfChecks();
      WarehouseFloorComponent.checksCompleted = true;
    }
  }

  protected override createView(): HTMLDivElement {
    const canvas = createElement('canvas', {
      className: 'floor-canvas',
      attrs: {
        tabindex: '0',
        role: 'img',
        'aria-label':
          'Interactive top-down warehouse work cell showing an autonomous mobile robot, shelves, inbound and outbound conveyors, and a two-link robotic arm. Click or use arrow keys and Enter to send the robot.',
      },
    });

    const frame = createElement('div', { className: 'floor-frame' }, [canvas]);
    const statusEl = createElement('span', { className: 'floor-status' });
    const metaEl = createElement('span');
    const readout = createElement(
      'div',
      {
        className: 'floor-readout',
        attrs: { 'aria-live': 'polite' },
      },
      [statusEl, metaEl]
    );

    const isTouchOnly =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;

    const hint = createElement('p', {
      className: 'floor-hint',
      text: isTouchOnly
        ? 'Tap the floor to send the robot there.'
        : 'Click the floor, or use the arrow keys and Enter, to send the robot.',
    });

    this.frameEl = frame;
    this.canvasEl = canvas;
    this.statusEl = statusEl;
    this.metaEl = metaEl;

    return createElement('div', {}, [frame, readout, hint]);
  }

  protected override onMount(): void {
    const canvas = this.canvasEl;
    const frame = this.frameEl;

    if (!canvas || !frame) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    this.isDestroyed = false;
    this.renderer = new WarehouseRenderer(ctx, this.map, this.robot, this.arm);

    this.reduceMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.reduceMotionMQ.matches;

    if (!this.reducedMotion) {
      this.spawnInboundParcel(14.0);
    }

    this.bindInteractions(canvas);

    this.resizeObserver = new ResizeObserver(() => this.updateSize());
    this.resizeObserver.observe(frame);

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        this.isVisible = !!(entries[0] && entries[0].isIntersecting);
        if (this.isVisible) {
          this.startLoop();
        } else {
          this.stopLoop();
        }
      },
      { threshold: 0.02 }
    );
    this.intersectionObserver.observe(frame);

    this.setReadout(this.reducedMotion ? 'Ready' : 'Waiting for a parcel');
    this.updateSize();
    this.startLoop();
  }

  protected override onUnmount(): void {
    this.isDestroyed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver = null;
    this.renderer = null;
  }

  private bindInteractions(canvas: HTMLCanvasElement): void {
    this.listen(canvas, 'pointerdown', (event) => {
      const point = this.clientToCell(event.clientX, event.clientY);
      const target = this.map.findNearestFreeCell(point.x, point.y);
      this.dispatchManualGoal(target);
    });

    this.listen(canvas, 'pointermove', (event) => {
      if (event.pointerType === 'touch') {
        return;
      }

      this.arm.pointer = this.clientToCell(event.clientX, event.clientY);
    });

    this.listen(canvas, 'pointerleave', () => {
      this.arm.pointer = null;
    });

    this.listen(canvas, 'focus', () => {
      this.robot.hasFocus = true;
      this.draw();
    });

    this.listen(canvas, 'blur', () => {
      this.robot.hasFocus = false;
      this.draw();
    });

    this.listen(canvas, 'keydown', (event) => {
      this.handleKeyDown(event);
    });

    if (this.reduceMotionMQ) {
      const handleReduceChange = (event: MediaQueryListEvent): void => {
        this.reducedMotion = event.matches;
        if (this.reducedMotion) {
          this.setReadout('Reduced motion');
        }
      };

      this.reduceMotionMQ.addEventListener('change', handleReduceChange);
      this.addCleanup(() => {
        this.reduceMotionMQ?.removeEventListener('change', handleReduceChange);
      });
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    let nextX = this.robot.targetSquare.x;
    let nextY = this.robot.targetSquare.y;
    let moved = false;

    if (event.key === 'ArrowLeft') {
      nextX = Math.max(0, nextX - 1);
      moved = true;
    } else if (event.key === 'ArrowRight') {
      nextX = Math.min(this.map.cols - 1, nextX + 1);
      moved = true;
    } else if (event.key === 'ArrowUp') {
      nextY = Math.max(0, nextY - 1);
      moved = true;
    } else if (event.key === 'ArrowDown') {
      nextY = Math.min(this.map.rows - 1, nextY + 1);
      moved = true;
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.dispatchManualGoal({ ...this.robot.targetSquare });
      return;
    }

    if (moved) {
      event.preventDefault();
      this.robot.targetSquare = { x: nextX, y: nextY };
      this.draw();
    }
  }

  private dispatchManualGoal(target: GridCell): void {
    this.robot.targetSquare = target;
    this.ripple = { x: target.x + 0.5, y: target.y + 0.5, age: 0 };

    if (!this.robot.sendTo(target, this.reducedMotion)) {
      return;
    }

    if (this.reducedMotion) {
      this.jobState = 'MANUAL_HOLD';
      this.manualActive = true;
      this.manualCooldown = WarehouseFloorComponent.MANUAL_COOLDOWN;
      this.setReadout('Holding position');
      this.draw();
      return;
    }

    this.arm.abortActivePick();
    this.manualActive = true;
    this.manualCooldown = WarehouseFloorComponent.MANUAL_COOLDOWN;
    this.pickSlide = 0;
    this.jobState = this.robot.driving ? 'MANUAL_DRIVE' : 'MANUAL_HOLD';
    this.setReadout(this.robot.driving ? 'Driving to target' : 'Holding position');
  }

  private spawnInboundParcel(startX = 19.6): void {
    this.inboundParcel = {
      x: startX,
      y: this.map.inboundY,
      angle: Math.sin(this.time * 3.7 + 1.1) * 0.055,
      speed: WarehouseFloorComponent.BELT_SPEED * 0.85,
      waiting: false,
    };
  }

  private startLoop(): void {
    if (this.isDestroyed || this.rafId !== null) {
      return;
    }

    this.lastTimestamp = 0;
    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick(timestamp: number): void {
    if (this.isDestroyed || !this.isVisible) {
      this.rafId = null;
      return;
    }

    const dt = this.lastTimestamp ? Math.min((timestamp - this.lastTimestamp) / 1000, 0.05) : 0.016;
    this.lastTimestamp = timestamp;

    this.update(dt);
    this.draw();

    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  private update(dt: number): void {
    this.time += dt;

    if (!this.reducedMotion) {
      this.beltOffset = (this.beltOffset + WarehouseFloorComponent.BELT_SPEED * dt) % 0.5;
    }

    if (this.ripple) {
      this.ripple.age += dt;
      if (this.ripple.age >= 0.48) {
        this.ripple = null;
      }
    }

    this.updateConveyors(dt);
    this.robot.update(dt);

    if (!this.reducedMotion) {
      this.updateJobStateMachine(dt);
    }

    const robotPresentForPick =
      !this.manualActive &&
      this.jobState === 'HANDING_OFF' &&
      !this.robot.driving &&
      this.robot.carrying &&
      dist2(this.robot.x, this.robot.y, this.map.handoffPoint.x, this.map.handoffPoint.y) < 0.18;

    this.arm.update({
      dt,
      time: this.time,
      reducedMotion: this.reducedMotion,
      robotPresentForPick,
      handoffPoint: this.map.handoffPoint,
      outboundDrop: this.map.outboundDrop,
      onPickComplete: () => {
        this.robot.carrying = false;
      },
      onDropComplete: () => {
        this.outboundParcels.push({
          x: this.map.outboundDrop.x,
          y: this.map.outboundDrop.y,
          angle: 0,
          speed: 0.15,
          dropSettle: 1.0,
        });
      },
    });
  }

  private updateConveyors(dt: number): void {
    if (this.inboundParcel && !this.inboundParcel.waiting) {
      this.inboundParcel.speed = moveLinear(
        this.inboundParcel.speed,
        WarehouseFloorComponent.BELT_SPEED,
        4.0,
        dt
      );

      const distToStop = this.inboundParcel.x - this.map.inboundStopX;
      if (distToStop < 0.45) {
        const cap = Math.max(0.35, Math.sqrt(2 * 3.8 * Math.max(0, distToStop)));
        this.inboundParcel.speed = Math.min(this.inboundParcel.speed, cap);
      }

      this.inboundParcel.x -= this.inboundParcel.speed * dt;

      if (this.inboundParcel.x <= this.map.inboundStopX) {
        this.inboundParcel.x = this.map.inboundStopX;
        this.inboundParcel.speed = 0;
        this.inboundParcel.waiting = true;
      }
    }

    for (let i = this.outboundParcels.length - 1; i >= 0; i--) {
      const box = this.outboundParcels[i];
      box.speed = moveLinear(box.speed, WarehouseFloorComponent.BELT_SPEED, 3.2, dt);
      box.y += box.speed * dt;
      box.angle = moveLinear(box.angle, 0.03 * Math.sin(i * 2.1 + 0.5), 0.12, dt);

      if (box.dropSettle > 0) {
        box.dropSettle = Math.max(0, box.dropSettle - dt * 5.0);
      }

      if (box.y > this.map.rows + 0.8) {
        this.outboundParcels.splice(i, 1);
      }
    }
  }

  private updateJobStateMachine(dt: number): void {
    if (this.manualActive) {
      if (this.jobState === 'MANUAL_DRIVE' && !this.robot.driving) {
        this.jobState = 'MANUAL_HOLD';
        this.manualCooldown = WarehouseFloorComponent.MANUAL_COOLDOWN;
        this.setReadout('Holding position');
      } else if (this.jobState === 'MANUAL_HOLD') {
        this.manualCooldown -= dt;
        this.setReadout('Holding position');

        if (this.manualCooldown <= 0) {
          this.manualActive = false;

          if (this.robot.carrying) {
            this.jobState = 'TO_HANDOFF';
            this.robot.sendTo(this.map.handoffCell, this.reducedMotion, 0);
            this.setReadout('Bringing it to the arm');
          } else {
            this.jobState = 'TO_PARK';
            this.robot.sendTo(this.map.parkCell, this.reducedMotion, -Math.PI / 2);
            this.setReadout('Parking');
          }
        }
      }

      return;
    }

    switch (this.jobState) {
      case 'WAIT_PARCEL':
        this.setReadout('Waiting for a parcel');
        if (this.inboundParcel && this.inboundParcel.waiting && !this.robot.carrying) {
          this.jobState = 'TO_CONVEYOR';
          this.robot.sendTo(this.map.pickCell, this.reducedMotion, -Math.PI / 2);
          this.setReadout('Driving to the conveyor');
        }
        break;

      case 'TO_CONVEYOR':
        this.setReadout('Driving to the conveyor');
        if (!this.robot.driving) {
          this.jobState = 'PICKING';
          this.jobTimer = 1.0;
          this.pickSlide = 0;
          this.setReadout('Picking a parcel');
        }
        break;

      case 'PICKING':
        this.setReadout('Picking a parcel');
        this.jobTimer -= dt;
        this.pickSlide = clamp((1.0 - this.jobTimer) / 0.72, 0, 1);

        if (this.jobTimer <= 0) {
          if (this.inboundParcel && this.inboundParcel.waiting) {
            this.inboundParcel = null;
            this.robot.carrying = true;
            this.pickSlide = 0;
            this.jobState = 'TO_HANDOFF';
            this.robot.sendTo(this.map.handoffCell, this.reducedMotion, 0);
            this.setReadout('Bringing it to the arm');
          } else {
            this.pickSlide = 0;
            this.jobState = 'WAIT_PARCEL';
          }
        }
        break;

      case 'TO_HANDOFF':
        this.setReadout('Bringing it to the arm');
        if (!this.robot.driving) {
          this.jobState = 'HANDING_OFF';
          this.setReadout('Handing off');
        }
        break;

      case 'HANDING_OFF': {
        this.setReadout('Handing off');
        const atHandoff =
          dist2(this.robot.x, this.robot.y, this.map.handoffPoint.x, this.map.handoffPoint.y) < 0.12 &&
          !this.robot.driving;

        if (atHandoff && this.robot.carrying && this.arm.phase === 'IDLE') {
          this.arm.phase = 'APPROACH_PICK';
        }

        if (!this.robot.carrying && this.arm.phase !== 'LIFT_PICK') {
          this.jobState = 'TO_PARK';
          this.robot.sendTo(this.map.parkCell, this.reducedMotion, -Math.PI / 2);
          this.setReadout('Parking');
          if (!this.inboundParcel) {
            this.spawnInboundParcel();
          }
        }
        break;
      }

      case 'TO_PARK':
        this.setReadout('Parking');
        if (!this.robot.driving) {
          this.jobState = 'PARKED';
          this.jobTimer = 2.5;
          this.setReadout('Parked');
        }
        break;

      case 'PARKED':
        this.setReadout('Parked');
        this.jobTimer -= dt;
        if (this.jobTimer <= 0) {
          if (!this.inboundParcel) {
            this.spawnInboundParcel();
          }
          this.jobState = 'WAIT_PARCEL';
        }
        break;

      default:
        break;
    }
  }

  private draw(): void {
    this.renderer?.render({
      view: this.view,
      time: this.time,
      beltOffset: this.beltOffset,
      ripple: this.ripple,
      inboundParcel: this.inboundParcel,
      outboundParcels: this.outboundParcels,
      pickSlide: this.pickSlide,
      isPicking: this.jobState === 'PICKING',
    });
  }

  private updateSize(): void {
    if (!this.frameEl || !this.canvasEl) {
      return;
    }

    const rect = this.frameEl.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvasEl.width = Math.round(width * dpr);
    this.canvasEl.height = Math.round(height * dpr);

    const scale = Math.min(width / this.map.cols, height / this.map.rows);
    this.view = {
      width,
      height,
      dpr,
      scale,
      offsetX: (width - this.map.cols * scale) * 0.5,
      offsetY: (height - this.map.rows * scale) * 0.5,
    };

    this.draw();
  }

  private clientToCell(clientX: number, clientY: number): Point2D {
    const rect = this.canvasEl!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - this.view.offsetX) / this.view.scale,
      y: (clientY - rect.top - this.view.offsetY) / this.view.scale,
    };
  }

  private setReadout(statusText: string): void {
    if (!this.statusEl || !this.metaEl) {
      return;
    }

    const goalText = `(${this.robot.goalCell.x}, ${this.robot.goalCell.y})`;
    const lenText = `${this.robot.routeMetres.toFixed(1)} m`;
    const key = `${statusText}|${goalText}|${lenText}`;

    if (key === this.lastReadoutKey) {
      return;
    }

    this.lastReadoutKey = key;
    this.statusEl.textContent = statusText;
    this.metaEl.textContent = `Goal ${goalText} · Route ${lenText}`;
  }

  private runSelfChecks(): void {
    const pickPath = this.map.planPath(this.map.parkCell, this.map.pickCell);
    const handoffPath = this.map.planPath(this.map.parkCell, this.map.handoffCell);

    console.assert(
      Boolean(pickPath && pickPath.length > 0),
      'WarehouseFloor: pick spot must be reachable from parking bay'
    );
    console.assert(
      Boolean(handoffPath && handoffPath.length > 0),
      'WarehouseFloor: handoff spot must be reachable from parking bay'
    );

    const dHand = dist2(
      this.arm.base.x,
      this.arm.base.y,
      this.map.handoffPoint.x,
      this.map.handoffPoint.y
    );
    const dOut = dist2(
      this.arm.base.x,
      this.arm.base.y,
      this.map.outboundDrop.x,
      this.map.outboundDrop.y
    );

    console.assert(
      dHand >= this.arm.minReach && dHand <= this.arm.maxReach,
      'WarehouseFloor: arm must reach handoff point'
    );
    console.assert(
      dOut >= this.arm.minReach && dOut <= this.arm.maxReach,
      'WarehouseFloor: arm must reach outbound belt'
    );

    const testPoints: Point2D[] = [
      this.map.handoffPoint,
      this.map.outboundDrop,
      { x: 15.2, y: 6.4 },
      { x: 17.8, y: 10.2 },
    ];

    testPoints.forEach((pt, index) => {
      const ik = this.arm.solveIK(pt.x, pt.y);
      const fk = this.arm.solveFK(ik.q1, ik.q2);
      const err = dist2(pt.x, pt.y, fk.tip.x, fk.tip.y);
      console.assert(err < 1e-3, `WarehouseFloor: IK->FK mismatch at point ${index} (err=${err})`);
    });
  }
}
