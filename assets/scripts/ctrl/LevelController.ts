import {
    BufferSlotRuntime,
    CatSlotRuntime,
    DEFAULT_RULES,
    GameEventName,
    GameEvents,
    GameState,
    PinRuntime,
    PinState,
    RulesConfig,
    SlotState,
} from '../data/GameTypes';
import { LevelState } from '../data/LevelState';
import { CatColorSelector } from './CatColorSelector';
import { LevelColorInitializer } from './LevelColorInitializer';

/**
 * 钉子被放置的位置，供界面做飞行动画。
 */
export interface PinPlacement {
    kind: 'cat' | 'buffer';
    id: number;
    /** 在猫盒里的槽位序号；缓冲位固定为 0 */
    index: number;
}

/**
 * 关卡规则执行者（裁判）。
 *
 * 职责：
 * - 接收玩家操作；
 * - 用 id 在 LevelState 中查数据；
 * - 按规则和当前状态判断；
 * - 合法时修改账本；
 * - 发出事件通知界面。
 *
 * 约定：
 * - 只有本类可以修改 LevelState（构造阶段由 LevelBuilder 创建一次）；
 * - 初始颜色由 LevelColorInitializer 纯计算，写入统一在本类完成；
 * - 不直接操作 Node / Sprite / 动画 / UI；
 * - 未确定的规则用 TODO 标出，不写假实现。
 */
export class LevelController {
    // #region 依赖与构造

    /** 记录每颗钉子最终落在哪，界面动画用；猫盒清空后仍然保留 */
    private placements = new Map<number, PinPlacement>();

    /** 已经装满、但界面动画还没播完的猫盒 */
    private awaitingAnimation = new Set<number>();

    constructor(
        private readonly state: LevelState,
        private readonly emit: (event: GameEventName, payload?: unknown) => void = () => {},
        private readonly rules: RulesConfig = DEFAULT_RULES,
    ) {}

    // #endregion

    // #region 初始化

    /**
     * 应用初始颜色：钉子颜色、未锁定猫盒颜色、猫盒换色队列。
     * 由装配入口在构造完成后调用一次；颜色方案由 LevelColorInitializer 纯计算。
     * 初始化完成后才进入 Playing，避免未就绪就被操作。
     */
    public initialize(levelNumber: number): void {
        this.placements.clear();
        this.awaitingAnimation.clear();

        const plan = LevelColorInitializer.createPlan(
            levelNumber,
            this.state.pins.length,
            this.rules,
        );

        for (let i = 0; i < this.state.pins.length; i++) {
            this.state.pins[i].colorId = plan.pinColors[i];
        }

        for (const cat of this.state.cats) {
            if (cat.locked) {
                cat.colorId = 0;
                continue;
            }

            const colorId = plan.catColors.shift();
            if (colorId === undefined) {
                // 颜色不够：保持锁定，避免出现无法装钉的猫盒
                cat.locked = true;
                cat.state = SlotState.Locked;
                cat.colorId = 0;
                continue;
            }

            cat.colorId = colorId;
            cat.state = SlotState.Idle;
        }

        this.state.catColorQueue = plan.catColors;
        this.state.progress.state = GameState.Playing;
    }

    // #endregion

    // #region 对外接口

    /**
     * 点击一颗钉子。
     * @returns true 表示操作被接受并已修改账本；false 表示被拒绝。
     */
    public pickPin(pinId: number): boolean {
        // 流程守卫
        if (!this.canOperate()) {
            console.warn(`[LevelController] 当前不可操作，状态=${this.state.progress.state}`);
            return false;
        }

        // 查账本：钉子必须存在，且还在板上
        const pin = this.findPin(pinId);
        if (!pin || pin.state !== PinState.OnBoard) {
            return false;
        }

        // TODO（遮挡）：判断是否被上层板材盖住。
        // 依赖 BoardView 提供的多边形数据，暂不在数据层实现。

        // 优先放入猫盒
        const cat = this.findCatFor(pin);
        if (cat) {
            const willFull = this.movePinToCat(pin, cat);
            this.placements.set(pin.id, {
                kind: 'cat',
                id: cat.id,
                index: cat.pinIds.length - 1,
            });
            this.emit(GameEvents.PinPicked, pin);

            if (willFull) {
                this.completeCat(cat);
            }
            return true;
        }

        // 猫盒不收，再尝试缓冲位
        const buffer = this.findFreeBuffer();
        if (!buffer) {
            // 猫盒不收、缓冲位也没有空位：失败
            console.warn('[LevelController] 游戏失败：缓冲位已满且没有匹配的猫盒');
            this.state.progress.state = GameState.Lose;
            this.emit(GameEvents.LevelLose, '缓冲位已满');
            return false;
        }

        this.movePinToBuffer(pin, buffer);
        this.placements.set(pin.id, { kind: 'buffer', id: buffer.id, index: 0 });
        this.emit(GameEvents.PinPicked, pin);

        // 放进去之后，缓冲位全满：失败
        if (!this.findFreeBuffer()) {
            console.warn('[LevelController] 游戏失败：缓冲位已满');
            this.state.progress.state = GameState.Lose;
            this.emit(GameEvents.LevelLose, '缓冲位已满');
        }
        return true;
    }

    /**
     * 使用道具（待实现）。
     * TODO：道具契约确定后，把 type 改成 PropType，
     * 再补金币/广告次数判断和具体道具效果。
     */
    public useProp(_type: string): boolean {
        return false;
    }

    // #endregion

    // #region 查询

    /** 按编号找钉子（只读，供界面使用） */
    public getPin(pinId: number): Readonly<PinRuntime> | undefined {
        return this.findPin(pinId);
    }

    /** 所有钉子（只读，供界面批量渲染） */
    public getPins(): readonly PinRuntime[] {
        return this.state.pins;
    }

    /** 按编号取猫盒（只读，供界面渲染） */
    public getCat(catId: number): Readonly<CatSlotRuntime> | undefined {
        return this.state.cats.find((cat) => cat.id === catId);
    }

    /**
     * 查询某颗钉子最终被放到了哪里，供界面做飞行动画。
     * 返回 null 表示钉子还在板上。
     */
    public getPinPlacement(pinId: number): PinPlacement | null {
        for (const cat of this.state.cats) {
            const index = cat.pinIds.indexOf(pinId);
            if (index >= 0) {
                return { kind: 'cat', id: cat.id, index };
            }
        }
        for (const buffer of this.state.buffers) {
            if (buffer.pinId === pinId) {
                return { kind: 'buffer', id: buffer.id, index: 0 };
            }
        }

        // 猫盒清空后，钉子记录已经不在了，但界面动画仍需要最终落点
        return this.placements.get(pinId) ?? null;
    }

    /** 按编号找钉子 */
    private findPin(pinId: number): PinRuntime | undefined {
        return this.state.pins.find((pin) => pin.id === pinId);
    }

    /**
     * 找到可以接收这颗钉子的猫盒。
     * 条件：未锁定、空闲、颜色相同、还有空位。
     * 多个可选时选已装最多的，等价于剩余空位最少。
     */
    private findCatFor(pin: PinRuntime): CatSlotRuntime | undefined {
        let best: CatSlotRuntime | undefined;

        for (const cat of this.state.cats) {
            if (!this.canPutInCat(cat, pin)) {
                continue;
            }
            if (!best || cat.pinIds.length > best.pinIds.length) {
                best = cat;
            }
        }
        return best;
    }

    /** 找到第一个未锁定且为空的缓冲位 */
    private findFreeBuffer(): BufferSlotRuntime | undefined {
        return this.state.buffers.find((buffer) => !buffer.locked && buffer.pinId === null);
    }

    /** 当前锁定的猫盒 */
    public getLockedCats(): CatSlotRuntime[] {
        return this.state.cats.filter((cat) => cat.locked);
    }

    /** 当前可用的猫盒数量 */
    public getUnlockedCatCount(): number {
        return this.state.cats.filter((cat) => !cat.locked).length;
    }

    /** 当前锁定的缓冲位 */
    public getLockedBuffers(): BufferSlotRuntime[] {
        return this.state.buffers.filter((buffer) => buffer.locked);
    }

    /** 当前可用的缓冲位数量 */
    public getUnlockedBufferCount(): number {
        return this.state.buffers.filter((buffer) => !buffer.locked).length;
    }

    // #endregion

    // #region 判断

    /** 只有 Playing 状态允许操作 */
    private canOperate(): boolean {
        return this.state.progress.state === GameState.Playing;
    }

    /** 猫盒能否接收这颗钉子 */
    private canPutInCat(cat: CatSlotRuntime, pin: PinRuntime): boolean {
        return (
            !cat.locked &&
            cat.state === SlotState.Idle &&
            cat.colorId === pin.colorId &&
            cat.pinIds.length < this.rules.catCapacity
        );
    }

    /** 已装数量达到总数即过关 */
    private isWin(): boolean {
        return (
            this.state.progress.totalPins > 0 &&
            this.state.progress.placedPins >= this.state.progress.totalPins
        );
    }

    // #endregion

    // #region 修改

    /**
     * 把钉子放进猫盒。
     * @returns true 表示这颗钉子让猫盒装满了。
     */
    private movePinToCat(pin: PinRuntime, cat: CatSlotRuntime): boolean {
        pin.state = PinState.InCat;
        cat.pinIds.push(pin.id);
        return cat.pinIds.length >= this.rules.catCapacity;
    }

    /** 把钉子放进缓冲位 */
    private movePinToBuffer(pin: PinRuntime, buffer: BufferSlotRuntime): void {
        pin.state = PinState.InBuffer;
        buffer.pinId = pin.id;
    }

    /** 猫盒装满后的结算：加进度、加金币、判断过关 */
    private completeCat(cat: CatSlotRuntime): void {
        const filledPinIds = cat.pinIds.slice();
        const count = filledPinIds.length;

        cat.state = SlotState.Done;
        cat.pinIds = [];
        this.awaitingAnimation.add(cat.id);

        this.state.progress.placedPins += count;
        this.state.progress.coinsEarned += count;

        this.emit(GameEvents.CatFilled, { catId: cat.id, pinIds: filledPinIds });
        this.emit(GameEvents.ProgressChanged);
        this.emit(GameEvents.CoinsChanged);

        if (this.isWin()) {
            console.log('[LevelController] 过关');
            this.state.progress.state = GameState.Win;
            this.emit(GameEvents.LevelWin);
            return;
        }

        // 进入 Resolving，等界面播完“装满”动画后再调用 resolveCats()
        this.state.progress.state = GameState.Resolving;
    }

    /**
     * 界面报告某只猫盒的“装满动画”已经播完。
     * 换不换色、是否判负仍由控制器决定，View 只负责回报。
     */
    public onCatAnimationFinished(catId: number): void {
        this.awaitingAnimation.delete(catId);

        if (this.state.progress.state === GameState.Win) {
            for (const cat of this.state.cats) {
                if (!cat.locked) {
                    cat.pinIds = [];
                }
            }
            this.awaitingAnimation.clear();
            return;
        }

        if (this.state.progress.state === GameState.Lose) {
            return;
        }

        const doneCat =
            this.state.cats.find(
                (cat) => cat.id === catId && !cat.locked && cat.state === SlotState.Done,
            ) ?? this.state.cats.find((cat) => !cat.locked && cat.state === SlotState.Done);

        if (doneCat) {
            const unplaced = this.countUnplaced();

            if (unplaced === 0) {
                // 没有未放置的钉子，却还没过关：说明有猫盒装不满，判负
                console.warn('[LevelController] 剩余钉子都已在猫盒里，但未过关');
                this.state.progress.state = GameState.Lose;
                this.emit(GameEvents.LevelLose, '没有可用的猫盒');
                return;
            }

            if (unplaced > this.freeCapacityExcluding(doneCat)) {
                // 优先复用之前留下的空猫盒，避免 Done 猫盒越积越多
                const refillTarget =
                    this.state.cats.find(
                        (cat) =>
                            cat.id !== doneCat.id && !cat.locked && cat.state === SlotState.Done,
                    ) ?? doneCat;
                this.refillCat(refillTarget);
                if (this.isFinished()) {
                    return;
                }
            }
        }

        // 还有别的猫盒动画没播完时继续等待
        this.state.progress.state =
            this.awaitingAnimation.size > 0 ? GameState.Resolving : GameState.Playing;
    }

    /** 对局是否已经结束（胜或负） */
    private isFinished(): boolean {
        return (
            this.state.progress.state === GameState.Win ||
            this.state.progress.state === GameState.Lose
        );
    }

    /** 场上 + 缓冲位 + 暂存区里还没进猫盒的钉子数 */
    private countUnplaced(): number {
        return this.state.pins.filter(
            (pin) =>
                pin.state === PinState.OnBoard ||
                pin.state === PinState.InBuffer ||
                pin.state === PinState.InBucket,
        ).length;
    }

    /** 除指定猫盒外，其它空闲猫盒还能装多少颗钉子 */
    private freeCapacityExcluding(exclude: CatSlotRuntime): number {
        let free = 0;
        for (const cat of this.state.cats) {
            if (cat === exclude || cat.locked || cat.state !== SlotState.Idle) {
                continue;
            }
            free += this.rules.catCapacity - cat.pinIds.length;
        }
        return free;
    }

    // #endregion

    // #region 换色

    /**
     * 猫盒完成后换新颜色并重新入场。
     * 颜色由 CatColorSelector 从场上剩余钉子和猫盒颜色队列中挑选。
     */
    private refillCat(cat: CatSlotRuntime): void {
        const colorId = CatColorSelector.pickNext(this.state, this.state.catColorQueue);
        if (colorId === null) {
            // 没有可用颜色：如果还没过关，说明剩余钉子无法再被消掉，判负
            const onBoard = this.state.pins.filter((pin) => pin.state === PinState.OnBoard).length;
            const inBuffer = this.state.pins.filter((pin) => pin.state === PinState.InBuffer).length;
            const inCat = this.state.pins.filter((pin) => pin.state === PinState.InCat).length;
            const catInfo = this.state.cats
                .map((cat) => `${cat.id}:色${cat.colorId}/${cat.state}/装${cat.pinIds.length}`)
                .join('，');

            console.warn(
                `[LevelController] 死局：进度=${this.state.progress.placedPins}/${this.state.progress.totalPins}，场上=${onBoard}，缓冲=${inBuffer}，已进猫盒=${inCat}，猫盒=[${catInfo}]`,
            );

            if (!this.isWin()) {
                this.state.progress.state = GameState.Lose;
                this.emit(GameEvents.LevelLose, '没有可用的猫盒');
            }
            return;
        }

        cat.colorId = colorId;
        cat.state = SlotState.Idle;
        this.emit(GameEvents.CatRefilled, cat);

        // 新颜色上场后，把缓冲位里同色的钉子吸回猫盒
        this.pullFromBuffers(cat);
    }

    /**
     * 把缓冲位里与猫盒同色的钉子依次放进猫盒。
     * 如果因此装满，继续走正常的装满结算（可能触发下一次换色）。
     */
    private pullFromBuffers(cat: CatSlotRuntime): void {
        const movedIds: number[] = [];

        while (cat.pinIds.length < this.rules.catCapacity) {
            const buffer = this.state.buffers.find((item) => {
                if (item.pinId === null) {
                    return false;
                }
                const pin = this.findPin(item.pinId);
                return !!pin && pin.colorId === cat.colorId;
            });

            if (!buffer || buffer.pinId === null) {
                break;
            }

            const pin = this.findPin(buffer.pinId);
            if (!pin) {
                buffer.pinId = null;
                continue;
            }

            buffer.pinId = null;
            const willFull = this.movePinToCat(pin, cat);
            this.placements.set(pin.id, {
                kind: 'cat',
                id: cat.id,
                index: cat.pinIds.length - 1,
            });
            this.emit(GameEvents.PinPicked, pin);
            movedIds.push(pin.id);

            if (willFull) {
                this.emit(GameEvents.PinsBackfilled, { catId: cat.id, pinIds: movedIds });
                console.log(
                    `[LevelController] 缓冲位回填 ${movedIds.length} 颗钉子到猫盒 ${cat.id}，猫盒装满`,
                );
                this.completeCat(cat);
                return;
            }
        }

        if (movedIds.length > 0) {
            this.emit(GameEvents.PinsBackfilled, { catId: cat.id, pinIds: movedIds });
            console.log(
                `[LevelController] 缓冲位回填 ${movedIds.length} 颗钉子到猫盒 ${cat.id}`,
            );
        }
    }

    // #endregion
}
