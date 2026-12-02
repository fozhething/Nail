import { _decorator, Component, instantiate, Node } from 'cc';
import {
    CatFilledPayload,
    CatRefilledPayload,
    Difficulty,
    ElementClearedPayload,
    GameEventName,
    GameEvents,
    PinMove,
    PinsBackfilledPayload,
} from '../data/GameTypes';
import { LevelBuilder } from '../ctrl/LevelBuilder';
import { LevelController } from '../ctrl/LevelController';
import { AssetLoader } from '../tools/AssetLoader';
import { BoardView } from './BoardView';
import { HudView } from './HudView';
import { stripPhysics } from './NodeUtils';
import { PresentationDirector } from './PresentationDirector';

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
    /** 当前关的控制器；设置界面通过本类读写难度 */
    private controller: LevelController | null = null;
    /** 玩家手动选过的难度；null 表示跟随关卡曲线，换关后仍然沿用 */
    private manualDifficulty: Difficulty | null = null;
    /** 关卡号变化的订阅者（如关卡编号显示） */
    private readonly levelListeners: ((level: number) => void)[] = [];
    /** 过关的订阅者（如挑战成功页） */
    private readonly winListeners: ((level: number) => void)[] = [];
    /** 动画顺序的唯一负责人：Controller 事件翻译成动画任务后入队 */
    private readonly director = new PresentationDirector();
    /** 当前正在游玩的关卡号；下一关 = currentLevel + 1 */
    private currentLevel = 1;

    start() {
        void this.startLevel(this.levelNumber);
    }

    private async startLevel(levelNumber: number): Promise<void> {
        this.currentLevel = levelNumber;
        for (const listener of this.levelListeners) {
            listener(levelNumber);
        }
        try {
            console.log(`[GameEntry] 开始加载第 ${levelNumber} 关`);
            const levelNode = await this.loadLevelNode(levelNumber);
            if (!levelNode) {
                if (levelNumber !== 1) {
                    console.warn(`[GameEntry] 第 ${levelNumber} 关不存在，回退到第 1 关`);
                    await this.startLevel(1);
                }
                return;
            }

            const result = LevelBuilder.build(
                levelNode,
                this.slotRoot,
                this.emptyRoot,
                levelNumber,
            );
            // 几何数据已采集进账本，现在剥掉物理组件，避免运行时 updateSize 报错
            stripPhysics(levelNode);
            // 立即隐藏所有层：下面还要异步加载钉子预制体和按钮图集，
            // 不能让关卡根节点在这期间把所有板子一次性闪出来，否则切关时会跳一下。
            // BoardView.setup 会重新按堆叠规则显示前几层。
            for (const layerNode of result.layerNodes.values()) {
                layerNode.active = false;
            }
            // 几何已采集、物理已摘除、层已隐藏，这时才激活关卡根节点
            levelNode.active = true;

            const controller = new LevelController(result.state, (event, payload) => {
                this.enqueueEvent(event, payload);
            });
            controller.initialize(levelNumber, result.layerOrder.length);
            // 玩家手动选过难度就以手动为准，否则用 initialize 里按关卡曲线给的默认值
            if (this.manualDifficulty !== null) {
                controller.setDifficulty(this.manualDifficulty);
            }
            this.controller = controller;

            const pinPrefab = await AssetLoader.loadPinPrefab();
            const buttonFrame = await AssetLoader.loadSpriteFrame('images/p_imgs', 'btn_green');

            this.hudView = new HudView();
            this.hudView.setup(
                this.node,
                buttonFrame,
                () => void this.restartNext(),
                () => void this.restartCurrent(),
            );
            this.hudView.hide();

            this.boardView = new BoardView();
            this.boardView.setup(
                controller,
                result.holeNodes,
                result.catNodes,
                result.bufferNodes,
                result.elementNodes,
                result.layerNodes,
                result.layerOrder,
                result.elementLayers,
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

    /** 当前难度；关卡还没装配好时退回默认值 */
    public getDifficulty(): Difficulty {
        return this.controller?.getDifficulty() ?? this.manualDifficulty ?? Difficulty.Normal;
    }

    /** 订阅关卡号变化；注册时会立即回调一次当前关卡 */
    public onLevelChanged(listener: (level: number) => void): void {
        this.levelListeners.push(listener);
        listener(this.currentLevel);
    }

    /** 订阅过关；回调发生在所有过关动画播完之后 */
    public onLevelWin(listener: (level: number) => void): void {
        this.winListeners.push(listener);
    }

    /** 进入下一关（供成功页按钮调用） */
    public nextLevel(): void {
        void this.restartNext();
    }

    /** 设置难度：立即写入当前关账本，并让后续关卡继续沿用 */
    public setDifficulty(difficulty: Difficulty): void {
        this.manualDifficulty = difficulty;
        this.controller?.setDifficulty(difficulty);
    }

    /** 清理当前关卡的所有运行时状态，为重新加载做准备 */
    private resetLevel(): void {
        this.director.clear();
        this.controller = null;
        if (this.boardView) {
            this.boardView.dispose();
            this.boardView = null;
        }
        if (this.hudView) {
            this.hudView.hide();
        }
        this.layerRoot.removeAllChildren();
    }

    /** 通关后进入下一关 */
    private async restartNext(): Promise<void> {
        this.resetLevel();
        await this.startLevel(this.currentLevel + 1);
    }

    /** 失败后重开当前关 */
    private async restartCurrent(): Promise<void> {
        this.resetLevel();
        await this.startLevel(this.currentLevel);
    }

    /**
     * 把 Controller 事件翻译成动画任务，交给导演按发生顺序串行播放。
     * 不在此处推断游戏流程，只做"事件 → 动画任务"的映射。
     */
    private enqueueEvent(event: GameEventName, payload: unknown): void {
        const board = this.boardView;
        const hud = this.hudView;

        switch (event) {
            case GameEvents.PinPicked: {
                const move = payload as PinMove;
                if (board) {
                    this.director.push((done) => board.animatePinMove(move, done));
                }
                break;
            }
            case GameEvents.CatFilled: {
                const { catId } = payload as CatFilledPayload;
                if (board) {
                    this.director.push((done) => board.animateCatFull(catId, done));
                }
                break;
            }
            case GameEvents.CatRefilled: {
                const { catId } = payload as CatRefilledPayload;
                if (board) {
                    this.director.push((done) => board.animateCatEnter(catId, done));
                }
                break;
            }
            case GameEvents.PinsBackfilled: {
                const { pins } = payload as PinsBackfilledPayload;
                if (board) {
                    this.director.push((done) => board.animateBackfill(pins, done));
                }
                break;
            }
            case GameEvents.ElementCleared: {
                const { elementId } = payload as ElementClearedPayload;
                if (board) {
                    this.director.push((done) => board.animateElementRemove(elementId, done));
                }
                break;
            }
            case GameEvents.LevelWin: {
                this.director.push((done) => {
                    console.log(`[GameEntry] 分发过关通知，监听者=${this.winListeners.length}`);
                    if (this.winListeners.length > 0) {
                        for (const listener of this.winListeners) {
                            listener(this.currentLevel);
                        }
                    } else if (hud) {
                        // 没挂挑战成功页时退回原来的提示
                        console.warn('[GameEntry] 没有注册挑战成功页，退回原提示');
                        hud.showWin();
                    }
                    done();
                });
                break;
            }
            case GameEvents.LevelLose: {
                const reason = typeof payload === 'string' ? payload : '缓冲位已满';
                if (hud) {
                    this.director.push((done) => {
                        hud.showLose(reason);
                        done();
                    });
                }
                break;
            }
            default:
                break;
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
        // 先保持未激活再挂进场景：LevelBuilder 只读数据，不需要激活；
        // 这样可以避开物理组件在 onEnable 里访问未初始化形状（updateSize）的报错。
        levelNode.active = false;
        // 这里不 stripPhysics：LevelBuilder 需要先读 PolygonCollider2D 采集遮挡几何数据
        this.layerRoot.addChild(levelNode);
        console.log(`[GameEntry] 关卡已加入场景，子节点=${levelNode.children.length}`);
        return levelNode;
    }
}
