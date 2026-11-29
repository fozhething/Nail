import { _decorator, Component, instantiate, Node } from 'cc';
import { GameEvents } from '../data/GameTypes';
import { LevelBuilder } from '../ctrl/LevelBuilder';
import { LevelController } from '../ctrl/LevelController';
import { AssetLoader } from '../tools/AssetLoader';
import { BoardView } from './BoardView';
import { HudView } from './HudView';
import { stripPhysics } from './NodeUtils';

const { ccclass, property } = _decorator;

/**
 * 场景入口：把场景里的容器节点拖到 Inspector，然后按关卡号动态加载关卡。
 *
 * 节点通过 @property 绑定，不使用构造函数传节点，也不在代码里做 find。
 * 关卡预制体运行时从 bundle 加载，所以不需要把某一关拖到 Inspector。
 */
@ccclass('GameEntry')
export class GameEntry extends Component {
    @property({ type: Node, tooltip: '关卡容器，例如 layerRoot；lvl_N 会实例化到这里' })
    layerRoot: Node = null!;

    @property({ type: Node, tooltip: '猫盒根节点 layerRootSlot' })
    slotRoot: Node = null!;

    @property({ type: Node, tooltip: '缓冲位根节点 layerRootEmpty' })
    emptyRoot: Node = null!;

    @property({ type: Number, tooltip: '关卡号，用于加载 lvl_N 和颜色规则' })
    levelNumber = 1;

    private boardView: BoardView | null = null;
    private hudView: HudView | null = null;

    start() {
        void this.startLevel(this.levelNumber);
    }

    private async startLevel(levelNumber: number): Promise<void> {
        try {
            console.log(`[GameEntry] 开始加载第 ${levelNumber} 关`);
            const levelNode = await this.loadLevelNode(levelNumber);
            if (!levelNode) {
                return;
            }

            const result = LevelBuilder.build(
                levelNode,
                this.slotRoot,
                this.emptyRoot,
                levelNumber,
            );
            const controller = new LevelController(result.state, (event, payload) => {
                if (event === GameEvents.CatFilled) {
                    const data = payload as { catId: number; pinIds: number[] };
                    this.boardView?.onCatFilled(data.catId, data.pinIds);
                } else if (event === GameEvents.CatRefilled) {
                    const cat = payload as { id: number };
                    this.boardView?.onCatRefilled(cat.id);
                } else if (event === GameEvents.PinsBackfilled) {
                    const data = payload as { catId: number; pinIds: number[] };
                    this.boardView?.onPinsBackfilled(data.catId, data.pinIds);
                } else if (event === GameEvents.LevelLose) {
                    const reason = typeof payload === 'string' ? payload : '缓冲位已满';
                    this.hudView?.showLose(reason);
                } else if (event === GameEvents.LevelWin) {
                    this.hudView?.showWin();
                }
            });
            controller.initialize(levelNumber);

            this.hudView = new HudView();
            this.hudView.setup(this.node);
            this.hudView.hide();

            const pinPrefab = await AssetLoader.loadPinPrefab();
            this.boardView = new BoardView();
            this.boardView.setup(
                controller,
                result.holeNodes,
                result.catNodes,
                result.bufferNodes,
                pinPrefab,
            );

            const unlockedCats = controller.getUnlockedCatCount();
            const unlockedBuffers = controller.getUnlockedBufferCount();

            console.log(
                `[GameEntry] 层=${result.layerOrder.length}，钉子=${result.state.pins.length}`,
            );
            console.log(
                `[GameEntry] 猫盒=${result.state.cats.length}（可用 ${unlockedCats}，锁定 ${result.state.cats.length - unlockedCats}）`,
            );
            console.log(
                `[GameEntry] 缓冲位=${result.state.buffers.length}（可用 ${unlockedBuffers}，锁定 ${result.state.buffers.length - unlockedBuffers}）`,
            );
            console.log(`[GameEntry] 猫盒颜色队列=${result.state.catColorQueue.length}`);
        } catch (error) {
            console.error('[GameEntry] 初始化失败：', error);
        }
    }

    /** 从 bundle 加载 lvl_N，并实例化到 layerRoot 下 */
    private async loadLevelNode(levelNumber: number): Promise<Node | null> {
        const prefab = await AssetLoader.loadLevelPrefab(levelNumber);
        if (!prefab) {
            return null;
        }

        this.layerRoot.removeAllChildren();
        const levelNode = instantiate(prefab);
        stripPhysics(levelNode);
        this.layerRoot.addChild(levelNode);
        console.log(`[GameEntry] 关卡已加入场景，子节点=${levelNode.children.length}`);
        return levelNode;
    }
}
