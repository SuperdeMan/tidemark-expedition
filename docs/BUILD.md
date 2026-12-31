# 从源码构建

[项目首页](../README.md) · [玩家指南](PLAY.md) · [内容与来源](../CONTENT.md)

## 浏览器

建议使用 Node.js 22 和 npm。以下命令都从仓库根目录执行。

```sh
npm ci
npm run check:public
npm test
npm run build
node scripts/release/serve.mjs
```

打开 [127.0.0.1:1423](http://127.0.0.1:1423)。静态服务器只监听本机，按 Ctrl+C 停止。开发时可用 `npm run dev`，端口为 1422。浏览器按来源保存进度，端口不同会看到不同的角色列表。

构建会运行前端和逻辑核两套 TypeScript 检查，网页输出到 `dist/`。将该目录的内容与 `scripts/release/serve.mjs` 放在同一层就可以独立运行网页。依赖声明和许可文件请与成品一起保留。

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

## 数据与存档

- `src/core/` 包含定步长战斗、装备、关卡与存档逻辑。`src/render/` 和 `src/ui/` 负责渲染和界面。
- `data/` 保存职业、技能、装备、剧情、关卡及图集参数。名称按稳定 ID 和字段查找。新增内容时保留现有模板 ID、技能 ID、心愿槽位顺序和旧规则分支。
- `data/name-defaults.json` 与 `data/name-phrases.json` 保存当前显示文字。名称调整应同步修改数据定义、检索、提示和断言。`data/name-replay-words.json` 用于保持旧状态校验，不能根据显示字面重新计算战斗效果。
- 正式构建要求 `data/name-overrides.json` 是空对象。程序不从网络下载词表、存档或媒体。
- Windows 用户数据由 `io.github.superdeman.tidemarkexpedition` 隔离，浏览器使用 `tidemark_expedition_v1:` 前缀。其他应用的数据不会自动导入。
