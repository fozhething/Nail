#!/usr/bin/env node
'use strict';

/**
 * 分层规则检查：扫描 assets/scripts，发现越层依赖就报错。
 * 规则说明见根目录 ARCHITECTURE.md。
 *
 * 用法：node tools/check-layers.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS_DIR = path.join(ROOT, 'assets', 'scripts');

/** 允许 import 'cc' 的 ctrl 文件（读预制体结构需要 Node） */
const CC_ALLOWLIST = new Set(['ctrl/LevelBuilder.ts']);

/** 允许写账本顶层字段的文件：Builder 只负责构造，Controller 负责初始化与运行期修改 */
const LEDGER_WRITERS = new Set(['ctrl/LevelBuilder.ts', 'ctrl/LevelController.ts']);

/** 账本顶层字段被赋值 / 增删（测试 fixture 除外） */
const LEDGER_ASSIGN =
    /(?:^|[^.\w$])(?:this\.)?state\.(?:pins|cats|buffers|bucket|catColorQueue|progress|pinShapes|elementShapes)\s*(?:=(?!=)|\.push\(|\.splice\()/;

/** 各层禁止 import 的目录 */
const FORBIDDEN_IMPORTS = {
    data: ['../ctrl/', '../view/', '../tools/'],
    ctrl: ['../view/', '../tools/'],
    view: [],
    tools: [],
};

/** data / ctrl 中禁止出现的引擎符号 */
const FORBIDDEN_SYMBOLS = ['assetManager', 'instantiate', 'Component'];

/** 去掉行注释与块注释，避免注释内容误报 */
function stripComments(source) {
    return source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function listTsFiles(dir) {
    const result = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            result.push(...listTsFiles(full));
        } else if (entry.isFile() && entry.name.endsWith('.ts')) {
            result.push(full);
        }
    }
    return result;
}

function zoneOf(relativePath) {
    const index = relativePath.indexOf('/');
    return index === -1 ? '' : relativePath.slice(0, index);
}

function checkFile(fullPath, relativePath, errors) {
    const zone = zoneOf(relativePath);
    const source = stripComments(fs.readFileSync(fullPath, 'utf8'));
    const lines = source.split(/\r?\n/);

    lines.forEach((line, index) => {
        const lineNo = index + 1;

        // 规则 1：data / ctrl 不得 import 'cc'
        if (/from\s+['"]cc['"]/.test(line) && (zone === 'data' || zone === 'ctrl')) {
            if (!CC_ALLOWLIST.has(relativePath)) {
                errors.push(`${relativePath}:${lineNo}  ${zone}/ 不允许 import 'cc'`);
            }
        }

        // 规则 2：禁止跨层反向 import
        const importMatch = /from\s+['"]([^'"]+)['"]/.exec(line);
        if (importMatch) {
            const target = importMatch[1];
            const forbidden = FORBIDDEN_IMPORTS[zone] || [];
            for (const prefix of forbidden) {
                if (target.startsWith(prefix)) {
                    errors.push(
                        `${relativePath}:${lineNo}  ${zone}/ 不允许 import '${target}'`,
                    );
                }
            }
        }

        // 规则 3：data / ctrl 不得出现引擎符号
        if (zone === 'data' || zone === 'ctrl') {
            for (const symbol of FORBIDDEN_SYMBOLS) {
                const pattern = new RegExp(`\\b${symbol}\\b`);
                if (pattern.test(line)) {
                    errors.push(
                        `${relativePath}:${lineNo}  ${zone}/ 不允许出现引擎符号 '${symbol}'`,
                    );
                }
            }
        }

        // 规则 5：账本顶层字段只允许 LevelBuilder（构造）与 LevelController（初始化/运行期）写入
        if (zone !== 'tests' && !LEDGER_WRITERS.has(relativePath) && LEDGER_ASSIGN.test(line)) {
            errors.push(
                `${relativePath}:${lineNo}  账本字段只允许 ctrl/LevelBuilder.ts 与 ctrl/LevelController.ts 写入`,
            );
        }
    });

    // 规则 4：一个文件只允许一个 @ccclass
    const ccclassCount = (source.match(/@ccclass\s*\(/g) || []).length;
    if (ccclassCount > 1) {
        errors.push(`${relativePath}  一个文件最多一个 @ccclass（当前 ${ccclassCount} 个）`);
    }
}

function main() {
    if (!fs.existsSync(SCRIPTS_DIR)) {
        console.error(`[ERROR] 找不到脚本目录：${SCRIPTS_DIR}`);
        process.exit(1);
    }

    const files = listTsFiles(SCRIPTS_DIR);
    const errors = [];

    for (const fullPath of files) {
        const relativePath = path.relative(SCRIPTS_DIR, fullPath).split(path.sep).join('/');
        checkFile(fullPath, relativePath, errors);
    }

    console.log(`[check-layers] 扫描 ${files.length} 个脚本`);

    if (errors.length === 0) {
        console.log('[check-layers] OK 分层规则全部通过');
        return;
    }

    for (const error of errors) {
        console.error(`[ERROR] ${error}`);
    }
    console.error(`[check-layers] 失败：${errors.length} 处违规`);
    process.exit(1);
}

main();
