import RAPIER from '@dimforge/rapier3d-compat';
import type { RigidBodySnapshot, RigidShapeKind } from '../core/types';
import { MATERIAL_CATALOG, type MaterialId } from '../core/units';

interface TrackedRigidEntity {
  id: string;
  label: string;
  shape: RigidShapeKind;
  material: MaterialId;
  dimensions: [number, number, number];
  volume: number;
  temperatureK: number;
  body: RAPIER.RigidBody;
}

let rapierInitialized = false;
let rapierInitPromise: Promise<void> | null = null;

export async function ensureRapierInit(): Promise<void> {
  if (rapierInitialized) return;
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => {
      rapierInitialized = true;
    });
  }
  await rapierInitPromise;
}

function computeShapeVolume(shape: RigidShapeKind, dims: [number, number, number]): number {
  if (shape === 'sphere') {
    const r = dims[0];
    return (4 / 3) * Math.PI * r * r * r;
  }
  if (shape === 'box') {
    return 8 * dims[0] * dims[1] * dims[2];
  }
  // cylinder: dims = [radius, halfHeight, radius]
  return Math.PI * dims[0] * dims[0] * (2 * dims[1]);
}

function computeApproxRotationalKE(
  shape: RigidShapeKind,
  dims: [number, number, number],
  mass: number,
  angVel: { x: number; y: number; z: number },
): number {
  const wSq = angVel.x * angVel.x + angVel.y * angVel.y + angVel.z * angVel.z;
  if (wSq < 1e-12) return 0;
  if (shape === 'sphere') {
    const I = 0.4 * mass * dims[0] * dims[0];
    return 0.5 * I * wSq;
  }
  if (shape === 'box') {
    const wx = 2 * dims[0];
    const hy = 2 * dims[1];
    const dz = 2 * dims[2];
    const Ix = (mass / 12) * (hy * hy + dz * dz);
    const Iy = (mass / 12) * (wx * wx + dz * dz);
    const Iz = (mass / 12) * (wx * wx + hy * hy);
    return 0.5 * (Ix * angVel.x * angVel.x + Iy * angVel.y * angVel.y + Iz * angVel.z * angVel.z);
  }
  // cylinder around Y axis
  const r = dims[0];
  const h = 2 * dims[1];
  const Iy = 0.5 * mass * r * r;
  const Ixz = (mass / 12) * (3 * r * r + h * h);
  return 0.5 * (Ixz * angVel.x * angVel.x + Iy * angVel.y * angVel.y + Ixz * angVel.z * angVel.z);
}

/**
 * Adapter encapsulating Dimforge Rapier3D WASM world state.
 * Owns all rigid-body physical states exclusively.
 */
export class RapierRigidAdapter {
  private world: RAPIER.World | null = null;
  private entities = new Map<string, TrackedRigidEntity>();
  private staticColliders: RAPIER.Collider[] = [];
  private nextId = 1;
  private gravityY = 9.80665;
  private floorY = 0;

  public async init(gravityY: number): Promise<void> {
    await ensureRapierInit();
    this.dispose();
    this.gravityY = gravityY;
    this.world = new RAPIER.World({ x: 0, y: -gravityY, z: 0 });
    this.nextId = 1;
  }

  public setGravity(gravityY: number): void {
    this.gravityY = gravityY;
    if (this.world) {
      this.world.gravity = { x: 0, y: -gravityY, z: 0 };
    }
  }

  /**
   * Builds the physical laboratory floor slab and optional containment rails / inclined chute.
   */
  public buildLabArena(options: { halfExtent: number; withWalls: boolean; withRamp: boolean }): void {
    if (!this.world) return;
    this.clearStaticColliders();

    const { halfExtent, withWalls, withRamp } = options;
    // Calibrated optical bench floor (top surface exactly at y = 0)
    const floorDesc = RAPIER.ColliderDesc.cuboid(halfExtent, 0.25, halfExtent)
      .setTranslation(0, -0.25, 0)
      .setRestitution(0.75)
      .setFriction(0.45);
    this.staticColliders.push(this.world.createCollider(floorDesc));

    if (withWalls) {
      const wallHeight = 2.0;
      const t = 0.25;
      const configs: Array<[number, number, number, number, number, number]> = [
        [0, wallHeight * 0.5, -halfExtent - t, halfExtent, wallHeight * 0.5, t],
        [0, wallHeight * 0.5, halfExtent + t, halfExtent, wallHeight * 0.5, t],
        [-halfExtent - t, wallHeight * 0.5, 0, t, wallHeight * 0.5, halfExtent],
        [halfExtent + t, wallHeight * 0.5, 0, t, wallHeight * 0.5, halfExtent],
      ];
      for (const [x, y, z, hx, hy, hz] of configs) {
        const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(x, y, z)
          .setRestitution(0.8)
          .setFriction(0.3);
        this.staticColliders.push(this.world.createCollider(desc));
      }
    }

    if (withRamp) {
      // Inclined precision chute angled at ~18 degrees
      const angle = -0.31;
      const qz = Math.sin(angle / 2);
      const qw = Math.cos(angle / 2);
      const rampDesc = RAPIER.ColliderDesc.cuboid(3.4, 0.12, 1.35)
        .setTranslation(-3.4, 2.35, 0)
        .setRotation({ x: 0, y: 0, z: qz, w: qw })
        .setRestitution(0.4)
        .setFriction(0.18);
      this.staticColliders.push(this.world.createCollider(rampDesc));
    }
  }

  private clearStaticColliders(): void {
    if (!this.world) return;
    for (const c of this.staticColliders) {
      this.world.removeCollider(c, true);
    }
    this.staticColliders = [];
  }

  public spawnBody(params: {
    label?: string;
    shape: RigidShapeKind;
    material: MaterialId;
    dimensions: [number, number, number];
    position: [number, number, number];
    linearVelocity?: [number, number, number];
    angularVelocity?: [number, number, number];
    enableCcd?: boolean;
    temperatureK?: number;
  }): string | null {
    if (!this.world) return null;

    const mat = MATERIAL_CATALOG[params.material];
    const id = `rb-${this.nextId++}`;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(params.position[0], params.position[1], params.position[2])
      .setLinearDamping(0.01)
      .setAngularDamping(0.01)
      .setCcdEnabled(Boolean(params.enableCcd));

    if (params.linearVelocity) {
      bodyDesc.setLinvel(
        params.linearVelocity[0],
        params.linearVelocity[1],
        params.linearVelocity[2],
      );
    }
    if (params.angularVelocity) {
      bodyDesc.setAngvel({
        x: params.angularVelocity[0],
        y: params.angularVelocity[1],
        z: params.angularVelocity[2],
      });
    }

    const body = this.world.createRigidBody(bodyDesc);

    let colliderDesc: RAPIER.ColliderDesc;
    if (params.shape === 'sphere') {
      colliderDesc = RAPIER.ColliderDesc.ball(params.dimensions[0]);
    } else if (params.shape === 'box') {
      colliderDesc = RAPIER.ColliderDesc.cuboid(
        params.dimensions[0],
        params.dimensions[1],
        params.dimensions[2],
      );
    } else {
      colliderDesc = RAPIER.ColliderDesc.cylinder(params.dimensions[1], params.dimensions[0]);
    }

    // Use scaled density so Rapier handles multi-ton/sub-kg objects cleanly without extreme mass ratios
    colliderDesc
      .setDensity(mat.density)
      .setRestitution(mat.restitution)
      .setFriction(mat.friction);

    this.world.createCollider(colliderDesc, body);

    const volume = computeShapeVolume(params.shape, params.dimensions);
    this.entities.set(id, {
      id,
      label: params.label ?? `${mat.label} ${params.shape}`,
      shape: params.shape,
      material: params.material,
      dimensions: params.dimensions,
      volume,
      temperatureK: params.temperatureK ?? 293.15,
      body,
    });

    return id;
  }

  public applyImpulse(id: string, impulse: [number, number, number]): void {
    const ent = this.entities.get(id);
    if (!ent) return;
    ent.body.applyImpulse({ x: impulse[0], y: impulse[1], z: impulse[2] }, true);
  }

  public adjustTemperature(id: string, deltaK: number): void {
    const ent = this.entities.get(id);
    if (!ent) return;
    ent.temperatureK = Math.max(4, Math.min(2500, ent.temperatureK + deltaK));
  }

  public setBodyTemperature(id: string, tempK: number): void {
    const ent = this.entities.get(id);
    if (!ent) return;
    ent.temperatureK = Math.max(4, Math.min(2500, tempK));
  }

  public step(dt: number): void {
    if (!this.world) return;
    this.world.timestep = dt;
    this.world.step();
  }

  public getSnapshots(): RigidBodySnapshot[] {
    const list: RigidBodySnapshot[] = [];
    for (const ent of this.entities.values()) {
      const pos = ent.body.translation();
      const rot = ent.body.rotation();
      const lv = ent.body.linvel();
      const av = ent.body.angvel();
      const mass = ent.body.mass();
      const vSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z;
      const keTrans = 0.5 * mass * vSq;
      const keRot = computeApproxRotationalKE(ent.shape, ent.dimensions, mass, av);
      const pe = mass * this.gravityY * Math.max(0, pos.y - this.floorY);
      const momentumMag = mass * Math.sqrt(vSq);

      list.push({
        id: ent.id,
        label: ent.label,
        ownerEngine: 'rapier',
        shape: ent.shape,
        material: ent.material,
        dimensions: ent.dimensions,
        mass,
        volume: ent.volume,
        density: MATERIAL_CATALOG[ent.material].density,
        temperatureK: ent.temperatureK,
        position: [pos.x, pos.y, pos.z],
        quaternion: [rot.x, rot.y, rot.z, rot.w],
        linearVelocity: [lv.x, lv.y, lv.z],
        angularVelocity: [av.x, av.y, av.z],
        kineticEnergy: keTrans + keRot,
        potentialEnergy: pe,
        momentumMag,
      });
    }
    return list;
  }

  public clearBodies(): void {
    if (!this.world) return;
    for (const ent of this.entities.values()) {
      this.world.removeRigidBody(ent.body);
    }
    this.entities.clear();
  }

  public dispose(): void {
    if (this.world) {
      this.world.free();
      this.world = null;
    }
    this.entities.clear();
    this.staticColliders = [];
  }
}
