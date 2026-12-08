import { _decorator, Component, Label, Node, tween, UIOpacity, Vec3, Widget } from 'cc';
import { GameEntry } from './GameEntry';

const { ccclass, property } = _decorator;

/** 入场：背景淡入时长 */
const BG_FADE_IN = 0.18;
/** 入场：关卡号码弹跳时长 */
const LEVEL_IN = 0.3;
/** 退场总时长 */
const OUT_TOTAL = 0.36;

/**
 * 关卡加载页：挂在 Canvas/loadIng 上。
 *
 * Inspector 可绑（不绑则按名字自动找）：
 * - bgNode：全屏背景（子节点 bg）
 * - levelRoot：「第 N 关」的父节点（子节点 nowLevel）
 * - levelLabel：显示关卡数字的 Label（nowLevel/historyLevel）
 *
 * 用法：GameEntry 在进入关卡时 show()，装配完成且满最短展示时间后 hide()。
 * 不走 PresentationDirector，避免被 resetLevel 的清队列打断。
 */
@ccclass('LoadIngView')
export class LoadIngView extends Component {
    @property({ type: Node, tooltip: '全屏背景（默认子节点 bg）' })
    bgNode: Node = null!;

    @property({ type: Node, tooltip: '「第 N 关」父节点（默认子节点 nowLevel）' })
    levelRoot: Node = null!;

    @property({ type: Label, tooltip: '关卡数字 Label（默认 nowLevel/historyLevel）' })
    levelLabel: Label = null!;

    protected start(): void {
        this.resolveNodes();
        this.node.active = false;

        const entry = this.findGameEntry();
        if (!entry) {
            console.warn('[LoadIngView] 找不到 GameEntry，加载页不会自动显示');
            return;
        }
        entry.registerLoadingView(this);
    }

    /** 显示加载页并播入场动画；动画结束后 resolve */
    public show(level: number): Promise<void> {
        if (this.levelLabel) {
            this.levelLabel.string = `${level}`;
        }

        // 页面在编辑器里可能被摆到屏幕外（Widget 偏移），显示时置中并置顶
        const widget = this.node.getComponent(Widget);
        if (widget) {
            widget.enabled = false;
        }
        this.node.setPosition(0, 0, 0);

        const parent = this.node.parent;
        if (parent) {
            this.node.setSiblingIndex(parent.children.length - 1);
        }
        this.node.active = true;

        const bgOpacity = this.ensureOpacity(this.bgNode);
        if (bgOpacity) {
            bgOpacity.opacity = 0;
            tween(bgOpacity).to(BG_FADE_IN, { opacity: 255 }).start();
        }

        const root = this.levelRoot;
        const rootOpacity = this.ensureOpacity(root);
        if (!root) {
            return this.wait(BG_FADE_IN);
        }
        if (rootOpacity) {
            rootOpacity.opacity = 255;
        }

        const home = root.position.clone();
        root.setScale(0.7, 0.7, 1);
        root.setPosition(home.x, home.y + 40, home.z);

        return new Promise<void>((resolve) => {
            tween(root)
                .to(BG_FADE_IN, { scale: new Vec3(1.1, 1.1, 1), position: home }, { easing: 'quadOut' })
                .to(LEVEL_IN - BG_FADE_IN, { scale: new Vec3(1, 1, 1) }, { easing: 'quadIn' })
                .call(() => resolve())
                .start();
        });
    }

    /** 播退场动画，结束后隐藏页面 */
    public hide(): Promise<void> {
        if (!this.node.active) {
            return Promise.resolve();
        }

        const rootOpacity = this.ensureOpacity(this.levelRoot);
        if (rootOpacity) {
            tween(rootOpacity).to(0.15, { opacity: 0 }).start();
        }

        const bg = this.bgNode;
        if (bg) {
            const bgOpacity = this.ensureOpacity(bg);
            if (bgOpacity) {
                tween(bgOpacity).delay(0.08).to(0.25, { opacity: 0 }).start();
            }
            tween(bg)
                .delay(0.08)
                .to(0.25, { scale: new Vec3(1.05, 1.05, 1) }, { easing: 'quadIn' })
                .start();
        }

        return new Promise<void>((resolve) => {
            tween({ t: 0 })
                .delay(OUT_TOTAL)
                .call(() => {
                    this.resetVisual();
                    resolve();
                })
                .start();
        });
    }

    /** 恢复透明度/缩放并隐藏，供下次 show 复用 */
    private resetVisual(): void {
        this.node.active = false;

        const bg = this.bgNode;
        if (bg) {
            bg.setScale(1, 1, 1);
            const bgOpacity = this.ensureOpacity(bg);
            if (bgOpacity) {
                bgOpacity.opacity = 255;
            }
        }

        const rootOpacity = this.ensureOpacity(this.levelRoot);
        if (rootOpacity) {
            rootOpacity.opacity = 255;
        }
    }

    private ensureOpacity(node: Node | null): UIOpacity | null {
        if (!node) {
            return null;
        }
        return node.getComponent(UIOpacity) ?? node.addComponent(UIOpacity);
    }

    private wait(seconds: number): Promise<void> {
        return new Promise<void>((resolve) => {
            tween({ t: 0 }).delay(seconds).call(() => resolve()).start();
        });
    }

    private resolveNodes(): void {
        this.bgNode = this.bgNode ?? this.node.getChildByName('bg');
        this.levelRoot = this.levelRoot ?? this.node.getChildByName('nowLevel');
        this.levelLabel =
            this.levelLabel ??
            this.levelRoot?.getChildByName('historyLevel')?.getComponent(Label) ??
            null;
    }

    /** 沿父节点往上找 GameEntry（3.8 没有 getComponentInParent） */
    private findGameEntry(): GameEntry | null {
        let node: Node | null = this.node;
        while (node) {
            const entry = node.getComponent(GameEntry);
            if (entry) {
                return entry;
            }
            node = node.parent;
        }
        return null;
    }
}
