import { Point } from '../data/GameTypes';

/**
 * 纯几何计算：遮挡判断用的"多边形覆盖圆"。
 *
 * 放在 ctrl 层而非 tools 层，是因为 LevelController 需要调用它做遮挡裁决，
 * 而项目规则禁止 ctrl 依赖 tools。它和 CatColorSelector / LevelColorInitializer
 * 一样，是 ctrl 层里的纯计算模块，不 import 'cc'，可脱离引擎单测。
 */

/** 射线法判断点是否在多边形内（支持凸/凹多边形） */
export function isPointInsidePolygon(point: Point, polygon: Point[]): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const xi = polygon[i].x;
        const yi = polygon[i].y;
        const xj = polygon[j].x;
        const yj = polygon[j].y;

        const intersect =
            yi > point.y !== yj > point.y &&
            point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi;
        if (intersect) {
            inside = !inside;
        }
    }
    return inside;
}

/** 点到线段的最短距离（垂足投影并钳制在线段上） */
export function pointToSegmentDistance(point: Point, a: Point, b: Point): number {
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;

    if (lenSq === 0) {
        const dx = point.x - a.x;
        const dy = point.y - a.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    let t = ((point.x - a.x) * abx + (point.y - a.y) * aby) / lenSq;
    t = Math.max(0, Math.min(1, t));

    const projX = a.x + t * abx;
    const projY = a.y + t * aby;
    const dx = point.x - projX;
    const dy = point.y - projY;
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * 判断一个圆是否被一个多边形"挡住"（即圆与多边形有交叠）。
 * 语义：圆心在多边形内，或圆心到任意一条边的距离小于半径，都算被挡住。
 * 用于近似判断钉子是否被上层板材盖住。
 */
export function isPolygonCoveringCircle(
    cx: number,
    cy: number,
    radius: number,
    polygon: Point[],
): boolean {
    if (polygon.length < 3) {
        return false;
    }

    if (isPointInsidePolygon({ x: cx, y: cy }, polygon)) {
        return true;
    }

    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        if (pointToSegmentDistance({ x: cx, y: cy }, a, b) < radius) {
            return true;
        }
    }

    return false;
}
