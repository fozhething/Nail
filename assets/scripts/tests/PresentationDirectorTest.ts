import { PresentationDirector } from '../view/PresentationDirector';

/**
 * PresentationDirector 的时序验收测试。
 *
 * 纯逻辑、脱离引擎，所有用例同步执行，便于在 Node 里跑（临时 runner 里 new 后调 run()）。
 * 核心要证明的是：动画顺序由队列唯一决定，不会出现"装满动画抢在飞行前播放"。
 */
export class PresentationDirectorTest {
    private pass = 0;
    private fail = 0;

    private check(condition: boolean, message: string): void {
        if (condition) {
            this.pass++;
            console.log(`[PASS] ${message}`);
        } else {
            this.fail++;
            console.error(`[FAIL] ${message}`);
        }
    }

    public run(): void {
        this.testFifo();
        this.testFlyBeforeFull();
        this.testDoneOnce();
        this.testExceptionSafe();
        this.testClear();
        this.testNestedPush();
        this.testBusy();

        console.log(
            `[PresentationDirectorTest] 验收完成：${this.pass} 通过，${this.fail} 失败`,
        );
    }

    /** FIFO：任务按入队顺序播放 */
    private testFifo(): void {
        const director = new PresentationDirector();
        const order: number[] = [];

        director.push((done) => {
            order.push(1);
            done();
        });
        director.push((done) => {
            order.push(2);
            done();
        });
        director.push((done) => {
            order.push(3);
            done();
        });

        this.check(order.join(',') === '1,2,3', 'FIFO：任务按入队顺序串行播放');
    }

    /**
     * 复现此前 bug 的根源：装满动画必须排在飞行动画之后。
     * 只要飞行任务还没调 done，装满任务就不得开播。
     */
    private testFlyBeforeFull(): void {
        const director = new PresentationDirector();
        const log: string[] = [];
        let doneFly: (() => void) | null = null;

        director.push((done) => {
            log.push('fly');
            doneFly = done; // 飞行还没落地，先不 done
        });
        director.push((done) => {
            log.push('full');
            done();
        });

        this.check(log.join(',') === 'fly', '装满动画不能抢在飞行前播放');
        this.check(director.isBusy(), '飞行未落地时应处于忙碌');

        doneFly!();
        this.check(log.join(',') === 'fly,full', '飞行落地后装满动画才播放');
        this.check(!director.isBusy(), '全部播完应回到空闲');
    }

    /** done 只能生效一次：重复调用不能导致后面的任务重复播放 */
    private testDoneOnce(): void {
        const director = new PresentationDirector();
        let count = 0;

        director.push((done) => {
            done();
            done();
        });
        director.push((done) => {
            count++;
            done();
        });

        this.check(count === 1, 'done 重复调用不应导致后续任务重复播放');
    }

    /** 任务抛异常也不能卡死队列 */
    private testExceptionSafe(): void {
        const director = new PresentationDirector();
        let nextRan = false;

        director.push(() => {
            throw new Error('模拟动画任务抛错');
        });
        director.push((done) => {
            nextRan = true;
            done();
        });

        this.check(nextRan, '任务抛异常后，后续任务仍应继续播放');
        this.check(!director.isBusy(), '异常后队列应回到空闲');
    }

    /** clear：清掉尚未播放的任务，正在播的继续播完 */
    private testClear(): void {
        const director = new PresentationDirector();
        const ran: number[] = [];
        let doneFirst: (() => void) | null = null;

        director.push((done) => {
            ran.push(1);
            doneFirst = done;
        });
        director.push((done) => {
            ran.push(2);
            done();
        });
        director.push((done) => {
            ran.push(3);
            done();
        });

        director.clear();
        doneFirst!();

        this.check(ran.join(',') === '1', 'clear 应清掉尚未播放的任务');
        this.check(!director.isBusy(), 'clear 并播完后应空闲');
    }

    /** 任务内部再入队：新任务排在当前任务之后 */
    private testNestedPush(): void {
        const director = new PresentationDirector();
        const order: number[] = [];

        director.push((done) => {
            order.push(1);
            director.push((done2) => {
                order.push(2);
                done2();
            });
            done();
        });
        director.push((done) => {
            order.push(3);
            done();
        });

        this.check(order.join(',') === '1,2,3', '任务内再入队应排在当前任务之后');
    }

    /** isBusy / pendingCount 反映队列真实状态 */
    private testBusy(): void {
        const director = new PresentationDirector();
        let doneFirst: (() => void) | null = null;

        this.check(!director.isBusy() && director.pendingCount === 0, '初始应空闲且无排队');

        director.push((done) => {
            doneFirst = done;
        });
        this.check(director.isBusy(), '播放中应处于忙碌');
        this.check(director.pendingCount === 0, '播放中排队数应为 0');

        director.push((done) => {
            done();
        });
        this.check(director.pendingCount === 1, '播放中再入队应计 1 个排队');

        doneFirst!();
        this.check(!director.isBusy() && director.pendingCount === 0, '播完后应回到空闲');
    }
}
