import { _decorator, Component, Node } from 'cc';
import { GameEvents } from '../data/GameTypes';
import { GameEntry } from './GameEntry';

const { ccclass } = _decorator;

/**
 * 「清理钉子」道具页面。
 * 挂在 Canvas/clearPin 上：
 * - refreshBtn → onUseClick
 * - closeBtn   → onCloseClick
 */
@ccclass('ClearPinPageView')
export class ClearPinPageView extends Component {
    /** 关闭页面 */
    public onCloseClick(): void {
        this.node.active = false;
    }

    /** 请求使用道具；只有真的生效了才关页面 */
    public onUseClick(): void {
        if (this.findGameEntry()?.requestProp(GameEvents.PropClearPin)) {
            this.node.active = false;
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
