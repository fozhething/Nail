import { _decorator, Color, Component, Node, Sprite, tween, Vec3 } from 'cc';
import { LevelController } from '../ctrl/LevelController';
import { PinState } from '../data/GameTypes';
import { AudioManager } from '../tools/AudioManager';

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
}

/**
 * 单颗钉子的显示与点击。
 *
 * 只负责：点击转发给 Controller、刷新自己的孔位外观（钉子/空孔）、被挡住时抖动。
 * 飞行动画不在这里播，由 BoardView 经 PresentationDirector 统一调度。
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

        // 逻辑层决定能否拔起、去向哪里；动画由导演调度，本类不自行飞。
        if (!this.controller.pickPin(this.pinId)) {
            AudioManager.play('warn');
            this.playBlocked();
            return;
        }

        AudioManager.play('pin_1');
        this.picked = true;
        this.render();
    }

    /** 道具刷新颜色时更新自己记录的颜色；钉子外观的染色由 BoardView 负责 */
    public applyPinColor(color: Color | null): void {
        this.options.color = color;
        this.applyColor();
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
