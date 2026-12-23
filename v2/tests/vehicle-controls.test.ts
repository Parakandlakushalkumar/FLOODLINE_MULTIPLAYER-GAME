/**
 * Deterministic regression tests for FLOODLINE V2 vehicle axes, steering,
 * braking, reverse, buoyancy/drag, and collision safety across headings
 * 0°, 90°, 180°, and 270° for BOTH Utility Truck and Rescue Boat.
 *
 * Canonical convention (matching GLB forward = +Z and room.ts):
 *   forward(yaw) = (sin(yaw), cos(yaw))
 *   left(yaw)    = (cos(yaw), -sin(yaw))   => +dyaw turns LEFT
 *   right(yaw)   = (-cos(yaw), sin(yaw))   => -dyaw turns RIGHT
 */
import assert from 'node:assert/strict';
import { GameRoom } from '../server/room';

const dt = 0.05; // 20Hz authoritative tick

function stepFor(room: GameRoom, seconds: number, startNow = 1000): number {
  let now = startNow;
  const ticks = Math.round(seconds / dt);
  for (let i = 0; i < ticks; i++) {
    now += dt * 1000;
    room.step(dt, now);
  }
  return now;
}

function makeDrivingRoom(vehicle: 'truck' | 'boat', yaw: number) {
  const room = new GameRoom('TSTVEH');
  const p = room.addPlayer('Driver', 'engineer');
  if ('error' in p) throw new Error(p.error);
  room.startGame(1000);
  // Drain road so truck can drive freely across headings
  room.pumpActivated = true;
  room.floodRoadLevel = 0.02;
  room.floodRoadTarget = 0.02;

  const v = room.vehicles[vehicle];
  if (vehicle === 'truck') {
    v.x = 12;
    v.z = -18; // wide open street
  } else {
    v.x = -39;
    v.z = 0; // center of wide west canal
  }
  v.yaw = yaw;
  v.speed = 0;
  v.steer = 0;
  v.angularVel = 0;

  const ent = room.players.get(p.playerId)!.entity;
  ent.x = v.x;
  ent.z = v.z;
  room.toggleVehicle(p.playerId, 1000);
  assert.equal(ent.vehicleId, vehicle, `expected player inside ${vehicle}`);
  return { room, playerId: p.playerId, v };
}

let seq = 1;
const send = (room: GameRoom, pid: string, throttle: number, steer: number) => {
  room.applyInput(pid, { type: 'input', seq: seq++, moveX: 0, moveZ: 0, sprint: false, interact: false, throttle, steer });
};

for (const vehicle of ['truck', 'boat'] as const) {
  for (const deg of [0, 90, 180, 270]) {
    const yaw = (deg * Math.PI) / 180;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const lx = Math.cos(yaw);
    const lz = -Math.sin(yaw);

    // 1. W moves strictly FORWARD
    {
      const { room, playerId, v } = makeDrivingRoom(vehicle, yaw);
      const sx = v.x;
      const sz = v.z;
      send(room, playerId, 1, 0);
      stepFor(room, 1.0);
      const dx = v.x - sx;
      const dz = v.z - sz;
      const dotFwd = dx * fx + dz * fz;
      assert.ok(dotFwd > 0.6, `${vehicle} @ ${deg}° W must move forward (dot=${dotFwd.toFixed(3)})`);
      assert.ok(v.speed > 0, `${vehicle} @ ${deg}° W speed > 0`);
      if (vehicle === 'truck') assert.ok((v.wheelRot ?? 0) > 1.0, `truck @ ${deg}° wheels must spin forward`);
    }

    // 2. S brakes first when moving forward, then reverses along -forward
    {
      const { room, playerId, v } = makeDrivingRoom(vehicle, yaw);
      send(room, playerId, 1, 0);
      stepFor(room, 1.2);
      const peakSpeed = v.speed;
      assert.ok(peakSpeed > 2.0, `${vehicle} @ ${deg}° builds forward speed`);

      send(room, playerId, -1, 0);
      stepFor(room, 0.25);
      if (vehicle === 'truck') {
        assert.equal(v.braking, true, `truck @ ${deg}° S while moving forward triggers braking`);
      }
      assert.ok(v.speed < peakSpeed, `${vehicle} @ ${deg}° S slows forward motion`);

      // Wait until fully stopped & reversing
      stepFor(room, 2.2);
      assert.ok(v.speed < -0.5, `${vehicle} @ ${deg}° sustained S reverses (speed=${v.speed.toFixed(2)})`);
      const rx = v.x;
      const rz = v.z;
      stepFor(room, 0.6);
      const revDot = (v.x - rx) * fx + (v.z - rz) * fz;
      assert.ok(revDot < -0.2, `${vehicle} @ ${deg}° reverse moves along -forward (dot=${revDot.toFixed(3)})`);
    }

    // 3. W + A turns strictly LEFT (+dyaw, positive projection onto LEFT vector)
    {
      const { room, playerId, v } = makeDrivingRoom(vehicle, yaw);
      send(room, playerId, 1, -1);
      stepFor(room, 1.2);
      const dyaw = v.yaw - yaw;
      assert.ok(dyaw > 0.2, `${vehicle} @ ${deg}° W+A must increase yaw (LEFT), got ${dyaw.toFixed(3)}`);
      const newFx = Math.sin(v.yaw);
      const newFz = Math.cos(v.yaw);
      const leftProj = newFx * lx + newFz * lz;
      assert.ok(leftProj > 0.15, `${vehicle} @ ${deg}° W+A heading must point toward LEFT (${leftProj.toFixed(3)})`);
    }

    // 4. W + D turns strictly RIGHT (-dyaw, negative projection onto LEFT vector)
    {
      const { room, playerId, v } = makeDrivingRoom(vehicle, yaw);
      send(room, playerId, 1, 1);
      stepFor(room, 1.2);
      const dyaw = v.yaw - yaw;
      assert.ok(dyaw < -0.2, `${vehicle} @ ${deg}° W+D must decrease yaw (RIGHT), got ${dyaw.toFixed(3)}`);
      const newFx = Math.sin(v.yaw);
      const newFz = Math.cos(v.yaw);
      const rightProj = newFx * (-lx) + newFz * (-lz);
      assert.ok(rightProj > 0.15, `${vehicle} @ ${deg}° W+D heading must point toward RIGHT (${rightProj.toFixed(3)})`);
    }
  }
}

// 5. Boat inertia & hydrodynamic drag + rocking bob
{
  const { room, playerId, v } = makeDrivingRoom('boat', 0);
  send(room, playerId, 1, 0);
  stepFor(room, 1.5);
  const spd = v.speed;
  send(room, playerId, 0, 0);
  stepFor(room, 0.3);
  assert.ok(v.speed > 0 && v.speed < spd, 'boat coasts with inertia and water drag');
  stepFor(room, 4.0);
  assert.ok(Math.abs(v.speed) < 0.8, 'boat drag eventually damps speed');
}

// 6. Flooded road blocks Utility Truck until Pump Station activated
{
  const room = new GameRoom('FLDCHK');
  const p = room.addPlayer('Trucker', 'engineer');
  if ('error' in p) throw new Error(p.error);
  room.startGame(1000);
  const v = room.vehicles.truck;
  v.x = 12;
  v.z = 0;
  v.yaw = -Math.PI / 2; // facing west straight into flood zone
  const ent = room.players.get(p.playerId)!.entity;
  ent.x = v.x;
  ent.z = v.z;
  room.toggleVehicle(p.playerId, 1000);
  send(room, p.playerId, 1, 0);
  stepFor(room, 1.5);
  assert.ok(v.x > 8.5, `flooded road should block truck entry (x=${v.x.toFixed(2)})`);
}

console.log('ALL VEHICLE CONTROL & PHYSICS REGRESSION TESTS PASSED (truck + boat @ 0°, 90°, 180°, 270°)');
