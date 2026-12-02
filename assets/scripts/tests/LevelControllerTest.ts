import { _decorator, Component } from 'cc';
import {
    BufferSlotRuntime,
    CatSlotRuntime,
    Difficulty,
    GameEvents,
    GameState,
    PinRuntime,
    PinState,
    SlotState,
} from '../data/GameTypes';
import { LevelState } from '../data/LevelState';
import { CatColorScope, CatColorSelector } from '../ctrl/CatColorSelector';
import { LevelController } from '../ctrl/LevelController';

const { ccclass } = _decorator;

/** 造一颗测试钉子 */
function makePin(id: number, colorId: number): PinRuntime {
    return {
        id,
        colorId,
        layerId: 1,
        elementId: 1,
        holeId: 100 + id,
        state: PinState.OnBoard,
    };
}

/** 造一个测试猫盒 */
function makeCat(id: number, colorId: number, pinIds: number[] = []): CatSlotRuntime {
    return {
        id,
        colorId,
        locked: false,
        state: SlotState.Idle,
        pinIds,
    };
}

/** 造一个测试缓冲位 */
function makeBuffer(id: number): BufferSlotRuntime {
    return {
        id,
        locked: false,
        pinId: null,
    };
}

/** 造一个空的测试账本 */
function createState(totalPins: number): LevelState {
    const state = new LevelState();
    state.progress = {
        levelId: 1,
        totalPins,
        placedPins: 0,
        coinsEarned: 0,
        state: GameState.Playing,
    };
    state.pins = [];
    state.cats = [];
    state.buffers = [];
    state.bucket = { pinIds: [] };
    return state;
}

/**
 * LevelController 的临时验收测试。
 * 挂到任意场景的 Canvas 上，预览后看控制台 PASS / FAIL。
 * 验收完成后可以删除本文件。
 */
@ccclass('LevelControllerTest')
export class LevelControllerTest extends Component {
    start() {
        let pass = 0;
        let fail = 0;

        const check = (condition: boolean, message: string) => {
            if (condition) {
                pass++;
                console.log(`[PASS] ${message}`);
            } else {
                fail++;
                console.error(`[FAIL] ${message}`);
            }
        };

        // 用例 1：非 Playing 状态拒绝操作
        {
            const state = createState(3);
            state.progress.state = GameState.Loading;
            state.pins = [makePin(1, 2)];
            const controller = new LevelController(state);

            check(controller.pickPin(1) === false, '非 Playing 状态应拒绝');
            check(state.pins[0].state === PinState.OnBoard, '拒绝时钉子状态不应改变');
        }

        // 用例 2：钉子不存在时拒绝
        {
            const state = createState(3);
            const controller = new LevelController(state);
            check(controller.pickPin(999) === false, '钉子不存在应拒绝');
        }

        // 用例 3：三颗同色钉子装满一个猫盒，触发过关
        {
            const state = createState(3);
            state.pins = [makePin(1, 2), makePin(2, 2), makePin(3, 2)];
            state.cats = [makeCat(1, 2)];

            const events: string[] = [];
            const controller = new LevelController(state, (event) => events.push(event));

            check(controller.pickPin(1) === true, '同色钉子应允许点击');
            check(state.pins[0].state === PinState.InCat, '第一颗钉子应进入猫盒');
            check(state.cats[0].pinIds.length === 1, '猫盒应记录第一颗钉子');

            controller.pickPin(2);
            controller.pickPin(3);

            check(state.progress.placedPins === 3, '装满一盒后进度应加 3');
            check(state.progress.coinsEarned === 3, '装满一盒后金币应加 3');
            check(state.progress.state === GameState.Win, '全部装完应过关');
            check(state.cats[0].state === SlotState.Done, '猫盒应进入 Done 状态');
            check(state.cats[0].pinIds.length === 0, '装满后钉子记录应立即清空');
            controller.onCatAnimationFinished(state.cats[0].id);
            check(
                events.filter((event) => event === GameEvents.PinPicked).length === 3,
                '应发出 3 次 PinPicked',
            );
            check(events.indexOf(GameEvents.CatFilled) >= 0, '应发出 CatFilled');
            check(events.indexOf(GameEvents.ProgressChanged) >= 0, '应发出 ProgressChanged');
            check(events.indexOf(GameEvents.CoinsChanged) >= 0, '应发出 CoinsChanged');
            check(events.indexOf(GameEvents.LevelWin) >= 0, '应发出 LevelWin');
        }

        // 用例 4：颜色不匹配进入缓冲位；缓冲位放满后失败
        {
            const state = createState(2);
            state.pins = [makePin(1, 5), makePin(2, 5)];
            state.cats = [makeCat(1, 2)];
            state.buffers = [makeBuffer(1), makeBuffer(2)];

            const events: string[] = [];
            const controller = new LevelController(state, (event) => events.push(event));

            check(controller.pickPin(1) === true, '颜色不匹配应允许放入缓冲位');
            check(state.pins[0].state === PinState.InBuffer, '第一颗钉子应进入缓冲位');
            check(state.buffers[0].pinId === 1, '缓冲位应记录钉子编号');
            check(state.progress.state === GameState.Playing, '还有空缓冲位时不应失败');

            check(controller.pickPin(2) === true, '第二颗钉子应允许放入缓冲位');
            check(state.progress.state === GameState.Lose, '缓冲位全满应失败');
            check(events.indexOf(GameEvents.LevelLose) >= 0, '应发出 LevelLose');
        }

        // 用例 5：没有猫盒、没有缓冲位时直接失败，钉子不动
        {
            const state = createState(1);
            state.pins = [makePin(1, 5)];
            state.cats = [makeCat(1, 2)];
            state.buffers = [];
            const controller = new LevelController(state);

            check(controller.pickPin(1) === false, '无处可放应拒绝');
            check(state.pins[0].state === PinState.OnBoard, '失败时钉子不应被移动');
            check(state.progress.state === GameState.Lose, '无处可放应判定失败');
        }

        // 用例 6：多个同色猫盒时，优先选已装更多的
        {
            const state = createState(6);
            state.pins = [makePin(1, 2)];
            state.cats = [makeCat(1, 2, [101]), makeCat(2, 2, [])];
            const controller = new LevelController(state);

            check(controller.pickPin(1) === true, '同色钉子应允许点击');
            check(state.cats[0].pinIds.indexOf(1) >= 0, '应选已装更多的猫盒');
            check(state.cats[1].pinIds.length === 0, '另一个猫盒不应被使用');
        }

        // 用例 7：没有可用颜色且未过关时，应判负而不是卡在 Resolving
        {
            const state = createState(6);
            state.pins = [makePin(1, 2), makePin(2, 2), makePin(3, 2)];
            state.cats = [makeCat(1, 2)];
            const controller = new LevelController(state);

            controller.pickPin(1);
            controller.pickPin(2);
            controller.pickPin(3);

            check(state.progress.placedPins === 3, '进度应为 3');
            check(state.progress.state === GameState.Resolving, '装满后应等待动画播完');
            controller.onCatAnimationFinished(state.cats[0].id);
            check(state.progress.state === GameState.Lose, '没有颜色可用且未过关时应判负');
        }

        // 用例 8：有猫盒颜色队列时，换色后回到 Playing
        {
            const state = createState(6);
            state.pins = [
                makePin(1, 2),
                makePin(2, 2),
                makePin(3, 2),
                makePin(4, 7),
                makePin(5, 7),
                makePin(6, 7),
            ];
            state.cats = [makeCat(1, 2)];
            state.catColorQueue = [7];

            const events: string[] = [];
            const controller = new LevelController(state, (event) => events.push(event));

            controller.pickPin(1);
            controller.pickPin(2);
            controller.pickPin(3);

            check(state.progress.state === GameState.Resolving, '装满后应等待动画播完');
            controller.onCatAnimationFinished(state.cats[0].id);

            check(state.progress.state === GameState.Playing, '有颜色队列时应回到 Playing');
            check(state.cats[0].colorId === 7, '猫盒应换成队列中的颜色');
            check(state.cats[0].state === SlotState.Idle, '换色后猫盒应回到 Idle');
            check(events.indexOf(GameEvents.CatRefilled) >= 0, '应发出 CatRefilled');
        }

        // 用例 9：锁定状态查询
        {
            const state = createState(3);
            state.cats = [makeCat(1, 2), makeCat(2, 2)];
            state.cats[0].locked = true;
            state.buffers = [
                { id: 1, locked: true, pinId: null },
                { id: 2, locked: false, pinId: null },
                { id: 3, locked: false, pinId: null },
            ];
            const controller = new LevelController(state);

            check(controller.getLockedCats().length === 1, '锁定猫盒数量应为 1');
            check(controller.getUnlockedCatCount() === 1, '可用猫盒数量应为 1');
            check(controller.getLockedBuffers().length === 1, '锁定缓冲位数量应为 1');
            check(controller.getUnlockedBufferCount() === 2, '可用缓冲位数量应为 2');
        }

        // 用例 10：猫盒换色后，把缓冲位里同色的钉子回填进猫盒
        {
            const state = createState(5);
            state.pins = [
                makePin(1, 2),
                makePin(2, 2),
                makePin(3, 2),
                makePin(4, 5),
                makePin(5, 2),
            ];
            state.pins[0].state = PinState.InCat;
            state.pins[1].state = PinState.InCat;
            state.pins[2].state = PinState.InBuffer;
            state.cats = [makeCat(1, 2, [1, 2]), makeCat(2, 5)];
            state.cats[1].locked = true;
            state.cats[1].state = SlotState.Locked;
            state.buffers = [{ id: 1, locked: false, pinId: 3 }];
            state.catColorQueue = [2];

            const controller = new LevelController(state);
            controller.pickPin(5);
            controller.onCatAnimationFinished(state.cats[0].id);

            check(
                state.cats[0].pinIds.length === 1 && state.cats[0].pinIds[0] === 3,
                '缓冲位里的同色钉子应回填到猫盒',
            );
            check(state.buffers[0].pinId === null, '回填后缓冲位应为空');
            const bufferedPin: PinRuntime = state.pins[2];
            check(bufferedPin.state === PinState.InCat, '回填钉子的状态应为 InCat');
            check(state.progress.state === GameState.Playing, '回填后应保持 Playing');
        }

        // 用例 11：剩余钉子能被其它猫盒装下时，不应再消耗颜色队列
        {
            const state = createState(6);
            state.pins = [
                makePin(1, 2),
                makePin(2, 2),
                makePin(3, 2),
                makePin(4, 2),
                makePin(5, 2),
                makePin(6, 2),
            ];
            state.pins[0].state = PinState.InCat;
            state.pins[1].state = PinState.InCat;
            state.cats = [makeCat(1, 2, [1, 2]), makeCat(2, 2)];
            state.catColorQueue = [];

            const controller = new LevelController(state);
            controller.pickPin(3);
            controller.onCatAnimationFinished(state.cats[0].id);

            check(state.progress.state === GameState.Playing, '其它猫盒装得下时应保持 Playing');
            check(state.cats[0].state === SlotState.Done, '已装满的猫盒应保持 Done');
            check(state.progress.placedPins === 3, '进度应为 3');

            controller.pickPin(4);
            controller.pickPin(5);
            controller.pickPin(6);

            check(state.progress.state === GameState.Win, '最后一组装完应过关');
        }

        // 遮挡：被更高层且仍有钉子的板材盖住的钉子不可点
        {
            const state = createState(2);
            state.pins = [
                { ...makePin(1, 2), layerId: 1, elementId: 1 },
                { ...makePin(2, 2), layerId: 2, elementId: 2 },
            ];
            state.pinShapes = new Map([
                [1, { x: 0, y: 0, radius: 5 }],
                [2, { x: 100, y: 100, radius: 5 }],
            ]);
            // 上层 element2 的多边形盖住 (0,0)，即盖住下层 pin1
            state.elementShapes = [
                {
                    elementId: 2,
                    layerId: 2,
                    polygon: [
                        { x: -10, y: -10 },
                        { x: 10, y: -10 },
                        { x: 10, y: 10 },
                        { x: -10, y: 10 },
                    ],
                },
            ];
            state.cats = [makeCat(1, 2)];

            const controller = new LevelController(state);

            check(controller.pickPin(1) === false, '被上层板材盖住的钉子应拒绝');
            check(state.pins[0].state === PinState.OnBoard, '被遮挡的钉子状态不应改变');

            // 点走上层 pin2，element2 不再有 OnBoard 钉子，视为移除
            check(controller.pickPin(2) === true, '未被遮挡的上层钉子应允许点击');

            // 上层板材移除后，下层 pin1 不再被遮挡
            check(controller.pickPin(1) === true, '上层板材移除后下层钉子应可点');
        }

        // 板子清空：最后一颗钉子点走后发 ElementCleared，非最后一颗不发
        {
            const state = createState(3);
            state.pins = [
                { ...makePin(1, 2), layerId: 1, elementId: 1 },
                { ...makePin(2, 2), layerId: 1, elementId: 1 },
                { ...makePin(3, 2), layerId: 1, elementId: 1 },
            ];
            state.cats = [makeCat(1, 2)];

            const events: string[] = [];
            const controller = new LevelController(state, (event) => events.push(event));

            controller.pickPin(1);
            check(
                events.indexOf(GameEvents.ElementCleared) === -1,
                '还有剩余钉子时不应发 ElementCleared',
            );

            controller.pickPin(2);
            check(
                events.indexOf(GameEvents.ElementCleared) === -1,
                '仍有剩余钉子时仍不应发 ElementCleared',
            );

            controller.pickPin(3);
            check(events.indexOf(GameEvents.ElementCleared) >= 0, '最后一颗钉子点走后应发 ElementCleared');
            check(
                events.filter((event) => event === GameEvents.ElementCleared).length === 1,
                'ElementCleared 只应发一次',
            );
        }

        // 难度档：关卡映射
        {
            check(
                CatColorSelector.getScopeForLevel(1) === CatColorScope.Clickable &&
                    CatColorSelector.getScopeForLevel(2) === CatColorScope.Clickable,
                '1~2 关应为可点档',
            );
            check(
                CatColorSelector.getScopeForLevel(3) === CatColorScope.Board &&
                    CatColorSelector.getScopeForLevel(4) === CatColorScope.Board,
                '3~4 关应为场上全量档',
            );
            check(
                CatColorSelector.getScopeForLevel(5) === CatColorScope.Dropped &&
                    CatColorSelector.getScopeForLevel(7) === CatColorScope.Dropped,
                '5~7 关应为只看已拔下档',
            );
            check(
                CatColorSelector.getScopeForLevel(8) === CatColorScope.Blind,
                '8 关起应为纯牌堆档',
            );
        }

        // 难度档：被遮挡的颜色只有 Board 档可选，Dropped 只看缓冲位，Blind 直接按牌堆
        {
            const state = createState(3);
            state.pins = [
                { ...makePin(1, 2), layerId: 1, elementId: 1 },
                { ...makePin(2, 5), layerId: 2, elementId: 2 },
                { ...makePin(3, 7), layerId: 1, elementId: 1 },
            ];
            state.pins[2].state = PinState.InBuffer;
            state.pinShapes = new Map([
                [1, { x: 0, y: 0, radius: 5 }],
                [2, { x: 100, y: 100, radius: 5 }],
            ]);
            // 上层 element2 的多边形盖住 (0,0)，即盖住下层 pin1（颜色 2）
            state.elementShapes = [
                {
                    elementId: 2,
                    layerId: 2,
                    polygon: [
                        { x: -10, y: -10 },
                        { x: 10, y: -10 },
                        { x: 10, y: 10 },
                        { x: -10, y: 10 },
                    ],
                },
            ];
            state.cats = [];

            const clickableCounts = new LevelController(state).getClickablePinColorCounts();
            check(!clickableCounts.has(2), '被遮挡的颜色不应算作可点');

            const clickableQueue = [2, 5];
            check(
                CatColorSelector.pickNext(
                    state,
                    clickableQueue,
                    clickableCounts,
                    CatColorScope.Clickable,
                ) === 5,
                '可点档应跳过被遮挡的颜色',
            );

            const boardQueue = [2, 5];
            check(
                CatColorSelector.pickNext(
                    state,
                    boardQueue,
                    new Map<number, number>(),
                    CatColorScope.Board,
                ) === 2,
                '场上全量档应允许选被遮挡的颜色',
            );

            const droppedQueue = [2, 5, 7];
            check(
                CatColorSelector.pickNext(
                    state,
                    droppedQueue,
                    new Map<number, number>(),
                    CatColorScope.Dropped,
                ) === 7,
                '只看已拔下档应只认缓冲位里的颜色',
            );

            const blindQueue = [9, 5];
            check(
                CatColorSelector.pickNext(
                    state,
                    blindQueue,
                    new Map<number, number>(),
                    CatColorScope.Blind,
                ) === 9,
                '纯牌堆档应直接按队列顺序取',
            );
        }

        // 难度：可点档优先选“可点数量更多”的颜色
        {
            const state = createState(4);
            state.pins = [makePin(1, 2), makePin(2, 5), makePin(3, 5), makePin(4, 5)];
            state.cats = [];

            const queue = [2, 5];
            check(
                CatColorSelector.pickNext(
                    state,
                    queue,
                    new LevelController(state).getClickablePinColorCounts(),
                    CatColorScope.Clickable,
                ) === 5,
                '可点档应优先选可点数量更多的颜色',
            );
        }

        // 难度：换色时按账本里的难度档选色
        {
            const buildState = (difficulty: Difficulty) => {
                const state = createState(6);
                state.pins = [
                    makePin(1, 2),
                    makePin(2, 2),
                    makePin(3, 2),
                    makePin(4, 2),
                    makePin(5, 2),
                    makePin(6, 2),
                ];
                state.pins[0].state = PinState.InCat;
                state.pins[1].state = PinState.InCat;
                state.cats = [makeCat(1, 2, [1, 2])];
                state.catColorQueue = [9, 2];
                state.difficulty = difficulty;
                return state;
            };

            const easyState = buildState(Difficulty.Easy);
            const easyController = new LevelController(easyState);
            easyController.pickPin(3);
            easyController.onCatAnimationFinished(1);
            check(easyState.cats[0].colorId === 2, '简单档换色应优先选场上还有的颜色');

            const hardState = buildState(Difficulty.Hard);
            const hardController = new LevelController(hardState);
            hardController.pickPin(3);
            hardController.onCatAnimationFinished(1);
            check(hardState.cats[0].colorId === 9, '困难档换色应直接按牌堆顺序取');

            const normalState = buildState(Difficulty.Normal);
            check(normalState.difficulty === Difficulty.Normal, '账本应记录当前难度');
        }

        console.log(`[LevelControllerTest] 验收完成：${pass} 通过，${fail} 失败`);
    }
}
