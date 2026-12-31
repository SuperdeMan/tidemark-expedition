# 潮痕远征

**离线横版动作 RPG · Windows x64 / 浏览器 · v1.0.28**

从松灯林的渡口出发，穿过云阶之城，沿铁道抵达赤核发电站。你可以带百兵剑士贴身连斩，也可以让重炮手在敌人出招前轰开一条路。单人战役包含 66 段主线、18 张特殊地图和 71 个可选职业。修炼场可以试招，同一台电脑还能进行双人对战。

[下载 Windows 版与网页版](https://github.com/SuperdeMan/tidemark-expedition/releases/tag/v1.0.28) · [第一次出发](docs/PLAY.md) · [源码与构建](docs/BUILD.md) · [许可范围](CONTENT.md)

![失灯航道的首领战，角色与触手在同一条攻击线上](docs/images/harbor.jpg)

## 选一个版本

| 使用方式 | 下载或运行 |
| --- | --- |
| Windows 便携版 | 解压 `tidemark-expedition-1.0.28-windows-x64.zip`，运行 `tidemark-expedition.exe`。保留同目录的说明和许可文件。 |
| Windows 离线安装版 | 运行 `tidemark-expedition-1.0.28-x64-setup.exe`。安装器会检查 WebView2，缺失时可以使用内置安装程序。 |
| 本机网页版 | 解压 `tidemark-expedition-1.0.28-web.zip`。安装 Node.js 22 后，在解压目录运行 `node serve.mjs`，按终端提示打开本机地址。 |
| 从源码运行 | 安装 Node.js 22，在项目目录执行下方命令。 |

```sh
npm ci
npm run dev
```

浏览器打开 [127.0.0.1:1422](http://127.0.0.1:1422)。首次安装依赖需要网络。游戏资源随包分发，不需要游戏服务器或账号。Windows 和浏览器分别保存进度，备份方法见[玩家指南](docs/PLAY.md)。

## 第一次进城

在选人页搜索“拔刀式”，就能找到百兵剑士。创建角色后打开「出征地图」，进入普通难度的松灯林。先用上下键让脚下影子和敌人对齐，按住 `X` 普攻，用 `Z` 挑空，`C` 跳跃。清场后跟着金线前进。

| 选职业 | 看武器 |
| --- | --- |
| ![按招式搜索百兵剑士](docs/images/selection.jpg) | ![左轮武器的四条升阶路径与同类深渊对照](docs/images/upgrade.jpg) |
| 可以搜职业、流派、武器类型或招式。 | 43 种武器都有升阶路线。先用「同靶试算」看收益，再决定是否消耗材料。 |

回城后按 `/` 搜索功能或地图，`I` 查看行囊，`K` 查看技能，`P` 查看角色。战斗中按 `Esc` 可以暂停、查看按键和路线。

## 开发和反馈

- 运行 `npm test` 做回归，`npm run check:public` 核对发行输入，`npm run build` 生成网页。
- [构建说明](docs/BUILD.md)介绍默认名称、资源清单和 Windows 编译方式。
- [反馈问题](https://github.com/SuperdeMan/tidemark-expedition/issues)时请附版本号、职业、地图、触发步骤和预期结果。不要公开上传个人存档。

这是独立维护的非官方项目。有权授权的原创程序代码采用 [MIT](LICENSE)。游戏美术、音乐、世界观和内容数据另见[内容与来源说明](CONTENT.md)。随包依赖见[第三方声明](THIRD-PARTY-NOTICES.txt)。
