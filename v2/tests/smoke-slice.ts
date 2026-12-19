import assert from 'node:assert/strict';
import { ANCHORS } from '../shared/constants';
import { GameRoom } from '../server/room';

function runSteps(room: GameRoom, seconds: number, startNow = 1000): number {
  let now = startNow;
  const steps = Math.ceil(seconds * 20);
  for (let i = 0; i < steps; i++) {
    room.step(0.05, now);
    now += 50;
  }
  return now;
}

const room = new GameRoom('TESTV2');
const pA = room.addPlayer('Asha', 'engineer');
const pB = room.addPlayer('Devon', 'liaison');
assert(!('error' in pA) && !('error' in pB));

let now = 1000;
room.startGame(now);
assert.equal(room.phase, 'playing');
assert.equal(room.missionIndex, 0);

// 1. Move Engineer straight to Pump Station & hold E
const entA = room.players.get(pA.playerId)!.entity;
const entB = room.players.get(pB.playerId)!.entity;
entA.x = ANCHORS.pumpStation.x - 0.5;
entA.z = ANCHORS.pumpStation.z;

// Verify truck is blocked while road is flooded
room.vehicles.truck.x = 12;
room.vehicles.truck.z = 0;
room.vehicles.truck.yaw = -Math.PI / 2;
entB.x = 12;
entB.z = 0;
room.toggleVehicle(pB.playerId, now);
room.applyInput(pB.playerId, { type: 'input', seq: 1, moveX: 0, moveZ: 0, sprint: false, interact: false, throttle: 1, steer: 0 });
now = runSteps(room, 1.5, now);
assert(room.vehicles.truck.x > 8, 'Truck should be blocked from flooded road before pumping');
room.toggleVehicle(pB.playerId, now); // exit truck

// Activate Pump Station
room.applyInput(pA.playerId, { type: 'input', seq: 1, moveX: 0, moveZ: 0, sprint: false, interact: true, throttle: 0, steer: 0 });
now = runSteps(room, 2.5, now);
assert.equal(room.pumpActivated, true, 'Pump should activate after holding E');
assert.equal(room.missionIndex, 1, 'Mission should advance to Supply Run');
// Wait remaining smooth drain time (total 2.0s drawdown at 0.32m/s)
now = runSteps(room, 1.5, now);
assert(room.floodRoadLevel <= 0.05, `Water should drain smoothly to dry (got ${room.floodRoadLevel})`);

// 2. Pick up both supply crates, load into truck, deliver at Shelter
for (let i = 0; i < 2; i++) {
  const crate = room.crates[i]!;
  entA.x = crate.x;
  entA.z = crate.z;
  room.applyInput(pA.playerId, { type: 'input', seq: 10 + i * 3, moveX: 0, moveZ: 0, sprint: false, interact: true, throttle: 0, steer: 0 });
  now = runSteps(room, 0.2, now);
  assert.equal(entA.carryingCrateId, crate.id, `Should pick up ${crate.id}`);

  entA.x = ANCHORS.shelterDropoff.x;
  entA.z = ANCHORS.shelterDropoff.z;
  room.applyInput(pA.playerId, { type: 'input', seq: 11 + i * 3, moveX: 0, moveZ: 0, sprint: false, interact: true, throttle: 0, steer: 0 });
  now = runSteps(room, 0.2, now);
}
assert.equal(room.deliveredCrates, 2);
assert.equal(room.missionIndex, 2, 'Mission should advance to Community Boat Rescue');

// 3. Repair Breaker Cabinet
entA.x = ANCHORS.breakerCabinet.x;
entA.z = ANCHORS.breakerCabinet.z + 1;
room.applyInput(pA.playerId, { type: 'input', seq: 30, moveX: 0, moveZ: 0, sprint: false, interact: true, throttle: 0, steer: 0 });
now = runSteps(room, 2.0, now);
assert.equal(room.breakerRepaired, true, 'Breaker should be repaired');

// 4. Boat pickup & handoff of Meera at Shelter Dock
entB.x = ANCHORS.boatLaunchDock.x;
entB.z = ANCHORS.boatLaunchDock.z;
room.toggleVehicle(pB.playerId, now);
assert.equal(entB.vehicleId, 'boat', 'Player B should board Rescue Boat');

// Move boat to civilian dock and trigger E assist
room.vehicles.boat.x = ANCHORS.civilianPickupDock.x;
room.vehicles.boat.z = ANCHORS.civilianPickupDock.z;
room.vehicles.boat.speed = 0;
room.applyInput(pB.playerId, { type: 'input', seq: 40, moveX: 0, moveZ: 0, sprint: false, interact: true, throttle: 0, steer: 0 });
now = runSteps(room, 0.3, now);
assert.equal(room.civilianState, 'in_boat', 'Meera should board Rescue Boat');

// Move boat into Shelter Dock slipway for handoff
room.vehicles.boat.x = ANCHORS.shelterBoatDock.x - 1;
room.vehicles.boat.z = ANCHORS.shelterBoatDock.z;
now = runSteps(room, 0.3, now);
assert.equal(room.civilianState, 'rescued', 'Meera should be safely rescued');
assert.equal(room.phase, 'finished', 'All 3 missions complete -> finished');
assert.equal(room.teamScore, 40, 'Score = 10 pump + 10 breaker + 10 crates + 10 civilian');

// 5. Reconnect token validation
assert.equal(room.rejoinPlayer(pA.token), pA.playerId);
assert.equal(room.rejoinPlayer('invalid_token_1234567890'), null);

console.log('V2 SMOKE TEST PASSED:', {
  phase: room.phase,
  missionIndex: room.missionIndex,
  floodRoadLevel: room.floodRoadLevel,
  deliveredCrates: room.deliveredCrates,
  breakerRepaired: room.breakerRepaired,
  civilianState: room.civilianState,
  teamScore: room.teamScore,
});
