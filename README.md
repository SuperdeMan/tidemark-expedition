<div align="center">

<a href="https://superdeman.github.io/tidemark-expedition/"><img src="docs/images/cover.jpg" alt="潮痕远征 · Tidemark Expedition — 横版动作 RPG" width="100%"></a>

**71 个职业 · 单人战役 · 同屏双人对战 · 无需登录**

<a href="https://superdeman.github.io/tidemark-expedition/play/"><img src="docs/images/play.svg" alt="浏览器试玩" height="44"></a>&nbsp; <a href="https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-windows-x64.zip"><img src="docs/images/windows.svg" alt="下载 Windows x64 便携版" height="44"></a>

[职业图鉴](https://superdeman.github.io/tidemark-expedition/#classes) · [入门](docs/PLAY.md) · [下载](https://github.com/SuperdeMan/tidemark-expedition/releases/tag/v1.0.28) · [开发](docs/BUILD.md) · [English](docs/EN.md)

</div>

**《潮痕远征》是一款可以离线玩的横版动作 RPG。** 用光剑把敌人挑到半空，换成巨剑蓄力反击，或者干脆拿起船锚。你可以从松灯林一路打到赤核发电站，也可以进修炼场直接试觉醒，或和朋友共用一把键盘打一局。

<a href="https://superdeman.github.io/tidemark-expedition/#footage"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/images/harbor.jpg"><img src="docs/images/battle.webp" alt="五段实战，重炮手火焰喷射、破阵拳师连击、四象术师聚怪、陷阵戟士横扫、百兵剑士迎战冰龙" width="100%"></picture></a>

<sub>v1.0.28 实机录制，画面聚焦交战区域。可在[演示页](https://superdeman.github.io/tidemark-expedition/#footage)暂停或重播，也可以[查看完整战斗界面](docs/images/harbor.jpg)。</sub>

## 第一局怎么玩

| 想玩什么 | 直接试这一招 |
| --- | --- |
| 近战连段 | 在选人页搜 [百兵剑士](https://superdeman.github.io/tidemark-expedition/#class-weapon_master)。学会拔刀式后，用光剑或太刀再按一次追加回斩，换巨剑则可以蓄力。 |
| 远程压制 | 选 [重炮手](https://superdeman.github.io/tidemark-expedition/#class-launcher)。先站到和敌人同一条线上，再蓄力打出光束炮。 |
| 试试远航流派 | 选 [镇港](https://superdeman.github.io/tidemark-expedition/#class-coral_anchor)，用枪锚牵住敌人，再接坠星。也可以用武器或招式名[反查职业](https://superdeman.github.io/tidemark-expedition/#classes)。 |
| 朋友在旁边 | 城镇按 `/` 搜「双人」，按 `F`、`J` 认领键盘左右两区，再各自确认。每局最多 90 秒，战役装备不带入。[双人键位](docs/PLAY.md#同屏双人) |

第一次出征选普通难度的松灯林。用方向键对齐脚下的影子，按住 `X` 普攻，`Z` 起手，`C` 跳跃，`Esc` 暂停。想先看满级招式，进城后打开 **岑岳修炼场 → 觉醒试演**。

| 一把键盘，两人对战 | 同样的装备，先试再升 |
| :---: | :---: |
| [![百兵剑士与破阵拳师同屏对战](docs/images/duel.jpg)](docs/PLAY.md#同屏双人) | [![左轮枪升阶前后的属性与原件对照](docs/images/upgrade.jpg)](docs/PLAY.md#武器升阶) |
| 键盘左右区、手柄或混用都可以。 | 43 类武器，试算不扣材料。 |

## 选择版本

| 入口 | 适合谁 | 打开方式 |
| --- | --- | --- |
| [浏览器直接玩](https://superdeman.github.io/tidemark-expedition/play/) | 想马上试一局 | 使用电脑键盘或手柄。游戏界面为简体中文。 |
| [Windows x64 便携版](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-windows-x64.zip) · 270 MiB | 已有 WebView2 | 完整解压，运行 `tidemark-expedition.exe`。 |
| [Windows x64 离线安装包](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-x64-setup.exe) · 552 MiB | 希望一次安装好 | 附带 WebView2 安装程序，已有运行时会跳过。 |
| [本机网页版](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-web.zip) · 270 MiB | 想离线用浏览器玩 | 解压后用 Node.js 22 运行 `node serve.mjs`。 |

Windows 便携版和安装版共用本地存档。网页进度按浏览器和网址分别保存，不自动互通。[备份与常见问题](docs/PLAY.md#存档与排查) · [版本说明](https://github.com/SuperdeMan/tidemark-expedition/releases/tag/v1.0.28) · [SHA-256 校验值](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/SHA256SUMS.txt)

## 从源码运行

使用 Node.js 22 和 npm。游戏无需后端，首次安装依赖需要网络。

```sh
git clone --depth 1 https://github.com/SuperdeMan/tidemark-expedition.git
cd tidemark-expedition
npm ci
npm run dev
```

打开 [127.0.0.1:1422](http://127.0.0.1:1422)。`npm test` 运行回归，`npm run build` 生成网页。项目用 TypeScript 实现定步长战斗，PixiJS 绘制角色与场景，React 管理界面，Tauri 和 Rust 提供 Windows 宿主。

- [构建、测试与代码地图](docs/BUILD.md) · [参与贡献](CONTRIBUTING.md)
- [报告问题](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=bug-report.md) · [分享配装或玩法](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=build-showcase.md) · [提出建议](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=feature-request.md)

如果你愿意推荐这款游戏，可以把[试玩链接](https://superdeman.github.io/tidemark-expedition/play/)发给一起打过街机的朋友，或给仓库点个 **Star**。

[MIT 代码许可](LICENSE)适用于有权授权的原创程序代码。美术、音乐和游戏内容另见[内容与来源](CONTENT.md)及[第三方声明](THIRD-PARTY-NOTICES.txt)。
