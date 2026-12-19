import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import * as CANNON from "cannon-es";
import { floorCells, generateMaze } from "./maze.js";
import { GAME } from "./config.js";
import { startGameLoop, stopGameLoop, runGameTick } from "./game/gameLoop.js";
import { resetPickups, visiblePickupPreview } from "./game/pickups.js";
import {
  fireWeapon,
  pickupWeapon,
  tickProjectile,
  afterProjectileStep,
  onProjectileRemoved,
  onProjectileHit,
  projectileLimitIgnored,
  tickTraps,
  visibleTraps,
  detonateProjectile,
  tickLasers,
  laserAimStates,
  useTrap,
} from "./game/weapons/index.js";
import { muzzleBlocked, positionFree, projectilePositionFree, projectileRadius, segmentHitsTank } from "./game/physics.js";
import { broadcastLasers } from "./game/weapons/laser.js";

export const rooms = new Map();
const PLAYER_COLORS = ["#d1a82d", "#4f8edb", "#d65f5f", "#48a878", "#9b70c7", "#df8b3d", "#3aa6a6", "#c65b9f"];
const MAX_FAKE_PLAYERS = 40;

function nextPlayerColor(room) {
  const used = new Set([...room.players.values()].map((player) => player.color));
  const available = PLAYER_COLORS.filter((color) => !used.has(color));
  return (available.length ? available : PLAYER_COLORS)[randomInt(available.length || PLAYER_COLORS.length)];
}

function newPlayer(id, username, color) {
  return {
    id,
    username,
    isFake: false,
    color,
    socket: null,
    alive: false,
    x: 1.5,
    y: 1.5,
    angle: 0,
    keys: {},
    score: 0,
    kills: 0,
    deaths: 0,
    weapon: "normal",
    weaponAmmo: 0,
    trapAmmo: 0,
    nextFireAt: 0,
    wifiLocked: false,
    aimAngle: 0,
    aimX: 1.5,
    aimY: 1.5,
  };
}

export function publicRoom(room) {
  return {
    id: room.id,
    ownerId: room.ownerId,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    mapType: room.mapType,
    maxPlayers: room.maxPlayers,
    requiresPassword: Boolean(room.passwordHash),
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      username: p.username,
      color: p.color,
      weapon: p.weapon,
      weaponAmmo: p.weaponAmmo,
      trapAmmo: p.trapAmmo,
      alive: p.alive,
      score: p.score,
      kills: p.kills,
      deaths: p.deaths,
      kd: p.deaths ? Number((p.kills / p.deaths).toFixed(2)) : p.kills,
      connected: Boolean(p.socket) || Boolean(p.isFake),
      fake: Boolean(p.isFake),
    })),
  };
}

export function createRoom(ownerId, ownerName, settings = {}) {
  const id = String(randomInt(100000, 1000000));
  const mapType = settings.mapType === "large" ? "large" : "small";
  const room = {
    id,
    ownerId,
    ownerName,
    passwordHash: settings.passwordHash,
    status: "waiting",
    mapType,
    maxPlayers: GAME.maps[mapType].maxPlayers,
    round: 0,
    maxRounds: Number(settings.maxRounds || 0),
    maze: null,
    players: new Map(),
    fakePlayerSequence: 0,
    bullets: new Map(),
    traps: [],
    lasers: new Map(),
    pickups: [],
    pickupPreview: null,
    pickupSpawnElapsed: 0,
    world: null,
    tick: null,
    nextRoundTimer: null,
    stateFrame: 0,
  };
  room.players.set(ownerId, newPlayer(ownerId, ownerName, nextPlayerColor(room)));
  rooms.set(id, room);
  return room;
}

export async function addPlayer(room, user, password) {
  if (room.status !== "waiting") return { error: "游戏已经开始", status: 409 };
  if (room.players.size >= room.maxPlayers && !room.players.has(user.id)) return { error: "房间已满", status: 409 };
  if (room.passwordHash && !(await bcrypt.compare(String(password || ""), room.passwordHash))) return { error: "房间密码错误", status: 401 };
  if (!room.players.has(user.id)) {
    room.players.set(user.id, newPlayer(user.id, user.username, nextPlayerColor(room)));
    broadcast(room, { type: "room_update", room: publicRoom(room) });
  }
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
  stopGameLoop(room);
  clearTimeout(room.nextRoundTimer);
  rooms.delete(room.id);
  for (const player of room.players.values()) {
    const socket = player.socket;
    player.socket = null;
    if (socket?.readyState === 1) socket.close(4001, "room closed by host");
  }
}

function spawnRound(room) {
  const map = GAME.maps[room.mapType] || GAME.maps.small;
  room.maze = generateMaze(map.width, map.height, map.wallRemovalRatio);
  room.world = new CANNON.World({ gravity: new CANNON.Vec3(0, 0, 0) });
  room.bullets.clear();
  room.traps = [];
  room.lasers.clear();
  room.pickups = [];
  const cells = floorCells(room.maze);
  const edgeCells = cells.filter((cell) => cell.x < 2.5 || cell.x > room.maze.width - 1.5 || cell.y < 2.5 || cell.y > room.maze.height - 1.5);
  const used = [];

  for (const player of room.players.values()) {
    const available = edgeCells.filter((cell) => used.every((other) => Math.hypot(other.x - cell.x, other.y - cell.y) >= 5));
    const pool = available.length ? available : cells.filter((cell) => used.every((other) => Math.hypot(other.x - cell.x, other.y - cell.y) >= 3));
    const spawn = pool.length ? pool[randomInt(pool.length)] : cells[used.length % cells.length] || { x: 1.5, y: 1.5 };
    used.push(spawn);
    Object.assign(player, {
      x: spawn.x,
      y: spawn.y,
      angle: 0,
      keys: {},
      alive: Boolean(player.socket || player.isFake),
      controlsReady: Boolean(player.isFake),
      weapon: "normal",
      weaponAmmo: 0,
      trapAmmo: 0,
      nextFireAt: 0,
      wifiLocked: false,
      aimAngle: 0,
      aimX: spawn.x + 1,
      aimY: spawn.y,
    });
    if (player.alive && !player.isFake) {
      player.body = new CANNON.Body({ mass: 1, position: new CANNON.Vec3(player.x, player.y, 0) });
      player.body.linearDamping = 1;
      room.world.addBody(player.body);
    }
  }

  resetPickups(room);
}

// 等待客户端遮罩动画结束
function roundStartMessage(room) {
  return {
    type: "round_start",
    room: publicRoom(room),
    maze: room.maze,
    revealPhaseDurationMs: GAME.roundRevealPhaseDurationMs,
    spawns: [...room.players.values()].filter((player) => player.alive).map(({ id, x, y }) => ({ id, x, y })),
  };
}

function prepareRound(room) {
  spawnRound(room);
  room.controlsUnlockAt = Date.now() + GAME.roundRevealPhaseDurationMs * 3;
  room.players.forEach((player) => {
    player.keys = {};
    player.controlsReady = Boolean(player.isFake);
  });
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
  if ([...room.players.values()].filter((player) => player.alive).length <= 1) endRound(room);
}

function broadcastState(room) {
  broadcast(room, {
    type: "state",
    room: publicRoom(room),
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      username: p.username,
      color: p.color,
      x: p.x,
      y: p.y,
      angle: p.angle,
      alive: p.alive,
      weapon: p.weapon,
      weaponAmmo: p.weaponAmmo,
      trapAmmo: p.trapAmmo,
      score: p.score,
      kills: p.kills,
      deaths: p.deaths,
    })),
    laserAims: laserAimStates(room),
    bullets: [...room.bullets.values()],
    pickups: room.pickups,
    pickupPreview: visiblePickupPreview(room),
    traps: visibleTraps(room),
  });
}

function broadcastProjectiles(room) {
  broadcast(room, { type: "projectiles", bullets: [...room.bullets.values()] });
}

function tick(room) {
  runGameTick(room, {
    positionFree,
    projectilePositionFree,
    projectileRadius,
    segmentHitsTank,
    pickupWeapon,
    broadcastPickupSpawn: (activeRoom, pickup) => broadcast(activeRoom, { type: "pickup_spawn", pickup }),
    tickTraps: (activeRoom, dt) => tickTraps(activeRoom, dt),
    tickProjectile,
    afterProjectileStep,
    onProjectileRemoved,
    onProjectileHit: (activeRoom, bullet, victim) => onProjectileHit(activeRoom, bullet, victim, { killPlayer }),
    detonateProjectile,
    tickLasers: (activeRoom, dt) => tickLasers(activeRoom, dt, { broadcast, killPlayer, segmentHitsTank }),
    broadcastProjectiles,
    broadcastState,
    now: Date.now() / 1000,
  });
}

function startRoom(room, singlePlayer = false) {
  if (room.status !== "waiting") return;
  const minimumPlayers = singlePlayer ? 1 : 2;
  if ([...room.players.values()].filter((player) => player.socket?.readyState === 1).length < minimumPlayers) {
    broadcast(room, { type: "notice", message: singlePlayer ? "至少需要一名在线玩家才能开始" : "至少需要两名在线玩家才能开始" });
    return;
  }
  prepareRound(room);
  room.status = "playing";
  room.round = 1;
  broadcast(room, roundStartMessage(room));
  broadcastState(room);
  startGameLoop(room, tick);
}

function endRound(room) {
  if (room.status !== "playing") return;
  room.status = "round_end";
  broadcast(room, { type: "round_end", room: publicRoom(room) });
  clearTimeout(room.nextRoundTimer);
  room.nextRoundTimer = setTimeout(() => {
    if (![...room.players.values()].some((player) => player.socket)) {
      stopGameLoop(room);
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
    prepareRound(room);
    broadcast(room, roundStartMessage(room));
  }, 2500);
}

export function handleRoomMessage(room, player, message) {
  if (message.type === "spawn_fake_player") {
    if (room.ownerId !== player.id) {
      send(player.socket, { type: "notice", message: "只有房主可以添加测试玩家" });
      return;
    }
    if (room.status !== "waiting" && room.status !== "playing") {
      send(player.socket, { type: "notice", message: "当前阶段不能添加测试玩家" });
      return;
    }
    const fakeCount = [...room.players.values()].filter((item) => item.isFake).length;
    if (room.players.size >= room.maxPlayers) {
      send(player.socket, { type: "notice", message: `房间已满（${room.maxPlayers} 人）` });
      return;
    }
    if (fakeCount >= MAX_FAKE_PLAYERS) {
      send(player.socket, { type: "notice", message: `测试玩家已达到上限（${MAX_FAKE_PLAYERS}）` });
      return;
    }
    room.fakePlayerSequence++;
    const fakeId = `fake-${room.id}-${room.fakePlayerSequence}`;
    const fakePlayer = newPlayer(fakeId, `测试玩家 ${room.fakePlayerSequence}`, nextPlayerColor(room));
    fakePlayer.isFake = true;

    if (room.status === "playing" && room.maze) {
      const occupied = [...room.players.values()].filter((item) => item.alive);
      const cell = floorCells(room.maze)
        .filter((candidate) => occupied.every((item) => Math.hypot(candidate.x - item.x, candidate.y - item.y) >= 1.2))
        .sort(() => Math.random() - 0.5)[0];
      if (!cell) {
        send(player.socket, { type: "notice", message: "地图没有足够空位添加测试玩家" });
        return;
      }
      Object.assign(fakePlayer, {
        x: cell.x,
        y: cell.y,
        alive: true,
        aimX: cell.x + 1,
        aimY: cell.y,
      });
    }

    room.players.set(fakeId, fakePlayer);
    broadcast(room, { type: "room_update", room: publicRoom(room) });
    return;
  }

  if (message.type === "start" || message.type === "start_solo") {
    if (room.ownerId !== player.id) {
      send(player.socket, { type: "notice", message: "只有房主可以开始游戏" });
      return;
    }
    startRoom(room, message.type === "start_solo");
    return;
  }
  if (message.type === "round_ready" && room.status === "playing" && player.alive) {
    player.controlsReady = true;
    return;
  }
  if (message.type === "input" && player.alive) {
    if (!player.controlsReady || Date.now() < (room.controlsUnlockAt || 0)) return;
    player.keys = { w: Boolean(message.keys?.w), s: Boolean(message.keys?.s) };
    const aimX = Number(message.aimX);
    const aimY = Number(message.aimY);
    const requestedAngle = Number.isFinite(aimX) && Number.isFinite(aimY) ? Math.atan2(aimY - player.y, aimX - player.x) : Number(message.aimAngle ?? message.angle ?? 0);
    player.aimAngle = requestedAngle;
    player.aimX = Number.isFinite(aimX) ? aimX : player.x + Math.cos(requestedAngle);
    player.aimY = Number.isFinite(aimY) ? aimY : player.y + Math.sin(requestedAngle);
    if (!player.wifiLocked && positionFree(room, player, player.x, player.y, requestedAngle)) player.angle = requestedAngle;
    if (message.placeTrap) useTrap(room, player, { projectilePositionFree });
    if (message.fire)
      fireWeapon(room, player, Date.now() / 1000, {
        muzzleBlocked,
        projectilePositionFree,
        broadcastLasers: (activeRoom) => broadcastLasers(activeRoom, (message) => broadcast(activeRoom, message)),
      });
  }
}

export function attachSocket(room, player, socket) {
  player.socket = socket;
  send(socket, { type: "hello", room: publicRoom(room), playerId: player.id, maze: room.maze });
  broadcast(room, { type: "room_update", room: publicRoom(room) });
  socket.on("message", (raw) => {
    try {
      handleRoomMessage(room, player, JSON.parse(raw.toString()));
    } catch (error) {
      console.error("Room message failed", { roomId: room.id, playerId: player.id, error });
      send(socket, { type: "notice", message: "房间操作失败，请查看后端日志后重试" });
    }
  });
  socket.on("close", () => {
    if (!rooms.has(room.id) || player.socket !== socket) return;
    player.socket = null;
    if (player.id === room.ownerId) {
      destroyRoom(room);
      return;
    }
    broadcast(room, { type: "room_update", room: publicRoom(room) });
    if (room.status === "playing") killPlayer(room, player);
  });
}
