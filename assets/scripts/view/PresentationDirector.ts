/**
 * 演出导演（动作队列）。
 *
 * 背景：逻辑层（LevelController）同步发出事件，但表现层动画是异步的。
 * 如果让 View 各自起 tween，会出现"装满动画抢在飞行还没落地前播放"这类顺序混乱。
 * 本类提供一条串行 FIFO 队列，作为"动画播放顺序的唯一负责人"：
 * - Controller 事件翻译成一个个动画任务，按发生顺序入队；
 * - 每个任务播完必须调用 done，导演才放下一个；
 * - 同一时刻最多只有一个动画在播，绝不并发。
 *
 * 纯 TypeScript，不依赖 Cocos，可在脱离引擎的测试里直接验收。
 */

/** 一个演出任务：播完动画后必须调用 done（且只能调用一次） */
export type DirectorTask = (done: () => void) => void;

export class PresentationDirector {
    private readonly timeoutMs: number;
    private readonly queue: DirectorTask[] = [];
    private running = false;
    private timer: ReturnType<typeof setTimeout> | null = null;

    /**
     * @param timeoutMs 单个任务的超时保护（毫秒）。>0 时若任务迟迟不调 done，
     *                  到点自动 continue，避免一个坏任务卡死整条队列。0 表示不启用。
     */
    constructor(timeoutMs = 0) {
        this.timeoutMs = timeoutMs;
    }

    /** 排队一个动画任务；队列空闲时立即开始播放 */
    public push(task: DirectorTask): void {
        this.queue.push(task);
        this.drain();
    }

    /** 清空尚未播放的任务；当前正在播的会继续播完，不再新增 */
    public clear(): void {
        this.queue.length = 0;
    }

    /** 是否正在播放或还有排队中的任务 */
    public isBusy(): boolean {
        return this.running || this.queue.length > 0;
    }

    /** 排队中的任务数（不含正在播的那个） */
    public get pendingCount(): number {
        return this.queue.length;
    }

    /** 取出队头任务播放；done 只能调一次，异常也要 done */
    private drain(): void {
        if (this.running) {
            return;
        }

        const task = this.queue.shift();
        if (!task) {
            return;
        }

        this.running = true;
        let finished = false;

        const done = () => {
            if (finished) {
                return;
            }
            finished = true;
            this.clearTimer();
            this.running = false;
            this.drain();
        };

        if (this.timeoutMs > 0) {
            this.timer = setTimeout(() => {
                console.warn(
                    `[PresentationDirector] 任务超时（${this.timeoutMs}ms），强制继续`,
                );
                done();
            }, this.timeoutMs);
        }

        try {
            task(done);
        } catch (error) {
            console.error('[PresentationDirector] 任务执行异常：', error);
            done();
        }
    }

    private clearTimer(): void {
        if (this.timer !== null) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
}
