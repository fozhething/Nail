# 附录：TypeScript 的 Partial&lt;T&gt;

## 一、它是什么

`Partial<T>` 是 TypeScript 自带的**工具类型**，作用只有一句：

> 把 `T` 里的**所有属性都变成可选的**（给每个属性加上 `?`）。

它只影响**类型检查**，不改变运行时的值。

## 二、例子：EnemyConfig

原来的 `EnemyConfig` 是四个必填：

```ts
interface EnemyConfig {
    name: string;
    hp: number;
    skills: string[];
    drops: string[];
}
```

套上 `Partial<EnemyConfig>` 后，等价于：

```ts
{
    name?: string;      // ? 表示可以不写
    hp?: number;
    skills?: string[];
    drops?: string[];
}
```

所以调用方**可以只传想改的字段**，不用四个全写。

```ts
const a: Partial<EnemyConfig> = {};                  // 合法
const b: Partial<EnemyConfig> = { hp: 120 };         // 合法
const c: EnemyConfig = { hp: 120 };                  // 报错，缺 name/skills/drops
```

## 三、为什么设计模式里常见

原型模式的克隆方法最典型的签名就是：

```ts
clone(overrides: Partial<EnemyConfig> = {}): EnemyConfig {
    return { ...deepClone(this.data), ...overrides };
}
```

- `Partial<EnemyConfig>`：调用方只需传“要改的那几个字段”
- `= {}`：不传时用空对象，这样 `clone()` 也能直接调用
- `...overrides`：把传进来的字段覆盖到完整模板上

```ts
tpl.clone();                          // 完整复制
tpl.clone({ hp: 120 });               // 只改血量
tpl.clone({ name: '王', hp: 800 });   // 改名字和血量
```

没有 `Partial` 的话，每次调用都得把四个字段全部写一遍，克隆就失去意义了。

## 四、三个注意点

### 1. 只是类型，不会补默认值

`Partial` 允许你“不写”，但不写的属性在运行时**真的不存在**，不是自动变成 `undefined` 之外的什么值。所以通常要配合“完整对象铺底”：

```ts
{ ...完整模板, ...部分修改 }   // 模板保证字段齐全
```

### 2. 只处理第一层

```ts
interface Level {
    id: string;
    config: { rows: number; cols: number };
}

Partial<Level>
// 等价于
{
    id?: string;
    config?: { rows: number; cols: number };   // 一旦要传 config，里面仍然必须完整
}
```

想要嵌套也全部可选，需要自己写 `DeepPartial<T>` 或逐层 `Partial`。

### 3. 不能拿来“少字段”地约束必填

```ts
function createEnemy(cfg: Partial<EnemyConfig>) { ... }
```

这样写会让内部代码拿到的 `cfg.hp` 可能是 `undefined`，后续计算都得判空。**入口放宽、内部收紧**：接收时用 `Partial`，真正使用前补齐默认值或校验。

## 五、相关的几个工具类型

| 工具类型 | 作用 | 记忆 |
| --- | --- | --- |
| `Partial<T>` | 所有属性变可选 | 全部“可能没有” |
| `Required<T>` | 所有属性变必填 | 全部“必须有” |
| `Pick<T, K>` | 只保留指定的几个属性 | 挑出来 |
| `Omit<T, K>` | 去掉指定的几个属性 | 扔掉 |
| `Readonly<T>` | 所有属性变只读 | 不许改 |
| `Record<K, V>` | 构造键为 K、值为 V 的对象 | 字典 |

`Pick` 和 `Omit` 在游戏配置里很常用，例如“商店只关心 id 和价格”：

```ts
type ShopItem = Pick<EnemyConfig, 'name' | 'drops'>;
```

## 六、记忆口诀

- **Partial = 全部变可选**
- 类型上“可以不写”，运行时“真的没有”
- 只作用第一层
- 接收时放宽（`Partial`），使用前补齐
