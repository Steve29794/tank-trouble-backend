import { randomInt, randomUUID } from "node:crypto";
import { GAME } from "../config.js";
import { floorCells } from "../maze.js";
import { PICKUP_TYPES } from "./weapons/index.js";

function missingPickupTypes(room) {
  const presentTypes = new Set(room.pickups.map((pickup) => pickup.type));
  return PICKUP_TYPES.filter((type) => !presentTypes.has(type));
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
  if (!location || room.pickups.length >= GAME.pickupMaxCount) return null;
  const availableTypes = missingPickupTypes(room);
  if (!availableTypes.length) return null;
  const pickup = { ...location, type: availableTypes[randomInt(availableTypes.length)] };
  room.pickups.push(pickup);
  return pickup;
}

export function resetPickups(room) {
  room.pickups = [];
  room.pickupPreview = null;
  room.pickupSpawnElapsed = 0;
  for (let count = 0; count < GAME.pickupInitialCount; count++) {
    if (!spawnPickup(room, choosePickupLocation(room))) break;
  }
}

export function visiblePickupPreview(room) {
  if (room.status !== "playing" || !room.pickupPreview) return null;
  return {
    ...room.pickupPreview,
    duration: Math.min(GAME.pickupPreviewDuration, GAME.pickupSpawnInterval),
    remaining: Math.max(0, GAME.pickupSpawnInterval - room.pickupSpawnElapsed),
  };
}

export function tickPickupSpawns(room, dt) {
  if (room.status !== "playing") return;
  if (room.pickups.length >= GAME.pickupMaxCount) {
    room.pickupSpawnElapsed = 0;
    room.pickupPreview = null;
    return;
  }
  const previous = room.pickupSpawnElapsed ?? 0;
  room.pickupSpawnElapsed = previous + dt;
  const previewAt = Math.max(0, GAME.pickupSpawnInterval - GAME.pickupPreviewDuration);
  // 避免固定步长的浮点误差让刷新晚一个 tick。
  if (!room.pickupPreview && (previous === 0 || previous + 1e-9 < previewAt) &&
      room.pickupSpawnElapsed + 1e-9 >= previewAt && missingPickupTypes(room).length) {
    room.pickupPreview = choosePickupLocation(room);
  }
  if (room.pickupSpawnElapsed + 1e-9 < GAME.pickupSpawnInterval) return;
  room.pickupSpawnElapsed = Math.max(0, room.pickupSpawnElapsed - GAME.pickupSpawnInterval);
  const spawned = spawnPickup(room, room.pickupPreview);
  room.pickupPreview = null;
  if (room.pickups.length >= GAME.pickupMaxCount) room.pickupSpawnElapsed = 0;
  return spawned;
}
