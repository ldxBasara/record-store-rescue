// 物理世界里的静态碰撞体：地板、四面墙、6 个货架（4 面墙架 + 2 个中岛）。
// 离线地震模拟（tools/quake-sim.mjs）与运行时（src/physics/world.js）共用这一份定义，
// 两边不一致的话，运行时载入的预计算布局会对不上。

const T = 1; // 墙 / 地板向外延伸的厚度
const H = 8; // 墙的碰撞高度（比房间高，唱片弹不出去）

/** @returns {Array<{name:string, min:number[], max:number[]}>} 轴对齐长方体（世界坐标） */
export function staticBoxes(layout) {
  const b = layout.bounds;
  const boxes = [
    { name: '地板', min: [b.minX - T, -T, b.minZ - T], max: [b.maxX + T, 0, b.maxZ + T] },
    { name: '后墙', min: [b.minX - T, 0, b.minZ - T], max: [b.maxX + T, H, b.minZ] },
    { name: '前墙', min: [b.minX - T, 0, b.maxZ], max: [b.maxX + T, H, b.maxZ + T] },
    { name: '左墙', min: [b.minX - T, 0, b.minZ], max: [b.minX, H, b.maxZ] },
    { name: '右墙', min: [b.maxX, 0, b.minZ], max: [b.maxX + T, H, b.maxZ] },
  ];
  for (const c of layout.colliders) {
    boxes.push({ name: c.name, min: [c.minX, c.minY, c.minZ], max: [c.maxX, c.maxY, c.maxZ] });
  }
  return boxes;
}
