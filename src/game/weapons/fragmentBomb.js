import { randomUUID } from "node:crypto";
import { GAME } from "../../config.js";

export function pickup(player) {
  player.weapon = "fragmentBomb";
  player.weaponAmmo = 1;
}

export function fire({ room, player, now, launch, detonate }) {
  const active = [...room.bullets.entries()].find(([, bullet]) => bullet.ownerId === player.id && bullet.kind === "fragmentBomb");
  if (active) {
    detonate(room, active[0], active[1]);
    return;
  }
  launch(room, player, "fragmentBomb", player.angle, {
    speed: GAME.projectileSpeed * 0.75,
    muzzle: 0.29,
    fuse: GAME.fragmentBombFuse,
  });
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function cooldown() {
  return GAME.normalCooldown;
}

export function onDetonate(room, bullet, { spawnShards }) {
  spawnShards(room, bullet.x, bullet.y, bullet.ownerId);
}

export function onHit(room, bullet, { spawnShards }) {
  spawnShards(room, bullet.x, bullet.y, bullet.ownerId);
}

export function spawnShards(room, x, y, ownerId) {
  for (let i = 0; i < GAME.fragmentCount; i++) {
    const angle = (Math.PI * 2 * i) / GAME.fragmentCount + (Math.random() - 0.5) * 0.12;
    const speed = 2.2 + Math.random() * 1.8;
    const id = randomUUID();
    room.bullets.set(id, {
      id,
      ownerId,
      kind: "shard",
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle,
      life: GAME.shardLife,
      bounces: 0,
      travelled: 0,
    });
  }
}
