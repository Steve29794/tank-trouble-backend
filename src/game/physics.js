import { GAME } from "../config.js";

export function segmentHitsTank(x1, y1, x2, y2, player, bulletRadius = GAME.projectileRadius) {
  return segmentHitsCircle(x1, y1, x2, y2, player.x, player.y, GAME.tankRadius + bulletRadius);
}

export function segmentHitsCircle(x1, y1, x2, y2, x, y, radius) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  // 整段飞行轨迹到圆心的最近距离，避免炮弹一步跨过坦克而漏判。
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSquared))
    : 0;
  return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t)) <= radius;
}

export function segmentCrossesWall(x1, y1, x2, y2, wall) {
  const horizontal = wall.y1 === wall.y2;
  if (horizontal) {
    if ((y1 - wall.y1) * (y2 - wall.y1) > 0 || y1 === y2) return false;
    const t = (wall.y1 - y1) / (y2 - y1),
      x = x1 + (x2 - x1) * t;
    return t >= 0 && t <= 1 && x >= Math.min(wall.x1, wall.x2) && x <= Math.max(wall.x1, wall.x2);
  }
  if ((x1 - wall.x1) * (x2 - wall.x1) > 0 || x1 === x2) return false;
  const t = (wall.x1 - x1) / (x2 - x1),
    y = y1 + (y2 - y1) * t;
  return t >= 0 && t <= 1 && y >= Math.min(wall.y1, wall.y2) && y <= Math.max(wall.y1, wall.y2);
}

export function muzzleBlocked(room, player, muzzle, angle = player.angle) {
  const x = player.x + Math.cos(angle) * muzzle,
    y = player.y + Math.sin(angle) * muzzle;
  return room.maze.walls.some((wall) => segmentCrossesWall(player.x, player.y, x, y, wall));
}

export function positionFree(room, player, x, y) {
  const radius = GAME.tankRadius;
  if (x - radius < 0 || y - radius < 0 || x + radius > room.maze.width || y + radius > room.maze.height) return false;
  for (const wall of room.maze.walls) {
    const minX = Math.min(wall.x1, wall.x2) - GAME.wallHalfThickness;
    const maxX = Math.max(wall.x1, wall.x2) + GAME.wallHalfThickness;
    const minY = Math.min(wall.y1, wall.y2) - GAME.wallHalfThickness;
    const maxY = Math.max(wall.y1, wall.y2) + GAME.wallHalfThickness;
    const closestX = Math.max(minX, Math.min(maxX, x));
    const closestY = Math.max(minY, Math.min(maxY, y));
    if (Math.hypot(x - closestX, y - closestY) < radius) return false;
  }
  return true;
}

export function projectilePositionFree(room, x, y, radius = GAME.projectileRadius) {
  if (x - radius < 0 || y - radius < 0 || x + radius > room.maze.width || y + radius > room.maze.height) return false;
  for (const wall of room.maze.walls) {
    const horizontal = wall.y1 === wall.y2;
    if (
      horizontal
        ? Math.abs(y - wall.y1) < radius && x >= Math.min(wall.x1, wall.x2) - radius && x <= Math.max(wall.x1, wall.x2) + radius
        : Math.abs(x - wall.x1) < radius && y >= Math.min(wall.y1, wall.y2) - radius && y <= Math.max(wall.y1, wall.y2) + radius
    )
      return false;
  }
  return true;
}

export function projectileRadius(bullet) {
  if (bullet.kind === "shard") return 0.015;
  if (bullet.kind === "gatling") return 0.025;
  if (bullet.kind === "fragmentBomb") return 0.085;
  if (bullet.kind === "wifi" || bullet.kind === "tracking") return 0.03;
  return GAME.projectileRadius;
}
