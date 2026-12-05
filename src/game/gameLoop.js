import { GAME } from "../config.js";
import { tickPickupSpawns } from "./pickups.js";

// The room owns state; this module owns the fixed-step simulation loop.
export function startGameLoop(room, tick) {
  room.tick = setInterval(() => tick(room), 1000 / GAME.tickRate);
}

export function stopGameLoop(room) {
  clearInterval(room.tick);
  room.tick = null;
}

export function runGameTick(room, deps) {
  if (room.status !== "playing") return;
  const dt = 1 / GAME.tickRate;
  const now = Date.now() / 1000;

  for (const player of room.players.values()) {
    if (!player.alive || !player.body) continue;
    const direction = (player.keys.w ? 1 : 0) - (player.keys.s ? 1 : 0);
    const dx = Math.cos(player.angle) * GAME.tankSpeed * dt * direction;
    const dy = Math.sin(player.angle) * GAME.tankSpeed * dt * direction;
    if (!player.wifiLocked && deps.positionFree(room, player, player.x + dx, player.y)) player.x += dx;
    if (!player.wifiLocked && deps.positionFree(room, player, player.x, player.y + dy)) player.y += dy;
    player.body.position.set(player.x, player.y, 0);
    player.body.velocity.set(0, 0, 0);

    for (const pickup of room.pickups) {
      if (Math.hypot(player.x - pickup.x, player.y - pickup.y) >= 0.55) continue;
      deps.pickupWeapon(player, pickup.type);
      room.pickups = room.pickups.filter((item) => item.id !== pickup.id);
    }
  }

  const spawnedPickup = tickPickupSpawns(room, dt);
  if (spawnedPickup) deps.broadcastPickupSpawn(room, spawnedPickup);
  deps.tickTraps(room, dt);

  for (const [id, bullet] of room.bullets) {
    bullet.life -= dt;
    if (bullet.life <= 0) {
      room.bullets.delete(id);
      deps.onProjectileRemoved(room, bullet);
      continue;
    }
    deps.tickProjectile(room, bullet, now, dt);
    if (bullet.kind === "fragmentBomb") {
      bullet.fuse -= dt;
      if (bullet.fuse <= 0) {
        deps.detonateProjectile(room, id, bullet);
        continue;
      }
    }

    const steps = Math.max(1, Math.ceil((Math.hypot(bullet.vx, bullet.vy) * dt) / GAME.projectileStep));
    const stepDt = dt / steps;
    let removed = false;
    for (let step = 0; step < steps && !removed; step++) {
      const previousX = bullet.x;
      const previousY = bullet.y;
      const nextX = bullet.x + bullet.vx * stepDt;
      const hitRadius = deps.projectileRadius(bullet);
      if (deps.projectilePositionFree(room, nextX, bullet.y, hitRadius)) bullet.x = nextX;
      else {
        // 碎片炸弹与地雷共用 shard，碎片首次碰墙就消失。WIFI弹同理
        if (bullet.kind === "shard" || bullet.kind === "wifi") {
          room.bullets.delete(id);
          deps.onProjectileRemoved(room, bullet);
          removed = true;
          break;
        }
        bullet.vx *= -1;
        bullet.bounces++;
      }
      const nextY = bullet.y + bullet.vy * stepDt;
      if (deps.projectilePositionFree(room, bullet.x, nextY, hitRadius)) bullet.y = nextY;
      else {
        if (bullet.kind === "shard" || bullet.kind === "wifi") {
          room.bullets.delete(id);
          deps.onProjectileRemoved(room, bullet);
          removed = true;
          break;
        }
        bullet.vy *= -1;
        bullet.bounces++;
      }
      bullet.travelled = (bullet.travelled || 0) + Math.hypot(bullet.x - previousX, bullet.y - previousY);
      if (bullet.wifiGuided) deps.afterProjectileStep(room, bullet, previousX, previousY);

      for (const player of room.players.values()) {
        if (!player.alive || (player.id === bullet.ownerId && bullet.travelled < 0.5) || !deps.segmentHitsTank(previousX, previousY, bullet.x, bullet.y, player, hitRadius))
          continue;
        room.bullets.delete(id);
        deps.onProjectileHit(room, bullet, player);
        removed = true;
        break;
      }
    }
  }

  deps.tickLasers(room, dt);
  deps.broadcastProjectiles(room);
  room.stateFrame++;
  if (room.stateFrame % 2 === 0) deps.broadcastState(room);
}
