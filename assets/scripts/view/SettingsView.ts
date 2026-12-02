import {
    _decorator,
    Button,
    Color,
    Component,
    Graphics,
    Label,
    Node,
    tween,
    UIOpacity,
    UITransform,
} from 'cc';
import { Difficulty } from '../data/GameTypes';
import { AudioManager } from '../tools/AudioManager';
import { GameEntry } from './GameEntry';

const { ccclass } = _decorator;

interface DifficultyOption {
    value: Difficulty;
    name: string;
    desc: string;
}

/** 对外只开放三档；Dropped 档留给关卡曲线做中间过渡 */
const OPTIONS: readonly DifficultyOption[] = [
    { value: Difficulty.Easy, name: '简单', desc: '只挑当前点得到的颜色' },
    { value: Difficulty.Normal, name: '普通', desc: '场上有这个颜色，可能要拆层' },
    { value: Difficulty.Hard, name: '困难', desc: '不看钉子，纯随机' },
];

const PANEL_WIDTH = 520;
const PANEL_HEIGHT = 560;
const BUTTON_WIDTH = 400;
const BUTTON_HEIGHT = 88;
const BUTTON_GAP = 24;
const TOGGLE_HEIGHT = 72;

const COLOR_PANEL = new Color(28, 30, 40, 235);
const COLOR_SELECTED = new Color(118, 214, 29, 255);
const COLOR_NORMAL = new Color(58, 62, 78, 255);
const COLOR_TEXT = new Color(255, 255, 255, 255);
const COLOR_DESC = new Color(180, 186, 200, 255);
const COLOR_TOAST = new Color(0, 0, 0, 200);

/** 入口节点的点击区域最小尺寸，避免 UITransform 太小导致点不中 */
const MIN_HIT_SIZE = 80;

/**
 * 设置入口：挂在场景里的 sting 节点上，点击弹出难度选择面板。
 *
 * 用法：Button 组件的 Click Events 里添加一项 →
 * 对象选 stting、组件选 SettingsView、方法选 onClick。
 * 代码里也挂了同样的监听兜底，编辑器漏配也不会没反应。
 *
 * 只负责 UI；难度本身写在账本里，读写都通过 GameEntry 转给 LevelController。
 * 节点由本组件自己绑定（@property 或自身节点），不往 GameEntry 上堆。
 */
@ccclass('SettingsView')
export class SettingsView extends Component {
    private panel: Node | null = null;
    private toast: Node | null = null;
    private entry: GameEntry | null = null;
    private readonly buttonBgs = new Map<Difficulty, Graphics>();
    private soundToggleBg: Graphics | null = null;
    private soundToggleLabel: Label | null = null;

    protected start(): void {
        // 3.8 没有 getComponentInParent，手动沿父节点往上找；
        // GameEntry 挂在父节点 Canvas 上
        this.entry = this.findGameEntry();
        this.ensureHitArea();

        const button = this.node.getComponent(Button);
        const transform = this.node.getComponent(UITransform);
        console.log(
            `[SettingsView] 初始化：entry=${!!this.entry}，button=${!!button}，` +
                `clickEvents=${button ? button.clickEvents.length : 0}，` +
                `size=${transform ? `${transform.width}x${transform.height}` : '无'}`,
        );

        // 无论编辑器有没有配 Click Events，都挂一份兜底监听，避免配置失效时完全没反应
        if (button) {
            this.node.on(Button.EventType.CLICK, this.onClick, this);
        } else {
            this.node.on(Node.EventType.TOUCH_END, this.onClick, this);
        }
    }

    protected onDestroy(): void {
        this.node.off(Button.EventType.CLICK, this.onClick, this);
        this.node.off(Node.EventType.TOUCH_END, this.onClick, this);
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

    /**
     * 按钮入口：在 Button 组件的 Click Events 里指向本方法即可。
     * 参数由引擎传入（EventTouch / customEventData），这里不需要。
     */
    public onClick(): void {
        console.log('[SettingsView] 点击设置入口');
        if (!this.panel) {
            this.buildPanel();
        }
        if (!this.panel) {
            return;
        }
        this.refreshSelection();
        this.refreshSoundToggle();
        this.panel.active = true;
    }

    /**
     * 保证入口节点接得住点击：
     * 节点没有尺寸（Button 依赖的 UITransform 为 0）时用子 Label 的尺寸兜底；
     * 尺寸小于最小值时也放大到最小值。
     */
    private ensureHitArea(): void {
        const transform =
            this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        if (transform.width >= MIN_HIT_SIZE && transform.height >= MIN_HIT_SIZE) {
            return;
        }

        const labelSize = this.node
            .getComponentInChildren(Label)
            ?.node.getComponent(UITransform)?.contentSize;

        transform.setContentSize(
            Math.max(MIN_HIT_SIZE, labelSize?.width ?? 0),
            Math.max(MIN_HIT_SIZE, labelSize?.height ?? 0),
        );
    }

    private close(): void {
        if (this.panel) {
            this.panel.active = false;
        }
    }

    private buildPanel(): void {
        const parent = this.node.parent;
        if (!parent) {
            return;
        }

        // 根节点当全屏遮罩：点空白处关闭
        const root = new Node('DifficultyPanel');
        parent.addChild(root);
        const canvasSize = parent.getComponent(UITransform)?.contentSize;
        const rootTransform = root.addComponent(UITransform);
        rootTransform.setContentSize(canvasSize?.width ?? 1280, canvasSize?.height ?? 720);
        root.on(Node.EventType.TOUCH_END, this.close, this);

        const panel = new Node('Panel');
        root.addChild(panel);
        const panelTransform = panel.addComponent(UITransform);
        panelTransform.setContentSize(PANEL_WIDTH, PANEL_HEIGHT);
        const bg = panel.addComponent(Graphics);
        bg.fillColor = COLOR_PANEL;
        bg.roundRect(-PANEL_WIDTH / 2, -PANEL_HEIGHT / 2, PANEL_WIDTH, PANEL_HEIGHT, 20);
        bg.fill();

        this.createLabel(panel, '游戏难度', 0, PANEL_HEIGHT / 2 - 60, 34, COLOR_TEXT);

        OPTIONS.forEach((option, index) => {
            const y = PANEL_HEIGHT / 2 - 160 - index * (BUTTON_HEIGHT + BUTTON_GAP);
            const button = new Node(`Btn_${option.value}`);
            panel.addChild(button);
            button.setPosition(0, y, 0);

            const buttonTransform = button.addComponent(UITransform);
            buttonTransform.setContentSize(BUTTON_WIDTH, BUTTON_HEIGHT);

            const graphics = button.addComponent(Graphics);
            this.buttonBgs.set(option.value, graphics);

            this.createLabel(button, option.name, 0, 16, 26, COLOR_TEXT);
            this.createLabel(button, option.desc, 0, -20, 18, COLOR_DESC);

            button.on(Node.EventType.TOUCH_END, () => this.onOptionClick(option.value), this);
        });

        // 音效开关
        const toggle = new Node('SoundToggle');
        panel.addChild(toggle);
        toggle.setPosition(0, -220, 0);
        const toggleTransform = toggle.addComponent(UITransform);
        toggleTransform.setContentSize(BUTTON_WIDTH, TOGGLE_HEIGHT);
        this.soundToggleBg = toggle.addComponent(Graphics);
        this.soundToggleLabel = this.createLabel(toggle, '', 0, 0, 24, COLOR_TEXT);
        toggle.on(Node.EventType.TOUCH_END, this.onToggleSound, this);

        this.panel = root;
    }

    private onToggleSound(): void {
        AudioManager.toggleMuted();
        this.refreshSoundToggle();
    }

    /** 刷新音效开关的文案与底色 */
    private refreshSoundToggle(): void {
        const muted = AudioManager.isMuted();
        if (this.soundToggleLabel) {
            this.soundToggleLabel.string = muted ? '音效：关' : '音效：开';
        }

        const bg = this.soundToggleBg;
        if (!bg) {
            return;
        }
        bg.clear();
        bg.fillColor = muted ? COLOR_NORMAL : COLOR_SELECTED;
        bg.roundRect(-BUTTON_WIDTH / 2, -TOGGLE_HEIGHT / 2, BUTTON_WIDTH, TOGGLE_HEIGHT, 14);
        bg.fill();
    }

    private onOptionClick(difficulty: Difficulty): void {
        if (!this.entry) {
            console.error('[SettingsView] 找不到 GameEntry，难度无法写入账本');
            this.showToast('设置失败：找不到 GameEntry');
            this.close();
            return;
        }

        this.entry.setDifficulty(difficulty);
        // 读回来校验，确保真的写进了账本
        const actual = this.entry.getDifficulty();
        console.log(`[SettingsView] 难度切换为 ${difficulty}，账本实际为 ${actual}`);

        this.showToast(
            actual === difficulty
                ? `当前难度：${this.difficultyName(actual)}`
                : '难度设置失败',
        );
        this.close();
    }

    private difficultyName(difficulty: Difficulty): string {
        return OPTIONS.find((option) => option.value === difficulty)?.name ?? difficulty;
    }

    /** 屏幕下方弹一条提示，1.2 秒后淡出 */
    private showToast(text: string): void {
        const parent = this.node.parent;
        if (!parent) {
            return;
        }

        if (this.toast && this.toast.isValid) {
            this.toast.destroy();
        }

        const width = 420;
        const height = 72;
        const toast = new Node('DifficultyToast');
        parent.addChild(toast);
        toast.setPosition(0, -120, 0);

        const transform = toast.addComponent(UITransform);
        transform.setContentSize(width, height);

        const bg = toast.addComponent(Graphics);
        bg.fillColor = COLOR_TOAST;
        bg.roundRect(-width / 2, -height / 2, width, height, 16);
        bg.fill();

        this.createLabel(toast, text, 0, 0, 26, COLOR_TEXT);

        const opacity = toast.addComponent(UIOpacity);
        tween(opacity)
            .delay(1.2)
            .to(0.4, { opacity: 0 })
            .call(() => {
                if (toast.isValid) {
                    toast.destroy();
                }
            })
            .start();

        this.toast = toast;
    }

    /** 按当前难度重绘按钮选中态 */
    private refreshSelection(): void {
        const current = this.entry ? this.entry.getDifficulty() : Difficulty.Normal;
        for (const [difficulty, graphics] of this.buttonBgs) {
            graphics.clear();
            graphics.fillColor = difficulty === current ? COLOR_SELECTED : COLOR_NORMAL;
            graphics.roundRect(
                -BUTTON_WIDTH / 2,
                -BUTTON_HEIGHT / 2,
                BUTTON_WIDTH,
                BUTTON_HEIGHT,
                14,
            );
            graphics.fill();
        }
    }

    /** 在指定节点中心偏移 (x, y) 处创建一个居中的文字 */
    private createLabel(
        parent: Node,
        text: string,
        x: number,
        y: number,
        fontSize: number,
        color: Color,
    ): Label {
        const labelNode = new Node('Label');
        parent.addChild(labelNode);
        labelNode.setPosition(x, y, 0);

        const transform = labelNode.addComponent(UITransform);
        transform.setContentSize(BUTTON_WIDTH, fontSize + 12);

        const label = labelNode.addComponent(Label);
        label.string = text;
        label.fontSize = fontSize;
        label.lineHeight = fontSize + 6;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.color = color;
        return label;
    }
}
