# Nail 架构契约

> 一页规则。新增或修改脚本前先对照，规则可由 `node tools/check-layers.js` 自动检查。

## 分层与职责

| 层 | 目录 | 职责 | 允许 import 'cc' |
| --- | --- | --- | --- |
| 数据 | `assets/scripts/data` | 纯字段账本与类型契约，只有字段，没有查询/修改方法 | 否 |
| 规则 | `assets/scripts/ctrl` | 规则裁判、颜色分配、预制体结构翻译 | 仅 `LevelBuilder`（读节点用 `Node`） |
| 视图 | `assets/scripts/view` | 场景组件、节点绑定、显示与交互 | 是 |
| 工具 | `assets/scripts/tools` | 基础设施：资源加载、数据检查 | 是 |
| 测试 | `assets/scripts/tests` | 脱离引擎的逻辑验收 | 是（仅测试组件） |

## 依赖方向

```
view → ctrl → data
view → tools
tools → data
```

- `data` 不得 import `ctrl` / `view` / `tools`
- `ctrl` 不得 import `view` / `tools`
- 禁止循环依赖
- 禁止反向依赖（例如 ctrl 反过来 import view）

## 硬规则（可自动检查）

1. `data/` 与 `ctrl/` 不得 `import ... from 'cc'`，唯一例外是 `ctrl/LevelBuilder.ts` 可以 import `Node`。
2. `data/`、`ctrl/` 中不得出现 `assetManager`、`instantiate`、`Component`。
3. `LevelState` 只放字段；所有查询与修改放在 `LevelController`。
4. 一个脚本文件只允许一个 `@ccclass` 组件（Cocos 限制）。
5. 场景节点只通过 `@property` 拖拽绑定，不使用构造函数传节点、不在业务代码里 `find` 节点。
6. 关卡预制体不拖到 Inspector，运行时由 `AssetLoader` 按关卡号从 `bundle` 加载。

## 场景入口边界

- `GameEntry` 只绑定“全局根节点”：`layerRoot`、`slotRoot`、`emptyRoot`。
- 子 View（如 `PinView`、`CatSlotView`）各自绑定自己负责的节点。
- 不得把新节点引用持续堆到 `GameEntry`，避免它膨胀成上帝类。

## 新增脚本前的自检

1. 这个脚本属于哪一层？放在对应目录了吗？
2. 它需要碰 `cc` 吗？如果需要，是否属于 view / tools？
3. 它在做查询或修改数据吗？如果是，是否应该放到 `LevelController`？
4. 它需要场景节点吗？如果是，是否用 `@property` 显式绑定？
5. 加完脚本后，`node tools/check-layers.js` 是否通过？

## 检查命令

```powershell
node tools/check-layers.js
```

违规以 `[ERROR]` 输出并返回非 0 退出码。
