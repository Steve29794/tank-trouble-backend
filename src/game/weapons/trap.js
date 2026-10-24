import { randomUUID } from "node:crypto";
import { GAME } from "../../config.js";

export function pickup(player) {
  player.trapAmmo = GAME.trapCount;
}

export function fire({ room, player, projectilePositionFree }) {
  if (player.trapAmmo <= 0) return;
  player.trapAmmo--;
  const angle = player.angle;
  let distance = 0.95;
  while (distance > 0.2 && !projectilePositionFree(room, player.x + Math.cos(angle) * distance, player.y + Math.sin(angle) * distance)) {
    distance -= 0.1;
  }
  const targetX = player.x + Math.cos(angle) * distance;
  const targetY = player.y + Math.sin(angle) * distance;
  const startX = player.x + Math.cos(angle) * 0.22;
  const startY = player.y + Math.sin(angle) * 0.22;
  room.traps.push({
    id: randomUUID(),
    ownerId: player.id,
    x: startX,
    y: startY,
    startX,
    startY,
    targetX,
    targetY,
    flightTime: GAME.trapThrowTime,
    age: 0,
    armTime: GAME.trapThrowTime + 0.35,
    occupants: [],
  });
}

export function cooldown() {
  return GAME.normalCooldown;
}

export function tick(room, dt, { spawnShards }) {
  for (const trap of [...room.traps]) {
    trap.age += dt;
    if (trap.age < trap.flightTime) {
      const progress = trap.age / trap.flightTime;
      const eased = 1 - (1 - progress) ** 2;
      trap.x = trap.startX + (trap.targetX - trap.startX) * eased;
      trap.y = trap.startY + (trap.targetY - trap.startY) * eased;
    }
    trap.armTime -= dt;
    const previousOccupants = new Set(trap.occupants);
    const currentOccupants = [...room.players.values()]
      .filter((player) => player.alive && Math.hypot(player.x - trap.x, player.y - trap.y) <= GAME.trapTriggerRadius)
      .map((player) => player.id);
    const released = [...previousOccupants].some((id) => !currentOccupants.includes(id));
    trap.occupants = currentOccupants;
    if (trap.armTime > 0 || !released) continue;
    room.traps = room.traps.filter((item) => item.id !== trap.id);
    spawnShards(room, trap.x, trap.y, trap.ownerId);
  }
}

export function visibleState(room) {
  return room.traps
    .filter((trap) => trap.age < GAME.trapVisibleTime)
    .map((trap) => ({
      id: trap.id,
      x: trap.x,
      y: trap.y,
      opacity: trap.age < trap.flightTime ? 1 : Math.max(0, 1 - (trap.age - trap.flightTime) / Math.max(0.01, GAME.trapVisibleTime - trap.flightTime)),
    }));
}
