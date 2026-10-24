import { GAME } from "../../config.js";

export function pickup(player) {
  player.weapon = "normal";
  player.weaponAmmo = 0;
}

export function fire({ room, player, launch }) {
  launch(room, player, "normal", player.angle, { speed: GAME.projectileSpeed, muzzle: 0.2 });
}
