import { randomInt, randomUUID } from "node:crypto";
import { GAME } from "../config.js";
import { floorCells } from "../maze.js";
import { PICKUP_TYPES } from "./weapons/index.js";

function pickupConfig(room) {
  return GAME.maps[room.mapType]?.pickups || GAME.maps.small.pickups;
}

function availablePickupTypes(room) {
  const counts = new Map();
  for (const pickup of room.pickups) counts.set(pickup.type, (counts.get(pickup.type) || 0) + 1);
  const maxPerType = Math.max(0, Math.floor(pickupConfig(room).maxPerType));
  return PICKUP_TYPES.filter((type) => (counts.get(type) || 0) < maxPerType);
}

function choosePickupLocation(room) {
  const players = [...room.players.values()].filter((player) => player.alive);
  const candidates = floorCells(room.maze).filter(
    (cell) => players.every((player) => Math.hypot(cell.x - player.x, cell.y - player.y) >= 1.05),
  );
  // 优先拉开间距；空间不足时仍使用不同格子，绝不落在玩家脚下。
  let available = candidates.filter(
    (cell) => room.pickups.every((pickup) => Math.hypot(cell.x - pickup.x, cell.y - pickup.y) >= 1.25),
  );
  if (!available.length) {
    available = candidates.filter(
      (cell) => room.pickups.every((pickup) => Math.hypot(cell.x - pickup.x, cell.y - pickup.y) >= 0.75),
    );
  }
  if (!available.length) return null;
  const cell = available[randomInt(available.length)];
  return { id: randomUUID(), x: cell.x, y: cell.y };
}

function spawnPickup(room, location) {
  if (!location || room.pickups.length >= pickupConfig(room).maxCount) return null;
  const availableTypes = availablePickupTypes(room);
  if (!availableTypes.length) return null;
  const pickup = { ...location, type: availableTypes[randomInt(availableTypes.length)] };
  room.pickups.push(pickup);
  return pickup;
}

export function resetPickups(room) {
  const config = pickupConfig(room);
  room.pickups = [];
  room.pickupPreview = null;
  room.pickupSpawnElapsed = 0;
  for (let count = 0; count < config.initialCount; count++) {
    if (!spawnPickup(room, choosePickupLocation(room))) break;
  }
}

export function visiblePickupPreview(room) {
  if (room.status !== "playing" || !room.pickupPreview) return null;
  const config = pickupConfig(room);
  return {
    ...room.pickupPreview,
    duration: Math.min(config.previewDuration, config.spawnInterval),
    remaining: Math.max(0, config.spawnInterval - room.pickupSpawnElapsed),
  };
}

export function tickPickupSpawns(room, dt) {
  if (room.status !== "playing") return;
  const config = pickupConfig(room);
  if (room.pickups.length >= config.maxCount) {
    room.pickupSpawnElapsed = 0;
    room.pickupPreview = null;
    return;
  }
  const previous = room.pickupSpawnElapsed ?? 0;
  room.pickupSpawnElapsed = previous + dt;
  const previewAt = Math.max(0, config.spawnInterval - config.previewDuration);
  // 避免固定步长的浮点误差让刷新晚一个 tick。
  if (!room.pickupPreview && (previous === 0 || previous + 1e-9 < previewAt) &&
      room.pickupSpawnElapsed + 1e-9 >= previewAt && availablePickupTypes(room).length) {
    room.pickupPreview = choosePickupLocation(room);
  }
  if (room.pickupSpawnElapsed + 1e-9 < config.spawnInterval) return;
  room.pickupSpawnElapsed = Math.max(0, room.pickupSpawnElapsed - config.spawnInterval);
  const spawned = spawnPickup(room, room.pickupPreview);
  room.pickupPreview = null;
  if (room.pickups.length >= config.maxCount) room.pickupSpawnElapsed = 0;
  return spawned;
}
