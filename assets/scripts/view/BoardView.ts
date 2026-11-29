import { Color, instantiate, Node, Prefab, Sprite, tween, Vec3 } from 'cc';
import { LevelColorInitializer } from '../ctrl/LevelColorInitializer';
import { LevelController } from '../ctrl/LevelController';
import { SlotState } from '../data/GameTypes';
import { CatSlotView } from './CatSlotView';
import { stripPhysics } from './NodeUtils';
import { PinView } from './PinView';

/**
 * 棋盘视图：把账本里的钉子映射到预制体的孔节点上，并协调猫盒/缓冲位的落位动画。
 *
 * 只做节点绑定与动画，不写账本；点击由 PinView 转给 LevelController。
 */
export class BoardView {
    private controller: LevelController | null = null;
    private views: PinView[] = [];
    private catViews = new Map<number, CatSlotView>();
    private bufferNodes = new Map<number, Node>();
    private pinVisuals = new Map<number, Node>();
    private flyingPins = new Set<number>();
    /** 已收到“装满”事件、但动画还没开始或没播完的猫盒 */
    private pendingFull = new Map<number, number[]>();

    /**
     * @param controller 运行期控制器
     * @param holeNodes 「钉子 id → 孔节点」映射
     * @param catNodes 「猫盒 id → 节点」映射
     * @param bufferNodes 「缓冲位 id → 节点」映射
     * @param pinPrefab 钉子预制体；为空时退回给孔位染色
     */
    public setup(
        controller: LevelController,
        holeNodes: Map<number, Node>,
        catNodes: Map<number, Node>,
        bufferNodes: Map<number, Node>,
        pinPrefab: Prefab | null,
    ): void {
        this.controller = controller;
        this.views = [];
        this.catViews.clear();
        this.pinVisuals.clear();
        this.flyingPins.clear();
        this.pendingFull.clear();
        this.bufferNodes = bufferNodes;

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
            view.setup(controller, pin.id, {
                pinVisual,
                body,
                emptyRing,
                color,
                getTargetWorld: (kind, id, index) => this.getTargetWorld(kind, id, index),
                onLanded: (pinId) => this.onLanded(pinId),
                onTakeOff: (pinId) => this.flyingPins.add(pinId),
            });
            this.views.push(view);
        }

        console.log(
            `[BoardView] 绑定钉子=${this.views.length}，钉子外观=${createdVisuals}，猫盒=${this.catViews.size}`,
        );
    }

    /** 飞行目标的世界坐标 */
    private getTargetWorld(kind: 'cat' | 'buffer', id: number, index: number): Vec3 | null {
        if (kind === 'cat') {
            const view = this.catViews.get(id);
            return view ? view.getSocketNode(index).worldPosition.clone() : null;
        }
        const buffer = this.bufferNodes.get(id);
        return buffer ? buffer.worldPosition.clone() : null;
    }

    /** 一颗钉子飞到位后：挂到槽位；如果猫盒装满则播放装满动画 */
    private onLanded(pinId: number): void {
        this.flyingPins.delete(pinId);
        this.syncPinVisuals();

        for (const catId of Array.from(this.pendingFull.keys())) {
            this.tryPlayFull(catId);
        }
    }

    /** Controller 事件：猫盒刚装满 */
    public onCatFilled(catId: number, pinIds: number[]): void {
        this.pendingFull.set(catId, pinIds);
        this.tryPlayFull(catId);
    }

    /** Controller 事件：猫盒换上新颜色 */
    public onCatRefilled(catId: number): void {
        const controller = this.controller;
        const cat = controller ? controller.getCat(catId) : undefined;
        const view = this.catViews.get(catId);
        if (!cat || !view || cat.locked) {
            return;
        }

        const colorChanged = view.getAppliedColor() !== cat.colorId;
        view.applyColor(cat.colorId);

        if (colorChanged) {
            view.playEnter(cat.colorId, () => {
                this.syncPinVisuals();
                this.tryPlayFull(catId);
            });
        } else {
            this.syncPinVisuals();
            this.tryPlayFull(catId);
        }
    }

    /** Controller 事件：缓冲位钉子被吸回猫盒 */
    public onPinsBackfilled(_catId: number, _pinIds: number[]): void {
        this.syncPinVisuals();
    }

    /** 等钉子都落位后，再播放装满动画 */
    private tryPlayFull(catId: number): void {
        const pinIds = this.pendingFull.get(catId);
        if (!pinIds) {
            return;
        }
        if (pinIds.some((pinId) => this.flyingPins.has(pinId))) {
            return;
        }

        const view = this.catViews.get(catId);
        if (!view || view.isFlying()) {
            return;
        }

        this.pendingFull.delete(catId);
        this.syncPinVisuals();
        view.playFull(() => this.controller?.onCatAnimationFinished(catId));
    }

    /** 让每颗钉子的外观出现在账本里对应的槽位上 */
    private syncPinVisuals(): void {
        const controller = this.controller;
        if (!controller) {
            return;
        }

        for (const pin of controller.getPins()) {
            if (this.flyingPins.has(pin.id)) {
                continue;
            }

            const visual = this.pinVisuals.get(pin.id);
            if (!visual || !visual.isValid || !visual.active) {
                continue;
            }

            const placement = controller.getPinPlacement(pin.id);
            if (!placement) {
                continue;
            }

            if (placement.kind === 'cat') {
                const cat = controller.getCat(placement.id);
                // 已清空且没有等待动画的猫盒不再接收钉子外观
                if (
                    !cat ||
                    (cat.state === SlotState.Done &&
                        cat.pinIds.length === 0 &&
                        !this.pendingFull.has(placement.id))
                ) {
                    continue;
                }
            }

            const target =
                placement.kind === 'cat'
                    ? (this.catViews.get(placement.id)?.getSocketNode(placement.index) ?? null)
                    : (this.bufferNodes.get(placement.id) ?? null);
            if (!target) {
                continue;
            }

            if (visual.parent === target && visual.active) {
                visual.setPosition(0, 0, 0);
                visual.setScale(1, 1, 1);
                continue;
            }

            this.moveVisual(visual, target);
        }
    }

    /** 从当前位置飞到目标槽位，再挂到目标节点下 */
    private moveVisual(visual: Node, target: Node): void {
        const start = visual.worldPosition.clone();
        const end = target.worldPosition.clone();
        const state = { t: 0 };

        tween(state)
            .to(0.25, { t: 1 }, {
                easing: 'quadInOut',
                onUpdate: () => {
                    if (!visual.isValid || !visual.active) {
                        return;
                    }
                    visual.setWorldPosition(
                        start.x + (end.x - start.x) * state.t,
                        start.y + (end.y - start.y) * state.t,
                        0,
                    );
                },
            })
            .call(() => {
                if (!visual.isValid || !visual.active) {
                    return;
                }
                target.addChild(visual);
                visual.setPosition(0, 0, 0);
                visual.setScale(1, 1, 1);
                visual.active = true;
            })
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
