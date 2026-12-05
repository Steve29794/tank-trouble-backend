import * as laser from "./laser.js";
import * as normal from "./normal.js";
import * as fragmentBomb from "./fragmentBomb.js";
import * as wifi from "./wifi.js";
import * as gatling from "./gatling.js";
import * as trackingMissile from "./trackingMissile.js";
import * as trap from "./trap.js";
import { randomUUID } from "node:crypto";
import { GAME } from "../../config.js";

export const WEAPONS = { normal, laser, fragmentBomb, wifi, gatling, tracking: trackingMissile, trap };
export const PICKUP_TYPES = ["laser", "fragmentBomb", "wifi", "gatling", "tracking", "trap"];

export function pickupWeapon(player, type) {
  (WEAPONS[type] || normal).pickup(player);
}

function launch(room, player, kind, angle, options = {}) {
  const muzzle = options.muzzle ?? 0.2;
  if (options.muzzleBlocked?.(room, player, muzzle, angle)) return null;
  const speed = options.speed ?? GAME.projectileSpeed;
  const id = randomUUID();
  room.bullets.set(id, {
    id,
    ownerId: player.id,
    kind,
    x: player.x + Math.cos(angle) * muzzle,
    y: player.y + Math.sin(angle) * muzzle,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    angle,
    life: GAME.projectileLife,
    fuse: options.fuse || 0,
    lockDelay: options.lockDelay || 0,
    targetId: null,
    retargetAt: 0,
    bounces: 0,
    travelled: 0,
    aimAngle: kind === "wifi" ? angle : null,
  });
  return id;
}

function detonate(room, id, bullet) {
  room.bullets.delete(id);
  WEAPONS[bullet.kind]?.onDetonate?.(room, bullet, { spawnShards: fragmentBomb.spawnShards });
  WEAPONS[bullet.kind]?.onRemove?.(bullet, room);
}

export function fireWeapon(room, player, now, helpers) {
  if (now < player.nextFireAt) return;
  const weapon = WEAPONS[player.weapon] || normal;
  const activeProjectileCount = [...room.bullets.values()].filter((bullet) => bullet.ownerId === player.id && bullet.kind !== "shard" && bullet.kind !== "gatling").length;
  if (!weapon.ignoresProjectileLimit?.() && activeProjectileCount >= GAME.projectileMaxPerPlayer && player.weapon !== "laser") return;
  player.nextFireAt = now + (weapon.cooldown?.() ?? GAME.normalCooldown);
  weapon.fire({
    room,
    player,
    now,
    launch: (activeRoom, activePlayer, kind, angle, options = {}) => launch(activeRoom, activePlayer, kind, angle, { ...options, muzzleBlocked: helpers.muzzleBlocked }),
    detonate,
    projectilePositionFree: helpers.projectilePositionFree,
    muzzleBlocked: helpers.muzzleBlocked,
    broadcastLasers: helpers.broadcastLasers,
  });
}

export function tickProjectile(room, bullet, now, dt) {
  WEAPONS[bullet.kind]?.tickProjectile?.(room, bullet, now, dt);
}

export function afterProjectileStep(room, bullet, previousX, previousY) {
  WEAPONS[bullet.kind]?.afterProjectileStep?.(room, bullet, previousX, previousY);
}

export function onProjectileRemoved(room, bullet) {
  WEAPONS[bullet.kind]?.onRemove?.(bullet, room);
}

export function onProjectileHit(room, bullet, victim, helpers) {
  WEAPONS[bullet.kind]?.onHit?.(room, bullet, { spawnShards: fragmentBomb.spawnShards });
  WEAPONS[bullet.kind]?.onRemove?.(bullet, room);
  helpers.killPlayer(room, victim, bullet.ownerId, bullet.id);
}

export function projectileLimitIgnored(kind) {
  return WEAPONS[kind]?.ignoresProjectileLimit?.() === true;
}

export function tickTraps(room, dt) {
  trap.tick(room, dt, { spawnShards: fragmentBomb.spawnShards });
}

export function useTrap(room, player, helpers) {
  trap.fire({ room, player, projectilePositionFree: helpers.projectilePositionFree });
}

export function detonateProjectile(room, id, bullet) {
  detonate(room, id, bullet);
}

export function tickLasers(room, dt, helpers) {
  laser.tick(room, dt, {
    broadcastLasers: (activeRoom) => laser.broadcastLasers(activeRoom, (message) => helpers.broadcast(activeRoom, message)),
    killPlayer: helpers.killPlayer,
    segmentHitsTank: helpers.segmentHitsTank,
  });
}

export function laserAimStates(room) {
  return laser.aimStates(room);
}

export function visibleTraps(room) {
  return trap.visibleState(room);
}
