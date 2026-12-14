import { _decorator, Component, Node, Widget } from 'cc';
import { GameEvents } from '../data/GameTypes';
import { GameEntry } from './GameEntry';

const { ccclass } = _decorator;

/**
 * 「打开新盒子」页面：点锁定的盒子打开本页，点使用按钮解锁该盒子。
 *
 * 建议挂在 Canvas/openBox 上，然后显式接线：
 * - closeBtn   → onCloseClick
 * - openBoxBtn → onUseClick
 *
 * 打开入口由槽位上的 SlotUnlockView 调用 openFor(catId)。
 */
@ccclass('OpenBoxView')
export class OpenBoxView extends Component {
    /** 当前页面要解锁的猫盒编号；0 表示未指定，由 Controller 退回第一个锁定盒子 */
    private targetCatId = 0;

    protected start(): void {
        this.node.active = false;
    }

    /** 由槽位按钮调用：记录要解锁的盒子并打开页面 */
    public openFor(catId: number): void {
        this.targetCatId = catId;

        // 页面在编辑器里可能被 Widget 摆到别处，打开时置中并置顶
        const widget = this.node.getComponent(Widget);
        if (widget) {
            widget.enabled = false;
        }
        this.node.setPosition(0, 0, 0);
        this.node.active = true;

        const parent = this.node.parent;
        if (parent) {
            this.node.setSiblingIndex(parent.children.length - 1);
        }
        console.log(`[OpenBoxView] 打开页面，目标猫盒=${catId}`);
    }

    /** 关闭按钮入口 */
    public onCloseClick(): void {
        this.node.active = false;
    }

    /** 使用道具入口：解锁成功才关闭页面 */
    public onUseClick(): void {
        const entry = this.findGameEntry();
        if (entry && entry.requestProp(GameEvents.PropOpenBox, this.targetCatId)) {
            this.node.active = false;
        }
    }

    /** 向上查找场景入口（与其它页面 View 的写法一致） */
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
