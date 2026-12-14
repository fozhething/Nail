import { Color, instantiate, Node, Prefab, Sprite, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import { LevelColorInitializer } from '../ctrl/LevelColorInitializer';
import { LevelController } from '../ctrl/LevelController';
import { DEFAULT_RULES, PinColorChange, PinMove, PinPlacement } from '../data/GameTypes';
import { AudioManager } from '../tools/AudioManager';
import { CatSlotView } from './CatSlotView';
import { stripPhysics } from './NodeUtils';
import { PinView } from './PinView';

/**
 * 棋盘视图：把账本里的钉子映射到预制体的孔节点上，并播放落位动画。
 *
 * 只做节点绑定与动画，不写账本；点击由 PinView 转给 LevelController。
 * 动画顺序由 PresentationDirector 决定，本类每个动画方法播完都回调 done。
 *
 * 还负责板材染色与分层显示（复刻原项目 LayerAction / ElementAction）：
 * - 每层板材同色、半透明（alpha 185）；
 * - 从上往下前 4 层显示，第 5 层黑影预告，其余隐藏；
 * - 层从隐藏/黑影变为显示时播放 UIOpacity 闪烁（若隐若现）。
 */
export class BoardView {
    /** 板材半透明 alpha（对应原项目 set_img_color 的 185） */
    private static readonly BOARD_ALPHA = 185;
    /** 黑影预览的 alpha（对应原项目 set_layer_bg_or_orgin 的 180） */
    private static readonly BLACK_ALPHA = 180;
    /** 显示层的闪烁时长 */
    private static readonly FLASH_T = 0.3;
    /** 黑影层的闪烁时长 */
    private static readonly FLASH_T_BLACK = 0.5;
    /** 黑影层延迟出现的时间（对应原项目 set_status(2) 的 1.6s） */
    private static readonly BLACK_DELAY = 1.6;

    private controller: LevelController | null = null;
    private views: PinView[] = [];
    private catViews = new Map<number, CatSlotView>();
    private bufferNodes = new Map<number, Node>();
    private elementNodes = new Map<number, Node>();
    private pinVisuals = new Map<number, Node>();
    /** 钉子 id → PinView，刷新颜色时同步它的颜色记录 */
    private pinViews = new Map<number, PinView>();
    /** 暂存区节点：清理钉子时的落点，可为空 */
    private bucketNode: Node | null = null;

    /** 分层显示用 */
    private layerNodes = new Map<number, Node>();
    /** 层顺序：从下到上，最后一个是最上层 */
    private layerOrder: number[] = [];
    /** elementId → 所在层 id */
    private elementLayers = new Map<number, number>();
    /** layerId → 当前显示状态：0 隐藏 / 1 显示 / 2 黑影 */
    private layerStatus = new Map<number, number>();

    /**
     * @param controller 运行期控制器
     * @param holeNodes 「钉子 id → 孔节点」映射
     * @param catNodes 「猫盒 id → 节点」映射
     * @param bufferNodes 「缓冲位 id → 节点」映射
     * @param elementNodes 「板材 id → 节点」映射
     * @param layerNodes 「层 id → 节点」映射
     * @param layerOrder 层顺序（从下到上）
     * @param elementLayers 「板材 id → 层 id」映射
     * @param pinPrefab 钉子预制体；为空时退回给孔位染色
     * @param bucketNode 暂存区节点；为空时「清理钉子」只改数据不播动画
     */
    public setup(
        controller: LevelController,
        holeNodes: Map<number, Node>,
        catNodes: Map<number, Node>,
        bufferNodes: Map<number, Node>,
        elementNodes: Map<number, Node>,
        layerNodes: Map<number, Node>,
        layerOrder: number[],
        elementLayers: Map<number, number>,
        pinPrefab: Prefab | null,
        bucketNode: Node | null,
    ): void {
        this.controller = controller;
        this.views = [];
        this.catViews.clear();
        this.pinVisuals.clear();
        this.pinViews.clear();
        this.bucketNode = bucketNode;
        this.bufferNodes = bufferNodes;
        this.elementNodes = elementNodes;
        this.layerNodes = layerNodes;
        this.layerOrder = layerOrder.slice();
        this.elementLayers = elementLayers;
        this.layerStatus.clear();

        for (const [catId, node] of catNodes) {
            const view = node.addComponent(CatSlotView);
            view.setup(catId);

            const cat = controller.getCat(catId);
            if (cat && !cat.locked) {
                view.applyColor(cat.colorId);
            }
            this.catViews.set(catId, view);
        }

        let createdVisuals = 0;

        for (const pin of controller.getPins()) {
            const hole = holeNodes.get(pin.id);
            if (!hole) {
                continue;
            }

            const colorDef = LevelColorInitializer.getColorById(pin.colorId);
            const color = colorDef
                ? new Color(colorDef.r, colorDef.g, colorDef.b, 255)
                : null;

            const body = hole.getChildByName('hole')?.getComponent(Sprite) ?? null;
            const emptyRing = hole.getChildByName('empty_holering');

            const pinVisual = this.createPinVisual(pinPrefab, hole, color);
            if (pinVisual) {
                pinVisual.name = 'PinVisual';
                this.pinVisuals.set(pin.id, pinVisual);
                createdVisuals++;
            }

            const view = hole.addComponent(PinView);
            view.setup(controller, pin.id, { pinVisual, body, emptyRing, color });
            this.views.push(view);
            this.pinViews.set(pin.id, view);
        }

        // 板材染色 + 初始分层显示（复刻原项目：先全部隐藏，再按堆叠规则逐层显示）
        this.applyBoardColors();
        for (const node of this.layerNodes.values()) {
            node.active = false;
        }
        this.applyLayerVisibility();

        console.log(
            `[BoardView] 绑定钉子=${this.views.length}，钉子外观=${createdVisuals}，猫盒=${this.catViews.size}`,
        );
    }

    /** 一颗钉子飞向落点；播完（挂到槽位）后回调 done */
    public animatePinMove(move: PinMove, done: () => void): void {
        this.flyVisual(move.pinId, move.placement, done);
    }

    /** 缓冲位里若干钉子被吸回猫盒，一起飞向各自槽位；全部落地后回调 done */
    public animateBackfill(pins: PinMove[], done: () => void): void {
        if (pins.length === 0) {
            done();
            return;
        }

        let remaining = pins.length;
        const onEach = () => {
            remaining -= 1;
            if (remaining === 0) {
                done();
            }
        };

        for (const move of pins) {
            this.flyVisual(move.pinId, move.placement, onEach);
        }
    }

    /**
     * 刷新钉子：把所有变化的钉子重新染色，并播放一次缩放脉冲。
     * 脉冲播完才回调 done，保证后续动画不会打断变色。
     */
    public animateRefreshPins(changes: PinColorChange[], done: () => void): void {
        if (changes.length === 0) {
            done();
            return;
        }

        for (const change of changes) {
            const def = LevelColorInitializer.getColorById(change.colorId);
            if (!def) {
                continue;
            }
            const color = new Color(def.r, def.g, def.b, 255);
            this.pinViews.get(change.pinId)?.applyPinColor(color);

            const visual = this.pinVisuals.get(change.pinId);
            if (!visual || !visual.isValid) {
                continue;
            }

            const head = visual.getChildByName('pin')?.getComponent(Sprite) ?? null;
            if (head) {
                head.color = color;
            }

            tween(visual)
                .to(0.1, { scale: new Vec3(1.3, 1.3, 1) }, { easing: 'quadOut' })
                .to(0.12, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
                .start();
        }

        const timer = { t: 0 };
        tween(timer)
            .delay(0.24)
            .call(() => done())
            .start();
    }

    /** 加孔位：让缓冲位的锁放大并淡出，播完回调 done */
    public animateUnlockBuffer(bufferId: number, done: () => void): void {
        const node = this.bufferNodes.get(bufferId);
        const lock = node?.getChildByName('lock') ?? null;
        if (!lock || !lock.isValid) {
            done();
            return;
        }

        let opacity = lock.getComponent(UIOpacity);
        if (!opacity) {
            opacity = lock.addComponent(UIOpacity);
        }

        tween(lock)
            .to(0.2, { scale: new Vec3(1.4, 1.4, 1) }, { easing: 'quadOut' })
            .start();
        tween(opacity)
            .to(0.2, { opacity: 0 }, { easing: 'quadIn' })
            .call(() => {
                if (lock.isValid) {
                    lock.active = false;
                }
                done();
            })
            .start();
    }

    /** 打开新盒子：先给猫盒染色，再让锁放大淡出，播完回调 done */
    public animateUnlockCat(catId: number, done: () => void): void {
        const view = this.catViews.get(catId);
        const cat = this.controller ? this.controller.getCat(catId) : undefined;
        if (cat) {
            view?.applyColor(cat.colorId);
        }

        const lock = view?.node.getChildByName('lock') ?? null;
        if (!lock || !lock.isValid) {
            done();
            return;
        }

        let opacity = lock.getComponent(UIOpacity);
        if (!opacity) {
            opacity = lock.addComponent(UIOpacity);
        }

        tween(lock)
            .to(0.2, { scale: new Vec3(1.4, 1.4, 1) }, { easing: 'quadOut' })
            .start();
        tween(opacity)
            .to(0.2, { opacity: 0 }, { easing: 'quadIn' })
            .call(() => {
                if (lock.isValid) {
                    lock.active = false;
                }
                done();
            })
            .start();
    }

    /** 清理钉子：先亮出暂存区，再把缓冲位里的钉子一起飞过去 */
    public animateClearToBucket(moves: PinMove[], done: () => void): void {
        if (moves.length === 0) {
            done();
            return;
        }

        if (this.bucketNode && this.bucketNode.isValid) {
            this.bucketNode.active = true;
        }
        this.animateBackfill(moves, done);
    }

    /** 一块板材被点光后，整体下移并淡出，播完 deactivate 后重新分层并回调 done */
    public animateElementRemove(elementId: number, done: () => void): void {
        const node = this.elementNodes.get(elementId);
        if (!node || !node.isValid || !node.active) {
            this.applyLayerVisibility();
            done();
            return;
        }

        let opacity = node.getComponent(UIOpacity);
        if (!opacity) {
            opacity = node.addComponent(UIOpacity);
        }

        const startPos = node.position.clone();
        const endPos = new Vec3(startPos.x, startPos.y - 140, startPos.z);

        tween(opacity)
            .to(0.28, { opacity: 0 }, { easing: 'quadIn' })
            .start();
        tween(node)
            .to(0.28, { position: endPos }, { easing: 'quadIn' })
            .call(() => {
                if (node.isValid) {
                    node.active = false;
                }
                // 板材移除后，下层可能递进为显示/黑影，重新分层
                this.applyLayerVisibility();
                done();
            })
            .start();
    }

    /** 清理本 View 挂在猫盒/缓冲位节点上的组件与钉子外观（重开/换关时用） */
    public dispose(): void {
        for (const view of this.catViews.values()) {
            view.destroyPins();
            const node = view.node;
            if (node && node.isValid) {
                node.removeComponent(view);
            }
        }
        this.catViews.clear();

        // 缓冲位是场景里的持久节点（layerRootEmpty 下的 empty_hole_N），
        // 不能 removeAllChildren，否则会把 hole/holering/hole_bg/lock 等固有子节点一起删掉，
        // 换关后缓冲位就只剩空壳、不再显示。这里只清掉运行时挂上去的钉子外观。
        for (const node of this.bufferNodes.values()) {
            if (node && node.isValid) {
                for (const child of node.children.slice()) {
                    if (child.name === 'PinVisual') {
                        child.destroy();
                    }
                }
            }
        }

        // 暂存区同样只清运行时挂上去的钉子外观，并收起整个暂存区
        if (this.bucketNode && this.bucketNode.isValid) {
            for (const child of this.bucketNode.children.slice()) {
                if (child.name === 'PinVisual') {
                    child.destroy();
                }
            }
            this.bucketNode.active = false;
        }
        this.bucketNode = null;
        this.pinViews.clear();

        this.views = [];
        this.pinVisuals.clear();
        this.elementNodes.clear();
        this.bufferNodes.clear();
        this.layerNodes.clear();
        this.layerOrder = [];
        this.elementLayers.clear();
        this.layerStatus.clear();
        this.controller = null;
    }

    /** 猫盒装满：抖动、清空，播完回报 Controller 并回调 done */
    public animateCatFull(catId: number, done: () => void): void {
        const view = this.catViews.get(catId);
        const controller = this.controller;
        if (!view || !controller) {
            done();
            return;
        }

        AudioManager.play('pin_3');
        view.playFull(() => {
            controller.onCatAnimationFinished(catId);
            done();
        });
    }

    /** 猫盒换色重新入场；播完（或颜色未变无需播）回调 done */
    public animateCatEnter(catId: number, done: () => void): void {
        const controller = this.controller;
        const cat = controller ? controller.getCat(catId) : undefined;
        const view = this.catViews.get(catId);
        if (!cat || !view || cat.locked) {
            done();
            return;
        }

        const colorChanged = view.getAppliedColor() !== cat.colorId;
        view.applyColor(cat.colorId);

        if (colorChanged) {
            view.playEnter(cat.colorId, done);
        } else {
            done();
        }
    }

    // #region 板材染色与分层显示

    /** 给每块板材的 img 子节点染色（每层同色，半透明） */
    private applyBoardColors(): void {
        const controller = this.controller;
        if (!controller) {
            return;
        }

        for (const [elementId, node] of this.elementNodes) {
            const layerId = this.elementLayers.get(elementId);
            if (layerId === undefined) {
                continue;
            }
            const colorDef = LevelColorInitializer.getColorById(controller.getLayerColor(layerId));
            if (!colorDef) {
                continue;
            }
            const img = node.getChildByName('img')?.getComponent(Sprite) ?? null;
            if (img) {
                img.color = new Color(colorDef.r, colorDef.g, colorDef.b, BoardView.BOARD_ALPHA);
            }
        }
    }

    /**
     * 按「从上到下」重新计算每层的显示状态：
     * 前 visibleLayerCount 层显示，第 visibleLayerCount+1 层黑影，其余隐藏。
     * 跳过已经没有存活板材的层（等同原项目 get_element_num() <= 0）。
     */
    private applyLayerVisibility(): void {
        const controller = this.controller;
        if (!controller) {
            return;
        }

        const topToBottom = [...this.layerOrder].reverse();
        const visibleCount = DEFAULT_RULES.visibleLayerCount;
        let showNum = 0;

        for (const layerId of topToBottom) {
            if (controller.getAliveElementCount(layerId) <= 0) {
                this.applyLayerStatus(layerId, 0);
                continue;
            }
            showNum += 1;
            if (showNum <= visibleCount) {
                this.applyLayerStatus(layerId, 1);
            } else if (showNum === visibleCount + 1) {
                this.applyLayerStatus(layerId, 2);
            } else {
                this.applyLayerStatus(layerId, 0);
            }
        }
    }

    /** 应用单层显示状态，处理隐藏/显示/黑影之间的切换与闪烁 */
    private applyLayerStatus(layerId: number, status: number): void {
        const node = this.layerNodes.get(layerId);
        if (!node) {
            return;
        }
        const old = this.layerStatus.get(layerId) ?? 0;

        if (status === 0) {
            node.active = false;
            this.layerStatus.set(layerId, 0);
            return;
        }

        if (status === 1) {
            node.active = true;
            if (old === 2) {
                this.setLayerBlack(layerId, false);
            }
            if (old === 0 || old === 2) {
                this.flashLayer(node, BoardView.FLASH_T);
            }
            this.layerStatus.set(layerId, 1);
            return;
        }

        // status === 2：黑影预告（只显示黑色板材轮廓，不显示钉子）
        if (old !== 2) {
            this.setLayerBlack(layerId, true);
            node.active = false;
            this.scheduleBlackReveal(node);
            this.layerStatus.set(layerId, 2);
        }
    }

    /** 黑影层延迟出现：先隐藏，1.6s 后显示并慢速闪烁（对应原项目 set_status(2)） */
    private scheduleBlackReveal(node: Node): void {
        const ticker = { t: 0 };
        tween(ticker)
            .delay(BoardView.BLACK_DELAY)
            .call(() => {
                if (node.isValid) {
                    node.active = true;
                    this.flashLayer(node, BoardView.FLASH_T_BLACK);
                }
            })
            .start();
    }

    /** 把一层切成黑影模式或恢复彩色 */
    private setLayerBlack(layerId: number, isBlack: boolean): void {
        const controller = this.controller;
        if (!controller) {
            return;
        }
        const colorDef = LevelColorInitializer.getColorById(controller.getLayerColor(layerId));

        for (const [elementId, node] of this.elementNodes) {
            if (this.elementLayers.get(elementId) !== layerId) {
                continue;
            }
            const img = node.getChildByName('img');
            if (!img) {
                continue;
            }

            if (isBlack) {
                for (const sub of node.children) {
                    if (sub !== img) {
                        sub.active = false;
                    }
                }
                const sprite = img.getComponent(Sprite);
                if (sprite) {
                    sprite.color = new Color(0, 0, 0, BoardView.BLACK_ALPHA);
                }
            } else {
                for (const sub of node.children) {
                    sub.active = true;
                }
                const sprite = img.getComponent(Sprite);
                if (sprite && colorDef) {
                    sprite.color = new Color(
                        colorDef.r,
                        colorDef.g,
                        colorDef.b,
                        BoardView.BOARD_ALPHA,
                    );
                }
            }
        }
    }

    /** 整层闪烁：对每个板材的 img 做 UIOpacity 脉冲 */
    private flashLayer(layerNode: Node, t: number): void {
        for (const child of layerNode.children) {
            this.flashElement(child, t);
        }
    }

    /** 单个板材 img 的 UIOpacity 闪烁：100→200→100→200→100→255 */
    private flashElement(elementNode: Node, t: number): void {
        const img = elementNode.getChildByName('img');
        const opacity = img?.getComponent(UIOpacity) ?? null;
        if (!opacity) {
            return;
        }

        opacity.opacity = 100;
        tween(opacity)
            .to(t, { opacity: 200 }, { easing: 'quadInOut' })
            .to(t, { opacity: 100 }, { easing: 'quadInOut' })
            .to(t, { opacity: 200 }, { easing: 'quadInOut' })
            .to(t, { opacity: 100 }, { easing: 'quadInOut' })
            .to(t, { opacity: 255 }, { easing: 'quadInOut' })
            .call(() => {
                opacity.opacity = 255;
            })
            .start();
    }

    // #endregion

    /** 飞行目标节点 */
    private getTargetNode(placement: PinPlacement): Node | null {
        if (placement.kind === 'cat') {
            return this.catViews.get(placement.id)?.getSocketNode(placement.index) ?? null;
        }
        if (placement.kind === 'bucket') {
            return this.bucketNode;
        }
        return this.bufferNodes.get(placement.id) ?? null;
    }

    /** 落点在目标节点里的本地坐标：猫盒/缓冲位为 0，暂存区按 index 排成 3 列 */
    private getTargetLocalPosition(placement: PinPlacement): Vec3 {
        if (placement.kind !== 'bucket') {
            return new Vec3(0, 0, 0);
        }
        const column = placement.index % 3;
        const row = Math.floor(placement.index / 3);
        return new Vec3((column - 1) * 26, -row * 26, 0);
    }

    /** 把本地落点换算成世界坐标（暂存区带缩放，不能直接在世界坐标上加偏移） */
    private getTargetWorldPosition(target: Node, local: Vec3): Vec3 {
        const transform = target.getComponent(UITransform);
        if (transform) {
            return transform.convertToWorldSpaceAR(local);
        }
        return target.worldPosition.clone();
    }

    /** 从当前世界坐标飞到目标槽位，再挂到目标节点下，最后回调 done */
    private flyVisual(pinId: number, placement: PinPlacement, done: () => void): void {
        const visual = this.pinVisuals.get(pinId);
        const target = this.getTargetNode(placement);
        if (!visual || !visual.isValid || !target) {
            done();
            return;
        }

        const start = visual.worldPosition.clone();
        const endLocal = this.getTargetLocalPosition(placement);
        const end = this.getTargetWorldPosition(target, endLocal);
        const middle = new Vec3((start.x + end.x) / 2, (start.y + end.y) / 2 + 80, 0);

        const move = { t: 0 };
        let from = start.clone();
        let to = middle;
        const apply = () => {
            if (!visual.isValid) {
                return;
            }
            visual.setWorldPosition(
                from.x + (to.x - from.x) * move.t,
                from.y + (to.y - from.y) * move.t,
                from.z + (to.z - from.z) * move.t,
            );
        };

        tween(move)
            .to(0.18, { t: 1 }, { easing: 'quadInOut', onUpdate: apply })
            .call(() => {
                from = middle.clone();
                to = end.clone();
                move.t = 0;
            })
            .to(0.16, { t: 1 }, { easing: 'quadInOut', onUpdate: apply })
            .call(() => {
                if (visual.isValid) {
                    target.addChild(visual);
                    visual.setPosition(endLocal);
                    visual.setScale(1, 1, 1);
                    visual.active = true;
                    AudioManager.play('pin_2');
                }
                done();
            })
            .start();

        tween(visual)
            .to(0.18, { scale: new Vec3(1.6, 1.6, 1), angle: 180 }, { easing: 'quadInOut' })
            .to(0.16, { scale: new Vec3(1, 1, 1), angle: 360 }, { easing: 'quadInOut' })
            .start();
    }

    /** 实例化钉子预制体，挂到孔位并给钉头上色 */
    private createPinVisual(
        pinPrefab: Prefab | null,
        hole: Node,
        color: Color | null,
    ): Node | null {
        if (!pinPrefab) {
            return null;
        }

        const pinVisual = instantiate(pinPrefab);
        stripPhysics(pinVisual);
        pinVisual.setPosition(0, 0, 0);

        const head = pinVisual.getChildByName('pin')?.getComponent(Sprite) ?? null;
        if (head && color) {
            head.color = color;
        }

        hole.addChild(pinVisual);
        return pinVisual;
    }
}
