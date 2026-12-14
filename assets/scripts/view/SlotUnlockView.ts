import { _decorator, Component, Node } from 'cc';
import { CatSlotView } from './CatSlotView';
import { OpenBoxView } from './OpenBoxView';

const { ccclass, property } = _decorator;

/**
 * 锁定猫盒上的入口：点盒子（或盒子上的按钮）打开「打开新盒子」页面。
 *
 * 挂在槽位节点（layerRootSlot 下带 CatSlotView 的那个节点）上，
 * 然后把 openBoxPage 拖到 Canvas/openBox。
 *
 * Button 的 ClickEvent：Target = 该槽位节点、组件 SlotUnlockView、方法 onOpenBoxClick。
 */
@ccclass('SlotUnlockView')
export class SlotUnlockView extends Component {
    @property({ type: Node, tooltip: '打开新盒子页面，例如 Canvas/openBox' })
    openBoxPage: Node | null = null;

    /** 由槽位按钮调用：把本槽位的猫盒编号交给页面 */
    public onOpenBoxClick(): void {
        const catId = this.getComponent(CatSlotView)?.getCatId() ?? 0;
        const page = this.openBoxPage?.getComponent(OpenBoxView) ?? null;
        if (!page) {
            console.warn('[SlotUnlockView] 没有绑定「打开新盒子」页面');
            return;
        }
        page.openFor(catId);
    }
}
