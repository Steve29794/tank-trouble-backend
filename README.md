# 坦克动荡后端

采用 Fastify 框架，TypeScript，使用 CANNON-ES 物理引擎

通过 JWT 鉴权实现简单登录注册功能，WebSocket 通信实现玩家之间的联机

IP: 0.0.0.0 端口: 33300

## 算法

迷宫生成：Prim

WIFI 弹：制导期间跟随发射者的鼠标指针，坦克周围发出扩散渐隐的圆环。弹体触到指针后解除制导，保持当前方向继续飞行。

追踪导弹：发射后先直飞并可反弹，2 秒后用 A* 绕墙，追踪路线最短的存活坦克（含发射者）。每 0.2 秒按 tick 更新目标和路径。
寻路使用 `maze.js` 提供的墙体通行关系。

## 测试

```bash
node --test
```

## 安装

```bash
pnpm install
```

## 启动服务器

将会在 `http://localhost:33300` 上启动服务器:

启动测试服务器：

```bash
pnpm dev
```

正常启动：

```bash
pnpm start
```
