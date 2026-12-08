import { _decorator, Component, Label, Node, Widget } from 'cc';
import { GameEntry } from './GameEntry';

const { ccclass, property } = _decorator;

/**
 * 挑战失败页面：挂在 Canvas/gameOver 上。
 *
 * 编辑器接线（显式，便于在 Inspector 里看到调的是谁）：
 * - restartBtn 的 Button → Click Events → 目标 gameOver、组件 GameOverView、方法 onRestartClick；
 * - continueBtn 的 Button → Click Events → 同上，方法 onContinueClick。
 *
 * - 失败时显示；进入新关卡时自动隐藏；
 * - 页面 Widget 偏移是错的（会把页面推到屏幕外），显示时代码会关掉并居中。
 */
@ccclass('GameOverView')
export class GameOverView extends Component {
    @property({ type: Label, tooltip: '显示关卡数字的 Label（history/historyLevel）' })
    levelLabel: Label = null!;

    private entry: GameEntry | null = null;

    protected start(): void {
        // 成功页和失败页都有叫 historyLevel 的 Label，优先按页面内路径取，避免拖错
        this.levelLabel = this.findLabel('history/historyLevel') ?? this.levelLabel;

        // 启动时先收起；节点本身在编辑器里保持勾选，否则生命周期不会跑
        this.hide();

        this.entry = this.findGameEntry();
        if (!this.entry) {
            console.warn('[GameOverView] 找不到 GameEntry，失败页不会自动弹出');
            return;
        }

        this.entry.onLevelLose((level) => this.show(level));
        this.entry.onLevelChanged(() => this.hide());
        console.log('[GameOverView] 已注册失败回调');
    }

    /** 「重新开始」按钮回调 */
    public onRestartClick(): void {
        this.hide();
        this.entry?.restartCurrentLevel();
    }

    /** 「继续游戏」按钮回调：回退两颗钉子（回退逻辑待实现） */
    public onContinueClick(): void {
        this.entry?.revive();
    }

    private show(level: number): void {
        if (this.levelLabel) {
            this.levelLabel.string = `${level}`;
        }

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
        console.log(`[GameOverView] 显示挑战失败页，第 ${level} 关`);
    }

    private hide(): void {
        this.node.active = false;
    }

    private findLabel(path: string): Label | null {
        return this.node.getChildByPath(path)?.getComponent(Label) ?? null;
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
