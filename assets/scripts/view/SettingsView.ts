import { _decorator, Component, Label, Node, Widget } from 'cc';
import { Difficulty } from '../data/GameTypes';
import { AudioManager } from '../tools/AudioManager';
import { GameEntry } from './GameEntry';

const { ccclass, property } = _decorator;

const DIFFICULTY_NAME: Record<Difficulty, string> = {
    [Difficulty.Easy]: '简单',
    [Difficulty.Normal]: '普通',
    [Difficulty.Hard]: '困难',
};

/**
 * 设置界面：挂在 Canvas/stting 上。
 *
 * Inspector：
 * - panel：设置面板根节点，拖 Canvas/Manue
 * - difficultyLabel / soundLabel：可选文本
 *
 * Button 的 Click Events（对象槽都拖 stting）：
 * - stting → onClick
 * - closeBtn → onCloseClick
 * - restartBtn → onRestartClick
 * - soundBtn → onToggleSoundClick
 * - easyBtn → onEasyClick
 * - midHardBtn → onNormalClick
 * - highHardBtn → onHardClick
 */
@ccclass('SettingsView')
export class SettingsView extends Component {
    @property({ type: Node, tooltip: '设置面板根节点（Canvas/Manue）' })
    panel: Node = null!;

    @property({ type: Label, tooltip: '显示当前难度的文本（可选）' })
    difficultyLabel: Label = null!;

    @property({ type: Label, tooltip: '音效开关文本（可选）' })
    soundLabel: Label = null!;

    private entry: GameEntry | null = null;

    protected start(): void {
        this.entry = this.findGameEntry();
        if (this.panel) {
            this.panel.active = false;
        }
    }

    /** 「设置」入口：打开或收起面板 */
    public onClick(): void {
        if (!this.panel) {
            return;
        }
        if (this.panel.active) {
            this.panel.active = false;
            return;
        }

        this.refresh();

        // 面板的 Widget 偏移会把它推到屏幕外，打开时关掉并居中
        const widget = this.panel.getComponent(Widget);
        if (widget) {
            widget.enabled = false;
        }
        this.panel.setPosition(0, 0, 0);

        const parent = this.panel.parent;
        if (parent) {
            this.panel.setSiblingIndex(parent.children.length - 1);
        }
        this.panel.active = true;
    }

    /** 收起面板 */
    public onCloseClick(): void {
        if (this.panel) {
            this.panel.active = false;
        }
    }

    /** 重开当前关 */
    public onRestartClick(): void {
        console.log('[SettingsView] 重新开始当前关');
        this.onCloseClick();
        this.entry?.restartCurrentLevel();
    }

    /** 难度：简单 */
    public onEasyClick(): void {
        this.applyDifficulty(Difficulty.Easy);
    }

    /** 难度：普通 */
    public onNormalClick(): void {
        this.applyDifficulty(Difficulty.Normal);
    }

    /** 难度：困难 */
    public onHardClick(): void {
        this.applyDifficulty(Difficulty.Hard);
    }

    /** 音效开关 */
    public onToggleSoundClick(): void {
        const muted = AudioManager.toggleMuted();
        this.refresh();
        console.log(`[SettingsView] 音效${muted ? '已关闭' : '已开启'}`);
    }

    private applyDifficulty(difficulty: Difficulty): void {
        if (!this.entry) {
            console.warn('[SettingsView] 找不到 GameEntry，难度未写入');
            return;
        }
        this.entry.setDifficulty(difficulty);
        this.refresh();
        console.log(`[SettingsView] 当前难度 = ${DIFFICULTY_NAME[difficulty]}`);
    }

    private refresh(): void {
        if (this.difficultyLabel) {
            const current = this.entry ? this.entry.getDifficulty() : Difficulty.Normal;
            this.difficultyLabel.string = `当前难度：${DIFFICULTY_NAME[current]}`;
        }
        if (this.soundLabel) {
            this.soundLabel.string = AudioManager.isMuted() ? '音效：关' : '音效：开';
        }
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
