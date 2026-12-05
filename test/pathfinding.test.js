import assert from "node:assert/strict";
import test from "node:test";
import { findMazePath } from "../src/game/pathfinding.js";
import { mazeNavigation, mazePathClear, generateMaze } from "../src/maze.js";

test("A* follows the shortest opening around a wall", () => {
  const maze = { width: 3, height: 3, walls: [{ x1: 1, y1: 0, x2: 1, y2: 2 }] };
  const from = { x: 0.5, y: 0.5 };
  const to = { x: 1.5, y: 0.5 };
  const path = findMazePath(maze, from, to, 0.05);
  assert.equal(path.length, 7);
  assert.ok(path.some((point) => point.y === 2.5));
  assert.equal(mazePathClear(maze, from, to, 0.05), false);
  let previous = from;
  for (const point of path) {
    assert.equal(mazePathClear(maze, previous, point, 0.05), true);
    previous = point;
  }
  assert.deepEqual(path.at(-1), to);
});

test("A* returns no path for an unreachable target", () => {
  const maze = { width: 2, height: 2, walls: [{ x1: 1, y1: 0, x2: 1, y2: 2 }] };
  assert.deepEqual(findMazePath(maze, { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }, 0.05), []);
});

test("path clearance includes the projectile radius at corners and boundaries", () => {
  const maze = { width: 3, height: 3, walls: [{ x1: 1, y1: 0, x2: 1, y2: 1 }] };
  assert.equal(mazePathClear(maze, { x: 0.5, y: 1.02 }, { x: 1.5, y: 1.02 }, 0.05), false);
  assert.equal(mazePathClear(maze, { x: 0.5, y: 1.1 }, { x: 1.5, y: 1.1 }, 0.05), true);
  assert.equal(mazePathClear(maze, { x: 0.01, y: 1.5 }, { x: 0.5, y: 1.5 }, 0.05), false);
});

test("same-cell routes end at the actual target and a new maze gets its own graph", () => {
  const from = { x: 0.3, y: 0.4 };
  const to = { x: 0.7, y: 0.8 };
  assert.deepEqual(findMazePath({ width: 1, height: 1, walls: [] }, from, to, 0.05).at(-1), to);
  assert.ok(findMazePath({ width: 2, height: 1, walls: [] }, from, { x: 1.5, y: 0.5 }, 0.05).length);
  assert.deepEqual(findMazePath(
    { width: 2, height: 1, walls: [{ x1: 1, y1: 0, x2: 1, y2: 1 }] },
    from,
    { x: 1.5, y: 0.5 },
    0.05,
  ), []);
});

test("maze.js navigation follows real walls even though every grid cell is floor", () => {
  const maze = generateMaze(3, 3, 1);
  maze.walls.push({ x1: 1, y1: 0, x2: 1, y2: 2 });
  assert.ok(maze.grid.every((row) => row.every((cell) => cell === 0)));
  const nodes = mazeNavigation(maze, 0.03);
  assert.ok(!nodes[0].neighbors.includes(1));
  assert.ok(!nodes[1].neighbors.includes(0));
  assert.ok(nodes[6].neighbors.includes(7));
  const path = findMazePath(maze, { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }, 0.03);
  assert.ok(path.some((point) => point.y === 2.5));
});

test("navigation refreshes when a room receives a different set of walls", () => {
  const maze = { width: 2, height: 1, walls: [] };
  const from = { x: 0.5, y: 0.5 };
  const to = { x: 1.5, y: 0.5 };
  assert.ok(findMazePath(maze, from, to, 0.03).length);
  maze.walls = [{ x1: 1, y1: 0, x2: 1, y2: 1 }];
  assert.deepEqual(findMazePath(maze, from, to, 0.03), []);
});

test("A* accepts physically valid projectile positions close to a wall", () => {
  const maze = { width: 3, height: 3, walls: [{ x1: 1, y1: 0, x2: 1, y2: 2 }] };
  const from = { x: 0.96, y: 0.5 };
  const to = { x: 1.5, y: 0.5 };
  const path = findMazePath(maze, from, to, 0.03);
  assert.ok(path.length);
  assert.ok(path.some((point) => point.y === 2.5));
});
