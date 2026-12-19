import assert from "node:assert/strict";
import test from "node:test";
import { GAME } from "../src/config.js";
import { runGameTick } from "../src/game/gameLoop.js";
import * as physics from "../src/game/physics.js";
import { afterProjectileStep, fireWeapon, onProjectileHit, onProjectileRemoved, tickProjectile } from "../src/game/weapons/index.js";
import * as wifi from "../src/game/weapons/wifi.js";

const dt = 1 / GAME.tickRate;

function player(id, x, y, alive = true) {
  return { id, x, y, alive, angle: 0, aimAngle: 0, aimX: x + 3, aimY: y, keys: {}, weapon: "normal", nextFireAt: 0 };
}

function roomWith(players, maze = { width: 5, height: 5, walls: [] }) {
  return {
    status: "playing",
    maze,
    players: new Map(players.map((item) => [item.id, item])),
    bullets: new Map(),
    pickups: [],
    pickupSpawnElapsed: 0,
    stateFrame: 0,
  };
}

function launch(room, owner, now = 1) {
  wifi.pickup(owner);
  fireWeapon(room, owner, now, physics);
  const bullet = [...room.bullets.values()].at(-1);
  assert.equal(bullet?.kind, "wifi");
  return bullet;
}

function simulate(room, onHit = () => {}, onRemoved = () => {}) {
  runGameTick(room, {
    ...physics,
    tickProjectile,
    afterProjectileStep,
    tickTraps() {},
    tickLasers() {},
    broadcastProjectiles() {},
    broadcastState() {},
    onProjectileRemoved(activeRoom, bullet) {
      onProjectileRemoved(activeRoom, bullet);
      onRemoved(bullet);
    },
    onProjectileHit(activeRoom, bullet, victim) {
      onProjectileHit(activeRoom, bullet, victim, {
        killPlayer(hitRoom, hitPlayer) {
          hitPlayer.alive = false;
          onHit(hitPlayer, bullet);
        },
      });
    },
  });
}

test("WIFI follows the firing tank's pointer, not other tanks or their input", () => {
  const owner = player("owner", 1.5, 1.5);
  const enemy = player("enemy", 1.5, 2.5);
  const room = roomWith([owner, enemy]);
  const bullet = launch(room, owner);
  assert.equal(owner.wifiLocked, true);
  assert.equal(owner.weapon, "normal");
  simulate(room);
  assert.equal(bullet.vx, GAME.wifiSpeed);
  owner.aimX = bullet.x;
  owner.aimY = 4;
  simulate(room);
  const turn = Math.atan2(bullet.vy, bullet.vx);
  assert.ok(turn > 0);
  assert.ok(turn <= GAME.wifiTurnRate * dt + 1e-10);
  assert.equal(JSON.parse(JSON.stringify(bullet)).wifiGuided, true);
});

test("touching the pointer during a physics step permanently releases guidance and keeps the heading", () => {
  const owner = player("owner", 0.5, 1.5);
  owner.aimX = 0.76;
  const room = roomWith([owner]);
  const bullet = launch(room, owner);
  simulate(room);
  assert.equal(bullet.wifiGuided, false);
  assert.equal(owner.wifiLocked, false);
  assert.ok(Math.abs(bullet.x - owner.aimX) <= physics.projectileRadius(bullet));
  owner.aimX = bullet.x;
  owner.aimY = 4;
  simulate(room);
  assert.equal(bullet.vx, GAME.wifiSpeed);
  assert.equal(bullet.vy, 0);
  assert.equal(bullet.wifiGuided, false);
});

test("a blocked muzzle does not consume ammo or leave the owner locked", () => {
  const owner = player("owner", 0.772, 0.5);
  const room = roomWith([owner], { width: 2, height: 1, walls: [{ x1: 1, y1: 0, x2: 1, y2: 1 }] });
  wifi.pickup(owner);
  fireWeapon(room, owner, 1, physics);
  assert.equal(room.bullets.size, 0);
  assert.equal(owner.weaponAmmo, 1);
  assert.equal(owner.weapon, "wifi");
  assert.ok(!owner.wifiLocked);
});

test("wall collisions and expiry still remove WIFI projectiles and unlock the owner", () => {
  for (const life of [dt / 2, 10]) {
    const owner = player("owner", 0.5, 0.5);
    const room = roomWith([owner], { width: 1, height: 1, walls: [] });
    const bullet = launch(room, owner);
    bullet.life = life;
    for (let tick = 0; tick < 10 && room.bullets.size; tick++) simulate(room);
    assert.equal(room.bullets.size, 0);
    assert.equal(owner.wifiLocked, false);
  }
});

test("expiry of a previously released missile does not unlock a new guided missile", () => {
  const owner = player("owner", 0.5, 0.5);
  const room = roomWith([owner]);
  owner.aimX = 0.7;
  const previous = launch(room, owner);
  simulate(room);
  assert.equal(previous.wifiGuided, false);
  owner.aimX = 4;
  const next = launch(room, owner, 2);
  previous.life = dt / 2;
  simulate(room);
  assert.equal(room.bullets.has(previous.id), false);
  assert.equal(next.wifiGuided, true);
  assert.equal(owner.wifiLocked, true);
});

test("a hit before reaching the pointer ends guidance and unlocks the firing tank", () => {
  const owner = player("owner", 0.5, 0.5);
  const victim = player("victim", 1, 0.5);
  const room = roomWith([owner, victim]);
  const bullet = launch(room, owner);
  let hit;
  for (let tick = 0; tick < 10 && room.bullets.size; tick++) simulate(room, (player) => { hit = player.id; });
  assert.equal(hit, victim.id);
  assert.equal(bullet.wifiGuided, false);
  assert.equal(owner.wifiLocked, false);
});
