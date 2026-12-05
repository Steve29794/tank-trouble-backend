import assert from "node:assert/strict";
import test from "node:test";
import { GAME } from "../src/config.js";
import { resetPickups, tickPickupSpawns, visiblePickupPreview } from "../src/game/pickups.js";
import { PICKUP_TYPES } from "../src/game/weapons/index.js";

const dt = 1 / GAME.tickRate;

function tick(room, count) {
  for (let i = 0; i < count; i++) tickPickupSpawns(room, dt);
}

test("a round starts with three distinct pickups and adds one per configured interval until all six are present", () => {
  const room = {
    status: "playing", maze: { width: 11, height: 8 },
    players: new Map(), pickups: [], pickupSpawnElapsed: 19,
  };
  resetPickups(room);
  assert.equal(room.pickups.length, 3);
  assert.equal(new Set(room.pickups.map(({ type }) => type)).size, 3);

  const intervalTicks = GAME.pickupSpawnInterval * GAME.tickRate;
  for (let size = 3; size < 6; size++) {
    tick(room, intervalTicks - 1);
    assert.equal(room.pickups.length, size);
    tick(room, 1);
    assert.equal(room.pickups.length, size + 1);
  }
  assert.deepEqual(new Set(room.pickups.map(({ type }) => type)), new Set(PICKUP_TYPES));

  tick(room, 35 * GAME.tickRate);
  assert.equal(room.pickups.length, 6);
  assert.equal(room.pickupSpawnElapsed, 0);
  assert.equal(visiblePickupPreview(room), null);
  const removed = room.pickups.pop();
  tick(room, intervalTicks - 1);
  assert.equal(room.pickups.length, 5);
  tick(room, 1);
  assert.equal(room.pickups.length, 6);
  assert.equal(room.pickups.at(-1).type, removed.type);
});

test("the public preview reserves a single location 1.5 seconds before the pickup becomes available", () => {
  const room = {
    status: "playing", maze: { width: 11, height: 8 },
    players: new Map(), pickups: [],
  };
  resetPickups(room);
  const previewTicks = (GAME.pickupSpawnInterval - 1.5) * GAME.tickRate;
  tick(room, previewTicks - 1);
  assert.equal(visiblePickupPreview(room), null);
  tick(room, 1);
  const preview = visiblePickupPreview(room);
  assert.ok(preview);
  assert.equal(preview.duration, 1.5);
  assert.ok(Math.abs(preview.remaining - 1.5) < 1e-9);
  assert.equal(Object.hasOwn(preview, "type"), false);
  assert.equal(room.pickups.length, 3);

  room.players.set("arrived", { alive: true, x: preview.x, y: preview.y });
  tick(room, 1.5 * GAME.tickRate - 1);
  assert.equal(visiblePickupPreview(room).id, preview.id);
  assert.equal(room.pickups.length, 3);
  const spawned = tickPickupSpawns(room, dt);
  assert.deepEqual({ id: spawned.id, x: spawned.x, y: spawned.y }, { id: preview.id, x: preview.x, y: preview.y });
  assert.equal(visiblePickupPreview(room), null);
  assert.equal(room.pickups.length, 4);

  tick(room, previewTicks);
  assert.ok(visiblePickupPreview(room));
  resetPickups(room);
  assert.equal(visiblePickupPreview(room), null);
  assert.equal(room.pickups.length, 3);
});
