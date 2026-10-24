import { randomUUID } from "node:crypto";
import { GAME } from "../../config.js";

const EPSILON = 1e-7;

export function pickup(player) {
  player.weapon = "laser";
  player.weaponAmmo = 1;
}

export function tracePath(walls, x, y, angle, maxDistance, maxBounces) {
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  let remaining = maxDistance;
  let travelled = 0;
  const path = [];

  for (let bounce = 0; bounce <= maxBounces && remaining > EPSILON; bounce++) {
    const hits = [];
    for (const wall of walls) {
      if (wall.y1 === wall.y2 && Math.abs(dy) > EPSILON) {
        const distance = (wall.y1 - y) / dy;
        const hitX = x + dx * distance;
        if (distance > EPSILON && hitX >= Math.min(wall.x1, wall.x2) - EPSILON && hitX <= Math.max(wall.x1, wall.x2) + EPSILON) {
          hits.push({ distance, x: hitX, y: wall.y1, axis: "y" });
        }
      } else if (wall.x1 === wall.x2 && Math.abs(dx) > EPSILON) {
        const distance = (wall.x1 - x) / dx;
        const hitY = y + dy * distance;
        if (distance > EPSILON && hitY >= Math.min(wall.y1, wall.y2) - EPSILON && hitY <= Math.max(wall.y1, wall.y2) + EPSILON) {
          hits.push({ distance, x: wall.x1, y: hitY, axis: "x" });
        }
      }
    }

    const firstDistance = hits.reduce((closest, hit) => Math.min(closest, hit.distance), Infinity);
    const length = Math.min(remaining, firstDistance);
    path.push({ x1: x, y1: y, x2: x + dx * length, y2: y + dy * length, length, startDistance: travelled });
    travelled += length;
    remaining -= length;
    if (firstDistance === Infinity || firstDistance > length || bounce === maxBounces) break;

    const contact = hits.find((hit) => Math.abs(hit.distance - firstDistance) <= EPSILON);
    x = contact.x;
    y = contact.y;
    if (hits.some((hit) => Math.abs(hit.distance - firstDistance) <= EPSILON && hit.axis === "x")) dx *= -1;
    if (hits.some((hit) => Math.abs(hit.distance - firstDistance) <= EPSILON && hit.axis === "y")) dy *= -1;

    const nudge = Math.min(remaining, 0.0005);
    x += dx * nudge;
    y += dy * nudge;
    travelled += nudge;
    remaining -= nudge;
  }
  return { path, totalDistance: travelled };
}

export function clipPath(path, distance) {
  const visible = [];
  for (const segment of path) {
    const passed = distance - segment.startDistance;
    if (passed <= 0) break;
    const length = Math.min(segment.length, passed);
    const ratio = segment.length ? length / segment.length : 1;
    visible.push({ x1: segment.x1, y1: segment.y1, x2: segment.x1 + (segment.x2 - segment.x1) * ratio, y2: segment.y1 + (segment.y2 - segment.y1) * ratio });
    if (length < segment.length) break;
  }
  return visible;
}

export function pathSlice(path, fromDistance, toDistance) {
  const portions = [];
  for (const [pathIndex, segment] of path.entries()) {
    const start = Math.max(fromDistance, segment.startDistance);
    const end = Math.min(toDistance, segment.startDistance + segment.length);
    if (end <= start) continue;
    const t1 = (start - segment.startDistance) / segment.length;
    const t2 = (end - segment.startDistance) / segment.length;
    portions.push({
      pathIndex,
      startDistance: start,
      x1: segment.x1 + (segment.x2 - segment.x1) * t1,
      y1: segment.y1 + (segment.y2 - segment.y1) * t1,
      x2: segment.x1 + (segment.x2 - segment.x1) * t2,
      y2: segment.y1 + (segment.y2 - segment.y1) * t2,
    });
  }
  return portions;
}

export function fire({ room, player, muzzleBlocked, broadcastLasers }) {
  if (muzzleBlocked(room, player, 0.22, player.aimAngle)) return;
  const x = player.x + Math.cos(player.aimAngle) * 0.22;
  const y = player.y + Math.sin(player.aimAngle) * 0.22;
  const traced = tracePath(room.maze.walls, x, y, player.aimAngle, GAME.laserRange, GAME.laserBounces);
  const id = randomUUID();
  room.lasers.set(id, {
    id,
    ownerId: player.id,
    path: traced.path,
    totalDistance: traced.totalDistance,
    distance: 0,
    speed: GAME.laserSpeed,
    finished: false,
    fadeRemaining: 0,
  });
  broadcastLasers(room);
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function aimStates(room) {
  return [...room.players.values()]
    .filter((player) => player.alive && player.weapon === "laser")
    .map((player) => {
      const x = player.x + Math.cos(player.aimAngle) * 0.22;
      const y = player.y + Math.sin(player.aimAngle) * 0.22;
      return { id: player.id, segments: tracePath(room.maze.walls, x, y, player.aimAngle, GAME.laserPreviewRange, GAME.laserBounces).path };
    });
}

export function tick(room, dt, { broadcastLasers, killPlayer, segmentHitsTank }) {
  for (const [id, beam] of room.lasers) {
    if (!beam.finished) {
      const previousDistance = beam.distance;
      beam.distance = Math.min(beam.totalDistance, beam.distance + beam.speed * dt);
      for (const portion of pathSlice(beam.path, previousDistance, beam.distance)) {
        const victim = [...room.players.values()].find(
          (player) =>
            player.alive &&
            !(player.id === beam.ownerId && portion.pathIndex === 0 && portion.startDistance < 0.32) &&
            segmentHitsTank(portion.x1, portion.y1, portion.x2, portion.y2, player),
        );
        if (!victim) continue;
        killPlayer(room, victim, beam.ownerId, null);
        beam.finished = true;
        beam.fadeRemaining = GAME.laserVisibleTime;
        break;
      }
      if (beam.distance >= beam.totalDistance) {
        beam.finished = true;
        beam.fadeRemaining = GAME.laserVisibleTime;
      }
    }
    if (beam.finished) {
      beam.fadeRemaining -= dt;
      if (beam.fadeRemaining <= 0) room.lasers.delete(id);
    }
  }
  broadcastLasers(room);
}

export function broadcastLasers(room, broadcast) {
  broadcast({
    type: "lasers",
    beams: [...room.lasers.values()].map((beam) => ({
      id: beam.id,
      ownerId: beam.ownerId,
      segments: clipPath(beam.path, beam.distance),
      alpha: beam.finished ? Math.max(0, beam.fadeRemaining / GAME.laserVisibleTime) : 1,
    })),
  });
}

export function cooldown() {
  return GAME.normalCooldown;
}
