import { _decorator, Component } from 'cc';
import { GameEvents } from '../data/GameTypes';

const { ccclass } = _decorator;

/**
 * 「清理钉子」道具页面。
 * 挂在 Canvas/reFreshHole 上：
 * - refreshBtn → onUseClick
 * - closeBtn   → onCloseClick
 */
@ccclass('ClearPinPageView')
export class ClearPinPageView extends Component {
    /** 关闭页面 */
    public onCloseClick(): void {
        this.node.active = false;
    }

    /** 请求使用道具；具体规则等 ctrl 层实现后接上 GameEvents.PropClearPin */
    public onUseClick(): void {
        console.log(`[ClearPinPageView] 请求使用道具：清理钉子（${GameEvents.PropClearPin}）`);
    }
}
