// 手牌栈：最多 max 张，最后一张是栈顶 = 当前操作对象。只管顺序与上限，不碰渲染。

export function createHand(max) {
  const stack = [];
  return {
    max,
    stack,
    size: () => stack.length,
    top: () => (stack.length ? stack[stack.length - 1] : -1),
    has: (r) => stack.includes(r),
    canPush: () => stack.length < max,
    /** 压入栈顶；满了返回 false */
    push(r) {
      if (stack.length >= max) return false;
      stack.push(r);
      return true;
    },
    /** 弹出栈顶；空栈返回 -1 */
    pop() {
      return stack.length ? stack.pop() : -1;
    },
    /** 把某一张轮换到栈顶（不在手里则不动） */
    rotateTo(r) {
      const i = stack.indexOf(r);
      if (i < 0 || i === stack.length - 1) return false;
      stack.splice(i, 1);
      stack.push(r);
      return true;
    },
    /** 把某一张从手里拿走（幽灵技能归位时用）；不在手里返回 false */
    remove(r) {
      const i = stack.indexOf(r);
      if (i < 0) return false;
      stack.splice(i, 1);
      return true;
    },
    /** 轮换一格：dir > 0 下一张成为栈顶（栈顶挪到栈底）；dir < 0 上一张成为栈顶（栈底挪到栈顶） */
    rotate(dir) {
      if (stack.length < 2) return false;
      if (dir > 0) stack.unshift(stack.pop());
      else stack.push(stack.shift());
      return true;
    },
    /** 清空（重开 / 换一批 / 读档） */
    clear() {
      stack.length = 0;
    },
    /** 按给定顺序重建手牌栈（栈底 → 栈顶）；超出上限的部分丢掉，重复的只留一个 */
    restore(list) {
      stack.length = 0;
      for (const r of list) if (!stack.includes(r) && stack.length < max) stack.push(r);
    },
  };
}
