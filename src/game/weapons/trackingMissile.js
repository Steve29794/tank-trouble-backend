import { GAME } from "../../config.js";

export function pickup(player) {
  player.weapon = "tracking";
  player.weaponAmmo = 1;
}

export function fire({ room, player, launch }) {
  launch(room, player, "tracking", player.angle, {
    speed: GAME.trackingSpeed,
    muzzle: 0.2,
    lockDelay: GAME.trackingLockDelay,
  });
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function cooldown() {
  return GAME.normalCooldown;
}

export function tickProjectile(room, bullet, now, dt) {
  bullet.lockDelay -= dt;
  if (bullet.lockDelay > 0) return;
  if (!bullet.targetId || now >= bullet.retargetAt || !room.players.get(bullet.targetId)?.alive) {
    const targets = [...room.players.values()].filter((player) => player.alive);
    if (!targets.length) return;
    const nearest = targets.reduce((best, player) => {
      const distance = Math.hypot(player.x - bullet.x, player.y - bullet.y);
      return !best || distance < best.distance ? { player, distance } : best;
    }, null);
    if (!bullet.targetId || Math.random() < 0.35 || !room.players.get(bullet.targetId)?.alive) bullet.targetId = nearest.player.id;
    bullet.retargetAt = now + 450;
  }
  const target = room.players.get(bullet.targetId);
  if (!target?.alive) return;
  const angle = Math.atan2(target.y - bullet.y, target.x - bullet.x);
  bullet.vx = Math.cos(angle) * GAME.trackingSpeed;
  bullet.vy = Math.sin(angle) * GAME.trackingSpeed;
}
