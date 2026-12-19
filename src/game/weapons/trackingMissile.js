import { GAME } from "../../config.js";
import { mazePathClear } from "../../maze.js";
import { findMazePath } from "../pathfinding.js";
import { projectileRadius } from "../physics.js";

const radius = projectileRadius({ kind: "tracking" });
const navigationStates = new WeakMap();

export function pickup(player) {
  player.weapon = "tracking";
  player.weaponAmmo = 1;
}

export function fire({ room, player, launch }) {
  const muzzle = 0.2;
  const origin = { x: player.x + Math.cos(player.angle) * muzzle, y: player.y + Math.sin(player.angle) * muzzle };
  const id = launch(room, player, "tracking", player.angle, {
    speed: GAME.trackingSpeed,
    muzzle: mazePathClear(room.maze, player, origin, radius) ? muzzle : 0,
    lockDelay: GAME.trackingLockDelay,
  });
  if (!id) return;
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function cooldown() {
  return GAME.normalCooldown;
}

function findTarget(room, bullet) {
  const clearance = radius + GAME.projectileStep;
  let shortest = Infinity;
  let targetId = null;
  let path = [];
  for (const player of room.players.values()) {
    if (!player.alive) continue;
    const goal = { x: player.x, y: player.y };
    const route = mazePathClear(room.maze, bullet, goal, clearance) ? [goal] : findMazePath(room.maze, bullet, goal, radius);
    if (!route.length) continue;
    // 每次重搜允许跳过当前格中心，但保留后续通道拐点。
    if (route.length > 1 && mazePathClear(room.maze, bullet, route[1], clearance)) route.shift();
    let distance = 0;
    let from = bullet;
    for (const point of route) {
      distance += Math.hypot(point.x - from.x, point.y - from.y);
      from = point;
    }
    if (distance < shortest) {
      shortest = distance;
      targetId = player.id;
      path = route;
    }
  }
  bullet.targetId = targetId;
  return path;
}

function angleDifference(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function tickProjectile(room, bullet, _now, dt) {
  if (bullet.lockDelay > 1e-9) {
    bullet.lockDelay = Math.max(0, bullet.lockDelay - dt);
    return;
  }
  bullet.lockDelay = 0;

  let state = navigationStates.get(bullet);
  if (!state) {
    state = { ticksUntilSearch: 0, path: [] };
    navigationStates.set(bullet, state);
  }
  if (state.ticksUntilSearch === 0) {
    state.path = findTarget(room, bullet);
    state.ticksUntilSearch = Math.max(1, Math.ceil(GAME.trackingSearchInterval * GAME.tickRate));
  }
  state.ticksUntilSearch--;
  if (!room.players.get(bullet.targetId)?.alive) {
    bullet.targetId = null;
    state.path = [];
  }

  while (state.path.length > 1 && Math.hypot(state.path[0].x - bullet.x, state.path[0].y - bullet.y) < 1e-8) state.path.shift();
  const point = state.path[0];
  if (!point || !mazePathClear(room.maze, bullet, point, radius)) {
    bullet.vx = 0;
    bullet.vy = 0;
    return;
  }
  const dx = point.x - bullet.x;
  const dy = point.y - bullet.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;

  const desiredAngle = Math.atan2(dy, dx);
  const currentAngle = Number.isFinite(bullet.vx) && Number.isFinite(bullet.vy) && (bullet.vx || bullet.vy)
    ? Math.atan2(bullet.vy, bullet.vx)
    : (bullet.angle ?? desiredAngle);
  const maxTurn = GAME.trackingTurnRate * dt;
  const turn = angleDifference(currentAngle, desiredAngle);
  const nextAngle = currentAngle + Math.sign(turn) * Math.min(Math.abs(turn), maxTurn);
  const speed = Math.min(GAME.trackingSpeed, distance / dt);
  bullet.vx = Math.cos(nextAngle) * speed;
  bullet.vy = Math.sin(nextAngle) * speed;
}
