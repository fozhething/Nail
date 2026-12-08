import { _decorator, Component } from 'cc';
import { GameEvents } from '../data/GameTypes';

const { ccclass } = _decorator;

/**
 * 「加孔位」道具页面。
 * 挂在 Canvas/addhole 上：
 * - refreshBtn → onUseClick
 * - closeBtn   → onCloseClick
 */
@ccclass('AddHolePageView')
export class AddHolePageView extends Component {
    /** 关闭页面 */
    public onCloseClick(): void {
        this.node.active = false;
    }

    /** 请求使用道具；具体规则等 ctrl 层实现后接上 GameEvents.PropAddHole */
    public onUseClick(): void {
        console.log(`[AddHolePageView] 请求使用道具：加孔位（${GameEvents.PropAddHole}）`);
    }
}
