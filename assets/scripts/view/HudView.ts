import { Button, Color, Label, Node, Sprite, SpriteFrame, tween, UITransform, Vec3 } from 'cc';
import { AudioManager } from '../tools/AudioManager';

/** 按钮背景的绿色，对齐参考项目 Home 场景 startButton 的 Sprite 颜色 */
const BUTTON_GREEN = new Color(118, 214, 29, 255);

/**
 * 结果提示：过关 / 失败，附一个「下一关 / 重开」按钮。
 *
 * 按钮外观对齐 Home 场景的 startButton：绿色圆角底 + 白色居中文字 + 按下缩放。
 * 整体居中显示在画布中央（世界重心）。
 *
 * 动画节奏对齐原项目：
 * - 过关：标题 scale 3→1（0.5s），按钮延迟 1s 显示；
 * - 失败：标题 scale 2→1（0.4s），按钮延迟 1.4s 显示。
 */
export class HudView {
    private root: Node | null = null;
    private title: Label | null = null;
    private titleNode: Node | null = null;
    private buttonNode: Node | null = null;
    private buttonLabel: Label | null = null;
    private buttonFrame: SpriteFrame | null = null;
    private action: (() => void) | null = null;
    private onNext: (() => void) | null = null;
    private onRestart: (() => void) | null = null;

    /**
     * @param parent 一般传 Canvas 节点
     * @param buttonFrame 按钮背景精灵帧（btn_green），为空时退回纯文字
     * @param onNext 「下一关」按钮回调
     * @param onRestart 「重开」按钮回调
     */
    public setup(
        parent: Node,
        buttonFrame: SpriteFrame | null,
        onNext: () => void,
        onRestart: () => void,
    ): void {
        this.buttonFrame = buttonFrame;
        this.onNext = onNext;
        this.onRestart = onRestart;

        const root = new Node('HudResult');
        parent.addChild(root);
        root.setPosition(0, 0, 0);

        // 标题：居中在画布重心偏上
        const titleNode = new Node('Title');
        root.addChild(titleNode);
        titleNode.setPosition(0, 90, 0);
        const titleTransform = titleNode.addComponent(UITransform);
        titleTransform.setContentSize(600, 160);
        const title = titleNode.addComponent(Label);
        title.fontSize = 48;
        title.lineHeight = 60;
        title.horizontalAlign = Label.HorizontalAlign.CENTER;
        title.verticalAlign = Label.VerticalAlign.CENTER;
        title.string = '';

        // 按钮：重心偏下
        const buttonNode = this.createButton(root, '');
        buttonNode.setPosition(0, -60, 0);

        root.active = false;

        this.root = root;
        this.title = title;
        this.titleNode = titleNode;
        this.buttonNode = buttonNode;
    }

    public showWin(): void {
        AudioManager.play('complete_2');
        this.show('过关！', new Color(255, 215, 0, 255), '下一关', this.onNext, 3, 0.5, 1.0);
    }

    public showLose(reason: string): void {
        AudioManager.play('fail');
        this.show(
            `游戏失败\n${reason}`,
            new Color(255, 90, 90, 255),
            '重开',
            this.onRestart,
            2,
            0.4,
            1.4,
        );
    }

    public hide(): void {
        if (this.root) {
            this.root.active = false;
        }
    }

    private show(
        text: string,
        color: Color,
        buttonText: string,
        action: (() => void) | null,
        titleScale: number,
        titleDuration: number,
        buttonDelay: number,
    ): void {
        if (!this.root || !this.title || !this.titleNode || !this.buttonNode || !this.buttonLabel) {
            return;
        }

        this.title.string = text;
        this.title.color = color;
        this.buttonLabel.string = buttonText;
        this.action = action;

        // 按钮先隐藏，再延迟显示（对应原项目 SuccessAction / GameOverAction）
        this.buttonNode.active = false;
        this.root.active = true;

        // 标题弹跳：过关 3→1、失败 2→1
        this.titleNode.setScale(titleScale, titleScale, 1);
        tween(this.titleNode)
            .to(titleDuration, { scale: new Vec3(1, 1, 1) }, { easing: 'quadInOut' })
            .start();

        // 按钮延迟显示
        const ticker = { t: 0 };
        tween(ticker)
            .delay(buttonDelay)
            .call(() => {
                if (this.buttonNode && this.buttonNode.isValid) {
                    this.buttonNode.active = true;
                }
            })
            .start();
    }

    /** 创建对齐 startButton 的绿色按钮，返回按钮节点 */
    private createButton(parent: Node, text: string): Node {
        const btn = new Node('BtnAction');
        parent.addChild(btn);

        const transform = btn.addComponent(UITransform);
        transform.setContentSize(180, 80);

        const sprite = btn.addComponent(Sprite);
        sprite.type = Sprite.Type.SLICED;
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.color = BUTTON_GREEN;
        if (this.buttonFrame) {
            sprite.spriteFrame = this.buttonFrame;
        }

        // 文字：白色居中，单独放一个 Label 节点
        const labelNode = new Node('Label');
        btn.addChild(labelNode);
        const labelTransform = labelNode.addComponent(UITransform);
        labelTransform.setContentSize(180, 80);
        const label = labelNode.addComponent(Label);
        label.string = text;
        label.fontSize = 20;
        label.lineHeight = 80;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.color = new Color(255, 255, 255, 255);

        const button = btn.addComponent(Button);
        button.transition = Button.Transition.SCALE;
        button.zoomScale = 1.2;
        btn.on(Button.EventType.CLICK, this.onButtonClick, this);

        this.buttonLabel = label;
        return btn;
    }

    private onButtonClick(): void {
        this.action?.();
    }
}
