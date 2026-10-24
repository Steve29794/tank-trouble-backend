import { GAME } from "../config.js";

function rectangleCorners(cx, cy, angle, halfLength, halfWidth, offset = 0) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    centerX = cx + cos * offset,
    centerY = cy + sin * offset,
    axisX = { x: cos, y: sin },
    axisY = { x: -sin, y: cos };
  return [
    { x: centerX + axisX.x * halfLength + axisY.x * halfWidth, y: centerY + axisX.y * halfLength + axisY.y * halfWidth },
    { x: centerX + axisX.x * halfLength - axisY.x * halfWidth, y: centerY + axisY.y * halfLength - axisY.y * halfWidth },
    { x: centerX - axisX.x * halfLength - axisY.x * halfWidth, y: centerY - axisX.y * halfLength - axisY.y * halfWidth },
    { x: centerX - axisX.x * halfLength + axisY.x * halfWidth, y: centerY - axisY.y * halfLength + axisY.y * halfWidth },
  ];
}

function polygonsOverlap(a, b) {
  const axes = [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
  ];
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const current = polygon[i],
        next = polygon[(i + 1) % polygon.length],
        edge = { x: next.x - current.x, y: next.y - current.y };
      axes.push({ x: -edge.y, y: edge.x });
    }
  }
  return axes.every((axis) => {
    const length = Math.hypot(axis.x, axis.y),
      normalized = { x: axis.x / length, y: axis.y / length };
    const project = (polygon) =>
      polygon.reduce(
        (range, point) => {
          const value = point.x * normalized.x + point.y * normalized.y;
          return [Math.min(range[0], value), Math.max(range[1], value)];
        },
        [Infinity, -Infinity],
      );
    const rangeA = project(a),
      rangeB = project(b);
    return rangeA[0] <= rangeB[1] && rangeB[0] <= rangeA[1];
  });
}

function tankParts(x, y, angle) {
  return [
    rectangleCorners(x, y, angle, GAME.tankBodyLength / 2, GAME.tankBodyWidth / 2),
    rectangleCorners(x, y, angle, GAME.barrelLength / 2, GAME.barrelWidth / 2, GAME.barrelLength / 2),
  ];
}

function segmentHitsRectangle(x1, y1, x2, y2, cx, cy, angle, halfLength, halfWidth, offset = 0) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    centerX = cx + cos * offset,
    centerY = cy + sin * offset,
    toLocal = (x, y) => ({ x: (x - centerX) * cos + (y - centerY) * sin, y: -(x - centerX) * sin + (y - centerY) * cos }),
    start = toLocal(x1, y1),
    end = toLocal(x2, y2),
    dx = end.x - start.x,
    dy = end.y - start.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return Math.abs(start.x) <= halfLength && Math.abs(start.y) <= halfWidth;
  let enter = 0,
    exit = 1;
  for (const [origin, delta, min, max] of [
    [start.x, dx, -halfLength, halfLength],
    [start.y, dy, -halfWidth, halfWidth],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const t1 = (min - origin) / delta,
      t2 = (max - origin) / delta,
      near = Math.min(t1, t2),
      far = Math.max(t1, t2);
    enter = Math.max(enter, near);
    exit = Math.min(exit, far);
    if (enter > exit) return false;
  }
  return true;
}

export function segmentHitsTank(x1, y1, x2, y2, player, bulletRadius = GAME.projectileRadius) {
  return (
    segmentHitsRectangle(x1, y1, x2, y2, player.x, player.y, player.angle, GAME.tankBodyLength / 2 + bulletRadius, GAME.tankBodyWidth / 2 + bulletRadius) ||
    segmentHitsRectangle(x1, y1, x2, y2, player.x, player.y, player.angle, GAME.barrelLength / 2 + bulletRadius, GAME.barrelWidth / 2 + bulletRadius, GAME.barrelLength / 2)
  );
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

export function positionFree(room, player, x, y, angle = player.angle) {
  const parts = tankParts(x, y, angle);
  if (parts.some((part) => part.some((point) => point.x < 0 || point.y < 0 || point.x > room.maze.width || point.y > room.maze.height))) return false;
  for (const wall of room.maze.walls) {
    const wallPolygon = [
      { x: Math.min(wall.x1, wall.x2) - GAME.wallHalfThickness, y: Math.min(wall.y1, wall.y2) - GAME.wallHalfThickness },
      { x: Math.max(wall.x1, wall.x2) + GAME.wallHalfThickness, y: Math.min(wall.y1, wall.y2) - GAME.wallHalfThickness },
      { x: Math.max(wall.x1, wall.x2) + GAME.wallHalfThickness, y: Math.max(wall.y1, wall.y2) + GAME.wallHalfThickness },
      { x: Math.min(wall.x1, wall.x2) - GAME.wallHalfThickness, y: Math.max(wall.y1, wall.y2) + GAME.wallHalfThickness },
    ];
    if (parts.some((part) => polygonsOverlap(part, wallPolygon))) return false;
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
