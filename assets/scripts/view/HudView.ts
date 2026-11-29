import { Color, Label, Node, UITransform } from 'cc';

/**
 * 简单的结果提示：过关 / 失败。
 * 不依赖预制体，直接用系统字体 Label 显示在画布中央。
 */
export class HudView {
    private root: Node | null = null;
    private label: Label | null = null;

    /** @param parent 一般传 Canvas 节点 */
    public setup(parent: Node): void {
        const root = new Node('HudResult');
        parent.addChild(root);

        const transform = root.addComponent(UITransform);
        transform.setContentSize(600, 240);

        const label = root.addComponent(Label);
        label.fontSize = 56;
        label.lineHeight = 72;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.string = '';

        root.setPosition(0, 80, 0);
        root.active = false;

        this.root = root;
        this.label = label;
    }

    public showWin(): void {
        this.show('过关！', new Color(255, 215, 0, 255));
    }

    public showLose(reason: string): void {
        this.show(`游戏失败\n${reason}`, new Color(255, 90, 90, 255));
    }

    public hide(): void {
        if (this.root) {
            this.root.active = false;
        }
    }

    private show(text: string, color: Color): void {
        if (!this.root || !this.label) {
            return;
        }
        this.label.string = text;
        this.label.color = color;
        this.root.active = true;
    }
}
