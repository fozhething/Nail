import {
    Asset,
    assetManager,
    AssetManager,
    AudioClip,
    Prefab,
    resources,
    SpriteAtlas,
    SpriteFrame,
} from 'cc';

const BUNDLE_NAME = 'bundle';
const LEVEL_PREFAB_DIR = 'Preload/Prefabs';
const CLIP_DIR = 'Preload/Clips';

/**
 * 资源加载器：集中管理 bundle 名称、资源路径和加载流程。
 *
 * 只负责把资源加载到内存，不负责节点挂载/实例化位置，那属于 View 的职责。
 * 也不持有业务数据，避免和 ctrl / data 层耦合。
 */
export class AssetLoader {
    /** 缓存进行中的 bundle 加载，避免并发重复加载同一个 bundle */
    private static bundlePromise: Promise<AssetManager.Bundle | null> | null = null;

    /** 加载关卡预制体 lvl_N */
    public static async loadLevelPrefab(levelNumber: number): Promise<Prefab | null> {
        return this.loadBundlePrefab(`lvl_${levelNumber}`);
    }

    /** 加载钉子预制体 */
    public static async loadPinPrefab(): Promise<Prefab | null> {
        return this.loadBundlePrefab('pin');
    }

    /** 加载音效；name 是 Preload/Clips 下的文件名（不带扩展名），例如 pin_1 */
    public static async loadAudioClip(name: string): Promise<AudioClip | null> {
        const bundle = await this.getBundle();
        if (!bundle) {
            return null;
        }
        return this.loadAsset<AudioClip>(bundle, `${CLIP_DIR}/${name}`, AudioClip);
    }

    /**
     * 从 resources 图集里加载一张精灵帧（例如按钮背景 btn_green）。
     * @param atlasPath resources 下的图集路径，例如 images/p_imgs
     * @param frameName 图集里的精灵帧名
     */
    public static async loadSpriteFrame(
        atlasPath: string,
        frameName: string,
    ): Promise<SpriteFrame | null> {
        const atlas = await this.loadResourcesAsset<SpriteAtlas>(atlasPath, SpriteAtlas);
        if (!atlas) {
            return null;
        }
        const frame = atlas.getSpriteFrame(frameName);
        if (!frame) {
            console.error(`[AssetLoader] 图集中找不到精灵帧：${frameName}（${atlasPath}）`);
        }
        return frame ?? null;
    }

    private static loadResourcesAsset<T extends Asset>(
        path: string,
        type: new () => T,
    ): Promise<T | null> {
        return new Promise<T | null>((resolve) => {
            resources.load(path, type, (error, asset) => {
                if (error || !asset) {
                    console.error(`[AssetLoader] resources 加载失败：${path}`, error);
                    resolve(null);
                    return;
                }
                resolve(asset as T);
            });
        });
    }

    private static async loadBundlePrefab(name: string): Promise<Prefab | null> {
        const bundle = await this.getBundle();
        if (!bundle) {
            return null;
        }

        const path = `${LEVEL_PREFAB_DIR}/${name}`;
        return this.loadAsset<Prefab>(bundle, path, Prefab);
    }

    /** 优先取已加载的 bundle，没有就加载 */
    private static getBundle(): Promise<AssetManager.Bundle | null> {
        const loaded = assetManager.getBundle(BUNDLE_NAME);
        if (loaded) {
            return Promise.resolve(loaded);
        }
        if (this.bundlePromise) {
            return this.bundlePromise;
        }

        this.bundlePromise = new Promise<AssetManager.Bundle | null>((resolve) => {
            assetManager.loadBundle(BUNDLE_NAME, (error, bundle) => {
                if (error || !bundle) {
                    console.error(`[AssetLoader] bundle 加载失败：${BUNDLE_NAME}`, error);
                    this.bundlePromise = null;
                    resolve(null);
                    return;
                }
                resolve(bundle);
            });
        });
        return this.bundlePromise;
    }

    private static loadAsset<T extends Asset>(
        bundle: AssetManager.Bundle,
        path: string,
        type: new () => T,
    ): Promise<T | null> {
        return new Promise<T | null>((resolve) => {
            bundle.load(path, type, (error, asset) => {
                if (error || !asset) {
                    console.error(`[AssetLoader] 资源加载失败：${path}`, error);
                    resolve(null);
                    return;
                }
                resolve(asset as T);
            });
        });
    }
}
