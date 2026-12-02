import { GAME } from "../../config.js";

export function pickup(player) {
  player.weapon = "gatling";
  player.weaponAmmo = GAME.gatlingAmount;
}

export function fire({ room, player, launch }) {
  launch(room, player, "gatling", player.angle, { speed: GAME.projectileSpeed, muzzle: 0.2 });
  player.weaponAmmo--;
  if (player.weaponAmmo <= 0) player.weapon = "normal";
}

export function ignoresProjectileLimit() {
  return true;
}

export function cooldown() {
  return GAME.gatlingCooldown;
}
