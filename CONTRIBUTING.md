# 参与《潮痕远征》 · Contributing

[先玩一局](https://superdeman.github.io/tidemark-expedition/play/) · [构建与代码地图](docs/BUILD.md) · [English guide](docs/EN.md)

## 从一次实际体验开始

| 我想做的事 | 最有用的信息 |
| --- | --- |
| [报告故障](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=bug-report.md) | 版本号、运行方式、角色等级、武器、地图、按键顺序，以及期望和实际看到的结果。 |
| [分享配装或连段](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=build-showcase.md) | 在[图鉴](https://superdeman.github.io/tidemark-expedition/#classes)点「复制职业链接」，附上技能页、装备、蓄力时机。比较伤害请写明靶子和测试时长。 |
| [提出体验建议](https://github.com/SuperdeMan/tidemark-expedition/issues/new?template=feature-request.md) | 描述你在哪一步卡住，怎样改可以更快完成任务。 |
| [修正文档或翻译](https://github.com/SuperdeMan/tidemark-expedition/pulls) | 对照最新版本的界面文案，保留用于搜索的中文角色和菜单名称。 |

截图请隐去私人信息。不要在公开工单中粘贴完整存档、本机绝对路径或凭证。涉及敏感问题时，先只说明受影响的组件及版本。

## 修改代码

1. 从 `main` 创建分支。第一次运行用 `npm ci` 和 `npm run dev`。若只改展示站，可直接构建 `npm run build:site`。
2. 先确认改动属于战斗逻辑、显示还是存档。调整名称时保留模板 ID，改动伤害、时刻或输入窗口时比较同种子回放。不要把角色自取名用于系统文本替换。
3. 运行与改动对应的检查。修改战斗或持久化时，附上最小复现和针对性回归。修改说明时，核对链接、图片和命令。
4. 在拉取请求中写明玩家看到的变化、测试结果和已知限制。视图改动可附截图，写明分辨率和输入设备。

```sh
npm run check:public
npm run typecheck
npm run typecheck:core
npm test
npm run build
```

本地构建产物、临时录像、个人覆盖表、外部资料库和存档不随代码提交。贡献代码前请阅读 [MIT 许可](LICENSE)。美术、声音和其他内容的使用范围见 [CONTENT.md](CONTENT.md)，提交新的素材时请说明来源和可用范围。

## English

Use the [issue chooser](https://github.com/SuperdeMan/tidemark-expedition/issues/new/choose) for reproducible bugs, suggestions and character builds. English reports are welcome. Include your build, input device, class, stage and the shortest sequence of steps that shows the problem. Keep saves, credentials and personal information out of public posts.

For pull requests, branch from `main`, describe the player-visible change and list the checks you actually ran. Keep template IDs stable when editing labels. For combat changes, compare fixed-seed results and explain any intentional differences. The [build guide](docs/BUILD.md) lists focused checks. See [content and credits](CONTENT.md) before contributing assets.
