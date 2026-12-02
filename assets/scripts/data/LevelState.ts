import {
    BucketRuntime,
    BufferSlotRuntime,
    CatSlotRuntime,
    CircleShape,
    Difficulty,
    ElementShape,
    GameState,
    LevelProgress,
    PinRuntime,
} from './GameTypes';

/**
 * 一局关卡的运行时数据账本。
 *
 * 约定：
 * 1. 只保存状态，不做规则判断；规则统一放在 LevelController。
 * 2. 只允许 LevelController 修改；界面（View）只读。
 * 3. 每次开新关时重新创建一份，上一局的数据直接丢弃。
 */
export class LevelState {
    /** 本关所有钉子，装配时按孔位 1:1 生成 */
    pins: PinRuntime[] = [];

    /** 本关所有猫盒，长度等于场景里的猫盒数量 */
    cats: CatSlotRuntime[] = [];

    /** 本关所有缓冲位，长度等于场景里的缓冲位数量 */
    buffers: BufferSlotRuntime[] = [];

    /** 暂存区，全局只有一个，用于存放暂时匹配不到猫盒的钉子 */
    bucket: BucketRuntime = { pinIds: [] };

    /** 猫盒颜色队列：由 LevelController.initialize 写入，CatColorSelector 每次取一个 */
    catColorQueue: number[] = [];

    /** 本局难度档：进关时按关卡曲线给默认值，玩家在设置里可改；换色时按它选色 */
    difficulty: Difficulty = Difficulty.Normal;

    /** 每颗钉子的碰撞圆（关卡本地坐标），遮挡判断用；键为 pinId */
    pinShapes: Map<number, CircleShape> = new Map();

    /** 每块板材的多边形轮廓，遮挡判断用 */
    elementShapes: ElementShape[] = [];

    /** 每层板材的颜色 id（对应 ColorDef.id）；每层一色，来自 11 基础色洗牌并跨关累进 */
    layerColors: Map<number, number> = new Map();

    /** 本关的进度、金币和流程状态 */
    progress: LevelProgress = {
        levelId: 0,               // 0 表示还没开始
        totalPins: 0,             // 装配时填入总孔数
        placedPins: 0,            // 每完成一个猫盒增加 catCapacity
        coinsEarned: 0,           // 本局获得的金币
        state: GameState.Loading, // 初始为加载中
    };
}
