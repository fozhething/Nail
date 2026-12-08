import { _decorator, Component, Label, Node, Widget } from 'cc';
import { GameEntry } from './GameEntry';

const { ccclass, property } = _decorator;

/**
 * 挑战成功页面：挂在 Canvas/success 上。
 *
 * 编辑器接线（都是显式的，方便在 Inspector 里看到调的是谁）：
 * - continueBtn 的 Button → Click Events → 目标 success、组件 SuccessView、方法 onNextClick；
 * - closeBtn 可选，指向同组件的 onCloseClick。
 *
 * - 过关时显示，并把「第 N 关」里的 N 换成当前关卡；
 * - 显示时把自己移到同级最上层，盖住游戏界面；
 * - 进入新关卡（含重开）时自动隐藏。
 */
@ccclass('SuccessView')
export class SuccessView extends Component {
    @property({ type: Label, tooltip: '显示关卡数字的 Label（nowLevel/historyLevel）' })
    levelLabel: Label = null!;

    private entry: GameEntry | null = null;

    protected start(): void {
        // 成功页和失败页都有叫 historyLevel 的 Label，优先按页面内路径取，避免拖错
        this.levelLabel = this.findLabel('nowLevel/historyLevel') ?? this.levelLabel;

        // 启动时先收起；节点本身在编辑器里保持勾选，否则生命周期不会跑
        this.hide();

        this.entry = this.findGameEntry();
        if (!this.entry) {
            console.warn('[SuccessView] 找不到 GameEntry，成功页不会自动弹出');
            return;
        }

        this.entry.onLevelWin((level) => this.show(level));
        this.entry.onLevelChanged(() => this.hide());
        console.log('[SuccessView] 已注册过关回调');
    }

    /** 「下一关」按钮回调（在 continueBtn 的 Click Events 里绑定） */
    public onNextClick(): void {
        this.hide();
        this.entry?.nextLevel();
    }

    /** 「关闭」按钮回调：只收起页面，不影响关卡 */
    public onCloseClick(): void {
        this.hide();
    }

    /** 显示成功页，并把关卡号写进「第 N 关」 */
    private show(level: number): void {
        if (this.levelLabel) {
            this.levelLabel.string = `${level}`;
        }

        // 页面的 Widget 偏移是错的（会把页面推到屏幕外），这里关掉并居中显示
        const widget = this.node.getComponent(Widget);
        if (widget) {
            widget.enabled = false;
        }
        this.node.setPosition(0, 0, 0);

        // 移到同级最上层，盖住游戏界面
        const parent = this.node.parent;
        if (parent) {
            this.node.setSiblingIndex(parent.children.length - 1);
        }
        this.node.active = true;
        const parentName = parent ? parent.name : '无父节点';
        console.log(
            `[SuccessView] 显示挑战成功页，第 ${level} 关；` +
                `parent=${parentName}，activeInHierarchy=${this.node.activeInHierarchy}，` +
                `pos=${this.node.position.x},${this.node.position.y}，` +
                `sibling=${this.node.getSiblingIndex()}/${parent ? parent.children.length : 0}`,
        );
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
