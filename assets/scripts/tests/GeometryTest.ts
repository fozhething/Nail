import { Point } from '../data/GameTypes';
import {
    isPointInsidePolygon,
    isPolygonCoveringCircle,
    pointToSegmentDistance,
} from '../ctrl/Geometry';

/**
 * 纯几何工具的验收测试，脱离引擎。
 * 覆盖射线法、点到线段距离、圆与多边形的覆盖判定。
 */
export class GeometryTest {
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
        this.testPointInside();
        this.testPointOutside();
        this.testConcavePolygon();
        this.testSegmentDistance();
        this.testCircleCovering();
        this.testDegeneratePolygon();

        console.log(
            `[GeometryTest] 验收完成：${this.pass} 通过，${this.fail} 失败`,
        );
    }

    private testPointInside(): void {
        const rect: Point[] = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
        ];
        this.check(isPointInsidePolygon({ x: 5, y: 5 }, rect), '点在矩形内应判定为内');
        this.check(isPointInsidePolygon({ x: 0.1, y: 0.1 }, rect), '靠近顶点但仍在矩形内应判定为内');
    }

    private testPointOutside(): void {
        const rect: Point[] = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
        ];
        this.check(!isPointInsidePolygon({ x: 15, y: 5 }, rect), '点在矩形外应判定为外');
        this.check(!isPointInsidePolygon({ x: 5, y: -3 }, rect), '点在矩形下方应判定为外');
    }

    private testConcavePolygon(): void {
        // L 形：底部整条宽、顶部只在左侧，凹口在右上 (2,2)-(4,4) 区域
        const l: Point[] = [
            { x: 0, y: 0 },
            { x: 4, y: 0 },
            { x: 4, y: 2 },
            { x: 2, y: 2 },
            { x: 2, y: 4 },
            { x: 0, y: 4 },
        ];
        this.check(isPointInsidePolygon({ x: 1, y: 1 }, l), '凹多边形左下块点应判定为内');
        this.check(isPointInsidePolygon({ x: 1, y: 3 }, l), '凹多边形左上块点应判定为内');
        this.check(isPointInsidePolygon({ x: 3, y: 1 }, l), '凹多边形右下块点应判定为内');
        this.check(!isPointInsidePolygon({ x: 3, y: 3 }, l), '凹口内的点应判定为外');
    }

    private testSegmentDistance(): void {
        const a: Point = { x: 0, y: 0 };
        const b: Point = { x: 2, y: 0 };

        this.check(
            Math.abs(pointToSegmentDistance({ x: 1, y: 1 }, a, b) - 1) < 1e-9,
            '垂足在线段内：距离应等于垂直距离 1',
        );
        this.check(
            Math.abs(pointToSegmentDistance({ x: 3, y: 1 }, a, b) - Math.sqrt(2)) < 1e-9,
            '投影越界应钳制到端点，距离为到 (2,0) 的 sqrt(2)',
        );
        this.check(
            pointToSegmentDistance({ x: 5, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 0 }) === 0,
            '线段退化为点时距离应为 0',
        );
    }

    private testCircleCovering(): void {
        const rect: Point[] = [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
            { x: 10, y: 10 },
            { x: 0, y: 10 },
        ];

        this.check(
            isPolygonCoveringCircle(5, 5, 1, rect),
            '圆心在多边形内应判定被挡住',
        );
        this.check(
            isPolygonCoveringCircle(12, 5, 3, rect),
            '圆心在外但圆与边相交应判定被挡住',
        );
        this.check(
            !isPolygonCoveringCircle(12, 5, 1.5, rect),
            '圆与边不相交应判定未被挡住',
        );
        this.check(
            !isPolygonCoveringCircle(20, 20, 1, rect),
            '圆远离多边形应判定未被挡住',
        );
    }

    private testDegeneratePolygon(): void {
        const line: Point[] = [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
        ];
        this.check(
            !isPolygonCoveringCircle(0, 0, 5, line),
            '顶点少于 3 的多边形不应判定挡住',
        );
    }
}
