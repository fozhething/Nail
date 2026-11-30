import { ColorDef, DEFAULT_RULES, RulesConfig } from '../data/GameTypes';

/** 赛前配色结果：颜色池 + 钉子颜色队列 + 猫盒颜色队列 + 层颜色队列 */
export interface LevelColorPlan {
    /** 本关实际使用的颜色种类数（不超过基础色数量） */
    colorCount: number;
    /** 本关颜色池 */
    colorPool: ColorDef[];
    /** 钉子颜色队列，长度 = 总孔数 */
    pinColors: number[];
    /** 猫盒颜色队列，长度 = 总孔数 / 猫盒容量 */
    catColors: number[];
    /** 层颜色队列，索引 0 对应 layerId=1；每层一色，从 11 基础色洗牌后按跨关索引循环取 */
    layerColors: number[];
}

/** 11 个基础色，来自参考项目的 DataModel.base_color_arr */
const BASE_COLORS: readonly ColorDef[] = [
    { id: 10001, r: 251, g: 109, b: 201 }, // 粉
    { id: 10002, r: 32, g: 221, b: 252 },   // 青
    { id: 10003, r: 232, g: 172, b: 255 },  // 浅粉
    { id: 10004, r: 250, g: 173, b: 37 },   // 黄
    { id: 10005, r: 156, g: 168, b: 174 },  // 灰
    { id: 10006, r: 172, g: 102, b: 255 },  // 紫
    { id: 10007, r: 249, g: 82, b: 82 },    // 红
    { id: 10008, r: 141, g: 253, b: 35 },   // 绿
    { id: 10009, r: 76, g: 155, b: 255 },   // 蓝
    { id: 10010, r: 247, g: 229, b: 72 },   // 浅黄
    { id: 10011, r: 161, g: 102, b: 59 },   // 褐
];

/**
 * 赛前配色：根据关卡号和总孔数，准备颜色池、钉子颜色队列、猫盒颜色队列、层颜色队列。
 *
 * 只处理数量与颜色，不依赖 Cocos，也不判断输赢。
 */
export class LevelColorInitializer {
    /** 跨关累进的层颜色索引；对应参考项目 DataModel.layer_color_index，不随关卡重置 */
    private static layerColorIndex = 0;

    /**
     * 生成一关的颜色方案。
     *
     * 规则：
     * - 总孔数必须能被猫盒容量整除；
     * - 每种颜色每出现一次，生成 catCapacity 颗钉子，并配一个同色猫盒；
     * - 颜色不够时循环使用，同一种颜色可能出现多次（例如 12 孔 3 色：A、B、C、A）；
     * - 钉子颜色队列和猫盒颜色队列分别洗牌；
     * - 层颜色每层一色，从 11 基础色洗牌后按跨关累进的索引循环取（复刻原项目 get_layer_color）。
     */
    public static createPlan(
        level: number,
        totalPins: number,
        layerCount: number,
        rules: RulesConfig = DEFAULT_RULES,
    ): LevelColorPlan {
        if (totalPins <= 0) {
            throw new Error('总孔数必须大于 0');
        }
        if (totalPins % rules.catCapacity !== 0) {
            throw new Error(
                `总孔数 ${totalPins} 不能被猫盒容量 ${rules.catCapacity} 整除，关卡会死局`,
            );
        }

        const needCats = totalPins / rules.catCapacity;
        // 基础色只有 11 个，超过时循环使用
        const colorCount = Math.min(this.getColorCount(level), BASE_COLORS.length);
        // 本关内钉子/猫盒/层共用同一份洗牌结果（对应原项目 random_base_color 洗一次）
        const shuffled = this.shuffle(BASE_COLORS.slice());
        const colorPool = shuffled.slice(0, colorCount);

        if (colorPool.length === 0) {
            throw new Error('颜色池为空');
        }

        const pinColors: number[] = [];
        const catColors: number[] = [];

        for (let i = 0; i < needCats; i++) {
            const color = colorPool[i % colorPool.length];
            catColors.push(color.id);
            for (let j = 0; j < rules.catCapacity; j++) {
                pinColors.push(color.id);
            }
        }

        this.shuffle(pinColors);
        this.shuffle(catColors);

        // 层颜色：每层一色，从洗牌后的 11 基础色里按跨关索引循环取
        const layerColors: number[] = [];
        for (let i = 0; i < layerCount; i++) {
            layerColors.push(shuffled[this.layerColorIndex % shuffled.length].id);
            this.layerColorIndex += 1;
        }

        return {
            colorCount,
            colorPool,
            pinColors,
            catColors,
            layerColors,
        };
    }

    /** 按颜色 id 取颜色定义，供界面渲染使用；找不到返回 null */
    public static getColorById(id: number): ColorDef | null {
        return BASE_COLORS.find((color) => color.id === id) ?? null;
    }

    /** 颜色数量规则：1 关 3 色；2~5 关 5 色；6~7 关 6 色；8~9 关 8 色；10 关以后 = 关卡号 */
    public static getColorCount(level: number): number {
        if (level <= 1) {
            return 3;
        }
        if (level <= 5) {
            return 5;
        }
        if (level <= 7) {
            return 6;
        }
        if (level <= 9) {
            return 8;
        }
        return level;
    }

    /** Fisher-Yates 洗牌，原地打乱并返回同一个数组 */
    private static shuffle<T>(list: T[]): T[] {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = list[i];
            list[i] = list[j];
            list[j] = temp;
        }
        return list;
    }
}
