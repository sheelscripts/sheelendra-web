import { Component } from '../core/Component.js';
import { GridMap } from './GridMap.js';
import { KinematicArm } from './KinematicArm.js';
import { MobileRobot } from './MobileRobot.js';
import { WarehouseRenderer } from './WarehouseRenderer.js';
import { clamp, dist2, moveLinear } from './math.js';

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
  #robot = new MobileRobot(this.#map);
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

    this.#renderer = new WarehouseRenderer(ctx, this.#map, this.#robot, this.#arm);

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
    const pickPath = this.#map.planPath(this.#map.parkCell, this.#map.pickCell);
    const handoffPath = this.#map.planPath(this.#map.parkCell, this.#map.handoffCell);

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
