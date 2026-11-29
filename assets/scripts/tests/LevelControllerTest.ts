import { _decorator, Component } from 'cc';
import {
    BufferSlotRuntime,
    CatSlotRuntime,
    GameEvents,
    GameState,
    PinRuntime,
    PinState,
    SlotState,
} from '../data/GameTypes';
import { LevelState } from '../data/LevelState';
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
            check(state.cats[0].pinIds.length === 0, '结算后猫盒应清空');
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

        // 用例 7：未过关时猫盒装满会进入 Resolving（换色 TODO 的已知行为）
        {
            const state = createState(6);
            state.pins = [makePin(1, 2), makePin(2, 2), makePin(3, 2)];
            state.cats = [makeCat(1, 2)];
            const controller = new LevelController(state);

            controller.pickPin(1);
            controller.pickPin(2);
            controller.pickPin(3);

            check(state.progress.placedPins === 3, '进度应为 3');
            check(state.progress.state === GameState.Resolving, '未过关时应进入 Resolving 等待换色');
        }

        // 用例 8：有猫盒颜色队列时，换色后回到 Playing
        {
            const state = createState(6);
            state.pins = [makePin(1, 2), makePin(2, 2), makePin(3, 2)];
            state.cats = [makeCat(1, 2)];
            state.catColorQueue = [7];

            const events: string[] = [];
            const controller = new LevelController(state, (event) => events.push(event));

            controller.pickPin(1);
            controller.pickPin(2);
            controller.pickPin(3);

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

        console.log(`[LevelControllerTest] 验收完成：${pass} 通过，${fail} 失败`);
    }
}
