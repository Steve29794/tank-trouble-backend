import { GAME } from "../../config.js";
import { projectileRadius, segmentHitsCircle } from "../physics.js";

const radius = projectileRadius({ kind: "wifi" });

export function pickup(player) {
  player.weapon = "wifi";
  player.weaponAmmo = 1;
}

export function fire({ room, player, launch, projectilePositionFree }) {
  if (player.wifiLocked) return;
  const muzzle = 0.2;
  const angle = player.aimAngle;
  if (!Number.isFinite(angle)) return;
  const x = player.x + Math.cos(angle) * muzzle;
  const y = player.y + Math.sin(angle) * muzzle;
  if (!projectilePositionFree(room, x, y, radius)) return;
  const id = launch(room, player, "wifi", angle, { speed: GAME.wifiSpeed, muzzle });
  if (!id) return;
  room.bullets.get(id).wifiGuided = true;
  player.wifiLocked = true;
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function cooldown() {
  return GAME.normalCooldown;
}

function stopGuidance(bullet, owner) {
  if (!bullet.wifiGuided) return;
  bullet.wifiGuided = false;
  if (owner) owner.wifiLocked = false;
}

export function tickProjectile(room, bullet) {
  if (!bullet.wifiGuided) return;
  const owner = room.players.get(bullet.ownerId);
  if (!owner?.alive) return stopGuidance(bullet, owner);
  if (!Number.isFinite(owner.aimX) || !Number.isFinite(owner.aimY)) return;

  const dx = owner.aimX - bullet.x;
  const dy = owner.aimY - bullet.y;
  if (Math.hypot(dx, dy) <= radius) return stopGuidance(bullet, owner);
  const angle = Math.atan2(dy, dx);
  bullet.aimAngle = angle;
  bullet.vx = Math.cos(angle) * GAME.wifiSpeed;
  bullet.vy = Math.sin(angle) * GAME.wifiSpeed;
}

export function afterProjectileStep(room, bullet, previousX, previousY) {
  if (!bullet.wifiGuided) return;
  const owner = room.players.get(bullet.ownerId);
  if (owner && segmentHitsCircle(previousX, previousY, bullet.x, bullet.y, owner.aimX, owner.aimY, radius)) {
    stopGuidance(bullet, owner);
  }
}

export function onRemove(bullet, room) {
  stopGuidance(bullet, room.players.get(bullet.ownerId));
}
