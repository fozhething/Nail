import { _decorator, Component, director, Label, Node, Sprite } from 'cc';
import { AssetLoader } from '../tools/AssetLoader';

const { ccclass, property } = _decorator;

/** 开始界面要进入的场景 */
const SCENE_NAME = 'Game';
/** 场景预加载占总进度的比例，剩下给 bundle 资源 */
const SCENE_WEIGHT = 0.4;
const ASSET_WEIGHT = 0.6;
/** 进度平滑速度：越大越快追到真实值 */
const SMOOTH_SPEED = 6;
/** 加载完成后停留多久再进游戏，让玩家看到 100% */
const ENTER_DELAY = 0.4;

/**
 * 开始界面：先显示开始按钮；点击后隐藏按钮、显示加载条，加载完自动进游戏。
 *
 * 建议挂在 Home 场景的 Canvas 上，然后绑定：
 * - startButton → Canvas/startButton（容器节点，用来整体显隐）
 * - loadingNode → Canvas/loading（加载条根节点，默认隐藏）
 * - loadFill    → Canvas/loading/loadfill（Sprite 必须是 FILLED 类型）
 * - tipsLabel   → Canvas/loading/loadTabel/Label
 *
 * 按钮接线（显式）：startButton/Button 的 Button → ClickEvent →
 * Target 拖 Canvas、组件 HomeView、方法 onStartClick。
 */
@ccclass('HomeView')
export class HomeView extends Component {
    @property({ type: Node, tooltip: '开始游戏按钮容器，例如 Canvas/startButton' })
    startButton: Node | null = null;

    @property({ type: Node, tooltip: '加载条根节点，例如 Canvas/loading' })
    loadingNode: Node | null = null;

    @property({ type: Sprite, tooltip: '进度条填充图，例如 Canvas/loading/loadfill' })
    loadFill: Sprite = null!;

    @property({ type: Label, tooltip: '加载文字，例如 Canvas/loading/loadTabel/Label' })
    tipsLabel: Label | null = null;

    /** 场景预加载进度 0~1 */
    private sceneProgress = 0;
    /** bundle 资源预加载进度 0~1 */
    private assetProgress = 0;
    /** 是否已经点了开始按钮 */
    private loading = false;
    /** 两项预加载都结束 */
    private ready = false;
    /** 进度条当前显示值，用来平滑逼近真实进度 */
    private shown = 0;
    /** 加载条已经展示的时长 */
    private elapsed = 0;
    /** 进度条补到 100% 的时刻；-1 表示还没到 100% */
    private fullShownAt = -1;
    private entering = false;

    protected start(): void {
        if (this.startButton) {
            this.startButton.active = true;
        }
        if (this.loadingNode) {
            this.loadingNode.active = false;
        }
    }

    /** 开始游戏按钮入口：在 Inspector 里显式接到 Button 的 ClickEvent */
    public onStartClick(): void {
        if (this.loading) {
            return;
        }
        this.loading = true;
        if (this.startButton) {
            this.startButton.active = false;
        }
        if (this.loadingNode) {
            this.loadingNode.active = true;
        }
        this.applyProgress();
        void this.preload();
    }

    protected update(deltaTime: number): void {
        if (!this.loading || this.entering) {
            return;
        }

        this.elapsed += deltaTime;

        if (this.ready) {
            // 加载已结束，把进度条补满并停留一小会儿再切场景
            if (this.fullShownAt < 0) {
                this.fullShownAt = this.elapsed;
                this.shown = 1;
                this.applyProgress();
            }
            if (this.elapsed - this.fullShownAt >= ENTER_DELAY) {
                this.entering = true;
                director.loadScene(SCENE_NAME);
            }
            return;
        }

        const target = this.sceneProgress * SCENE_WEIGHT + this.assetProgress * ASSET_WEIGHT;
        this.shown += (target - this.shown) * Math.min(1, deltaTime * SMOOTH_SPEED);
        if (target - this.shown < 0.002) {
            this.shown = target;
        }
        this.applyProgress();
    }

    /** 并行预加载场景和开局资源，两者都结束后才允许进入 */
    private async preload(): Promise<void> {
        const sceneDone = new Promise<void>((resolve) => {
            director.preloadScene(
                SCENE_NAME,
                (completed: number, total: number) => {
                    this.sceneProgress = total > 0 ? completed / total : 0;
                },
                (error) => {
                    if (error) {
                        console.error(`[HomeView] 预加载场景失败：${SCENE_NAME}`, error);
                    }
                    this.sceneProgress = 1;
                    resolve();
                },
            );
        });

        const assetsDone = AssetLoader.preloadHomeAssets((progress) => {
            this.assetProgress = progress;
        });

        await Promise.all([sceneDone, assetsDone]);
        this.ready = true;
    }

    private applyProgress(): void {
        const clamped = Math.max(0, Math.min(1, this.shown));
        if (this.loadFill) {
            this.loadFill.fillRange = clamped;
        }
        if (this.tipsLabel) {
            const percent = Math.floor(clamped * 100);
            this.tipsLabel.string = percent >= 100 ? '加载完成' : `加载中..... ${percent}%`;
        }
    }
}
