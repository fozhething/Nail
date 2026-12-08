# Nail 项目规则

修改代码前先读 `ARCHITECTURE.md`。以下为强制约束。

## 分层

- `assets/scripts/data`：纯字段账本与类型契约。只有字段，不允许方法、不允许 `import 'cc'`。
- `assets/scripts/ctrl`：规则裁判、颜色分配、预制体结构翻译。不允许 `import 'cc'`，唯一例外是 `LevelBuilder.ts` 可 import `Node`。
- `assets/scripts/view`：场景组件、节点绑定、显示与交互。只有这一层处理节点与组件。
- `assets/scripts/tools`：资源加载、数据检查等基础设施。

## 依赖

- 方向只允许 `view → ctrl → data`，以及 `view → tools`、`tools → data`。
- 禁止反向依赖和循环依赖，`ctrl` 不得 import `view` / `tools`。

## 数据

- `LevelState` 只放字段；查询与修改通过 `LevelController` 完成。
- **账本写入边界**：`LevelBuilder` 只构造账本；`LevelColorInitializer` 只做纯计算，颜色由 `LevelController.initialize()` 写入；运行期修改只发生在 `LevelController`。
- 装配顺序：`LevelBuilder.build`（Loading）→ `LevelController.initialize`（应用颜色并切 Playing）→ 运行期方法。
- 锁定 / 解锁等状态用每个对象的 `locked` 字段表达，查询数量放在 `LevelController`。

## 节点

- 场景节点只用 `@property({ type: Node })` 拖拽绑定，禁止构造函数传节点、禁止业务代码里 `find` 节点。
- `GameEntry` 只绑定全局根节点 `layerRoot`、`slotRoot`、`emptyRoot`、`bucketRoot`；新增子 View 时，节点由该 View 自己绑定，不要继续堆到 `GameEntry`。
- 关卡预制体不拖入 Inspector，运行时由 `tools/AssetLoader` 从 `bundle` 按关卡号加载。

## View 边界

- View 只能读 Controller 的只读查询用于渲染，不得根据领域状态推断流程。
- 流程由 Controller 事件驱动：`CatFilled`、`CatRefilled`、`PinsBackfilled`、`LevelWin`、`LevelLose`。
- View 播完动画只调用 `controller.onCatAnimationFinished(catId)` 回报，是否换色/判负由 Controller 决定。

## 提交前

- 运行 `node tools/check-layers.js`，必须返回 0。
- 改动关卡预制体或读取规则后，运行 `node tools/check-level-data.js`，必须返回 0。
- 逻辑改动后运行既有验收脚本，保持全部通过。
