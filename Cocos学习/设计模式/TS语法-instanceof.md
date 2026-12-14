# TS 语法笔记：instanceof

> 这篇不是设计模式，是写设计模式代码时高频用到的类型判断语法，放在同一文件夹方便查阅。

## 一、它是什么

`instanceof` 是 JavaScript / TypeScript 的**运算符**（连写，中间没有空格），用来判断：

> **一个对象是不是由某个类（或它的子类）创建出来的。**

返回 `true` / `false`。

```ts
node instanceof Panel
// 读作：node 是不是 Panel 类型的实例？
```

## 二、基本用法

```ts
class BaseUI {}
class Panel extends BaseUI {}
class Button extends BaseUI {}

const p = new Panel();

p instanceof Panel     // true   自己这个类
p instanceof BaseUI    // true   父类也算（沿原型链向上找）
p instanceof Button    // false  兄弟类不算
```

判定规则：**从对象的原型开始，沿原型链逐层向上找**，只要某一层等于 `类.prototype`，就返回 `true`。

```
p ──> Panel.prototype ──> BaseUI.prototype ──> Object.prototype
            ↑ 匹配 Panel         ↑ 匹配 BaseUI
```

## 三、TypeScript 里的最大价值：类型收窄

`if` 里判断过之后，TS 会自动把类型“收窄”，后面可以直接用该类的成员，不需要 `as` 强转：

```ts
function show(comp: Component | null) {
    if (comp instanceof Sprite) {
        // 这个分支里，TS 认为 comp 就是 Sprite
        comp.spriteFrame = null;      // ✅ 不报错
    }
}
```

对比 `as`：

| 写法 | 是否真实检查 | 风险 |
| --- | --- | --- |
| `comp as Sprite` | ❌ 只是骗编译器 | 运行时可能根本不是 Sprite，调用时崩 |
| `comp instanceof Sprite` | ✅ 运行时真的检查 | 安全 |

## 四、四个常见限制

### 1. 不能判断 interface / type

```ts
if (x instanceof IStorage)   // ❌ 编译报错
```

接口和类型别名在编译成 JS 后**会被擦除**，运行时根本不存在 `IStorage` 这个值。

替代方案：自定义类型守卫。

```ts
function isIStorage(obj: any): obj is IStorage {
    return !!obj
        && typeof obj.save === 'function'
        && typeof obj.load === 'function';
}

if (isIStorage(x)) {
    x.save('key', 'data');   // TS 认可 x 是 IStorage
}
```

### 2. 不能判断原始类型

```ts
'abc' instanceof String     // false
123 instanceof Number       // false
```

原始值不是对象，没有原型链可查。原始类型用 `typeof`：

```ts
typeof 'abc' === 'string'   // true
typeof 123 === 'number'     // true
```

### 3. 对 null / undefined 永远返回 false

```ts
null instanceof Panel        // false
undefined instanceof Panel   // false
```

好处是不会像 `x.foo` 那样直接抛异常，可以安全地先判断再使用。

### 4. 只认“类”，不认“长得像”

```ts
// 这两个对象结构一样，但都不 instanceof Panel
const fake = { show() {}, hide() {} };
fake instanceof Panel        // false
```

`instanceof` 看的是**出身**（哪个类 new 出来的），不是**能力**（有哪些方法）。要按能力判断，就写类型守卫。

## 五、和其他判断方式对比

| 想判断什么 | 写法 | 说明 |
| --- | --- | --- |
| 数字 / 字符串 / 布尔 | `typeof x === 'number'` | 原始类型专用 |
| 数组 | `Array.isArray(x)` | 比 `instanceof Array` 更稳 |
| 类实例 | `x instanceof Sprite` | 会匹配父类 |
| 接口 / 结构 | 自定义守卫 `isXXX(x): x is XXX` | 接口运行时不存在 |
| 节点的具体组件 | `node.getComponent(Sprite)` | Cocos 更常用，拿不到返回 null |

## 六、Cocos 里的实战用法

### 1. 从一堆组件里区分具体类型

```ts
const comps = node.getComponents(Component);
for (const c of comps) {
    if (c instanceof Sprite) {
        c.enabled = false;
    } else if (c instanceof Label) {
        c.string = '';
    }
}
```

### 2. 判断 UI 基类，统一处理

```ts
export abstract class BasePanel extends Component {}

if (comp instanceof BasePanel) {
    comp.close();       // 所有子面板都能走这里
}
```

### 3. 与多态配合

```ts
for (const item of items) {
    if (item instanceof BombItem) {
        item.explode();
    } else if (item instanceof RainbowItem) {
        item.clearColor(item.color);
    }
}
```

> 注意：如果分支越写越多，往往说明该用**多态**（每个类自己实现 `use()`），而不是继续堆 `instanceof`。

## 七、常见坑

1. **写成 `instance of`**：关键字是一个词，中间不能有空格。
2. **拿 interface 去判断**：编译直接报错，运行时也不存在。
3. **以为只匹配自己**：父类判断也会 `true`，顺序要注意（先判断更具体的子类）。
4. **用 `as` 代替它**：`as` 不检查运行时，只适合你 100% 确定类型的地方。
5. **`instanceof` 分支过多**：超过 3~4 个类型分支时，考虑用多态或注册表替代。

## 八、检查清单

- [ ] 判断的对象是 `class` 实例，而不是 interface / 原始值？
- [ ] 是否需要在判断后再访问成员（这样 TS 才能收窄类型）？
- [ ] 多个分支时，是否先判断更具体的子类？
- [ ] 分支数量是否已经多到该用多态了？
- [ ] 在 Cocos 里，是否本可以用 `getComponent()` 更直接地拿到组件？
