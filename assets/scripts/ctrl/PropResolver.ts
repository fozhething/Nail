import { PinColorChange, PinMove, PinState } from '../data/GameTypes';
import { LevelState } from '../data/LevelState';

/**
 * 道具规则计算器：只读账本、只返回方案，不修改任何数据。
 *
 * 与 LevelColorInitializer 同一定位——纯计算放在这里，
 * 真正写账本统一由 LevelController 完成。
 */
export class PropResolver {
    /**
     * 刷新钉子：把场上（OnBoard）钉子的颜色重新分配到这些钉子上。
     * 颜色的多重集保持不变，只打乱位置，避免刷新自己造出无法凑齐的颜色。
     * 只返回真正换了颜色的项；少于 2 颗或颜色完全相同时返回空数组。
     */
    public static planRefreshPins(state: LevelState): PinColorChange[] {
        const onBoard = state.pins.filter((pin) => pin.state === PinState.OnBoard);
        if (onBoard.length < 2) {
            return [];
        }

        const colors = onBoard.map((pin) => pin.colorId);
        // Fisher-Yates 洗牌
        for (let i = colors.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = colors[i];
            colors[i] = colors[j];
            colors[j] = temp;
        }

        const changes: PinColorChange[] = [];
        for (let i = 0; i < onBoard.length; i++) {
            if (onBoard[i].colorId !== colors[i]) {
                changes.push({ pinId: onBoard[i].id, colorId: colors[i] });
            }
        }
        return changes;
    }

    /** 加孔位：第一个锁定的缓冲位编号；没有则返回 null */
    public static findBufferToUnlock(state: LevelState): number | null {
        const buffer = state.buffers.find((item) => item.locked);
        return buffer ? buffer.id : null;
    }

    /**
     * 打开盒子：优先解锁玩家点击的那个猫盒；
     * 编号无效（0 或点错）时退回第一个锁定的猫盒。没有锁定猫盒返回 null。
     */
    public static findCatToUnlock(state: LevelState, catId: number): number | null {
        const target = state.cats.find((cat) => cat.id === catId && cat.locked);
        if (target) {
            return target.id;
        }
        const first = state.cats.find((cat) => cat.locked);
        return first ? first.id : null;
    }

    /** 清理钉子：缓冲位里所有钉子的落点清单，落点为暂存区 */
    public static collectBufferClearMoves(state: LevelState): PinMove[] {
        const moves: PinMove[] = [];
        for (const buffer of state.buffers) {
            if (buffer.pinId === null) {
                continue;
            }
            moves.push({
                pinId: buffer.pinId,
                placement: { kind: 'bucket', id: 1, index: moves.length },
            });
        }
        return moves;
    }
}
