import { clamp, dist2, moveLinear, wrapAngle, type Point2D } from './math.js';

export type ArmPhase =
  | 'IDLE'
  | 'APPROACH_PICK'
  | 'LOWER_PICK'
  | 'CLOSE_PICK'
  | 'LIFT_PICK'
  | 'LIFT_ABORT'
  | 'APPROACH_DROP'
  | 'LOWER_DROP'
  | 'OPEN_DROP'
  | 'LIFT_DROP';

export interface JointState {
  pos: number;
  vel: number;
}

export interface ArmPose {
  readonly elbow: Point2D;
  readonly tip: Point2D;
  readonly wristAngle: number;
  readonly elbowAngle: number;
}

export interface GripperGeometry {
  readonly engagingParcel: boolean;
  readonly heldSize: number;
  readonly backX: number;
  readonly frontX: number;
  readonly padThick: number;
  readonly jawInner: number;
  readonly fingerY: number;
  readonly drawL2: number;
  readonly padLen: number;
  readonly padCenter: number;
}

/**
 * Encapsulates a two-link planar robotic arm with law-of-cosines IK,
 * trapezoidal velocity profiling, and pick-and-place state logic.
 */
export class KinematicArm {
  public readonly base: Point2D = { x: 16, y: 8.5 };
  public readonly l1 = 2.1;
  public readonly l2 = 1.9;
  public readonly maxReach = this.l1 + this.l2;
  public readonly minReach = Math.abs(this.l1 - this.l2);

  public static readonly PARCEL_SIZE = 0.46;

  private static readonly SHOULDER_VMAX = 1.8;
  private static readonly SHOULDER_AMAX = 4.0;
  private static readonly ELBOW_VMAX = 2.8;
  private static readonly ELBOW_AMAX = 8.0;
  private static readonly HOLD_ACCEL_SCALE = 0.6;
  private static readonly GRIP_Z_SPEED = 2.4;
  private static readonly GRIP_C_SPEED = 3.0;

  public readonly j1: JointState;
  public readonly j2: JointState;

  public target: Point2D = { x: 13.8, y: 8.5 };
  public z = 1;
  public grip = 0;
  public holding = false;
  public phase: ArmPhase = 'IDLE';
  public pointer: Point2D | null = null;
  public contactPulse = 0;

  public constructor() {
    const initial = this.solveIK(this.target.x, this.target.y);
    this.j1 = { pos: initial.q1, vel: 0 };
    this.j2 = { pos: initial.q2, vel: 0 };
  }

  /** Solves two-link IK using the law of cosines on a fixed elbow branch (q2 >= 0). */
  public solveIK(tx: number, ty: number): { q1: number; q2: number } {
    const dx = tx - this.base.x;
    const dy = ty - this.base.y;
    const distance = Math.hypot(dx, dy);
    const radius = clamp(distance, this.minReach + 1e-4, this.maxReach - 1e-4);

    const cosQ2 = clamp(
      (radius * radius - this.l1 * this.l1 - this.l2 * this.l2) / (2 * this.l1 * this.l2),
      -1,
      1
    );
    const q2 = Math.acos(cosQ2);
    const k1 = this.l1 + this.l2 * Math.cos(q2);
    const k2 = this.l2 * Math.sin(q2);
    const q1 = Math.atan2(dy, dx) - Math.atan2(k2, k1);

    return { q1: wrapAngle(q1), q2 };
  }

  public solveFK(q1 = this.j1.pos, q2 = this.j2.pos): ArmPose {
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
  public computeGripperGeometry(): GripperGeometry {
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

  public abortActivePick(): void {
    if (
      this.phase === 'APPROACH_PICK' ||
      this.phase === 'LOWER_PICK' ||
      this.phase === 'CLOSE_PICK'
    ) {
      this.phase = 'LIFT_ABORT';
    }
  }

  public update(params: {
    dt: number;
    time: number;
    reducedMotion: boolean;
    robotPresentForPick: boolean;
    handoffPoint: Point2D;
    outboundDrop: Point2D;
    onPickComplete: () => void;
    onDropComplete: () => void;
  }): void {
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

    let targetAngles: { q1: number; q2: number };

    switch (this.phase) {
      case 'APPROACH_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.GRIP_C_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.isSettled(targetAngles) && this.z >= 0.99 && this.grip <= 0.01) {
          this.phase = 'LOWER_PICK';
        }
        break;

      case 'LOWER_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.z = moveLinear(this.z, 0, KinematicArm.GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z <= 0.01) {
          this.phase = 'CLOSE_PICK';
        }
        break;

      case 'CLOSE_PICK':
        this.target = { x: handoffPoint.x, y: handoffPoint.y };
        this.grip = moveLinear(this.grip, 1, KinematicArm.GRIP_C_SPEED, dt);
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
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'APPROACH_DROP';
        }
        break;

      case 'LIFT_ABORT':
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.GRIP_C_SPEED, dt);
        this.holding = false;
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'IDLE';
        }
        break;

      case 'APPROACH_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.isSettled(targetAngles)) {
          this.phase = 'LOWER_DROP';
        }
        break;

      case 'LOWER_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.z = moveLinear(this.z, 0, KinematicArm.GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z <= 0.01) {
          this.phase = 'OPEN_DROP';
        }
        break;

      case 'OPEN_DROP':
        this.target = { x: outboundDrop.x, y: outboundDrop.y };
        this.grip = moveLinear(this.grip, 0, KinematicArm.GRIP_C_SPEED, dt);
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
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        targetAngles = this.solveIK(this.target.x, this.target.y);
        if (this.z >= 0.99) {
          this.phase = 'IDLE';
        }
        break;

      default:
        this.z = moveLinear(this.z, 1, KinematicArm.GRIP_Z_SPEED, dt);
        this.grip = moveLinear(this.grip, 0, KinematicArm.GRIP_C_SPEED, dt);
        this.updateIdleTarget(time, reducedMotion);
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

    const accelScale = this.holding ? KinematicArm.HOLD_ACCEL_SCALE : 1.0;
    this.stepTrapezoid(
      this.j1,
      targetAngles.q1,
      KinematicArm.SHOULDER_VMAX,
      KinematicArm.SHOULDER_AMAX * accelScale,
      dt
    );
    this.stepTrapezoid(
      this.j2,
      targetAngles.q2,
      KinematicArm.ELBOW_VMAX,
      KinematicArm.ELBOW_AMAX * accelScale,
      dt
    );
  }

  public isReachable(point: Point2D): boolean {
    const distance = dist2(this.base.x, this.base.y, point.x, point.y);
    return distance >= this.minReach && distance <= this.maxReach;
  }

  private updateIdleTarget(time: number, reducedMotion: boolean): void {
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

  private isSettled(targetAngles: { q1: number; q2: number }): boolean {
    const err1 = Math.abs(wrapAngle(targetAngles.q1 - this.j1.pos));
    const err2 = Math.abs(wrapAngle(targetAngles.q2 - this.j2.pos));

    return (
      err1 < 0.02 &&
      err2 < 0.02 &&
      Math.abs(this.j1.vel) < 0.08 &&
      Math.abs(this.j2.vel) < 0.08
    );
  }

  private stepTrapezoid(
    joint: JointState,
    target: number,
    vmax: number,
    amax: number,
    dt: number
  ): void {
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
