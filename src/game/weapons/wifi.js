import { GAME } from "../../config.js";

export function pickup(player) {
  player.weapon = "wifi";
  player.weaponAmmo = 1;
}

export function fire({ room, player, launch }) {
  launch(room, player, "wifi", player.aimAngle, { speed: GAME.wifiSpeed, muzzle: 0.2 });
  player.wifiLocked = true;
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function cooldown() {
  return GAME.normalCooldown;
}

export function tickProjectile(bullet, owner) {
  const angle = owner && Number.isFinite(owner.aimX) && Number.isFinite(owner.aimY) ? Math.atan2(owner.aimY - bullet.y, owner.aimX - bullet.x) : (bullet.aimAngle ?? 0);
  bullet.aimAngle = angle;
  bullet.vx = Math.cos(angle) * GAME.wifiSpeed;
  bullet.vy = Math.sin(angle) * GAME.wifiSpeed;
}

export function onRemove(bullet, room) {
  const owner = room.players.get(bullet.ownerId);
  if (owner) owner.wifiLocked = false;
}
