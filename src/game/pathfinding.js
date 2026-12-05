import { mazeNavigation, mazePathClear } from "../maze.js";

export function findMazePath(maze, from, to, radius) {
  if (!mazePathClear(maze, from, from, radius) || !mazePathClear(maze, to, to, radius)) return [];
  const nodes = mazeNavigation(maze, radius);
  const start = Math.floor(from.y) * maze.width + Math.floor(from.x);
  const goal = Math.floor(to.y) * maze.width + Math.floor(to.x);
  if (!nodes[start] || !nodes[goal]) return [];
  if (!mazePathClear(maze, from, nodes[start], radius) || !mazePathClear(maze, nodes[goal], to, radius)) return [];
  const heuristic = (id) => Math.abs(nodes[id].x - nodes[goal].x) + Math.abs(nodes[id].y - nodes[goal].y);
  const open = new Set([start]);
  const previous = new Map();
  const costs = new Map([[start, 0]]);
  const scores = new Map([[start, heuristic(start)]]);

  while (open.size) {
    let current = null;
    for (const id of open) {
      if (current === null || scores.get(id) < scores.get(current)) current = id;
    }
    if (current === goal) {
      const path = [];
      for (let id = goal; id !== undefined; id = previous.get(id)) path.push({ x: nodes[id].x, y: nodes[id].y });
      path.reverse();
      path.push({ x: to.x, y: to.y });
      return path;
    }
    open.delete(current);
    for (const next of nodes[current].neighbors) {
      const cost = costs.get(current) + 1;
      if (cost >= (costs.get(next) ?? Infinity)) continue;
      previous.set(next, current);
      costs.set(next, cost);
      scores.set(next, cost + heuristic(next));
      open.add(next);
    }
  }
  return [];
}
