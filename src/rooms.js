import { randomInt, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import * as CANNON from "cannon-es";
import { floorCells, generateMaze } from "./maze.js";
import { GAME } from "./config.js";

export const rooms = new Map();
export function publicRoom(room) {
  return {
    id: room.id,
    ownerId: room.ownerId,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    requiresPassword: Boolean(room.passwordHash),
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      username: p.username,
      alive: p.alive,
      score: p.score,
      kills: p.kills,
      deaths: p.deaths,
      kd: p.deaths ? Number((p.kills / p.deaths).toFixed(2)) : p.kills,
      connected: Boolean(p.socket),
    })),
  };
}
export function createRoom(ownerId, ownerName, settings = {}) {
  const id = String(randomInt(100000, 1000000));
  const room = {
    id,
    ownerId,
    ownerName,
    passwordHash: settings.passwordHash,
    status: "waiting",
    maxPlayers: 5,
    round: 0,
    maxRounds: Number(settings.maxRounds || 0),
    maze: null,
    players: new Map(),
    bullets: new Map(),
    pickups: [],
    world: null,
    tick: null,
    nextRoundTimer: null,
    stateFrame: 0,
  };
  room.players.set(ownerId, {
    id: ownerId,
    username: ownerName,
    socket: null,
    alive: false,
    x: 1.5,
    y: 1.5,
    angle: 0,
    keys: {},
    score: 0,
    kills: 0,
    deaths: 0,
    shield: false,
    weapon: "normal",
  });
  rooms.set(id, room);
  return room;
}
export async function addPlayer(room, user, password) {
  if (room.status !== "waiting") return { error: "游戏已经开始", status: 409 };
  if (room.players.size >= room.maxPlayers && !room.players.has(user.id)) return { error: "房间已满", status: 409 };
  if (room.passwordHash && !(await bcrypt.compare(String(password || ""), room.passwordHash))) return { error: "房间密码错误", status: 401 };
  const wasMember = room.players.has(user.id);
  if (!wasMember)
    room.players.set(user.id, {
      id: user.id,
      username: user.username,
      socket: null,
      alive: false,
      x: 1.5,
      y: 1.5,
      angle: 0,
      keys: {},
      score: 0,
      kills: 0,
      deaths: 0,
      shield: false,
      weapon: "normal",
    });
  // HTTP 加入成功后，新玩家还没有建立 WebSocket；先把最新房间成员列表推给已有连接。
  // 这样房主和其他玩家无需等到下一回合或下一次游戏状态包才看到新成员。
  if (!wasMember) broadcast(room, { type: "room_update", room: publicRoom(room) });
  return { room };
}
export function send(socket, message) {
  if (socket?.readyState === 1) socket.send(JSON.stringify(message));
}
export function broadcast(room, message) {
  for (const player of room.players.values()) send(player.socket, message);
}
export function destroyRoom(room) {
  if (!rooms.has(room.id)) return;
  clearInterval(room.tick);
  clearTimeout(room.nextRoundTimer);
  rooms.delete(room.id);
  for (const player of room.players.values()) {
    const socket = player.socket;
    player.socket = null;
    if (socket?.readyState === 1) socket.close(4001, "room closed by host");
  }
}
function segmentHitsCircle(x1, y1, x2, y2, cx, cy, radius) {
  const dx = x2 - x1,
    dy = y2 - y1,
    lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / lengthSquared)) : 0;
  return Math.hypot(cx - (x1 + dx * t), cy - (y1 + dy * t)) <= radius;
}
function segmentCrossesWall(x1, y1, x2, y2, wall) {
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
function muzzleBlocked(room, player, muzzle) {
  const x = player.x + Math.cos(player.angle) * muzzle,
    y = player.y + Math.sin(player.angle) * muzzle;
  return room.maze.walls.some((wall) => segmentCrossesWall(player.x, player.y, x, y, wall));
}
function positionFree(room, x, y, radius = 0.14) {
  if (x - radius < 0 || y - radius < 0 || x + radius > room.maze.width || y + radius > room.maze.height) return false;
  const wallHalf = 0.045;
  for (const wall of room.maze.walls) {
    const horizontal = wall.y1 === wall.y2,
      distance = horizontal ? Math.abs(y - wall.y1) : Math.abs(x - wall.x1),
      along = horizontal ? x : y,
      start = horizontal ? wall.x1 : wall.y1,
      end = horizontal ? wall.x2 : wall.y2;
    if (distance < radius + wallHalf && along > start - radius && along < end + radius) return false;
  }
  return true;
}
function projectilePositionFree(room, x, y) {
  const radius = GAME.projectileRadius;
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
function spawnRound(room) {
  room.maze = generateMaze();
  room.world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  room.bullets.clear();
  room.pickups = [];
  const cells = floorCells(room.maze),
    edgeCells = cells.filter((c) => c.x < 2.5 || c.x > room.maze.width - 1.5 || c.y < 2.5 || c.y > room.maze.height - 1.5),
    used = [];
  for (const player of room.players.values()) {
    const available = edgeCells.filter((c) => used.every((other) => Math.hypot(other.x - c.x, other.y - c.y) >= 5));
    const pool = available.length ? available : cells.filter((c) => used.every((other) => Math.hypot(other.x - c.x, other.y - c.y) >= 3));
    const spawn = pool.length ? pool[randomInt(pool.length)] : cells[used.length % cells.length] || { x: 1.5, y: 1.5 };
    used.push(spawn);
    Object.assign(player, { x: spawn.x, y: spawn.y, radius: 0.22, angle: 0, keys: {}, alive: Boolean(player.socket), shield: false, weapon: "normal" });
    if (player.alive) {
      player.body = new CANNON.Body({ mass: 1, position: new CANNON.Vec3(player.x, player.y, 0) });
      player.body.linearDamping = 1;
      room.world.addBody(player.body);
    }
  }
  for (let i = 0; i < 3; i++) {
    const c = cells[randomInt(cells.length)];
    room.pickups.push({ id: randomUUID(), type: Math.random() > 0.45 ? "shield" : "homing", x: c.x, y: c.y });
  }
}
function startRoom(room) {
  if (room.status !== "waiting") return;
  if ([...room.players.values()].filter((p) => p.socket).length < 2) {
    broadcast(room, { type: "notice", message: "至少需要两名在线玩家才能开始" });
    return;
  }
  room.status = "playing";
  room.round = 1;
  spawnRound(room);
  broadcast(room, { type: "round_start", room: publicRoom(room), maze: room.maze });
  room.tick = setInterval(() => gameTick(room), 1000 / GAME.tickRate);
}
function endRound(room) {
  if (room.status !== "playing") return;
  room.status = "round_end";
  broadcast(room, { type: "round_end", room: publicRoom(room) });
  clearTimeout(room.nextRoundTimer);
  room.nextRoundTimer = setTimeout(() => {
    if (![...room.players.values()].some((p) => p.socket)) {
      clearInterval(room.tick);
      room.status = "waiting";
      broadcast(room, { type: "room_waiting", room: publicRoom(room) });
      return;
    }
    if (room.maxRounds && room.round >= room.maxRounds) {
      room.status = "finished";
      broadcast(room, { type: "match_end", room: publicRoom(room) });
      return;
    }
    room.status = "playing";
    room.round++;
    spawnRound(room);
    broadcast(room, { type: "round_start", room: publicRoom(room), maze: room.maze });
  }, 2500);
}
function killPlayer(room, victim, killerId = null, bulletId = null) {
  if (!victim.alive) return;
  victim.alive = false;
  victim.deaths++;
  if (killerId && killerId !== victim.id) {
    const killer = room.players.get(killerId);
    if (killer) {
      killer.kills++;
      killer.score++;
    }
  }
  if (victim.body) room.world.removeBody(victim.body);
  broadcast(room, { type: "hit", victimId: victim.id, killerId, bulletId, x: victim.x, y: victim.y });
  if ([...room.players.values()].filter((p) => p.alive).length <= 1) endRound(room);
}
function gameTick(room) {
  if (room.status !== "playing") return;
  const dt = 1 / GAME.tickRate;
  for (const player of room.players.values()) {
    if (!player.alive || !player.body) continue;
    const direction = (player.keys.w ? 1 : 0) - (player.keys.s ? 1 : 0),
      dx = Math.cos(player.angle) * GAME.tankSpeed * dt * direction,
      dy = Math.sin(player.angle) * GAME.tankSpeed * dt * direction;
    if (positionFree(room, player.x + dx, player.y)) player.x += dx;
    if (positionFree(room, player.x, player.y + dy)) player.y += dy;
    player.body.position.set(player.x, player.y, 0);
    player.body.velocity.set(0, 0, 0);
    for (const pickup of room.pickups)
      if (Math.hypot(player.x - pickup.x, player.y - pickup.y) < 0.55) {
        player[pickup.type === "shield" ? "shield" : "weapon"] = true;
        room.pickups = room.pickups.filter((p) => p.id !== pickup.id);
      }
  }
  for (const [id, bullet] of room.bullets) {
    bullet.life -= dt;
    if (bullet.life <= 0) {
      room.bullets.delete(id);
      continue;
    }
    // 每个物理帧再拆成更短的位移，避免快弹跨过墙线或玩家。
    const steps = Math.max(1, Math.ceil((Math.hypot(bullet.vx, bullet.vy) * dt) / GAME.projectileStep)),
      stepDt = dt / steps;
    let removed = false;
    for (let step = 0; step < steps && !removed; step++) {
      const previousX = bullet.x,
        previousY = bullet.y,
        nextX = bullet.x + bullet.vx * stepDt;
      if (projectilePositionFree(room, nextX, bullet.y)) bullet.x = nextX;
      else {
        bullet.vx *= -1;
        bullet.bounces++;
      }
      const nextY = bullet.y + bullet.vy * stepDt;
      if (projectilePositionFree(room, bullet.x, nextY)) bullet.y = nextY;
      else {
        bullet.vy *= -1;
        bullet.bounces++;
      }
      bullet.travelled = (bullet.travelled || 0) + Math.hypot(bullet.x - previousX, bullet.y - previousY);
      for (const player of room.players.values()) {
        if (
          !player.alive ||
          (player.id === bullet.ownerId && bullet.travelled < 0.5) ||
          !segmentHitsCircle(previousX, previousY, bullet.x, bullet.y, player.x, player.y, GAME.tankHitRadius)
        )
          continue;
        room.bullets.delete(id);
        if (player.shield) {
          player.shield = false;
          broadcast(room, { type: "bullet_removed", bulletId: id, reason: "shield" });
        } else killPlayer(room, player, bullet.ownerId, id);
        removed = true;
        break;
      }
    }
  }
  broadcast(room, { type: "projectiles", bullets: [...room.bullets.values()] });
  room.stateFrame++;
  if (room.stateFrame % 2 === 0)
    broadcast(room, {
      type: "state",
      room: publicRoom(room),
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        username: p.username,
        x: p.x,
        y: p.y,
        angle: p.angle,
        alive: p.alive,
        shield: p.shield,
        score: p.score,
        kills: p.kills,
        deaths: p.deaths,
      })),
      bullets: [...room.bullets.values()],
      pickups: room.pickups,
    });
}
export function handleRoomMessage(room, player, message) {
  if (message.type === "input" && player.alive) {
    player.keys = { w: Boolean(message.keys?.w), s: Boolean(message.keys?.s) };
    player.angle = Number(message.angle || 0);
    if (message.fire && [...room.bullets.values()].filter((b) => b.ownerId === player.id).length < GAME.projectileMaxPerPlayer) {
      const bulletId = randomUUID(),
        homing = player.weapon === true,
        muzzle = 0.2;
      player.weapon = "normal";
      if (!muzzleBlocked(room, player, muzzle))
        room.bullets.set(bulletId, {
          id: bulletId,
          ownerId: player.id,
          x: player.x + Math.cos(player.angle) * muzzle,
          y: player.y + Math.sin(player.angle) * muzzle,
          vx: Math.cos(player.angle) * GAME.projectileSpeed,
          vy: Math.sin(player.angle) * GAME.projectileSpeed,
          life: GAME.projectileLife,
          bounces: 0,
          homing,
        });
    }
  }
  if (message.type === "start" && room.ownerId === player.id) startRoom(room);
}
export function attachSocket(room, player, socket) {
  player.socket = socket;
  send(socket, { type: "hello", room: publicRoom(room), playerId: player.id, maze: room.maze });
  socket.on("message", (raw) => {
    try {
      handleRoomMessage(room, player, JSON.parse(raw.toString()));
    } catch {}
  });
  socket.on("close", () => {
    if (!rooms.has(room.id) || player.socket !== socket) return;
    player.socket = null;
    if (player.id === room.ownerId) {
      destroyRoom(room);
      return;
    }
    if (room.status === "playing") killPlayer(room, player);
  });
}
