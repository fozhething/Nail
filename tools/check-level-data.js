#!/usr/bin/env node
'use strict';

/**
 * 关卡真实数据检查：按 Cocos 预制体的嵌套规则展开 lvl_N.prefab，
 * 再用和运行期一致的命名规则统计层 / 板材 / 孔，提前发现结构或命名问题。
 *
 * 背景：预制体实例化后，节点名可能被覆盖成 hole-003、element_xxx-001 这类形式，
 * 只按精确名字匹配会漏数。本脚本会打印实际命名差异，并校验总数。
 *
 * 用法：node tools/check-level-data.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PREFAB_DIR = path.join(ROOT, 'assets', 'Bundles', 'bundle', 'Preload', 'Prefabs');

/** 与 data/GameTypes.ts 中 DEFAULT_RULES.catCapacity 保持一致 */
const CAT_CAPACITY = 3;

/** 读取 uuid → prefab 文件路径 */
function buildPrefabMap() {
    const map = new Map();
    for (const entry of fs.readdirSync(PREFAB_DIR)) {
        if (!entry.endsWith('.prefab.meta')) {
            continue;
        }
        const meta = JSON.parse(fs.readFileSync(path.join(PREFAB_DIR, entry), 'utf8'));
        map.set(meta.uuid, path.join(PREFAB_DIR, entry.replace(/\.meta$/, '')));
    }
    return map;
}

function createReader(prefabMap) {
    const cache = new Map();

    const loadPrefabJson = (file) => {
        if (!cache.has(file)) {
            cache.set(file, JSON.parse(fs.readFileSync(file, 'utf8')));
        }
        return cache.get(file);
    };

    /** 把预制体 JSON 展开成普通节点树，处理嵌套预制体和根节点名称覆盖 */
    function expand(json, id, parent, depth) {
        const raw = json[id];
        if (!raw || raw.__type__ !== 'cc.Node') {
            return null;
        }

        const prefabInfo = raw._prefab ? json[raw._prefab.__id__] : null;

        // 普通节点
        if (!prefabInfo || !prefabInfo.asset || !prefabInfo.asset.__uuid__) {
            const node = { name: raw._name || '', children: [], parent };
            node.children = (raw._children || [])
                .map((child) => expand(json, child.__id__, node, depth + 1))
                .filter(Boolean);
            return node;
        }

        // 嵌套预制体实例：展开被引用预制体的根节点，再应用实例覆盖
        const file = prefabMap.get(prefabInfo.asset.__uuid__);
        if (!file || depth > 16) {
            return { name: raw._name || '<missing-prefab>', children: [], parent };
        }

        const nestedJson = loadPrefabJson(file);
        const node = expand(nestedJson, 1, parent, depth + 1);
        if (!node) {
            return { name: raw._name || '<empty-prefab>', children: [], parent };
        }
        node.parent = parent;
        applyRootNameOverrides(json, prefabInfo, node);
        return node;
    }

    /** 实例覆盖里的 _name 一般作用在根节点上 */
    function applyRootNameOverrides(json, prefabInfo, node) {
        if (!prefabInfo.instance) {
            return;
        }
        const instance = json[prefabInfo.instance.__id__];
        if (!instance || !Array.isArray(instance.propertyOverrides)) {
            return;
        }
        for (const ref of instance.propertyOverrides) {
            const override = json[ref.__id__];
            if (!override || !Array.isArray(override.propertyPath)) {
                continue;
            }
            if (override.propertyPath[0] === '_name' && override.value) {
                node.name = override.value;
            }
        }
    }

    return (file) => {
        const json = loadPrefabJson(file);
        return expand(json, 1, null, 0);
    };
}

/** 按运行期规则统计结构 */
function collectStructure(root) {
    const layers = [];
    const walk = (node) => {
        const name = node.name.toLowerCase();
        const parentName = node.parent ? node.parent.name.toLowerCase() : '';
        if (name.startsWith('layer') && (node.parent === root || parentName.startsWith('unit'))) {
            layers.push(node);
        }
        node.children.forEach(walk);
    };
    root.children.forEach(walk);

    const elements = [];
    for (const layer of layers) {
        for (const child of layer.children) {
            if (child.name.toLowerCase().startsWith('element')) {
                elements.push({ node: child, layer });
            }
        }
    }

    const holes = [];
    for (const element of elements) {
        for (const child of element.node.children) {
            if (child.name.toLowerCase().startsWith('hole')) {
                holes.push({ node: child, element });
            }
        }
    }

    return { layers, elements, holes };
}

function checkLevel(name, root, errors, warnings) {
    if (!root) {
        errors.push(`${name}: 预制体为空`);
        return null;
    }

    const { layers, elements, holes } = collectStructure(root);

    if (layers.length === 0) {
        errors.push(`${name}: 没有找到 layer 节点`);
    }
    if (elements.length === 0) {
        errors.push(`${name}: 没有找到 element 节点`);
    }
    if (holes.length === 0) {
        errors.push(`${name}: 没有找到 hole 节点`);
    }

    for (const element of elements) {
        const count = holes.filter((hole) => hole.element === element).length;
        if (count === 0) {
            errors.push(`${name}: 板材 ${element.node.name} 下没有孔`);
        }
    }

    if (holes.length > 0 && holes.length % CAT_CAPACITY !== 0) {
        errors.push(
            `${name}: 孔数 ${holes.length} 不能被猫盒容量 ${CAT_CAPACITY} 整除，会产生死局`,
        );
    }

    // 命名差异只提示，不报错：运行期用前缀匹配，但仍应让命名问题可见
    const renamed = holes
        .map((hole) => hole.node.name)
        .filter((holeName) => holeName.toLowerCase() !== 'hole');
    if (renamed.length > 0) {
        const sample = Array.from(new Set(renamed)).slice(0, 3).join(', ');
        warnings.push(`${name}: 有 ${renamed.length} 个孔节点被重命名（如 ${sample}）`);
    }

    return { layerCount: layers.length, elementCount: elements.length, holeCount: holes.length };
}

function main() {
    if (!fs.existsSync(PREFAB_DIR)) {
        console.error(`[ERROR] 找不到预制体目录：${PREFAB_DIR}`);
        process.exit(1);
    }

    const prefabMap = buildPrefabMap();
    const expandPrefab = createReader(prefabMap);

    const levelFiles = fs
        .readdirSync(PREFAB_DIR)
        .filter((file) => /^lvl_\d+\.prefab$/.test(file))
        .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

    if (levelFiles.length === 0) {
        console.error('[ERROR] 没有找到 lvl_N.prefab');
        process.exit(1);
    }

    const errors = [];
    const warnings = [];
    console.log(`[check-level-data] 扫描 ${levelFiles.length} 个关卡`);

    for (const file of levelFiles) {
        const name = file.replace(/\.prefab$/, '');
        const root = expandPrefab(path.join(PREFAB_DIR, file));
        const result = checkLevel(name, root, errors, warnings);
        if (result) {
            console.log(
                `  ${name}: 层=${result.layerCount} 板材=${result.elementCount} 孔=${result.holeCount}`,
            );
        }
    }

    for (const warning of warnings) {
        console.warn(`[WARN] ${warning}`);
    }
    for (const error of errors) {
        console.error(`[ERROR] ${error}`);
    }

    if (errors.length === 0) {
        console.log('[check-level-data] OK 关卡数据全部通过');
        return;
    }

    console.error(`[check-level-data] 失败：${errors.length} 个问题`);
    process.exit(1);
}

main();
