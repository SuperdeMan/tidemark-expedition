# 构建与代码地图

[项目首页](../README.md) · [English quick start](EN.md) · [参与贡献](../CONTRIBUTING.md) · [内容与来源](../CONTENT.md)

## 本地开发

建议使用 Node.js 22 和 npm。从项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开 [127.0.0.1:1422](http://127.0.0.1:1422)。首装需要访问包源。游戏运行无需后端，静态文件在 `public/` 中。

| 目标 | 命令 | 结果 |
| --- | --- | --- |
| 核对发行输入 | `npm run check:public` | 检查版本、资源、音轨、默认名称与文档路径 |
| 类型检查 | `npm run typecheck` 和 `npm run typecheck:core` | 前端及逻辑核分别检查 |
| 回归 | `npm test` | Vitest 测试，默认两个工作进程 |
| 独立网页版 | `npm run build` | 生成 `dist/` |
| 项目展示页和在线试玩 | `npm run build:site` | 生成 `site-dist/`，游戏入口在 `play/` |
| Windows x64 | `npm run build:windows` | 生成内嵌网页和运行资源的 EXE |

运行 `node scripts/release/serve.mjs` 可从 [127.0.0.1:1423](http://127.0.0.1:1423) 检查本地生产构建。制作离线网页 ZIP 时把 `dist/` 的内容和 `scripts/release/serve.mjs` 放到同一目录，并附上 `PLAY.txt`、`LICENSE`、`CONTENT.md` 和 `THIRD-PARTY-NOTICES.txt`。开发、离线和线上地址的浏览器进度相互独立。

## 从哪里读代码

| 想了解 | 推荐入口 | 如何验证 |
| --- | --- | --- |
| 定步长战斗 | [战役](../src/core/dungeonRun.ts)、[修炼场](../src/core/simulation.ts)、[时序](../src/core/combatTiming.ts) | [跨刷新率确定性](../tests/determinism.test.ts) |
| 职业与技能 | [技能目录](../src/core/skillRoster.ts)、[远航](../src/core/voyages.ts)、[练习路线](../src/core/professions.ts) | 在选人页按招式和武器检索，再到修炼场验证 |
| 掉落与装备 | [装备来源](../src/core/gearSources.ts)、[升阶](../src/core/epicUpgrade.ts)、[物品身份](../src/core/weaponIdentity.ts) | [装备覆盖](../tests/equipment-coverage.test.ts)、[升阶路线](../tests/epic-upgrade-paths.test.ts) |
| 同屏对战 | [对战引擎](../src/core/localDuel.ts)、[选座](../src/ui/LocalDuelLobby.tsx) | [本机双人录像](../tests/local-duel-replay.test.ts) |
| 画面与音频 | [PixiJS 渲染](../src/render/)、[React 界面](../src/ui/)、[音轨清单](../data/audio/bgm.json) | [音频清单测试](../tests/bgm-manifest-1b.test.ts) |
| 存档与窗口 | [持久化](../src/core/persistence.ts)、[存储适配器](../src/platform/storageAdapters.ts)、[Rust 宿主](../src-tauri/src/lib.rs) | [旧档与角色名](../tests/roster-recovery.test.ts)、[窗口恢复](../tests/window-restore.test.ts) |

修改技能时序后，可以先运行三个与确定性和回放有关的测试文件。

```sh
npm test -- tests/determinism.test.ts tests/arena-replay-1a.test.ts tests/local-duel-replay.test.ts
```

显示名由[名称查询](../src/core/displayNames.ts)按照稳定 ID 和字段查找。调整名称时同步更新数据定义、`data/name-defaults.json`、`data/name-phrases.json`、检索和显示断言。保留模板 ID、心愿位置顺序、旧规则分支及 `data/name-replay-words.json` 的兼容值。生产构建要求 `data/name-overrides.json` 是空对象。

## 展示页

[页面源码](../site/)只依赖项目本身的资源。构建脚本先生成生产版游戏，再从实际职业包生成图鉴。检查 [站点构建](../scripts/release/build-site.mjs) 与 [职业读取](../scripts/release/site-roster.mjs) 可以看到子路径处理、资源校验和职业目录约束。页面不使用第三方统计脚本。

用 `npm run build:site` 构建后，运行 `node scripts/release/preview-site.mjs`，访问 [本机项目页](http://127.0.0.1:1424/tidemark-expedition/)。按 Ctrl+C 停止。请使用完整项目路径预览，确保地图、角色图集和音频能从 `/tidemark-expedition/play/` 读取。部署内容仅为 `site-dist/` 中的文件，包含 `.nojekyll`。生产站由独立的 `gh-pages` 分支提供，`main` 不存放编译好的网页副本。

## Windows x64

需要 x64 Windows、Rust 的 MSVC 工具链、Visual Studio C++ 生成工具、Windows SDK 和 WebView2。安装前端依赖后运行下方命令。

```powershell
npm run build:windows
```

程序位于 `src-tauri/target/release/tidemark-expedition.exe`，内嵌本次构建的网页和运行资源。Windows 发布版也可在独立的 cargo-xwin 工具链中以 `--target x86_64-pc-windows-msvc` 交叉编译。使用仓库锁文件和 `tauri/custom-protocol`，不要混入测试写入中断功能。

打包离线安装器可使用 NSIS 3。在单独的构建目录放入以下文件，先核对离线运行时的微软签名，再从该目录编译。离线安装程序文件从 [Microsoft WebView2 页面](https://developer.microsoft.com/microsoft-edge/webview2/) 获取。

- `windows.nsi`，来自 `scripts/release/`
- `tidemark-expedition.exe`、`LICENSE`、`CONTENT.md`、`THIRD-PARTY-NOTICES.txt`、`PLAY.txt`
- `MicrosoftEdgeWebView2RuntimeInstaller.exe`，使用 x64 版本

```powershell
makensis.exe "/DVERSION=1.0.28" /INPUTCHARSET UTF8 windows.nsi
```

默认目录为 `%LOCALAPPDATA%\Games\TidemarkExpedition`。卸载时退出游戏，运行安装目录下的 `Uninstall.exe`。浏览器、安装目录与用户数据目录各自独立。

## English build notes

Use Node.js 22. Run `npm ci` once, then `npm run dev` for the development server on port 1422. For an offline browser build, run `npm run build` and `node scripts/release/serve.mjs`. For the project site, run `npm run build:site` and `node scripts/release/preview-site.mjs`. The latter mounts the complete client under the same subpath used by GitHub Pages.

Run `npm test` for the full suite. On Windows x64, install the Rust MSVC toolchain, the Visual Studio C++ build tools, Windows SDK and WebView2 before running `npm run build:windows`. The game executable is written to `src-tauri/target/release/tidemark-expedition.exe`.
