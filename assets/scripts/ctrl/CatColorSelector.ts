import { PinState, SlotState } from '../data/GameTypes';
import { LevelState } from '../data/LevelState';

/**
 * 猫盒选色器：为新上场的猫盒挑一个颜色。
 *
 * 优先规则：
 * 1. 优先选“场上/缓冲位/暂存区还有钉子”且“当前猫盒还没用过”的颜色；
 * 2. 如果没有，再选队列里“还有钉子”的颜色；
 * 3. 最后才从队列里按顺序取。
 */
export class CatColorSelector {
    /**
     * 从猫盒颜色队列里取一个颜色。
     * @param state 当前账本，用于查看剩余钉子颜色和当前猫盒颜色
     * @param catColorQueue 猫盒颜色队列，取走的颜色会从数组中移除
     * @returns 颜色编号；没有可用颜色时返回 null
     */
    public static pickNext(
        state: LevelState,
        catColorQueue: number[],
        clickableColors: Set<number>,
    ): number | null {
        const remainingColors = this.collectRemainingColors(state, clickableColors);
        const usedByCats = this.collectCatColors(state);

        // 1. 还有钉子、且当前猫盒没用过
        const usable = catColorQueue.filter(
            (colorId) => remainingColors.has(colorId) && !usedByCats.has(colorId),
        );
        if (usable.length > 0) {
            return this.take(catColorQueue, usable[0]);
        }

        // 2. 还有钉子，但当前猫盒已经用过
        const existing = catColorQueue.find((colorId) => remainingColors.has(colorId));
        if (existing !== undefined) {
            return this.take(catColorQueue, existing);
        }

        // 3. 兜底：按队列顺序取
        return catColorQueue.length > 0 ? catColorQueue.shift()! : null;
    }

    /**
     * 收集玩家当前"能处理"的钉子颜色：
     * - 能点（可见、未被遮挡）的场上钉子颜色；
     * - 缓冲位 / 暂存区里已经拔下来、随时可匹配的钉子颜色。
     * 被上层板材遮挡、暂时够不到的钉子不参与，避免选出玩家无法立即消除的颜色。
     */
    private static collectRemainingColors(
        state: LevelState,
        clickableColors: Set<number>,
    ): Set<number> {
        const colors = new Set<number>(clickableColors);
        for (const pin of state.pins) {
            if (pin.state === PinState.InBuffer || pin.state === PinState.InBucket) {
                colors.add(pin.colorId);
            }
        }
        return colors;
    }

    /** 收集当前正在使用的猫盒颜色（锁定和已完成的猫盒不算） */
    private static collectCatColors(state: LevelState): Set<number> {
        const colors = new Set<number>();
        for (const cat of state.cats) {
            if (cat.state !== SlotState.Locked && cat.state !== SlotState.Done) {
                colors.add(cat.colorId);
            }
        }
        return colors;
    }

    /** 从队列中移除指定颜色（只移除第一个） */
    private static take(queue: number[], colorId: number): number {
        const index = queue.indexOf(colorId);
        if (index >= 0) {
            queue.splice(index, 1);
        }
        return colorId;
    }
}
