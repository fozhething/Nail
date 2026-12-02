import { _decorator, Component, Label, Node } from 'cc';
import { GameEntry } from './GameEntry';

const { ccclass, property } = _decorator;

/**
 * 关卡编号显示：挂在 Canvas/levleNum 上。
 *
 * 「第 N 关」里的 N 由本类刷新：进关、下一关、重开都会更新。
 * 数字 Label 优先用 Inspector 拖入；没拖时自动找子节点里当前是纯数字的 Label。
 */
@ccclass('LevelNumberView')
export class LevelNumberView extends Component {
    @property({ type: Label, tooltip: '显示关卡数字的 Label（「第 N 关」里的 N）' })
    numberLabel: Label = null!;

    private entry: GameEntry | null = null;
    private shownLevel = -1;

    protected start(): void {
        this.numberLabel = this.numberLabel ?? this.findNumberLabel();
        if (!this.numberLabel) {
            console.warn('[LevelNumberView] 找不到显示数字的 Label，关卡号不会更新');
            return;
        }

        this.entry = this.findGameEntry();
        if (!this.entry) {
            console.warn('[LevelNumberView] 找不到 GameEntry，关卡号不会更新');
            return;
        }
        this.entry.onLevelChanged((level) => this.render(level));
    }

    private render(level: number): void {
        if (level === this.shownLevel || !this.numberLabel) {
            return;
        }
        this.shownLevel = level;
        this.numberLabel.string = `${level}`;
    }

    /** 没在 Inspector 绑定时的兜底：取子节点里当前是纯数字的 Label */
    private findNumberLabel(): Label | null {
        for (const label of this.node.getComponentsInChildren(Label)) {
            if (/^\d+$/.test(label.string.trim())) {
                return label;
            }
        }
        return null;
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
