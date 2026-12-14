import { _decorator, Color, Component, Node, Sprite, tween, Tween, Vec3 } from 'cc';
import { LevelColorInitializer } from '../ctrl/LevelColorInitializer';

const { ccclass } = _decorator;

/**
 * 单个猫盒的视图：染色、入场滑动、装满动画、清理钉子。
 *
 * 参考原项目 CatAction：
 * - 新猫盒从左侧滑入到默认位置；
 * - 装满后左右抖动，再整体上移并清空；
 * - 钉子挂在猫盒的三个孔位上。
 */
@ccclass('CatSlotView')
export class CatSlotView extends Component {
    private catId = 0;
    private home = new Vec3();
    private boxes: Sprite[] = [];
    private sockets: Node[] = [];
    private appliedColor = -1;

    public setup(catId: number): void {
        this.catId = catId;
        this.home = this.node.position.clone();

        this.boxes = [];
        this.sockets = [];
        for (const child of this.node.children) {
            const name = child.name.toLowerCase();
            if (name === 'box_3' || name === 'box_4') {
                const sprite = child.getComponent(Sprite);
                if (sprite) {
                    this.boxes.push(sprite);
                }
            } else if (name.startsWith('hole')) {
                this.sockets.push(child);
            }
        }
    }

    /** 猫盒编号；道具按它定位到具体盒子 */
    public getCatId(): number {
        return this.catId;
    }

    /** 第 index 个孔位节点，钉子最终挂到这里 */
    public getSocketNode(index: number): Node {
        if (this.sockets.length === 0) {
            return this.node;
        }
        const clamped = Math.max(0, Math.min(index, this.sockets.length - 1));
        return this.sockets[clamped];
    }

    public getAppliedColor(): number {
        return this.appliedColor;
    }

    /** 给猫盒的盒子染色 */
    public applyColor(colorId: number): void {
        if (this.appliedColor === colorId) {
            return;
        }
        this.appliedColor = colorId;

        const def = LevelColorInitializer.getColorById(colorId);
        const color = def
            ? new Color(def.r, def.g, def.b, 255)
            : new Color(255, 255, 255, 255);

        for (const box of this.boxes) {
            box.color = color;
        }
    }

    /** 新猫盒从左侧滑入 */
    public playEnter(colorId: number, done?: () => void): void {
        this.applyColor(colorId);

        const home = this.home.clone();
        this.node.setPosition(home.x - 600, home.y, 0);

        tween(this.node)
            .to(0.2, { position: home }, { easing: 'quadInOut' })
            .call(() => done?.())
            .start();
    }

    /** 装满动画：抖动后整体上移，再清空并回到原位 */
    public playFull(done: () => void): void {
        const home = this.home.clone();
        const up = new Vec3(home.x, home.y + 300, 0);

        tween(this.node)
            .to(0.05, { position: new Vec3(home.x + 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x - 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x + 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x - 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x + 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x - 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x + 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: new Vec3(home.x - 6, home.y, 0) }, { easing: 'quadInOut' })
            .to(0.05, { position: home.clone() }, { easing: 'quadInOut' })
            .to(0.15, { position: up }, { easing: 'quadInOut' })
            .call(() => {
                this.clearPins();
                this.node.setPosition(home);
                done();
            })
            .start();
    }

    /** 销毁挂在猫盒孔位上的钉子外观（重开/换关时用） */
    public destroyPins(): void {
        for (const socket of this.sockets) {
            for (const child of socket.children.slice()) {
                if (child.name === 'PinVisual') {
                    child.destroy();
                }
            }
        }
        for (const child of this.node.children.slice()) {
            if (child.name === 'PinVisual') {
                child.destroy();
            }
        }
    }

    /**
     * 清掉挂在猫盒上的钉子外观。
     * 不销毁节点：先停掉它身上的动画再隐藏，避免动画回调继续写已销毁节点的坐标。
     */
    public clearPins(): void {
        for (const socket of this.sockets) {
            for (const child of socket.children.slice()) {
                if (child.name === 'PinVisual') {
                    Tween.stopAllByTarget(child);
                    child.active = false;
                }
            }
        }
        for (const child of this.node.children.slice()) {
            if (child.name === 'PinVisual') {
                Tween.stopAllByTarget(child);
                child.active = false;
            }
        }
    }
}
