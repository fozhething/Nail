/**
 * 游戏核心数据契约。
 *
 * 规则：
 * 1. 只描述"数据形状"，不依赖 Cocos，也不放具体关卡数据。
 * 2. 所有 id 都是"同类型内唯一"的编号（pinId 和 catId 可以同为 3）。
 * 3. 颜色通道使用 0~255 的整数。
 * 4. 金额/进度单位见各字段注释。
 *
 * 对应参考项目里散落在 ColorDate / Global / DjManger / Enums 中的字段。
 */

/** 一种颜色，钉子和猫盒共用；只有 colorId 相同才能装进猫盒 */
export interface ColorDef {
    /** 颜色编号，同一关内唯一，用于钉子和猫盒匹配 */
    id: number;
    /** 红色通道，0~255 */
    r: number;
    /** 绿色通道，0~255 */
    g: number;
    /** 蓝色通道，0~255 */
    b: number;
}

/** 钉子的生命周期状态 */
export enum PinState {
    /** 插在板材孔位上，可以被玩家点击 */
    OnBoard = 'OnBoard',
    /** 已离开孔位，正在飞向猫盒或缓冲位，期间不可再次点击 */
    Flying = 'Flying',
    /** 已装进猫盒，计入过关进度 */
    InCat = 'InCat',
    /** 已放进缓冲位，等待同色猫盒把它吸走 */
    InBuffer = 'InBuffer',
    /** 已进入暂存区，等待同色猫盒把它吸走 */
    InBucket = 'InBucket',
    /** 已销毁或回收，不再参与任何判断 */
    Removed = 'Removed',
}

/** 猫盒的状态 */
export enum SlotState {
    /** 上锁，不能装钉；开盒道具可以解锁 */
    Locked = 'Locked',
    /** 空闲，可以接收同色钉子 */
    Idle = 'Idle',
    /** 正在飞入或飞出（换色入场动画），期间不接收钉子 */
    Flying = 'Flying',
    /** 正在装填或结算（动画进行中） */
    Filling = 'Filling',
    /** 已装满并完成结算，等待换成新颜色 */
    Done = 'Done',
}

/** 整局游戏的流程状态；只有 Playing 状态允许玩家操作 */
export enum GameState {
    /** 加载或装配关卡中，不能操作 */
    Loading = 'Loading',
    /** 正常游玩，可以点击钉子 */
    Playing = 'Playing',
    /** 结算中（猫盒完成或失败判定延迟），暂时禁止操作 */
    Resolving = 'Resolving',
    /** 过关 */
    Win = 'Win',
    /** 失败 */
    Lose = 'Lose',
}

/**
 * 玩家可选的难度档。
 * 只描述体验档位，具体影响哪些规则由 ctrl 层翻译（见 CatColorSelector）。
 */
export enum Difficulty {
    /** 简单：新猫盒只挑玩家当前点得到的颜色 */
    Easy = 'Easy',
    /** 普通：只要求场上有这个颜色，可能需要先拆层 */
    Normal = 'Normal',
    /** 困难：不看钉子，直接按洗好的牌堆顺序发 */
    Hard = 'Hard',
}

/** 一颗钉子的运行时数据 */
export interface PinRuntime {
    /** 钉子编号，同类型内唯一（1、2、3…）；界面用它找到对应节点 */
    id: number;
    /** 颜色编号，对应 ColorDef.id；必须与猫盒的 colorId 相同才能装入 */
    colorId: number;
    /** 所在层的编号，来自关卡预制体里的层节点 */
    layerId: number;
    /** 所在板材的编号，来自关卡预制体里的 Element 节点 */
    elementId: number;
    /** 所在孔位的编号；钉子离板后仍保留，方便回查它原来在哪 */
    holeId: number;
    /** 当前生命周期状态 */
    state: PinState;
}

/** 一个猫盒的运行时数据，最多装 rules.catCapacity 颗钉子 */
export interface CatSlotRuntime {
    /** 猫盒编号，同类型内唯一（1、2、3、4） */
    id: number;
    /** 当前要求的颜色编号；与钉子 colorId 相同才允许装入；0 表示未分配（如锁定猫盒） */
    colorId: number;
    /** 是否上锁；true 时不能装钉，开盒道具可以解锁 */
    locked: boolean;
    /** 猫盒当前状态 */
    state: SlotState;
    /** 已装入的钉子编号列表，长度范围 0 ~ catCapacity；装满后触发结算 */
    pinIds: number[];
}

/** 一个缓冲位的运行时数据 */
export interface BufferSlotRuntime {
    /** 缓冲位编号，同类型内唯一（1 ~ 7） */
    id: number;
    /** 是否上锁；true 时不能放钉子，开孔道具可以解锁 */
    locked: boolean;
    /** 当前放着的钉子编号；null 表示空位 */
    pinId: number | null;
}

/** 暂存区：放不下的钉子先存这里，等对应颜色的猫盒来吸走 */
export interface BucketRuntime {
    /** 暂存区里的钉子编号列表，顺序不重要 */
    pinIds: number[];
}

/** 一关的进度汇总，对应参考项目的 Global 计数器 */
export interface LevelProgress {
    /** 当前关卡号，从 1 开始；0 表示还没开始 */
    levelId: number;
    /** 本关钉子总数（等于总孔数）；过关条件是 placedPins >= totalPins */
    totalPins: number;
    /** 已装进猫盒并完成结算的钉子数；每完成一个猫盒增加 catCapacity */
    placedPins: number;
    /** 本局获得的金币，用于道具购买 */
    coinsEarned: number;
    /** 本局流程状态 */
    state: GameState;
}

/** 玩法事件名，供 EventBus 使用 */
export const GameEvents = {
    /** 玩家成功拔起一颗钉子并决定去向；界面据此播放飞行动画 */
    PinPicked: 'game:pin-picked',
    /** 猫盒装满并完成结算；用于加金币、加进度、换色 */
    CatFilled: 'game:cat-filled',
    /** 猫盒换上新颜色重新入场；界面刷新颜色和位置 */
    CatRefilled: 'game:cat-refilled',
    /** 缓冲位里的同色钉子被吸回猫盒；界面据此播放回填动画 */
    PinsBackfilled: 'game:pins-backfilled',
    /** 一块板材上的钉子已被点光；界面据此播放板子掉落动画 */
    ElementCleared: 'game:element-cleared',
    /** 过关进度变化；HUD 更新进度条 */
    ProgressChanged: 'game:progress-changed',
    /** 金币变化；HUD 更新金币数字 */
    CoinsChanged: 'game:coins-changed',
    /** 过关 */
    LevelWin: 'game:level-win',
    /** 失败 */
    LevelLose: 'game:level-lose',
    /** 请求使用道具：刷新钉子 */
    PropRefreshPin: 'game:prop-refresh-pin',
    /** 请求使用道具：加孔位 */
    PropAddHole: 'game:prop-add-hole',
    /** 请求使用道具：清理钉子 */
    PropClearPin: 'game:prop-clear-pin',
    /** 请求使用道具：打开新盒子 */
    PropOpenBox: 'game:prop-open-box',
    /** 道具生效：场上钉子的颜色已重新分配 */
    PinsRefreshed: 'game:pins-refreshed',
    /** 道具生效：某个缓冲位已解锁 */
    BufferUnlocked: 'game:buffer-unlocked',
    /** 道具生效：缓冲位里的钉子被清进暂存区 */
    BufferCleared: 'game:buffer-cleared',
    /** 道具生效：某个猫盒已解锁并拿到颜色 */
    CatUnlocked: 'game:cat-unlocked',
} as const;

/** 所有合法事件名的联合类型，EventBus 用它做类型检查 */
export type GameEventName = (typeof GameEvents)[keyof typeof GameEvents];

/** 道具请求事件名：界面发请求、Controller 接收，与结果事件区分开 */
export type PropRequestEvent =
    | typeof GameEvents.PropRefreshPin
    | typeof GameEvents.PropAddHole
    | typeof GameEvents.PropClearPin
    | typeof GameEvents.PropOpenBox;

/**
 * 钉子的落点，界面据此做飞行动画。
 * index 是猫盒里的槽位序号；缓冲位固定为 0；暂存区用它排布钉子。
 */
export interface PinPlacement {
    kind: 'cat' | 'buffer' | 'bucket';
    id: number;
    index: number;
}

/** 一颗钉子被移动的条目：PinPicked 的载荷，也是 PinsBackfilled 里的一条 */
export interface PinMove {
    pinId: number;
    placement: PinPlacement;
}

/** PinsBackfilled 事件载荷：缓冲位里若干钉子被吸回猫盒 */
export interface PinsBackfilledPayload {
    catId: number;
    pins: PinMove[];
}

/** 刷新钉子后单颗钉子的新颜色 */
export interface PinColorChange {
    pinId: number;
    colorId: number;
}

/** PinsRefreshed 事件载荷：场上钉子换了颜色 */
export interface PinsRefreshedPayload {
    changes: PinColorChange[];
}

/** BufferUnlocked 事件载荷：某个缓冲位解锁 */
export interface BufferUnlockedPayload {
    bufferId: number;
}

/** BufferCleared 事件载荷：缓冲位里的钉子被清进暂存区 */
export interface BufferClearedPayload {
    moves: PinMove[];
}

/** CatUnlocked 事件载荷：某个猫盒解锁并拿到颜色 */
export interface CatUnlockedPayload {
    catId: number;
}

/** CatFilled 事件载荷：某猫盒装满 */
export interface CatFilledPayload {
    catId: number;
    pinIds: number[];
}

/** CatRefilled 事件载荷：某猫盒换色重新入场 */
export interface CatRefilledPayload {
    catId: number;
}

/** ElementCleared 事件载荷：某块板材上的钉子已被点光 */
export interface ElementClearedPayload {
    elementId: number;
    layerId: number;
}

/**
 * 全局规则，对应参考项目的：
 * 每种颜色 3 颗钉子、猫盒 3 孔、道具 30×关卡、金币 2 次 / 广告 5 次。
 */
export interface RulesConfig {
    /** 每种颜色生成几颗钉子；通常是 catCapacity 的倍数，保证能整除进猫盒 */
    pinsPerColor: number;
    /** 每个猫盒的孔数，决定装满一盒需要几颗同色钉子 */
    catCapacity: number;
    /** 道具基础价格；实际价格 = basePropCost × 当前关卡号 */
    basePropCost: number;
    /** 每关每个道具允许用金币购买的次数 */
    coinUseLimit: number;
    /** 每关每个道具允许看广告使用的次数 */
    videoUseLimit: number;
    /** 正常显示的层数；再往下一层显示为黑影预告 */
    visibleLayerCount: number;
}

/** 默认规则：与原项目的数值保持一致 */
export const DEFAULT_RULES: RulesConfig = {
    pinsPerColor: 3,      // 每种颜色 3 颗钉子
    catCapacity: 3,       // 猫盒 3 个孔
    basePropCost: 30,     // 道具 30 × 关卡 金币
    coinUseLimit: 2,      // 每关每个道具金币 2 次
    videoUseLimit: 5,     // 每关每个道具广告 5 次
    visibleLayerCount: 4, // 显示前 4 层
};

/** 二维点；遮挡判断的几何数据用，纯数据、不依赖 cc */
export interface Point {
    x: number;
    y: number;
}

/** 一颗钉子的碰撞圆（圆心 + 半径），遮挡判断用；坐标为关卡本地坐标 */
export interface CircleShape {
    x: number;
    y: number;
    radius: number;
}

/** 一块板材的多边形轮廓，遮挡判断用；顶点按顺序首尾相连，坐标为关卡本地坐标 */
export interface ElementShape {
    /** 板材编号，对应 PinRuntime.elementId */
    elementId: number;
    /** 所在层编号，对应 PinRuntime.layerId */
    layerId: number;
    /** 多边形顶点 */
    polygon: Point[];
}
