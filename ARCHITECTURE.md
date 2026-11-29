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
3. `LevelState` 只放字段；查询与修改通过 `LevelController` 完成。
4. **账本写入边界**：`LevelBuilder` 只负责构造账本；初始颜色由 `LevelColorInitializer` 纯计算、由 `LevelController.initialize()` 写入；运行期修改只发生在 `LevelController`。其他文件不得写账本字段。
5. 一个脚本文件只允许一个 `@ccclass` 组件（Cocos 限制）。
6. 场景节点只通过 `@property` 拖拽绑定，不使用构造函数传节点、不在业务代码里 `find` 节点。
7. 关卡预制体不拖到 Inspector，运行时由 `AssetLoader` 按关卡号从 `bundle` 加载。

## 装配顺序

```
LevelBuilder.build（构造账本，状态 Loading）
  → LevelController.initialize（应用初始颜色，状态切 Playing）
  → LevelController 的运行期方法（点击、换色、胜负）
```

## 场景入口边界

- `GameEntry` 只绑定“全局根节点”：`layerRoot`、`slotRoot`、`emptyRoot`。
- 子 View（如 `PinView`、`CatSlotView`）各自绑定自己负责的节点。
- 不得把新节点引用持续堆到 `GameEntry`，避免它膨胀成上帝类。

## View 与 Controller 的边界

- View 可以读 Controller 的只读查询（颜色、槽位、进度）用于渲染。
- **View 不得根据领域状态推断流程**（例如自行判断“猫盒 Done 就该换色”）。
- 流程由 Controller 事件驱动：`PinPicked`、`CatFilled`、`CatRefilled`、`PinsBackfilled`、`LevelWin`、`LevelLose`。
- View 播完装满动画后，只调用 `controller.onCatAnimationFinished(catId)` 回报；换不换色、是否判负仍由 Controller 决定。

## 新增脚本前的自检

1. 这个脚本属于哪一层？放在对应目录了吗？
2. 它需要碰 `cc` 吗？如果需要，是否属于 view / tools？
3. 它在做查询或修改数据吗？如果是，是否应该放到 `LevelController`？
4. 它需要场景节点吗？如果是，是否用 `@property` 显式绑定？
5. 加完脚本后，`node tools/check-layers.js` 是否通过？

## 检查命令

```powershell
node tools/check-layers.js      # 代码分层、依赖方向、账本写者
node tools/check-level-data.js  # 展开真实预制体，校验关卡结构/命名/孔数
```

两个脚本违规都会返回非 0 退出码。

- `check-layers.js` 不解析节点树，抓不到“实例化后节点改名”这类问题。
- `check-level-data.js` 会按 Cocos 规则展开嵌套预制体（含实例名覆盖），用与运行期一致的规则统计层/板材/孔，并提示命名差异。
