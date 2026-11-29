import { Collider, Collider2D, Node, RigidBody, RigidBody2D } from 'cc';

/**
 * 递归移除节点上的物理组件。
 * 游戏只用 UI 点击，不跑物理；不摘掉会在激活时报 updateSize 之类错误。
 */
export function stripPhysics(node: Node): void {
    for (const component of node.components.slice()) {
        if (
            component instanceof Collider ||
            component instanceof Collider2D ||
            component instanceof RigidBody ||
            component instanceof RigidBody2D
        ) {
            node.removeComponent(component);
        }
    }
    for (const child of node.children) {
        stripPhysics(child);
    }
}
