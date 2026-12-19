import { randomInt } from "node:crypto";
import { GAME } from "./config.js";

const navigationCache = new WeakMap();

// 先用 Prim 保证连通，再拆除部分内部墙形成环路；外围边界始终保留。
export function generateMaze(
  width = GAME.maps.small.width,
  height = GAME.maps.small.height,
  wallRemovalRatio = GAME.maps.small.wallRemovalRatio,
) {
  const cells = Array.from({ length: height }, () => Array.from({ length: width }, () => ({ top: true, right: true, bottom: true, left: true, visited: false })));
  const frontier = [];
  const addFrontier = (x, y) => {
    if (x >= 0 && x < width && y >= 0 && y < height && !cells[y][x].visited && !frontier.some((item) => item.x === x && item.y === y)) frontier.push({ x, y });
  };
  const start = { x: randomInt(width), y: randomInt(height) };
  cells[start.y][start.x].visited = true;
  addFrontier(start.x - 1, start.y);
  addFrontier(start.x + 1, start.y);
  addFrontier(start.x, start.y - 1);
  addFrontier(start.x, start.y + 1);
  while (frontier.length) {
    const current = frontier.splice(randomInt(frontier.length), 1)[0];
    const neighbors = [
      [current.x - 1, current.y],
      [current.x + 1, current.y],
      [current.x, current.y - 1],
      [current.x, current.y + 1],
    ].filter(([x, y]) => x >= 0 && x < width && y >= 0 && y < height && cells[y][x].visited);
    if (!neighbors.length) continue;
    const [nx, ny] = neighbors[randomInt(neighbors.length)];
    const cell = cells[current.y][current.x],
      neighbor = cells[ny][nx];
    if (nx < current.x) {
      cell.left = false;
      neighbor.right = false;
    } else if (nx > current.x) {
      cell.right = false;
      neighbor.left = false;
    } else if (ny < current.y) {
      cell.top = false;
      neighbor.bottom = false;
    } else {
      cell.bottom = false;
      neighbor.top = false;
    }
    cell.visited = true;
    addFrontier(current.x - 1, current.y);
    addFrontier(current.x + 1, current.y);
    addFrontier(current.x, current.y - 1);
    addFrontier(current.x, current.y + 1);
  }
  // 每面内部墙只收集一次，拆除时同步相邻两格，避免墙体数据不一致。
  const removableWalls = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x + 1 < width && cells[y][x].right) removableWalls.push({ x, y, side: "right" });
      if (y + 1 < height && cells[y][x].bottom) removableWalls.push({ x, y, side: "bottom" });
    }
  }
  const ratio = Number.isFinite(wallRemovalRatio) ? Math.max(0, Math.min(1, wallRemovalRatio)) : GAME.maps.small.wallRemovalRatio;
  const removalCount = Math.round(removableWalls.length * ratio);
  for (let i = 0; i < removalCount; i++) {
    const index = randomInt(i, removableWalls.length);
    [removableWalls[i], removableWalls[index]] = [removableWalls[index], removableWalls[i]];
    const { x, y, side } = removableWalls[i];
    if (side === "right") {
      cells[y][x].right = false;
      cells[y][x + 1].left = false;
    } else {
      cells[y][x].bottom = false;
      cells[y + 1][x].top = false;
    }
  }

  const walls = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const cell = cells[y][x];
      if (cell.top) walls.push({ x1: x, y1: y, x2: x + 1, y2: y });
      if (cell.left) walls.push({ x1: x, y1: y, x2: x, y2: y + 1 });
      if (y === height - 1 && cell.bottom) walls.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
      if (x === width - 1 && cell.right) walls.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
    }
  return { width, height, grid: Array.from({ length: height }, () => Array(width).fill(0)), walls };
}

export function floorCells(maze) {
  const cells = [];
  for (let y = 0; y < maze.height; y++) for (let x = 0; x < maze.width; x++) cells.push({ x: x + 0.5, y: y + 0.5 });
  return cells;
}

export function mazePathClear(maze, from, to, radius) {
  for (const point of [from, to]) {
    if (point.x < radius || point.y < radius || point.x > maze.width - radius || point.y > maze.height - radius) return false;
  }
  for (const wall of maze.walls) {
    let enter = 0;
    let exit = 1;
    const axes = [
      [from.x, to.x - from.x, Math.min(wall.x1, wall.x2) - radius, Math.max(wall.x1, wall.x2) + radius],
      [from.y, to.y - from.y, Math.min(wall.y1, wall.y2) - radius, Math.max(wall.y1, wall.y2) + radius],
    ];
    // 用弹体半径扩张墙体，再检查整段路径，避免转弯时擦过墙角。
    for (const [origin, delta, min, max] of axes) {
      if (delta === 0) {
        if (origin < min || origin > max) {
          enter = Infinity;
          break;
        }
      } else {
        const first = (min - origin) / delta;
        const last = (max - origin) / delta;
        enter = Math.max(enter, Math.min(first, last));
        exit = Math.min(exit, Math.max(first, last));
      }
    }
    if (enter <= exit) return false;
  }
  return true;
}

// grid 只标记地板；格子之间能否通行必须取自渲染和碰撞共用的真实墙体。
export function mazeNavigation(maze, radius) {
  let cached = navigationCache.get(maze);
  if (!cached || cached.walls !== maze.walls || cached.wallCount !== maze.walls.length || cached.width !== maze.width || cached.height !== maze.height) {
    cached = { walls: maze.walls, wallCount: maze.walls.length, width: maze.width, height: maze.height, byRadius: new Map() };
    navigationCache.set(maze, cached);
  }
  if (cached.byRadius.has(radius)) return cached.byRadius.get(radius);
  const nodes = floorCells(maze).map((cell) => ({ ...cell, neighbors: [] }));
  for (const node of nodes) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = Math.floor(node.x) + dx;
      const y = Math.floor(node.y) + dy;
      if (x < 0 || y < 0 || x >= maze.width || y >= maze.height) continue;
      const id = y * maze.width + x;
      if (mazePathClear(maze, node, nodes[id], radius)) node.neighbors.push(id);
    }
  }
  cached.byRadius.set(radius, nodes);
  return nodes;
}
