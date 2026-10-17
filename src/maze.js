import { randomInt } from "node:crypto";

// Prim 算法生成连通迷宫。墙体坐标位于相邻格子的交界线上。
export function generateMaze(width = 11, height = 8) {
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
