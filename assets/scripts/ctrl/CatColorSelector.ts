import { Difficulty, PinState, SlotState } from '../data/GameTypes';
import { LevelState } from '../data/LevelState';

/**
 * 新猫盒选色的候选来源范围，数值越大越难。
 * 参考原项目 CatColorRules 的 r_0 ~ r_4：越往后，选色时参考的信息越少。
 */
export enum CatColorScope {
    /** 场上可点（未被遮挡）的钉子 + 缓冲位 + 暂存区；一定选得到能立刻消的颜色 */
    Clickable = 0,
    /** 场上全部钉子（含被遮挡）+ 缓冲位 + 暂存区；颜色存在，但可能要先拆层 */
    Board = 1,
    /** 只看已经拔下来的钉子（缓冲位 + 暂存区） */
    Dropped = 2,
    /** 不看任何钉子，直接按牌堆顺序取 */
    Blind = 3,
}

/**
 * 猫盒选色器：为新上场的猫盒挑一个颜色。
 *
 * 优先规则：
 * 1. 优先选“候选范围内还有钉子”且“当前猫盒还没用过”的颜色；
 * 2. 如果没有，再选候选范围内“还有钉子”的颜色（已被别的猫盒占用也接受）；
 * 3. 最后才从牌堆里按顺序取。
 *
 * 候选范围由调用方按难度传入（见 CatColorScope），初始猫盒固定用 Clickable。
 */
export class CatColorSelector {
    /**
     * 从猫盒颜色队列里取一个颜色。
     * @param state 当前账本，用于查看剩余钉子颜色和当前猫盒颜色
     * @param catColorQueue 猫盒颜色队列，取走的颜色会从数组中移除
     * @param clickableCounts 「可点颜色 → 可点数量」；仅 Clickable 档使用
     * @param scope 候选来源范围，默认最宽松的可点档
     * @returns 颜色编号；没有可用颜色时返回 null
     */
    public static pickNext(
        state: LevelState,
        catColorQueue: number[],
        clickableCounts: Map<number, number>,
        scope: CatColorScope = CatColorScope.Clickable,
    ): number | null {
        const candidates = this.collectCandidateCounts(state, clickableCounts, scope);

        // Blind：不看钉子，直接按牌堆顺序
        if (candidates === null) {
            return catColorQueue.length > 0 ? catColorQueue.shift()! : null;
        }

        const usedByCats = this.collectCatColors(state);

        // 1. 候选范围内还有钉子、且当前猫盒没用过；可凑数量多的优先
        const usable = catColorQueue.filter(
            (colorId) => candidates.has(colorId) && !usedByCats.has(colorId),
        );
        if (usable.length > 0) {
            return this.take(catColorQueue, this.pickMostAvailable(usable, candidates));
        }

        // 2. 候选范围内还有钉子，但当前猫盒已经用过
        const existing = catColorQueue.filter((colorId) => candidates.has(colorId));
        if (existing.length > 0) {
            return this.take(catColorQueue, this.pickMostAvailable(existing, candidates));
        }

        // 3. 兜底：按队列顺序取
        return catColorQueue.length > 0 ? catColorQueue.shift()! : null;
    }

    /** 候选里可用数量最多的颜色；数量相同则保持牌堆顺序（取先出现的） */
    private static pickMostAvailable(
        colorIds: number[],
        counts: Map<number, number>,
    ): number {
        let best = colorIds[0];
        let bestCount = counts.get(best) ?? 0;
        for (const colorId of colorIds) {
            const count = counts.get(colorId) ?? 0;
            if (count > bestCount) {
                best = colorId;
                bestCount = count;
            }
        }
        return best;
    }

    /**
     * 关卡 → 候选范围。分段数值即难度曲线，改动这里就能调整手感。
     * 1~2 关：可点；3~4 关：场上全量；5~7 关：只看已拔下；8 关起：纯牌堆。
     */
    public static getScopeForLevel(level: number): CatColorScope {
        if (level <= 2) {
            return CatColorScope.Clickable;
        }
        if (level <= 4) {
            return CatColorScope.Board;
        }
        if (level <= 7) {
            return CatColorScope.Dropped;
        }
        return CatColorScope.Blind;
    }

    /** 玩家选择的难度 → 候选范围；Dropped 档不对外开放，只作为关卡曲线的中间档 */
    public static getScopeForDifficulty(difficulty: Difficulty): CatColorScope {
        switch (difficulty) {
            case Difficulty.Easy:
                return CatColorScope.Clickable;
            case Difficulty.Normal:
                return CatColorScope.Board;
            default:
                return CatColorScope.Blind;
        }
    }

    /** 进关时的默认难度：由关卡曲线决定，Dropped / Blind 都归到困难 */
    public static getDefaultDifficulty(level: number): Difficulty {
        const scope = this.getScopeForLevel(level);
        if (scope === CatColorScope.Clickable) {
            return Difficulty.Easy;
        }
        if (scope === CatColorScope.Board) {
            return Difficulty.Normal;
        }
        return Difficulty.Hard;
    }

    /**
     * 收集当前难度档允许参考的钉子颜色：
     * - Clickable：场上可点（未被遮挡）的钉子；
     * - Board：场上全部钉子，不管是否被遮挡；
     * - Dropped：不参考场上的钉子。
     * 三档都会算上缓冲位 / 暂存区里已经拔下来、随时可匹配的钉子。
     * Blind 不看钉子，返回 null 表示直接走牌堆顺序。
     *
     * 返回值是「颜色 → 当前能凑到的钉子数」，数量多的颜色更容易装满一盒。
     */
    private static collectCandidateCounts(
        state: LevelState,
        clickableCounts: Map<number, number>,
        scope: CatColorScope,
    ): Map<number, number> | null {
        if (scope === CatColorScope.Blind) {
            return null;
        }

        const counts = new Map<number, number>();
        const add = (colorId: number, amount: number) => {
            counts.set(colorId, (counts.get(colorId) ?? 0) + amount);
        };

        if (scope === CatColorScope.Clickable) {
            for (const [colorId, count] of clickableCounts) {
                add(colorId, count);
            }
        } else if (scope === CatColorScope.Board) {
            for (const pin of state.pins) {
                if (pin.state === PinState.OnBoard) {
                    add(pin.colorId, 1);
                }
            }
        }

        for (const pin of state.pins) {
            if (pin.state === PinState.InBuffer || pin.state === PinState.InBucket) {
                add(pin.colorId, 1);
            }
        }
        return counts;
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
