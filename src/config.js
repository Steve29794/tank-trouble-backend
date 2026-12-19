// 游戏运行参数集中放在这里，调节手感时不需要在业务代码中到处搜索。
export const GAME = {
  // 两种房间地图尺寸与人数上限；大地图给 20 人预留足够的出生区域。
  maps: {
    small: {
      width: 11,
      height: 8,
      maxPlayers: 8,
      wallRemovalRatio: 0.15,
      pickups: { initialCount: 3, maxCount: 6, maxPerType: 1, spawnInterval: 15, previewDuration: 1.5 },
    },
    large: {
      width: 21,
      height: 10,
      maxPlayers: 20,
      wallRemovalRatio: 0.25,
      pickups: { initialCount: 6, maxCount: 12, maxPerType: 2, spawnInterval: 10, previewDuration: 1.5 },
    },
  },
  tickRate: 30,
  tankSpeed: 1.4,
  projectileSpeed: 2.0,
  projectileLife: 10,
  projectileMaxPerPlayer: 5,
  projectileStep: 0.02,
  projectileRadius: 0.045,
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
