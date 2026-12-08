import { _decorator, Component } from 'cc';
import { GameEvents } from '../data/GameTypes';

const { ccclass } = _decorator;

/**
 * 「刷新钉子」道具页面。
 * 挂在 Canvas/reFreshNali 上：
 * - refreshBtn → onUseClick
 * - closeBtn   → onCloseClick
 */
@ccclass('RefreshPinPageView')
export class RefreshPinPageView extends Component {
    /** 关闭页面 */
    public onCloseClick(): void {
        this.node.active = false;
    }

    /** 请求使用道具；具体规则等 ctrl 层实现后接上 GameEvents.PropRefreshPin */
    public onUseClick(): void {
        console.log(`[RefreshPinPageView] 请求使用道具：刷新钉子（${GameEvents.PropRefreshPin}）`);
    }
}
