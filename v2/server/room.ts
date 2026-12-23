import crypto from 'node:crypto';
import {
  ANCHORS,
  BOAT_ACCEL,
  BOAT_MAX_SPEED,
  FLOOD_ROAD_ZONE,
  INTERACT_RADIUS,
  MAX_PLAYERS_SLICE,
  SPEED_CARRY,
  SPEED_JOG,
  SPEED_SPRINT,
  SPEED_WADE,
  TASK_SCORES,
  TRUCK_ACCEL,
  TRUCK_BRAKE_DECEL,
  TRUCK_MAX_SPEED,
  VEHICLE_ENTER_RADIUS,
  type RoleId,
} from '../shared/constants';
import {
  clamp,
  dist2D,
  getGroundElevation,
  insideRect,
  isDeepWaterForFoot,
  isInBoatWater,
  isInFloodedRoad,
  resolveBuildingCollision,
  shortestAngleDiff,
} from '../shared/simulation';
import type {
  CrateEntity,
  InputPacket,
  PlayerEntity,
  VehicleEntity,
  WorldSnapshot,
} from '../shared/types';

interface ServerPlayer {
  entity: PlayerEntity;
  tokenHash: string;
  latestInput: InputPacket;
  interactTimer: number;
  interactTarget: string | null;
}

export class GameRoom {
  readonly roomCode: string;
  phase: 'lobby' | 'playing' | 'finished' = 'lobby';
  missionIndex: 0 | 1 | 2 = 0;
  floodRoadLevel = 0.65;
  floodRoadTarget = 0.65;
  pumpActivated = false;
  breakerRepaired = false;
  deliveredCrates = 0;
  readonly targetCrates = 2;
  civilianState: 'waiting' | 'in_boat' | 'rescued' = 'waiting';
  civilianX: number = ANCHORS.civilianWaitPos.x;
  civilianZ: number = ANCHORS.civilianWaitPos.z;
  teamScore = 0;
  snapshotSeq = 0;
  recentEvent: string | null = null;
  private eventExpiry = 0;

  readonly players = new Map<string, ServerPlayer>();
  vehicles: { boat: VehicleEntity; truck: VehicleEntity };
  crates: CrateEntity[] = [];

  constructor(roomCode: string) {
    this.roomCode = roomCode;
    this.vehicles = this.createInitialVehicles();
    this.crates = this.createInitialCrates();
  }

  private createInitialVehicles(): { boat: VehicleEntity; truck: VehicleEntity } {
    return {
      boat: {
        id: 'boat',
        x: ANCHORS.boatSpawn.x,
        y: -0.25,
        z: ANCHORS.boatSpawn.z,
        yaw: ANCHORS.boatSpawn.yaw,
        speed: 0,
        steer: 0,
        angularVel: 0,
        pitch: 0,
        roll: 0,
        wheelRot: 0,
        braking: false,
        driverId: null,
        passengerIds: [],
        cargoCrateIds: [],
        hasCivilian: false,
      },
      truck: {
        id: 'truck',
        x: ANCHORS.truckSpawn.x,
        y: 0,
        z: ANCHORS.truckSpawn.z,
        yaw: ANCHORS.truckSpawn.yaw,
        speed: 0,
        steer: 0,
        angularVel: 0,
        pitch: 0,
        roll: 0,
        wheelRot: 0,
        braking: false,
        driverId: null,
        passengerIds: [],
        cargoCrateIds: [],
        hasCivilian: false,
      },
    };
  }

  private createInitialCrates(): CrateEntity[] {
    return ANCHORS.crateSpawns.map((c) => ({
      id: c.id,
      x: c.x,
      y: 0,
      z: c.z,
      state: 'ground',
      holderId: null,
    }));
  }

  private setEvent(msg: string, now: number): void {
    this.recentEvent = msg;
    this.eventExpiry = now + 4500;
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  }

  addPlayer(nickname: string, role: RoleId): { playerId: string; token: string } | { error: string } {
    if (this.players.size >= MAX_PLAYERS_SLICE) {
      return { error: `Room is full (${MAX_PLAYERS_SLICE}/${MAX_PLAYERS_SLICE} players in V2 vertical slice).` };
    }
    const clean = nickname.trim().replace(/[\p{C}<>]/gu, '').slice(0, 18) || 'Responder';
    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const token = crypto.randomBytes(24).toString('base64url');
    const spawn = ANCHORS.spawnPositions[this.players.size % ANCHORS.spawnPositions.length]!;

    const entity: PlayerEntity = {
      id: playerId,
      nickname: clean,
      role,
      x: spawn.x,
      y: getGroundElevation(spawn.x, spawn.z),
      z: spawn.z,
      vx: 0,
      vz: 0,
      yaw: spawn.yaw,
      speed: 0,
      locomotion: 'idle',
      vehicleId: null,
      seatIndex: -1,
      carryingCrateId: null,
      interactingTarget: null,
      interactProgress: 0,
      contribution: 0,
      connected: true,
      lastInputSeq: 0,
    };

    this.players.set(playerId, {
      entity,
      tokenHash: this.hashToken(token),
      latestInput: { type: 'input', seq: 0, moveX: 0, moveZ: 0, sprint: false, interact: false, throttle: 0, steer: 0 },
      interactTimer: 0,
      interactTarget: null,
    });
    return { playerId, token };
  }

  rejoinPlayer(token: string): string | null {
    const hash = this.hashToken(token);
    for (const [id, p] of this.players.entries()) {
      if (crypto.timingSafeEqual(Buffer.from(p.tokenHash, 'hex'), Buffer.from(hash, 'hex'))) {
        p.entity.connected = true;
        return id;
      }
    }
    return null;
  }

  markDisconnected(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.entity.connected = false;
    p.latestInput = { ...p.latestInput, moveX: 0, moveZ: 0, throttle: 0, steer: 0, interact: false };
    // Release vehicle driver slot cleanly so teammates aren't stuck
    if (p.entity.vehicleId) {
      this.exitVehicle(playerId, Date.now());
    }
  }

  setRole(playerId: string, role: RoleId): void {
    const p = this.players.get(playerId);
    if (p) p.entity.role = role;
  }

  startGame(now: number): void {
    if (this.phase !== 'lobby') return;
    this.phase = 'playing';
    this.missionIndex = 0;
    this.setEvent('Mission 1: Reach the Pump Station to drain Canal Road!', now);
  }

  restartGame(now: number): void {
    this.phase = 'playing';
    this.missionIndex = 0;
    this.floodRoadLevel = 0.65;
    this.floodRoadTarget = 0.65;
    this.pumpActivated = false;
    this.breakerRepaired = false;
    this.deliveredCrates = 0;
    this.civilianState = 'waiting';
    this.civilianX = ANCHORS.civilianWaitPos.x;
    this.civilianZ = ANCHORS.civilianWaitPos.z;
    this.teamScore = 0;
    this.vehicles = this.createInitialVehicles();
    this.crates = this.createInitialCrates();

    let idx = 0;
    for (const p of this.players.values()) {
      const sp = ANCHORS.spawnPositions[idx % ANCHORS.spawnPositions.length]!;
      idx++;
      p.entity.x = sp.x;
      p.entity.z = sp.z;
      p.entity.y = getGroundElevation(sp.x, sp.z);
      p.entity.yaw = sp.yaw;
      p.entity.vx = 0;
      p.entity.vz = 0;
      p.entity.speed = 0;
      p.entity.locomotion = 'idle';
      p.entity.vehicleId = null;
      p.entity.seatIndex = -1;
      p.entity.carryingCrateId = null;
      p.entity.interactingTarget = null;
      p.entity.interactProgress = 0;
      p.entity.contribution = 0;
      p.interactTimer = 0;
      p.interactTarget = null;
    }
    this.setEvent('New match started — head to the Pump Station!', now);
  }

  applyInput(playerId: string, input: InputPacket): void {
    const p = this.players.get(playerId);
    if (!p) return;
    if (input.seq < p.latestInput.seq) return; // Reject stale packet
    const mag = Math.hypot(input.moveX, input.moveZ);
    const normX = mag > 1 ? input.moveX / mag : input.moveX;
    const normZ = mag > 1 ? input.moveZ / mag : input.moveZ;
    p.latestInput = {
      type: 'input',
      seq: input.seq,
      moveX: clamp(normX, -1, 1),
      moveZ: clamp(normZ, -1, 1),
      sprint: Boolean(input.sprint),
      interact: Boolean(input.interact),
      throttle: clamp(input.throttle, -1, 1),
      steer: clamp(input.steer, -1, 1),
    };
    p.entity.lastInputSeq = input.seq;
  }

  toggleVehicle(playerId: string, now: number): void {
    const p = this.players.get(playerId);
    if (!p || this.phase !== 'playing') return;
    if (p.entity.vehicleId) {
      this.exitVehicle(playerId, now);
      return;
    }
    // Find nearest enterable vehicle
    const boatDist = dist2D(p.entity.x, p.entity.z, this.vehicles.boat.x, this.vehicles.boat.z);
    const truckDist = dist2D(p.entity.x, p.entity.z, this.vehicles.truck.x, this.vehicles.truck.z);
    const dockDist = dist2D(p.entity.x, p.entity.z, ANCHORS.boatLaunchDock.x, ANCHORS.boatLaunchDock.z);

    if ((boatDist <= VEHICLE_ENTER_RADIUS + 3.5 || dockDist <= 4.0) && boatDist <= 9.5) {
      this.enterVehicle(playerId, 'boat', now);
    } else if (truckDist <= VEHICLE_ENTER_RADIUS) {
      this.enterVehicle(playerId, 'truck', now);
    }
  }

  private enterVehicle(playerId: string, vId: 'boat' | 'truck', now: number): void {
    const p = this.players.get(playerId);
    if (!p || p.entity.vehicleId) return;
    const v = this.vehicles[vId];

    // If carrying a crate and entering the truck, automatically load it into the truck bed!
    if (p.entity.carryingCrateId && vId === 'truck') {
      const crate = this.crates.find((c) => c.id === p.entity.carryingCrateId);
      if (crate && v.cargoCrateIds.length < 2) {
        crate.state = 'truck';
        crate.holderId = null;
        v.cargoCrateIds.push(crate.id);
        p.entity.carryingCrateId = null;
        this.setEvent(`${p.entity.nickname} loaded a supply crate onto the Utility Truck.`, now);
      }
    } else if (p.entity.carryingCrateId) {
      this.dropCrate(playerId, now);
    }

    if (!v.driverId) {
      v.driverId = playerId;
      p.entity.vehicleId = vId;
      p.entity.seatIndex = 0;
      p.entity.locomotion = 'driving';
      this.setEvent(`${p.entity.nickname} boarded the ${vId === 'boat' ? 'Rescue Boat' : 'Utility Truck'} (Driver).`, now);
    } else if (v.passengerIds.length < 3) {
      v.passengerIds.push(playerId);
      p.entity.vehicleId = vId;
      p.entity.seatIndex = v.passengerIds.length;
      p.entity.locomotion = 'seated';
      this.setEvent(`${p.entity.nickname} boarded as passenger.`, now);
    }
  }

  private exitVehicle(playerId: string, now: number): void {
    const p = this.players.get(playerId);
    if (!p || !p.entity.vehicleId) return;
    const v = this.vehicles[p.entity.vehicleId];

    if (v.id === 'boat' && Math.abs(v.speed) > 3.5) {
      this.setEvent('Slow the boat down before disembarking.', now);
      return;
    }

    if (v.id === 'boat') {
      // Safe exit near launch dock, shelter dock, or pickup dock
      const docks = [ANCHORS.boatLaunchDock, ANCHORS.shelterBoatDock, ANCHORS.civilianPickupDock];
      const closest = docks.sort((a, b) => dist2D(v.x, v.z, a.x, a.z) - dist2D(v.x, v.z, b.x, b.z))[0]!;
      p.entity.x = closest.x + (closest === ANCHORS.boatLaunchDock ? 1.5 : 1.0);
      p.entity.z = closest.z;
    } else {
      // Try driver's LEFT door (+cos(yaw), -sin(yaw)), then RIGHT door, avoiding buildings & deep water
      const leftX = v.x + Math.cos(v.yaw) * 2.2;
      const leftZ = v.z - Math.sin(v.yaw) * 2.2;
      const rightX = v.x - Math.cos(v.yaw) * 2.2;
      const rightZ = v.z + Math.sin(v.yaw) * 2.2;
      const leftSafe = resolveBuildingCollision(leftX, leftZ);
      const rightSafe = resolveBuildingCollision(rightX, rightZ);
      const pick = !isDeepWaterForFoot(leftSafe.x, leftSafe.z) ? leftSafe : rightSafe;
      p.entity.x = pick.x;
      p.entity.z = pick.z;
    }
    p.entity.y = getGroundElevation(p.entity.x, p.entity.z);

    if (v.driverId === playerId) v.driverId = null;
    v.passengerIds = v.passengerIds.filter((id) => id !== playerId);
    p.entity.vehicleId = null;
    p.entity.seatIndex = -1;
    p.entity.locomotion = 'idle';
  }

  dropCrate(playerId: string, now: number): void {
    const p = this.players.get(playerId);
    if (!p || !p.entity.carryingCrateId) return;
    const crate = this.crates.find((c) => c.id === p.entity.carryingCrateId);
    if (!crate) {
      p.entity.carryingCrateId = null;
      return;
    }

    // If near the Utility Truck, load into truck bed
    if (dist2D(p.entity.x, p.entity.z, this.vehicles.truck.x, this.vehicles.truck.z) <= 4.2 && this.vehicles.truck.cargoCrateIds.length < 2) {
      crate.state = 'truck';
      crate.holderId = null;
      this.vehicles.truck.cargoCrateIds.push(crate.id);
      p.entity.carryingCrateId = null;
      this.setEvent(`${p.entity.nickname} loaded a crate into the truck bed.`, now);
      return;
    }

    // If near Community Shelter drop-off, deliver!
    if (dist2D(p.entity.x, p.entity.z, ANCHORS.shelterDropoff.x, ANCHORS.shelterDropoff.z) <= 5.0) {
      this.completeCrateDelivery(p, crate, now);
      return;
    }

    crate.state = 'ground';
    crate.holderId = null;
    crate.x = p.entity.x + Math.sin(p.entity.yaw) * 1.1;
    crate.z = p.entity.z + Math.cos(p.entity.yaw) * 1.1;
    crate.y = 0;
    p.entity.carryingCrateId = null;
  }

  private completeCrateDelivery(p: ServerPlayer, crate: CrateEntity, now: number): void {
    crate.state = 'delivered';
    crate.holderId = null;
    crate.x = ANCHORS.shelterDropoff.x + (this.deliveredCrates === 0 ? -0.9 : 0.9);
    crate.z = ANCHORS.shelterDropoff.z + 1.5;
    crate.y = 0;
    p.entity.carryingCrateId = null;
    this.deliveredCrates += 1;
    p.entity.contribution += TASK_SCORES.crate;
    this.teamScore += TASK_SCORES.crate;
    this.setEvent(`${p.entity.nickname} delivered supply crate ${this.deliveredCrates}/${this.targetCrates} to the Shelter!`, now);
    this.checkMissionAdvance(now);
  }

  private checkMissionAdvance(now: number): void {
    if (this.missionIndex === 0 && this.pumpActivated) {
      this.missionIndex = 1;
      this.setEvent('Mission 1 complete! Canal Road is draining. Next: Load & deliver 2 supply crates to the Shelter.', now);
    } else if (this.missionIndex === 1 && this.deliveredCrates >= this.targetCrates) {
      this.missionIndex = 2;
      this.setEvent('Supply Run complete! Next: Pilot the Rescue Boat down the West Canal to assist Meera.', now);
    } else if (this.missionIndex === 2 && this.civilianState === 'rescued') {
      this.phase = 'finished';
      this.setEvent('All 3 Neralu rescue missions complete! Well done, crew.', now);
    }
  }

  step(dt: number, now: number): void {
    if (this.recentEvent && now > this.eventExpiry) {
      this.recentEvent = null;
    }

    // Smooth authoritative water drawdown over ~2 seconds after pump starts
    if (this.floodRoadLevel > this.floodRoadTarget) {
      this.floodRoadLevel = Math.max(this.floodRoadTarget, this.floodRoadLevel - dt * 0.32);
    }

    // Update vehicles
    this.stepVehicle(this.vehicles.boat, dt, now);
    this.stepVehicle(this.vehicles.truck, dt, now);

    // Update players
    for (const p of this.players.values()) {
      const ent = p.entity;
      if (ent.vehicleId) {
        const v = this.vehicles[ent.vehicleId];
        ent.x = v.x;
        ent.z = v.z;
        ent.y = v.y + (v.id === 'boat' ? 0.3 : 1.0);
        ent.yaw = v.yaw;
        ent.speed = Math.abs(v.speed);
        ent.locomotion = v.driverId === ent.id ? 'driving' : 'seated';

        // Allow boat driver/passenger near civilian dock to board civilian with E
        if (v.id === 'boat' && p.latestInput.interact && this.civilianState === 'waiting') {
          if (dist2D(v.x, v.z, ANCHORS.civilianPickupDock.x, ANCHORS.civilianPickupDock.z) <= 7.5) {
            this.civilianState = 'in_boat';
            v.hasCivilian = true;
            this.setEvent(`${ent.nickname} assisted Meera safely aboard the Rescue Boat! Pilot to the Shelter Dock.`, now);
            p.latestInput.interact = false;
          }
        }
        // Complete handoff when boat arrives at Shelter Dock
        if (v.id === 'boat' && this.civilianState === 'in_boat') {
          if (dist2D(v.x, v.z, ANCHORS.shelterBoatDock.x, ANCHORS.shelterBoatDock.z) <= 7.0) {
            this.civilianState = 'rescued';
            v.hasCivilian = false;
            this.civilianX = ANCHORS.shelterDropoff.x;
            this.civilianZ = ANCHORS.shelterDropoff.z - 1.5;
            ent.contribution += TASK_SCORES.civilian;
            this.teamScore += TASK_SCORES.civilian;
            this.setEvent(`${ent.nickname} completed safe civilian handoff at the Community Shelter!`, now);
            this.checkMissionAdvance(now);
          }
        }
        continue;
      }

      // On-foot locomotion
      const inp = p.latestInput;
      const inFlood = isInFloodedRoad(ent.x, ent.z) && this.floodRoadLevel > 0.22;
      const maxSpeed = ent.carryingCrateId
        ? SPEED_CARRY
        : inFlood
          ? SPEED_WADE
          : inp.sprint
            ? SPEED_SPRINT
            : SPEED_JOG;

      const targetVx = inp.moveX * maxSpeed;
      const targetVz = inp.moveZ * maxSpeed;
      const accelRate = Math.hypot(targetVx, targetVz) > 0.05 ? 10.5 : 8.5;
      ent.vx += (targetVx - ent.vx) * Math.min(1, dt * accelRate);
      ent.vz += (targetVz - ent.vz) * Math.min(1, dt * accelRate);
      ent.speed = Math.hypot(ent.vx, ent.vz);

      if (ent.speed > 0.12) {
        const targetYaw = Math.atan2(ent.vx, ent.vz);
        ent.yaw += shortestAngleDiff(ent.yaw, targetYaw) * Math.min(1, dt * 11);
      }

      let nextX = ent.x + ent.vx * dt;
      let nextZ = ent.z + ent.vz * dt;
      const collided = resolveBuildingCollision(nextX, nextZ);
      nextX = collided.x;
      nextZ = collided.z;

      // Prevent walking into deep canal water
      if (!isDeepWaterForFoot(nextX, nextZ)) {
        ent.x = nextX;
        ent.z = nextZ;
      } else {
        ent.vx *= 0.2;
        ent.vz *= 0.2;
      }
      ent.y = getGroundElevation(ent.x, ent.z);

      // Keep carried crate anchored near player
      if (ent.carryingCrateId) {
        const c = this.crates.find((cr) => cr.id === ent.carryingCrateId);
        if (c) {
          c.x = ent.x + Math.sin(ent.yaw) * 0.55;
          c.z = ent.z + Math.cos(ent.yaw) * 0.55;
          c.y = ent.y + 1.05;
        }
      }

      // Contextual hold-to-interact
      const interacted = this.stepFootInteraction(p, dt, now);

      if (interacted) {
        ent.locomotion = 'interact';
      } else if (ent.carryingCrateId) {
        ent.locomotion = ent.speed > 0.25 ? 'carry_walk' : 'carry_idle';
      } else if (inFlood && ent.speed > 0.2) {
        ent.locomotion = 'wade';
      } else if (ent.speed > 5.0) {
        ent.locomotion = 'sprint';
      } else if (ent.speed > 2.6) {
        ent.locomotion = 'jog';
      } else if (ent.speed > 0.2) {
        ent.locomotion = 'walk';
      } else {
        ent.locomotion = 'idle';
      }
    }

    // Keep truck cargo crates synchronized to truck bed
    this.vehicles.truck.cargoCrateIds.forEach((cid, idx) => {
      const c = this.crates.find((cr) => cr.id === cid);
      if (!c) return;
      const offset = idx === 0 ? -0.9 : -1.9;
      c.x = this.vehicles.truck.x + Math.sin(this.vehicles.truck.yaw) * offset;
      c.z = this.vehicles.truck.z + Math.cos(this.vehicles.truck.yaw) * offset;
      c.y = 1.05;
    });

    // Keep civilian anchored inside boat while in transit
    if (this.civilianState === 'in_boat') {
      this.civilianX = this.vehicles.boat.x;
      this.civilianZ = this.vehicles.boat.z;
    }
  }

  private stepVehicle(v: VehicleEntity, dt: number, now: number): void {
    const driver = v.driverId ? this.players.get(v.driverId) : undefined;
    const throttle = driver ? driver.latestInput.throttle : 0;
    const steerInput = driver ? driver.latestInput.steer : 0;
    const prevSpeed = v.speed;

    // Smooth steering wheel response (faster return-to-center)
    const steerRate = Math.abs(steerInput) > 0.05 ? 7.5 : 9.5;
    v.steer += (steerInput - v.steer) * Math.min(1, dt * steerRate);

    if (v.id === 'boat') {
      const maxSpd = BOAT_MAX_SPEED;
      const thrust = throttle * (throttle >= 0 ? BOAT_ACCEL : BOAT_ACCEL * 0.65);
      // Hydrodynamic quadratic water drag + gentle linear viscosity
      const drag = v.speed * Math.abs(v.speed) * 0.055 + v.speed * 0.42;
      v.speed = clamp(v.speed + (thrust - drag) * dt, -maxSpd * 0.45, maxSpd);
      if (Math.abs(throttle) < 0.05 && Math.abs(v.speed) < 0.08) v.speed = 0;

      // Steering yaw momentum: canonical +Z forward => +dyaw turns LEFT, -dyaw turns RIGHT
      // Note: steerInput = -1 (A / Left), +1 (D / Right)
      const moveFactor = Math.max(0.28, Math.min(1, Math.abs(v.speed) / 2.2));
      const reverseFlip = v.speed < -0.25 ? -1 : 1;
      const targetAngVel = -v.steer * reverseFlip * 1.45 * moveFactor;
      const angVel = (v.angularVel ?? 0) + (targetAngVel - (v.angularVel ?? 0)) * Math.min(1, dt * 4.2);
      v.angularVel = angVel;
      v.yaw += angVel * dt;

      // Slight hydrodynamic drift/slip angle when turning fast
      const slipYaw = v.yaw - angVel * 0.08;
      const nextX = v.x + Math.sin(slipYaw) * v.speed * dt;
      const nextZ = v.z + Math.cos(slipYaw) * v.speed * dt;

      if (isInBoatWater(nextX, nextZ)) {
        v.x = nextX;
        v.z = nextZ;
      } else {
        // Slide gently along canal bank instead of dead-stopping
        if (isInBoatWater(nextX, v.z)) {
          v.x = nextX;
          v.speed *= 0.85;
        } else if (isInBoatWater(v.x, nextZ)) {
          v.z = nextZ;
          v.speed *= 0.85;
        } else {
          v.speed *= -0.18;
        }
      }

      // Buoyancy waves + dynamic acceleration bow-lift & turning bank roll
      const tSec = now * 0.001;
      const waveBob = Math.sin(tSec * 2.2 + v.x * 0.14) * 0.045 + Math.cos(tSec * 1.7 + v.z * 0.12) * 0.03;
      const accel = (v.speed - prevSpeed) / Math.max(0.001, dt);
      v.y = -0.26 + waveBob;
      v.pitch = clamp(-v.speed * 0.015 - accel * 0.012 + Math.sin(tSec * 1.8) * 0.025, -0.16, 0.16);
      v.roll = clamp(angVel * Math.min(1, Math.abs(v.speed) / 4.5) * 0.14 + Math.cos(tSec * 1.45) * 0.03, -0.22, 0.22);
      v.wheelRot = (v.wheelRot ?? 0) + (Math.abs(v.speed) + Math.abs(throttle) * 2.5) * dt * 10;
      v.braking = false;
    } else {
      // Utility Truck: torque curve + explicit braking vs reverse + rolling drag
      const maxSpd = TRUCK_MAX_SPEED;
      const braking = (throttle < -0.05 && v.speed > 0.35) || (throttle > 0.05 && v.speed < -0.35);
      v.braking = braking;

      if (braking) {
        const decel = TRUCK_BRAKE_DECEL * Math.abs(throttle);
        if (v.speed > 0) v.speed = Math.max(0, v.speed - decel * dt);
        else v.speed = Math.min(0, v.speed + decel * dt);
      } else if (Math.abs(throttle) > 0.05) {
        const ratio = Math.abs(v.speed) / maxSpd;
        const torqueMult = 1.0 - ratio * 0.55; // stronger low-gear pull, smooth top-end taper
        const dirAccel = throttle > 0 ? TRUCK_ACCEL : TRUCK_ACCEL * 0.65;
        v.speed += throttle * dirAccel * torqueMult * dt;
      } else {
        // Natural rolling resistance + air drag
        const drag = Math.sign(v.speed) * (2.6 + Math.abs(v.speed) * 0.25) * dt;
        if (Math.abs(drag) >= Math.abs(v.speed)) v.speed = 0;
        else v.speed -= drag;
      }
      v.speed = clamp(v.speed, -maxSpd * 0.42, maxSpd);

      // Speed-sensitive Ackermann steering (+Z forward => A/-1 -> +dyaw LEFT, D/+1 -> -dyaw RIGHT)
      if (Math.abs(v.speed) > 0.12) {
        const dir = v.speed >= 0 ? 1 : -1;
        const speedNorm = Math.min(1, Math.abs(v.speed) / 3.2);
        const highSpeedDamp = 1.0 - Math.max(0, (Math.abs(v.speed) - 8) / 14);
        const angVel = -v.steer * dir * 1.95 * speedNorm * highSpeedDamp;
        v.angularVel = angVel;
        v.yaw += angVel * dt;
      } else {
        v.angularVel = 0;
      }

      const nextX = v.x + Math.sin(v.yaw) * v.speed * dt;
      const nextZ = v.z + Math.cos(v.yaw) * v.speed * dt;
      const col = resolveBuildingCollision(nextX, nextZ, 1.45);
      const blockedByWater = isDeepWaterForFoot(col.x, col.z);
      const blockedByFlood = insideRect(col.x, col.z, FLOOD_ROAD_ZONE) && this.floodRoadLevel > 0.28;
      if (blockedByWater || blockedByFlood) {
        v.speed *= -0.15;
        if (blockedByFlood && driver) {
          this.setEvent('Canal Road flooded — drain it at the Pump Station first!', now);
        }
      } else {
        if (col.x !== nextX || col.z !== nextZ) v.speed *= 0.65; // scrub speed on wall scrape
        v.x = col.x;
        v.z = col.z;
      }

      // Accumulate wheel spin angle (wheel radius ~0.46m => rad = dist / 0.46)
      v.wheelRot = (v.wheelRot ?? 0) + (v.speed * dt) / 0.46;
      const accel = (v.speed - prevSpeed) / Math.max(0.001, dt);
      const targetPitch = clamp(-accel * 0.011, -0.09, 0.09); // squat on accel, nose-dive on brake
      const targetRoll = clamp((v.angularVel ?? 0) * Math.min(1, Math.abs(v.speed) / 6) * 0.075, -0.09, 0.09);
      v.pitch = (v.pitch ?? 0) + (targetPitch - (v.pitch ?? 0)) * Math.min(1, dt * 8);
      v.roll = (v.roll ?? 0) + (targetRoll - (v.roll ?? 0)) * Math.min(1, dt * 8);
      v.y = getGroundElevation(v.x, v.z);
    }
  }

  private stepFootInteraction(p: ServerPlayer, dt: number, now: number): boolean {
    const ent = p.entity;
    if (this.phase !== 'playing' || !p.latestInput.interact) {
      p.interactTimer = 0;
      p.interactTarget = null;
      ent.interactingTarget = null;
      ent.interactProgress = 0;
      return false;
    }

    // 1. Pump Station
    if (!this.pumpActivated && dist2D(ent.x, ent.z, ANCHORS.pumpStation.x, ANCHORS.pumpStation.z) <= INTERACT_RADIUS) {
      const speedMult = ent.role === 'engineer' ? 1.2 : 1.0;
      const needed = 1.8 / speedMult;
      p.interactTarget = 'pump';
      p.interactTimer += dt;
      ent.interactingTarget = 'pump';
      ent.interactProgress = clamp(p.interactTimer / needed, 0, 1);
      if (p.interactTimer >= needed) {
        this.pumpActivated = true;
        this.floodRoadTarget = 0.02;
        ent.contribution += TASK_SCORES.pump;
        this.teamScore += TASK_SCORES.pump;
        p.interactTimer = 0;
        p.interactTarget = null;
        ent.interactingTarget = null;
        ent.interactProgress = 0;
        this.setEvent(`${ent.nickname} activated the Pump Station! Canal Road is draining.`, now);
        this.checkMissionAdvance(now);
      }
      return true;
    }

    // 2. Breaker Cabinet
    if (!this.breakerRepaired && dist2D(ent.x, ent.z, ANCHORS.breakerCabinet.x, ANCHORS.breakerCabinet.z) <= INTERACT_RADIUS) {
      const speedMult = ent.role === 'engineer' ? 1.2 : 1.0;
      const needed = 1.8 / speedMult;
      p.interactTarget = 'breaker';
      p.interactTimer += dt;
      ent.interactingTarget = 'breaker';
      ent.interactProgress = clamp(p.interactTimer / needed, 0, 1);
      if (p.interactTimer >= needed) {
        this.breakerRepaired = true;
        ent.contribution += TASK_SCORES.breaker;
        this.teamScore += TASK_SCORES.breaker;
        p.interactTimer = 0;
        ent.interactingTarget = null;
        ent.interactProgress = 0;
        this.setEvent(`${ent.nickname} restored the Breaker Cabinet! Shelter lights are back online.`, now);
      }
      return true;
    }

    // 3. Deliver carried crate to Shelter
    if (ent.carryingCrateId && dist2D(ent.x, ent.z, ANCHORS.shelterDropoff.x, ANCHORS.shelterDropoff.z) <= 4.5) {
      const crate = this.crates.find((c) => c.id === ent.carryingCrateId);
      if (crate) {
        this.completeCrateDelivery(p, crate, now);
        p.latestInput.interact = false;
      }
      return false;
    }

    // 4. Unload crate from truck when near truck
    if (!ent.carryingCrateId && this.vehicles.truck.cargoCrateIds.length > 0 && dist2D(ent.x, ent.z, this.vehicles.truck.x, this.vehicles.truck.z) <= 4.2) {
      const cid = this.vehicles.truck.cargoCrateIds.pop()!;
      const crate = this.crates.find((c) => c.id === cid);
      if (crate) {
        if (dist2D(this.vehicles.truck.x, this.vehicles.truck.z, ANCHORS.shelterDropoff.x, ANCHORS.shelterDropoff.z) <= 7.5) {
          this.completeCrateDelivery(p, crate, now);
        } else {
          crate.state = 'carried';
          crate.holderId = ent.id;
          ent.carryingCrateId = crate.id;
          this.setEvent(`${ent.nickname} unloaded a supply crate.`, now);
        }
        p.latestInput.interact = false;
      }
      return false;
    }

    // 5. Pick up ground crate
    if (!ent.carryingCrateId) {
      const crate = this.crates.find(
        (c) => c.state === 'ground' && dist2D(ent.x, ent.z, c.x, c.z) <= INTERACT_RADIUS,
      );
      if (crate) {
        crate.state = 'carried';
        crate.holderId = ent.id;
        ent.carryingCrateId = crate.id;
        this.setEvent(`${ent.nickname} picked up a supply crate. Bring it to the truck or Community Shelter.`, now);
        p.latestInput.interact = false;
        return false;
      }
    }

    // 6. Civilian assist from pickup dock when near boat
    if (this.civilianState === 'waiting' && dist2D(ent.x, ent.z, ANCHORS.civilianWaitPos.x, ANCHORS.civilianWaitPos.z) <= 4.5) {
      const speedMult = ent.role === 'liaison' ? 1.2 : 1.0;
      const needed = 1.4 / speedMult;
      p.interactTimer += dt;
      ent.interactingTarget = 'civilian';
      ent.interactProgress = clamp(p.interactTimer / needed, 0, 1);
      if (p.interactTimer >= needed) {
        this.civilianState = 'in_boat';
        this.vehicles.boat.hasCivilian = true;
        p.interactTimer = 0;
        ent.interactingTarget = null;
        ent.interactProgress = 0;
        this.setEvent(`${ent.nickname} assisted Meera into the Rescue Boat!`, now);
      }
      return true;
    }

    p.interactTimer = 0;
    ent.interactingTarget = null;
    ent.interactProgress = 0;
    return false;
  }

  getSnapshot(now: number): WorldSnapshot {
    this.snapshotSeq += 1;
    return {
      seq: this.snapshotSeq,
      serverNow: now,
      roomCode: this.roomCode,
      phase: this.phase,
      missionIndex: this.missionIndex,
      floodRoadLevel: Number(this.floodRoadLevel.toFixed(3)),
      floodRoadTarget: this.floodRoadTarget,
      pumpActivated: this.pumpActivated,
      breakerRepaired: this.breakerRepaired,
      deliveredCrates: this.deliveredCrates,
      targetCrates: this.targetCrates,
      civilianState: this.civilianState,
      civilianX: Number(this.civilianX.toFixed(2)),
      civilianZ: Number(this.civilianZ.toFixed(2)),
      teamScore: this.teamScore,
      players: Array.from(this.players.values()).map((p) => ({
        ...p.entity,
        x: Number(p.entity.x.toFixed(3)),
        y: Number(p.entity.y.toFixed(3)),
        z: Number(p.entity.z.toFixed(3)),
        yaw: Number(p.entity.yaw.toFixed(3)),
        speed: Number(p.entity.speed.toFixed(2)),
      })),
      vehicles: {
        boat: { ...this.vehicles.boat, passengerIds: [...this.vehicles.boat.passengerIds], cargoCrateIds: [...this.vehicles.boat.cargoCrateIds] },
        truck: { ...this.vehicles.truck, passengerIds: [...this.vehicles.truck.passengerIds], cargoCrateIds: [...this.vehicles.truck.cargoCrateIds] },
      },
      crates: this.crates.map((c) => ({ ...c })),
      recentEvent: this.recentEvent,
    };
  }
}
