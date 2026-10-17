import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const dataDir = new URL("../.data/", import.meta.url);
const usersFile = new URL("../.data/users.json", import.meta.url);
let users = {};

// 启动时加载账户文件；文件损坏时使用空账户表继续启动。
export async function loadUsers() {
  await mkdir(dataDir, { recursive: true });
  if (!existsSync(usersFile)) await writeFile(usersFile, "{}");
  try {
    users = JSON.parse(await readFile(usersFile, "utf8"));
  } catch {
    users = {};
  }
}
async function saveUsers() {
  await writeFile(usersFile, JSON.stringify(users, null, 2));
}
export function safeUser(user) {
  return { id: user.id, username: user.username, createdAt: user.createdAt };
}
export function tokenFor(app, user) {
  return app.jwt.sign({ id: user.id, username: user.username });
}
export async function registerUser(username, password) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username || "") || !/^.{6,}$/.test(password || "")) return { error: "用户名需为 3-20 位字母、数字或下划线，密码至少 6 位", status: 400 };
  if (Object.values(users).some((user) => user.username.toLowerCase() === username.toLowerCase())) return { error: "用户名已存在", status: 409 };
  const user = { id: randomUUID(), username, passwordHash: await bcrypt.hash(password, 10), createdAt: new Date().toISOString() };
  users[user.id] = user;
  await saveUsers();
  return { user };
}
export async function authenticateUser(username, password) {
  const user = Object.values(users).find((item) => item.username.toLowerCase() === String(username || "").toLowerCase());
  return user && (await bcrypt.compare(password || "", user.passwordHash)) ? user : null;
}
export function findUser(id) {
  return users[id];
}
