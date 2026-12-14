import { Collider, Collider2D, Node, RigidBody, RigidBody2D } from 'cc';

/**
 * 物理组件类型。
 * 构建时如果裁掉了 3D 物理模块，Collider / RigidBody 会是 undefined，
 * 直接 instanceof 会抛 "Right-hand side of 'instanceof' is not an object"，
 * 所以先过滤掉不存在的类型（编辑器预览带全量引擎，只有运行时才会踩到）。
 */
const PHYSICS_TYPES = [Collider, Collider2D, RigidBody, RigidBody2D].filter(
    (type) => typeof type === 'function',
) as (new (...args: unknown[]) => unknown)[];

/**
 * 递归移除节点上的物理组件。
 * 游戏只用 UI 点击，不跑物理；不摘掉会在激活时报 updateSize 之类错误。
 */
export function stripPhysics(node: Node): void {
    for (const component of node.components.slice()) {
        if (PHYSICS_TYPES.some((type) => component instanceof type)) {
            node.removeComponent(component);
        }
    }
    for (const child of node.children) {
        stripPhysics(child);
    }
}
