// 游戏运行参数集中放在这里，调节手感时不需要在业务代码中到处搜索。
export const GAME = {
  // Prim 生成后随机拆除的内部墙比例：0 保留原迷宫，1 拆除全部内部墙。
  mazeWallRemovalRatio: 0.15,
  tickRate: 30,
  tankSpeed: 1.4,
  projectileSpeed: 2.0,
  projectileLife: 10,
  projectileMaxPerPlayer: 5,
  projectileStep: 0.02,
  projectileRadius: 0.045,
  // 开局拾取物数量、地图上限，以及未满时的补充间隔（秒）。
  pickupInitialCount: 3,
  pickupMaxCount: 6,
  pickupSpawnInterval: 15,
  pickupPreviewDuration: 1.5,
  // 开局遮罩单阶段时长；收缩、停留、展开各使用一次此时长（毫秒）。
  roundRevealPhaseDurationMs: 600,
  // 道具属性
  gatlingCooldown: 0.1,
  gatlingAmount: 15,
  normalCooldown: 0.28,
  fragmentBombFuse: 2.2,
  fragmentCount: 30,
  trapCount: 3,
  trapTriggerRadius: 0.42,
  trapThrowTime: 0.36,
  trapVisibleTime: 0.72,
  shardLife: 2.2,
  wifiSpeed: 1.7,
  // 最大角速度默认 2π rad/s；30 tick/s 下每 tick 最多转 12°。
  wifiTurnRate: Math.PI * 2,
  trackingSpeed: 1.6,
  trackingLockDelay: 2,
  trackingSearchInterval: 0.2,
  // 最大角速度默认 2π rad/s；30 tick/s 下每 tick 最多转 12°。
  trackingTurnRate: Math.PI * 2,
  laserRange: 20,
  laserPreviewRange: 6,
  laserBounces: 6,
  laserSpeed: 10,
  laserVisibleTime: 0.12,
  // 坦克统一圆形碰撞半径，单位为地图格；碰墙和受弹命中共用。
  tankRadius: 0.18,
  // 迷宫墙线的半厚度，碰撞按墙线两侧各扩展此数值计算。
  wallHalfThickness: 0.045,
};
