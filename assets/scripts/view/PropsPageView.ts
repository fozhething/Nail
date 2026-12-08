import { _decorator, Component, Node, Widget } from 'cc';

const { ccclass, property } = _decorator;

/**
 * 道具页面控制器：一个组件管理三个道具页面。
 *
 * 建议挂在 Canvas/bottomButton 上，然后：
 * - AddHoleButton    → onOpenAddHole
 * - RefreshPinButton → onOpenRefreshPin
 * - ClearPinButton   → onOpenClearPin
 *
 * 三个页面的关闭按钮由各页面自己的 View 处理（onCloseClick），不经过本类。
 */
@ccclass('PropsPageView')
export class PropsPageView extends Component {
    @property({ type: Node, tooltip: '刷新钉子页面，例如 Canvas/reFreshNali' })
    refreshPinPanel: Node = null!;

    @property({ type: Node, tooltip: '加孔位页面，例如 Canvas/addhole' })
    addHolePanel: Node = null!;

    @property({ type: Node, tooltip: '清理钉子页面，例如 Canvas/clearPin' })
    clearPinPanel: Node = null!;

    protected start(): void {
        this.closeAll();
    }

    // #region 按钮入口

    /** 打开「刷新钉子」页面 */
    public onOpenRefreshPin(): void {
        this.open(this.refreshPinPanel, '刷新钉子');
    }

    /** 打开「加孔位」页面 */
    public onOpenAddHole(): void {
        this.open(this.addHolePanel, '加孔位');
    }

    /** 打开「清理钉子」页面 */
    public onOpenClearPin(): void {
        this.open(this.clearPinPanel, '清理钉子');
    }

    // #endregion

    private open(panel: Node | null, label: string): void {
        if (!panel || !panel.isValid) {
            console.warn(`[PropsPageView] 「${label}」页面没有绑定`);
            return;
        }
        if (this.isAncestorOfThis(panel)) {
            console.warn('[PropsPageView] 页面节点不能是组件所在节点的祖先（例如 Canvas）');
            return;
        }

        // 只关掉其它页面；不要对目标页先 false 再 true——
        // 同一帧内切换 active 会被引擎的激活流程丢掉，表现就是“第一次点不开、第二次才行”
        for (const other of this.allPanels()) {
            if (other !== panel && other.isValid) {
                other.active = false;
            }
        }

        // 页面在编辑器里被摆到屏幕外，打开时置中并置顶
        const widget = panel.getComponent(Widget);
        if (widget) {
            widget.enabled = false;
        }
        panel.setPosition(0, 0, 0);
        panel.active = true;

        const parent = panel.parent;
        if (parent) {
            panel.setSiblingIndex(parent.children.length - 1);
        }
        console.log(`[PropsPageView] 打开「${label}」页面`);
    }

    private closeAll(): void {
        for (const panel of this.allPanels()) {
            if (panel && panel.isValid) {
                panel.active = false;
            }
        }
    }

    private allPanels(): Node[] {
        return [this.refreshPinPanel, this.addHolePanel, this.clearPinPanel];
    }

    /** 防止把 Canvas 之类的祖先误绑成页面，导致关闭时把整个界面隐藏 */
    private isAncestorOfThis(target: Node): boolean {
        let node: Node | null = this.node;
        while (node) {
            if (node === target) {
                return true;
            }
            node = node.parent;
        }
        return false;
    }
}
