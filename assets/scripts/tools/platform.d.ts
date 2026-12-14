/**
 * 小游戏平台全局对象声明。
 *
 * 抖音小游戏在运行时注入 `tt`，微信小游戏注入 `wx`，浏览器里两者都不存在。
 * 这里只是告诉 TypeScript「运行时可能有这两个全局变量」，让 IDE 不再标红；
 * 真正调用前仍须判空，否则浏览器里会报 `tt is not defined`。
 *
 * 约定：只有 tools/PlatformService.ts 可以直接使用这两个名字，
 * 其它层一律通过 PlatformService 访问平台能力。
 */
declare const tt: any;
declare const wx: any;
