import { Node, PolygonCollider2D, UITransform, Vec3 } from 'cc';
import {
    BufferSlotRuntime,
    CatSlotRuntime,
    CircleShape,
    ElementShape,
    GameState,
    PinRuntime,
    PinState,
    Point,
    SlotState,
} from '../data/GameTypes';
import { LevelState } from '../data/LevelState';

/**
 * 构建结果：数据账本 + 节点映射（数据层不保存 Node）。
 * 只包含结构，不包含颜色；颜色由 LevelColorInitializer 计算、LevelController.initialize 写入。
 */
export interface LevelBuildResult {
    state: LevelState;
    /** layerId → 层节点 */
    layerNodes: Map<number, Node>;
    /** 层顺序：从下到上，最后一个是最上层 */
    layerOrder: number[];
    /** elementId → 板材节点 */
    elementNodes: Map<number, Node>;
    /** elementId → 所在层 id */
    elementLayers: Map<number, number>;
    /** holeId（等于 pinId）→ 孔节点 */
    holeNodes: Map<number, Node>;
    /** catId → 猫盒节点 */
    catNodes: Map<number, Node>;
    /** bufferId → 缓冲位节点 */
    bufferNodes: Map<number, Node>;
}

interface ElementRef {
    node: Node;
    layerId: number;
}

interface HoleRef {
    node: Node;
    layerId: number;
    elementId: number;
}

/**
 * 关卡装配器：把预制体里的静态结构翻译成一局可用的 LevelState。
 *
 * 结构约定（与参考项目一致）：
 * - lvl_N → unit* → layer* → element* → hole*
 * - 运行时 Unit 会被拍平，layer 可以直接挂在关卡节点下
 *
 * 注意：
 * - 只统计直接挂在 Element 下的 hole，避免把 hole 根节点里的 hole 图片重复算进去；
 * - 只统计父节点是 Layer 的 element，排除 element_xxx_ring 这类图片；
 * - 猫盒/缓冲位的锁定状态读取各自的 lock 子节点。
 */
export class LevelBuilder {
    /** 钉子的碰撞半径，与 pin.prefab 的 CircleCollider2D.radius 一致 */
    private static readonly PIN_COLLIDER_RADIUS = 22;

    /**
     * 根据场景里的关卡节点生成账本。
     * @param levelNode 关卡根节点（lvl_N 或运行时的 lvl_x）
     * @param slotRoot 猫盒根节点 layerRootSlot
     * @param emptyRoot 缓冲位根节点 layerRootEmpty
     * @param levelNumber 关卡号，用于颜色规则
     */
    public static build(
        levelNode: Node,
        slotRoot: Node,
        emptyRoot: Node,
        levelNumber: number,
    ): LevelBuildResult {
        if (!levelNode) {
            throw new Error('levelNode 未绑定');
        }
        if (!slotRoot) {
            throw new Error('slotRoot 未绑定');
        }
        if (!emptyRoot) {
            throw new Error('emptyRoot 未绑定');
        }

        const layers = this.collectLayers(levelNode);
        if (layers.length === 0) {
            throw new Error('关卡里没有找到 layer 节点');
        }

        const layerNodes = new Map<number, Node>();
        const layerOrder: number[] = [];
        const layerIdByNode = new Map<Node, number>();
        layers.forEach((layer, index) => {
            const layerId = index + 1;
            layerNodes.set(layerId, layer);
            layerOrder.push(layerId);
            layerIdByNode.set(layer, layerId);
        });

        const elements: ElementRef[] = [];
        for (const layer of layers) {
            const layerId = layerIdByNode.get(layer)!;
            for (const child of layer.children) {
                if (this.isElement(child)) {
                    elements.push({ node: child, layerId });
                }
            }
        }
        if (elements.length === 0) {
            throw new Error('关卡里没有找到 element 节点');
        }

        const elementNodes = new Map<number, Node>();
        const elementLayers = new Map<number, number>();
        const elementShapes: ElementShape[] = [];
        elements.forEach((element, index) => {
            const elementId = index + 1;
            elementNodes.set(elementId, element.node);
            elementLayers.set(elementId, element.layerId);
            const polygon = this.readElementPolygon(element.node);
            if (polygon.length >= 3) {
                elementShapes.push({ elementId, layerId: element.layerId, polygon });
            }
        });

        const holes: HoleRef[] = [];
        const holeNodes = new Map<number, Node>();
        elements.forEach((element, index) => {
            const elementId = index + 1;
            for (const child of element.node.children) {
                if (this.isHole(child)) {
                    const holeId = holes.length + 1;
                    holes.push({ node: child, layerId: element.layerId, elementId });
                    holeNodes.set(holeId, child);
                }
            }
        });
        if (holes.length === 0) {
            throw new Error('关卡里没有找到 hole 节点');
        }

        const totalPins = holes.length;

        const state = new LevelState();
        state.pins = holes.map((hole, index) => this.createPin(index + 1, hole));
        state.pinShapes = new Map(
            holes.map((hole, index) => [index + 1, this.readPinCircle(hole.node)]),
        );
        state.elementShapes = elementShapes;

        const catNodes = new Map<number, Node>();
        const slotNodes = this.collectSlotNodes(slotRoot);
        slotNodes.forEach((slot, index) => {
            const catId = index + 1;
            catNodes.set(catId, slot);
            state.cats.push(this.createCat(catId, slot));
        });

        const bufferNodes = new Map<number, Node>();
        const buffers = this.collectBufferNodes(emptyRoot);
        buffers.forEach((buffer, index) => {
            const bufferId = index + 1;
            bufferNodes.set(bufferId, buffer);
            state.buffers.push(this.createBuffer(bufferId, buffer));
        });

        state.progress = {
            levelId: levelNumber,
            totalPins,
            placedPins: 0,
            coinsEarned: 0,
            // 装配阶段保持 Loading；LevelController.initialize 完成后才切到 Playing
            state: GameState.Loading,
        };

        return {
            state,
            layerNodes,
            layerOrder,
            elementNodes,
            elementLayers,
            holeNodes,
            catNodes,
            bufferNodes,
        };
    }

    /** 收集所有 layer：父节点是 Unit 或关卡根 */
    private static collectLayers(levelNode: Node): Node[] {
        const layers: Node[] = [];
        const walk = (node: Node) => {
            const name = node.name.toLowerCase();
            const parent = node.parent;
            const parentName = parent ? parent.name.toLowerCase() : '';

            if (name.startsWith('layer') && (parent === levelNode || parentName.startsWith('unit'))) {
                layers.push(node);
            }
            node.children.forEach(walk);
        };

        levelNode.children.forEach(walk);
        return layers;
    }

    /** element：父节点必须是 layer */
    private static isElement(node: Node): boolean {
        const parent = node.parent;
        return (
            !!parent &&
            parent.name.toLowerCase().startsWith('layer') &&
            node.name.toLowerCase().startsWith('element')
        );
    }

    /**
     * hole：父节点必须是 element。
     * 实例化后名字可能被改成 hole-001 / hole-004，所以用前缀匹配；
     * 父节点的限制可以排除 hole 根节点内部的 hole 图片。
     */
    private static isHole(node: Node): boolean {
        const parent = node.parent;
        return (
            !!parent &&
            parent.name.toLowerCase().startsWith('element') &&
            node.name.toLowerCase().startsWith('hole')
        );
    }

    private static createPin(id: number, hole: HoleRef): PinRuntime {
        return {
            id,
            colorId: 0, // 由 LevelController.initialize 分配
            layerId: hole.layerId,
            elementId: hole.elementId,
            holeId: id,
            state: PinState.OnBoard,
        };
    }

    private static createCat(catId: number, slot: Node): CatSlotRuntime {
        const locked = this.isLocked(slot);
        return {
            id: catId,
            colorId: 0, // 由 LevelController.initialize 分配
            locked,
            state: locked ? SlotState.Locked : SlotState.Idle,
            pinIds: [],
        };
    }

    private static createBuffer(bufferId: number, buffer: Node): BufferSlotRuntime {
        return {
            id: bufferId,
            locked: this.isLocked(buffer),
            pinId: null,
        };
    }

    /** 猫盒节点：优先取名字以 slot 开头的子节点 */
    private static collectSlotNodes(slotRoot: Node): Node[] {
        const slots = slotRoot.children.filter((child) =>
            child.name.toLowerCase().startsWith('slot'),
        );
        return slots.length > 0 ? slots : slotRoot.children;
    }

    /** 缓冲位节点：优先取名字以 empty 开头的子节点 */
    private static collectBufferNodes(emptyRoot: Node): Node[] {
        const buffers = emptyRoot.children.filter((child) =>
            child.name.toLowerCase().startsWith('empty'),
        );
        return buffers.length > 0 ? buffers : emptyRoot.children;
    }

    /**
     * 约定：lock 整棵子树都可见才算锁定。
     * 预制体可能只隐藏 lock 的子节点，所以不能只看 lock 本身。
     */
    private static isLocked(node: Node): boolean {
        const lock = node.getChildByName('lock');
        return !!lock && this.isNodeFullyActive(lock);
    }

    /** 节点本身和所有后代都处于 active 才返回 true */
    private static isNodeFullyActive(node: Node): boolean {
        return node.active && node.children.every((child) => this.isNodeFullyActive(child));
    }

    /**
     * 读一块板材的多边形轮廓（世界坐标）。
     * PolygonCollider2D 挂在 element 的 img 子节点上，仅作形状数据容器（通常 _enabled=false），
     * 因此读取必须在 stripPhysics 之前进行。
     */
    private static readElementPolygon(elementNode: Node): Point[] {
        const collider = elementNode.getComponentInChildren(PolygonCollider2D);
        if (!collider) {
            return [];
        }
        const transform = collider.node.getComponent(UITransform);
        if (!transform) {
            return [];
        }
        return collider.points.map((p) => {
            const world = transform.convertToWorldSpaceAR(new Vec3(p.x, p.y, 0));
            return { x: world.x, y: world.y };
        });
    }

    /** 钉子的碰撞圆：圆心取孔节点世界位置，半径与 pin 预制体一致 */
    private static readPinCircle(holeNode: Node): CircleShape {
        const world = holeNode.worldPosition;
        return { x: world.x, y: world.y, radius: this.PIN_COLLIDER_RADIUS };
    }
}
