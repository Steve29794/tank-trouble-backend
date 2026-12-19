import Fastify from "fastify";
import cors from "@fastify/cors";
import jwt from "@fastify/jwt";
import websocket from "@fastify/websocket";
import bcrypt from "bcryptjs";
import "dotenv/config";
import { loadUsers, safeUser, tokenFor, registerUser, authenticateUser, findUser } from "./auth.js";
import { addPlayer, attachSocket, createRoom, publicRoom, rooms } from "./rooms.js";

const app = Fastify({ logger: true });
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "tank-trouble-development-secret";

// 所有需要登录的 HTTP 路由都通过这里验证 JWT。
async function auth(request, reply) {
  try {
    request.user = app.jwt.verify(request.headers.authorization?.replace("Bearer ", "") || "");
  } catch {
    return reply.code(401).send({ error: "未登录或令牌已过期" });
  }
}

await loadUsers();
await app.register(cors, { origin: true });
await app.register(jwt, { secret: JWT_SECRET });
await app.register(websocket);

app.get("/api/health", async () => ({ ok: true }));
app.post("/api/auth/register", async (request, reply) => {
  const result = await registerUser(request.body?.username, request.body?.password);
  if (result.error) return reply.code(result.status).send({ error: result.error });
  return { token: tokenFor(app, result.user), user: safeUser(result.user) };
});
app.post("/api/auth/login", async (request, reply) => {
  const user = await authenticateUser(request.body?.username, request.body?.password);
  if (!user) return reply.code(401).send({ error: "用户名或密码错误" });
  return { token: tokenFor(app, user), user: safeUser(user) };
});
app.get("/api/auth/me", { preHandler: auth }, async (request) => ({ user: safeUser(findUser(request.user.id)) }));
app.get("/api/rooms", { preHandler: auth }, async () => [...rooms.values()].filter((room) => room.status === "waiting").map(publicRoom));
app.post("/api/rooms", { preHandler: auth }, async (request, reply) => {
  const { password, maxRounds, mapType = "small" } = request.body || {};
  if (typeof password !== "string" || password.length < 4 || password.length > 32) return reply.code(400).send({ error: "房间密码需为 4-32 位" });
  if (!["small", "large"].includes(mapType)) return reply.code(400).send({ error: "无效的地图类型" });
  const room = createRoom(request.user.id, request.user.username, { mapType, maxRounds, passwordHash: await bcrypt.hash(password, 10) });
  return { room: publicRoom(room) };
});
app.post("/api/rooms/:roomId/join", { preHandler: auth }, async (request, reply) => {
  const room = rooms.get(request.params.roomId);
  if (!room) return reply.code(404).send({ error: "房间不存在" });
  const result = await addPlayer(room, request.user, request.body?.password);
  if (result.error) return reply.code(result.status).send({ error: result.error });
  return { room: publicRoom(result.room) };
});
app.get("/ws", { websocket: true }, (socket, request) => {
  let payload;
  try {
    payload = app.jwt.verify(request.query?.token || "");
  } catch {
    socket.close(1008, "unauthorized");
    return;
  }
  const room = rooms.get(request.query?.room),
    player = room?.players.get(payload.id);
  if (!room || !player) {
    socket.close(1008, "room");
    return;
  }
  attachSocket(room, player, socket);
});

app
  .listen({ port: PORT, host: "0.0.0.0" })
  .then(() => app.log.info(`Tank Trouble server listening on ${PORT}`))
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });
