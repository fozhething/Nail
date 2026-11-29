import { _decorator, Color, Component, Node, Sprite, tween, Vec3 } from 'cc';
import { LevelController, PinPlacement } from '../ctrl/LevelController';
import { PinState } from '../data/GameTypes';

const { ccclass } = _decorator;

/** 单颗钉子的显示参数 */
export interface PinViewOptions {
    /** 真正的钉子预制体实例；为空时退回给孔位染色 */
    pinVisual: Node | null;
    /** 孔位里的 hole 图片，作为无钉子预制体时的占位色块 */
    body: Sprite | null;
    /** 空孔占位环，钉子被取走后显示 */
    emptyRing: Node | null;
    /** 钉子颜色 */
    color: Color | null;
    /** 取目标位置的世界坐标，用于飞行动画 */
    getTargetWorld:
        | ((kind: 'cat' | 'buffer', id: number, index: number) => Vec3 | null)
        | null;
    /** 钉子落位后的回调，由 BoardView 负责把外观挂到槽位上 */
    onLanded: ((pinId: number) => void) | null;
    /** 钉子开始飞行时的回调，BoardView 用它避免同步逻辑抢走飞行中的外观 */
    onTakeOff: ((pinId: number) => void) | null;
}

/**
 * 单颗钉子的显示与点击。
 *
 * 动画参考原项目：挡住时左右抖动；放入猫盒/缓冲位时放大旋转，再飞向目标。
 */
@ccclass('PinView')
export class PinView extends Component {
    private controller: LevelController | null = null;
    private pinId = 0;
    private options: PinViewOptions = {
        pinVisual: null,
        body: null,
        emptyRing: null,
        color: null,
        getTargetWorld: null,
        onLanded: null,
        onTakeOff: null,
    };
    private picked = false;

    public setup(controller: LevelController, pinId: number, options: PinViewOptions): void {
        this.controller = controller;
        this.pinId = pinId;
        this.options = options;
        this.picked = false;

        this.applyColor();
        this.render();
        this.node.on(Node.EventType.TOUCH_END, this.onClick, this);
    }

    protected onDestroy(): void {
        this.node.off(Node.EventType.TOUCH_END, this.onClick, this);
    }

    private onClick(): void {
        if (this.picked || !this.controller) {
            return;
        }

        // 先标记“这颗钉子即将飞行”，避免 Controller 在同一次点击里发出的
        // CatFilled 事件误以为它已经落位，提前播放装满动画
        this.options.onTakeOff?.(this.pinId);

        if (!this.controller.pickPin(this.pinId)) {
            // 被拒绝（可能被上层挡住，或已经结束）：取消飞行标记并抖一下
            this.options.onLanded?.(this.pinId);
            this.playBlocked();
            return;
        }

        this.picked = true;

        const pin = this.controller.getPin(this.pinId);
        if (pin) {
            const where =
                pin.state === PinState.InCat
                    ? '猫盒'
                    : pin.state === PinState.InBuffer
                      ? '缓冲位'
                      : '未进入';
            console.log(`[PinView] 钉子 ${this.pinId} → ${where}`);
        }

        const placement = this.controller.getPinPlacement(this.pinId);
        this.flyTo(placement, () => {
            this.render();
            this.options.onLanded?.(this.pinId);
        });
    }

    /** 放大、旋转，再飞向目标（按世界坐标插值） */
    private flyTo(placement: PinPlacement | null, done: () => void): void {
        const visual = this.options.pinVisual;
        const target =
            placement && this.options.getTargetWorld
                ? this.options.getTargetWorld(placement.kind, placement.id, placement.index)
                : null;

        if (!visual || !target) {
            done();
            return;
        }

        const start = visual.worldPosition.clone();
        const end = target.clone();
        const middle = new Vec3(
            (start.x + end.x) / 2,
            (start.y + end.y) / 2 + 80,
            0,
        );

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
            .call(() => done())
            .start();

        tween(visual)
            .to(
                0.18,
                { scale: new Vec3(1.6, 1.6, 1), angle: 180 },
                { easing: 'quadInOut' },
            )
            .to(
                0.16,
                { scale: new Vec3(1, 1, 1), angle: 360 },
                { easing: 'quadInOut' },
            )
            .start();
    }

    /** 被拒绝时的左右抖动 */
    private playBlocked(): void {
        const visual = this.options.pinVisual;
        if (!visual) {
            return;
        }

        tween(visual)
            .by(0.035, { position: new Vec3(5, 0, 0) })
            .by(0.035, { position: new Vec3(-10, 0, 0) })
            .by(0.035, { position: new Vec3(10, 0, 0) })
            .by(0.035, { position: new Vec3(-5, 0, 0) })
            .call(() => visual.setPosition(0, 0, 0))
            .start();
    }

    private applyColor(): void {
        const { body, color } = this.options;
        if (body && color) {
            body.color = color;
        }
    }

    /** 按账本状态刷新显示：在板上就显示钉子，被取走就显示空孔 */
    private render(): void {
        const pin = this.controller ? this.controller.getPin(this.pinId) : undefined;
        if (!pin) {
            return;
        }

        const onBoard = pin.state === PinState.OnBoard;

        if (this.options.pinVisual) {
            // 钉子落位后仍然保留在场上，由 BoardView 挂到猫盒/缓冲位的孔位
            this.options.pinVisual.active = true;
            if (this.options.body) {
                this.options.body.node.active = false;
            }
        } else if (this.options.body) {
            this.options.body.node.active = onBoard;
        }

        if (this.options.emptyRing) {
            this.options.emptyRing.active = !onBoard;
        }
    }
}
