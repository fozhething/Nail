import { AudioClip, AudioSource, director, Node } from 'cc';
import { AssetLoader } from './AssetLoader';

/**
 * 音效管理器：统一从 bundle 的 Preload/Clips 加载并播放音效。
 *
 * - 懒加载 + 缓存，同一个音效只读一次；
 * - 用常驻 AudioSource 的 playOneShot，允许同时叠放；
 * - 带静音开关（本次运行内有效，不持久化）；
 * - 音量表沿用原项目 AudioManger 的取值。
 */
const DEFAULT_VOLUME = 0.7;

const VOLUME: Record<string, number> = {
    btn_1: 0.5,
    btn_2: 0.5,
    pin_1: 0.7,
    pin_2: 0.6,
    pin_3: 0.7,
    warn: 0.2,
    popup: 0.5,
    duang: 0.4,
    reng: 0.25,
    coins: 0.5,
    complete_1: 0.3,
    complete_2: 0.6,
    fail: 0.4,
    drill: 0.5,
};

export class AudioManager {
    private static source: AudioSource | null = null;
    private static muted = false;
    private static readonly clips = new Map<string, AudioClip>();
    private static readonly loading = new Map<string, Promise<AudioClip | null>>();

    /** 播放一个音效；名字对应 Preload/Clips 下的文件名（不带扩展名） */
    public static play(name: string, volumeScale?: number): void {
        if (this.muted) {
            return;
        }
        void this.playAsync(name, volumeScale ?? VOLUME[name] ?? DEFAULT_VOLUME);
    }

    public static setMuted(muted: boolean): void {
        this.muted = muted;
    }

    public static isMuted(): boolean {
        return this.muted;
    }

    /** 切换静音，返回切换后的状态 */
    public static toggleMuted(): boolean {
        this.muted = !this.muted;
        return this.muted;
    }

    private static async playAsync(name: string, volume: number): Promise<void> {
        const clip = await this.loadClip(name);
        if (!clip || this.muted) {
            return;
        }

        const source = this.getSource();
        if (source) {
            source.playOneShot(clip, volume);
        }
    }

    /** 首次播放时创建一个常驻节点承载 AudioSource */
    private static getSource(): AudioSource | null {
        if (this.source && this.source.isValid) {
            return this.source;
        }

        const scene = director.getScene();
        if (!scene) {
            return null;
        }

        const node = new Node('AudioManager');
        scene.addChild(node);
        this.source = node.addComponent(AudioSource);
        return this.source;
    }

    private static loadClip(name: string): Promise<AudioClip | null> {
        const cached = this.clips.get(name);
        if (cached) {
            return Promise.resolve(cached);
        }

        const pending =
            this.loading.get(name) ??
            AssetLoader.loadAudioClip(name).then((clip) => {
                if (clip) {
                    this.clips.set(name, clip);
                }
                this.loading.delete(name);
                return clip;
            });

        this.loading.set(name, pending);
        return pending;
    }
}
