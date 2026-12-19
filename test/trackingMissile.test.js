import assert from "node:assert/strict";
import test from "node:test";
import { GAME } from "../src/config.js";
import { runGameTick } from "../src/game/gameLoop.js";
import * as physics from "../src/game/physics.js";
import { fireWeapon, onProjectileHit, onProjectileRemoved, tickProjectile } from "../src/game/weapons/index.js";
import { generateMaze } from "../src/maze.js";

const dt = 1 / GAME.tickRate;

function tank(id, x, y, alive = true) {
  return { id, x, y, alive, angle: 0, nextFireAt: 0, weapon: "tracking", weaponAmmo: 1 };
}

function createRoom(players, maze = { width: 8, height: 3, walls: [] }) {
  return {
    status: "playing", maze, players: new Map(players.map((player) => [player.id, player])),
    bullets: new Map(), pickups: [], stateFrame: 0,
  };
}

function launch(room, owner) {
  fireWeapon(room, owner, 1, physics);
  const [bullet] = room.bullets.values();
  assert.equal(bullet?.kind, "tracking");
  return bullet;
}

function step(room) {
  let hit = null;
  runGameTick(room, {
    ...physics,
    tickProjectile,
    onProjectileRemoved,
    onProjectileHit(room, bullet, victim) {
      onProjectileHit(room, bullet, victim, { killPlayer(room, player) { hit = player.id; } });
    },
    tickTraps() {},
    tickLasers() {},
    broadcastState() {},
    broadcastProjectiles() {},
  });
  return hit;
}

test("after its launch delay, tracking selects and can hit its own tank", () => {
  const owner = tank("owner", 0.5, 0.5);
  const room = createRoom([owner, tank("enemy", 7.5, 2.5, false)]);
  const bullet = launch(room, owner);
  for (let tick = 0; tick < GAME.trackingLockDelay * GAME.tickRate; tick++) {
    assert.equal(step(room), null);
    assert.equal(bullet.targetId, null);
    assert.equal(bullet.vx, GAME.trackingSpeed);
  }
  assert.equal(step(room), null);
  assert.equal(bullet.targetId, owner.id);
  assert.ok(bullet.vx > 0, "the missile should still be turning from its launch heading");
  let hit = null;
  for (let tick = 0; tick < 100 && room.bullets.size; tick++) hit = step(room);
  assert.equal(hit, owner.id);
});

test("tracking picks the shortest usable route and rechecks every six ticks", () => {
  const maze = { width: 5, height: 4, walls: [{ x1: 1, y1: 0, x2: 1, y2: 3 }] };
  const owner = tank("owner", 0.5, 2.5);
  const enemy = tank("enemy", 1.5, 0.5);
  const room = createRoom([enemy, owner, tank("dead", 0.5, 0.6, false)], maze);
  const bullet = {
    kind: "tracking",
    ownerId: owner.id,
    x: 0.5,
    y: 0.5,
    vx: GAME.trackingSpeed,
    vy: 0,
    lockDelay: 0,
  };
  tickProjectile(room, bullet, 10, dt);
  assert.equal(bullet.targetId, owner.id);

  enemy.x = 0.75;
  for (let tick = 1; tick < 6; tick++) {
    tickProjectile(room, bullet, tick * 10000, dt);
    assert.equal(bullet.targetId, owner.id);
  }
  const previousHeading = Math.atan2(bullet.vy, bullet.vx);
  tickProjectile(room, bullet, 0, dt);
  assert.equal(bullet.targetId, enemy.id);
  const nextHeading = Math.atan2(bullet.vy, bullet.vx);
  const turn = Math.atan2(Math.sin(nextHeading - previousHeading), Math.cos(nextHeading - previousHeading));
  assert.ok(Math.abs(turn) <= GAME.trackingTurnRate * dt + 1e-10);
});

test("tracking turns with bounded angular inertia instead of snapping toward the target", () => {
  const owner = tank("owner", 7.5, 2.5);
  const target = tank("target", 0.5, 2.5);
  const room = createRoom([owner, target]);
  const bullet = {
    kind: "tracking",
    ownerId: owner.id,
    x: 3.5,
    y: 1.5,
    vx: 0,
    vy: GAME.trackingSpeed,
    lockDelay: 0,
  };
  const startingAngle = Math.atan2(bullet.vy, bullet.vx);

  tickProjectile(room, bullet, 0, dt);

  const nextAngle = Math.atan2(bullet.vy, bullet.vx);
  const turn = Math.atan2(Math.sin(nextAngle - startingAngle), Math.cos(nextAngle - startingAngle));
  const desiredAngle = Math.atan2(target.y - bullet.y, target.x - bullet.x);
  assert.ok(Math.abs(turn) > 0);
  assert.ok(Math.abs(turn) <= GAME.trackingTurnRate * dt + 1e-10);
  assert.ok(Math.abs(Math.atan2(Math.sin(desiredAngle - nextAngle), Math.cos(desiredAngle - nextAngle))) > 0.1);
  assert.ok(Math.abs(Math.hypot(bullet.vx, bullet.vy) - GAME.trackingSpeed) < 1e-10);
});

test("an armed missile follows a real wall opening and hits its target without bouncing", () => {
  const maze = generateMaze(3, 3, 1);
  maze.walls.push({ x1: 1, y1: 0, x2: 1, y2: 2 });
  const owner = tank("owner", 0.5, 0.5);
  owner.alive = false;
  const enemy = tank("enemy", 1.5, 0.5);
  const room = createRoom([owner, enemy], maze);
  const bullet = launch(room, owner);
  bullet.lockDelay = 0;
  const startX = bullet.x;
  const startHeading = Math.atan2(bullet.vy, bullet.vx);
  step(room);
  assert.equal(bullet.targetId, enemy.id);
  const firstHeading = Math.atan2(bullet.vy, bullet.vx);
  const firstTurn = Math.atan2(Math.sin(firstHeading - startHeading), Math.cos(firstHeading - startHeading));
  assert.ok(Math.abs(firstTurn) <= GAME.trackingTurnRate * dt + 1e-10);
  assert.ok(Math.hypot(bullet.x - startX, bullet.y - 0.5) <= GAME.trackingSpeed * dt + 1e-8);
  let passedOpening = false;
  let hit = null;
  for (let tick = 0; tick < 200 && room.bullets.size; tick++) {
    const previous = { x: bullet.x, y: bullet.y };
    hit = step(room);
    assert.ok(!maze.walls.some((wall) => physics.segmentCrossesWall(previous.x, previous.y, bullet.x, bullet.y, wall)));
    if (previous.x < 1 && bullet.x >= 1) {
      assert.ok(bullet.y > 2.03);
      passedOpening = true;
    }
  }
  assert.equal(passedOpening, true);
  assert.equal(bullet.bounces, 0);
  assert.equal(hit, enemy.id);
});

test("a near-wall launch starts clear of the wall and still bounces before locking", () => {
  const maze = { width: 3, height: 3, walls: [{ x1: 1, y1: 0, x2: 1, y2: 2 }] };
  const owner = tank("owner", 0.772, 0.5);
  const room = createRoom([owner], maze);
  const bullet = launch(room, owner);
  assert.ok(physics.projectilePositionFree(room, bullet.x, bullet.y, physics.projectileRadius(bullet)));
  for (let tick = 0; tick < 5; tick++) assert.equal(step(room), null);
  assert.equal(bullet.bounces, 1);
  assert.equal(bullet.targetId, null);
});
