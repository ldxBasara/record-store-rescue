// 唱片状态：M2 只有地面与手牌；M3 起加槽位正确 / 槽位错误；v0.3.0 起加「在唱片机里」。
// 状态值只增不改（存档里存的是这个字节），所以新状态只能往后加。

export const GROUND = 0; // 在地上（或飞行 / 刚丢下）
export const IN_HAND = 1; // 在手牌栈里
export const SLOT_OK = 2; // 在槽位里，且是正确槽位（M3）
export const SLOT_BAD = 3; // 在槽位里，但是错放（M3）
export const IN_TURNTABLE = 4; // 在唱片机里（v0.3.0）：不在物理世界、不在架上、不在手牌里
