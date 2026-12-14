import {
    BufferSlotRuntime,
    CatSlotRuntime,
    DEFAULT_RULES,
    Difficulty,
    GameEventName,
    GameEvents,
    GameState,
    PinMove,
    PinsBackfilledPayload,
    PinRuntime,
    PinState,
    PropRequestEvent,
    RulesConfig,
    SlotState,
} from '../data/GameTypes';
import { LevelState } from '../data/LevelState';
import { CatColorScope, CatColorSelector } from './CatColorSelector';
import { isPolygonCoveringCircle } from './Geometry';
import { LevelColorInitializer } from './LevelColorInitializer';
import { PropResolver } from './PropResolver';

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

    /**
     * 遮挡判定的半径系数：只有板材盖到钉子圆心这么近（覆盖到内圈）才算遮挡，
     * 只压到钉子外圈一点点不算。参考原项目较宽松的覆盖判断，避免判定过严导致
     * 明明只被压了一点的钉子也点不动。
     */
    private static readonly PIN_BLOCK_RADIUS_FACTOR = 0.5;

    /** 已经装满、但界面动画还没播完的猫盒 */
    private pendingCatAnimations = new Set<number>();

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
    public initialize(levelNumber: number, layerCount: number): void {
        this.pendingCatAnimations.clear();
        // 进关默认难度跟随关卡曲线；玩家在设置里改过的话，装配入口随后会覆盖
        this.state.difficulty = CatColorSelector.getDefaultDifficulty(levelNumber);

        const plan = LevelColorInitializer.createPlan(
            levelNumber,
            this.state.pins.length,
            layerCount,
            this.rules,
        );

        for (let i = 0; i < this.state.pins.length; i++) {
            this.state.pins[i].colorId = plan.pinColors[i];
        }

        this.state.layerColors = new Map(
            plan.layerColors.map((colorId, index) => [index + 1, colorId]),
        );

        // 猫盒换色队列先整体放入，再让 CatColorSelector 逐个挑（初始猫盒也走这里），
        // 保证初始猫盒优先拿到“玩家当前能点到的颜色”，而不是直接按洗牌顺序取。
        this.state.catColorQueue = plan.catColors.slice();
        const clickableCounts = this.getClickablePinColorCounts();

        for (const cat of this.state.cats) {
            if (cat.locked) {
                cat.colorId = 0;
                continue;
            }

            const colorId = CatColorSelector.pickNext(
                this.state,
                this.state.catColorQueue,
                clickableCounts,
                CatColorScope.Clickable,
            );
            if (colorId === null) {
                // 颜色不够：保持锁定，避免出现无法装钉的猫盒
                cat.locked = true;
                cat.state = SlotState.Locked;
                cat.colorId = 0;
                continue;
            }

            cat.colorId = colorId;
            cat.state = SlotState.Idle;
        }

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

        // 遮挡守卫：钉子的圆被更高层且尚未移除的板材盖住则不可点
        if (this.isPinBlocked(pin)) {
            return false;
        }

        // 优先放入猫盒
        const cat = this.findCatFor(pin);
        if (cat) {
            const willFull = this.movePinToCat(pin, cat);
            const move: PinMove = {
                pinId: pin.id,
                placement: { kind: 'cat', id: cat.id, index: cat.pinIds.length - 1 },
            };
            this.emit(GameEvents.PinPicked, move);
            this.notifyElementClearedIfEmpty(pin);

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
        const move: PinMove = {
            pinId: pin.id,
            placement: { kind: 'buffer', id: buffer.id, index: 0 },
        };
        this.emit(GameEvents.PinPicked, move);
        this.notifyElementClearedIfEmpty(pin);

        // 放进去之后，缓冲位全满：失败
        if (!this.findFreeBuffer()) {
            console.warn('[LevelController] 游戏失败：缓冲位已满');
            this.state.progress.state = GameState.Lose;
            this.emit(GameEvents.LevelLose, '缓冲位已满');
        }
        return true;
    }

    /** 当前难度档（只读，供设置界面显示） */
    public getDifficulty(): Difficulty {
        return this.state.difficulty;
    }

    /**
     * 修改难度，立即生效：只影响之后的猫盒换色，
     * 已经发出去的猫盒颜色和钉子不变。
     */
    public setDifficulty(difficulty: Difficulty): void {
        this.state.difficulty = difficulty;
    }

    /**
     * 使用道具：运行期唯一修改道具相关账本的入口。
     * 方案由 PropResolver 纯计算，本方法负责写账本并发出结果事件；
     * 条件不满足时返回 false，账本不动（界面据此决定是否关闭道具页）。
     */
    public useProp(event: PropRequestEvent, targetCatId = 0): boolean {
        if (!this.canOperate()) {
            console.warn(
                `[LevelController] 当前不可使用道具，状态=${this.state.progress.state}`,
            );
            return false;
        }

        switch (event) {
            case GameEvents.PropRefreshPin:
                return this.useRefreshPin();
            case GameEvents.PropAddHole:
                return this.useAddHole();
            case GameEvents.PropClearPin:
                return this.useClearPin();
            case GameEvents.PropOpenBox:
                return this.useOpenBox(targetCatId);
            default:
                return false;
        }
    }

    /** 刷新钉子：重新分配场上钉子的颜色 */
    private useRefreshPin(): boolean {
        const changes = PropResolver.planRefreshPins(this.state);
        if (changes.length === 0) {
            return false;
        }

        for (const change of changes) {
            const pin = this.findPin(change.pinId);
            if (pin) {
                pin.colorId = change.colorId;
            }
        }

        this.emit(GameEvents.PinsRefreshed, { changes });
        console.log(`[LevelController] 刷新钉子：${changes.length} 颗钉子换了颜色`);
        return true;
    }

    /** 加孔位：解锁一个锁定的缓冲位 */
    private useAddHole(): boolean {
        const bufferId = PropResolver.findBufferToUnlock(this.state);
        if (bufferId === null) {
            return false;
        }

        const buffer = this.state.buffers.find((item) => item.id === bufferId);
        if (!buffer) {
            return false;
        }

        buffer.locked = false;
        this.emit(GameEvents.BufferUnlocked, { bufferId });
        console.log(`[LevelController] 加孔位：解锁缓冲位 ${bufferId}`);
        return true;
    }

    /** 清理钉子：把缓冲位里的钉子全部移入暂存区，缓冲位随之空出 */
    private useClearPin(): boolean {
        const moves = PropResolver.collectBufferClearMoves(this.state);
        if (moves.length === 0) {
            return false;
        }

        for (const move of moves) {
            const pin = this.findPin(move.pinId);
            if (!pin) {
                continue;
            }
            pin.state = PinState.InBucket;
            this.state.bucket.pinIds.push(pin.id);
        }

        for (const buffer of this.state.buffers) {
            buffer.pinId = null;
        }

        this.emit(GameEvents.BufferCleared, { moves });
        console.log(`[LevelController] 清理钉子：${moves.length} 颗钉子移入暂存区`);
        return true;
    }

    /** 打开新盒子：解锁指定猫盒，并从换色队列里给它发一个新颜色 */
    private useOpenBox(targetCatId: number): boolean {
        const catId = PropResolver.findCatToUnlock(this.state, targetCatId);
        if (catId === null) {
            console.warn('[LevelController] 打开盒子失败：当前没有锁定的猫盒');
            return false;
        }

        const cat = this.state.cats.find((item) => item.id === catId);
        if (!cat) {
            return false;
        }

        const colorId = CatColorSelector.pickNext(
            this.state,
            this.state.catColorQueue,
            this.getClickablePinColorCounts(),
            CatColorScope.Clickable,
        );
        if (colorId === null) {
            console.warn('[LevelController] 打开盒子失败：没有可分配的颜色');
            return false;
        }

        cat.locked = false;
        cat.colorId = colorId;
        cat.state = SlotState.Idle;
        this.emit(GameEvents.CatUnlocked, { catId });
        console.log(`[LevelController] 打开新盒子：解锁猫盒 ${catId}，颜色 ${colorId}`);
        return true;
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

    /** 某层的板材颜色 id（只读，供界面给板材染色）；未分配返回 0 */
    public getLayerColor(layerId: number): number {
        return this.state.layerColors.get(layerId) ?? 0;
    }

    /** 某层还存活（上面仍有 OnBoard 钉子）的板材数量（只读，供界面做分层显示） */
    public getAliveElementCount(layerId: number): number {
        const alive = new Set<number>();
        for (const pin of this.state.pins) {
            if (pin.layerId === layerId && pin.state === PinState.OnBoard) {
                alive.add(pin.elementId);
            }
        }
        return alive.size;
    }

    /**
     * 当前玩家能点（可见且未被上层板材遮挡）的钉子颜色及其数量（只读，供换色选色用）。
     * 只统计仍在板上的钉子；被遮挡的钉子玩家暂时够不到，不参与选色。
     * 返回「颜色 id → 可点数量」，数量越多说明这个颜色越好凑满一盒。
     */
    public getClickablePinColorCounts(): Map<number, number> {
        const counts = new Map<number, number>();
        for (const pin of this.state.pins) {
            if (pin.state !== PinState.OnBoard) {
                continue;
            }
            if (this.isPinBlocked(pin)) {
                continue;
            }
            counts.set(pin.colorId, (counts.get(pin.colorId) ?? 0) + 1);
        }
        return counts;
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

    /**
     * 遮挡判断：钉子的圆是否被"更高层且尚未移除"的板材盖住。
     * 板材"尚未移除" = 它上面还有没被点走的钉子（OnBoard）。
     */
    private isPinBlocked(pin: PinRuntime): boolean {
        const circle = this.state.pinShapes.get(pin.id);
        if (!circle) {
            return false;
        }

        for (const element of this.state.elementShapes) {
            if (element.layerId <= pin.layerId) {
                continue;
            }
            if (!this.isElementAlive(element.elementId)) {
                continue;
            }
            const blockRadius = circle.radius * LevelController.PIN_BLOCK_RADIUS_FACTOR;
            if (isPolygonCoveringCircle(circle.x, circle.y, blockRadius, element.polygon)) {
                return true;
            }
        }
        return false;
    }

    /** 一块板材是否"还存在"：它上面是否还有未被点走的钉子 */
    private isElementAlive(elementId: number): boolean {
        return this.state.pins.some(
            (pin) => pin.elementId === elementId && pin.state === PinState.OnBoard,
        );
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

    /** 钉子离开板材后，若该板材已没有 OnBoard 钉子，则发出 ElementCleared 事件 */
    private notifyElementClearedIfEmpty(pin: PinRuntime): void {
        if (!this.isElementAlive(pin.elementId)) {
            this.emit(GameEvents.ElementCleared, {
                elementId: pin.elementId,
                layerId: pin.layerId,
            });
        }
    }

    /** 猫盒装满后的结算：加进度、加金币、判断过关 */
    private completeCat(cat: CatSlotRuntime): void {
        const filledPinIds = cat.pinIds.slice();
        const count = filledPinIds.length;

        cat.state = SlotState.Done;
        cat.pinIds = [];
        this.pendingCatAnimations.add(cat.id);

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
        this.pendingCatAnimations.delete(catId);

        if (this.state.progress.state === GameState.Win) {
            for (const cat of this.state.cats) {
                if (!cat.locked) {
                    cat.pinIds = [];
                }
            }
            this.pendingCatAnimations.clear();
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
            this.pendingCatAnimations.size > 0 ? GameState.Resolving : GameState.Playing;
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
        // 换色按当前难度决定候选范围；只有 Clickable 档需要算遮挡（较贵）
        const scope = CatColorSelector.getScopeForDifficulty(this.state.difficulty);
        const clickableCounts =
            scope === CatColorScope.Clickable
                ? this.getClickablePinColorCounts()
                : new Map<number, number>();

        const colorId = CatColorSelector.pickNext(
            this.state,
            this.state.catColorQueue,
            clickableCounts,
            scope,
        );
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
        this.emit(GameEvents.CatRefilled, { catId: cat.id });

        // 新颜色上场后，把缓冲位里同色的钉子吸回猫盒
        this.pullFromBuffers(cat);

        // 缓冲位没装满时，再检查暂存区（被「清理钉子」移走的钉子从这里回来）
        if (cat.state === SlotState.Idle && !this.isFinished()) {
            this.pullFromBucket(cat);
        }
    }

    /**
     * 把缓冲位里与猫盒同色的钉子依次放进猫盒。
     * 如果因此装满，继续走正常的装满结算（可能触发下一次换色）。
     */
    private pullFromBuffers(cat: CatSlotRuntime): void {
        const moved: PinMove[] = [];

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
            moved.push({
                pinId: pin.id,
                placement: { kind: 'cat', id: cat.id, index: cat.pinIds.length - 1 },
            });

            if (willFull) {
                this.emitPinsBackfilled(cat.id, moved);
                console.log(
                    `[LevelController] 缓冲位回填 ${moved.length} 颗钉子到猫盒 ${cat.id}，猫盒装满`,
                );
                this.completeCat(cat);
                return;
            }
        }

        if (moved.length > 0) {
            this.emitPinsBackfilled(cat.id, moved);
            console.log(
                `[LevelController] 缓冲位回填 ${moved.length} 颗钉子到猫盒 ${cat.id}`,
            );
        }
    }

    /**
     * 把暂存区里与猫盒同色的钉子依次放进猫盒。
     * 暂存区里的钉子来自「清理钉子」道具，回填规则与缓冲位一致。
     */
    private pullFromBucket(cat: CatSlotRuntime): void {
        const moved: PinMove[] = [];

        while (cat.pinIds.length < this.rules.catCapacity) {
            const index = this.state.bucket.pinIds.findIndex((pinId) => {
                const pin = this.findPin(pinId);
                return !!pin && pin.colorId === cat.colorId;
            });
            if (index < 0) {
                break;
            }

            const pinId = this.state.bucket.pinIds[index];
            this.state.bucket.pinIds.splice(index, 1);

            const pin = this.findPin(pinId);
            if (!pin) {
                continue;
            }

            const willFull = this.movePinToCat(pin, cat);
            moved.push({
                pinId: pin.id,
                placement: { kind: 'cat', id: cat.id, index: cat.pinIds.length - 1 },
            });

            if (willFull) {
                this.emitPinsBackfilled(cat.id, moved);
                console.log(
                    `[LevelController] 暂存区回填 ${moved.length} 颗钉子到猫盒 ${cat.id}，猫盒装满`,
                );
                this.completeCat(cat);
                return;
            }
        }

        if (moved.length > 0) {
            this.emitPinsBackfilled(cat.id, moved);
            console.log(
                `[LevelController] 暂存区回填 ${moved.length} 颗钉子到猫盒 ${cat.id}`,
            );
        }
    }

    /** 统一发出 PinsBackfilled 事件，载荷带每颗钉子的落点，供界面播放回填动画 */
    private emitPinsBackfilled(catId: number, moved: PinMove[]): void {
        const payload: PinsBackfilledPayload = { catId, pins: moved };
        this.emit(GameEvents.PinsBackfilled, payload);
    }

    // #endregion
}
