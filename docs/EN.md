<div align="center">

<a href="https://superdeman.github.io/tidemark-expedition/?lang=en"><img src="images/cover.jpg" alt="Tidemark Expedition · 潮痕远征" width="100%"></a>

**A side-scrolling action RPG with 71 classes, a solo campaign and local versus play**

<a href="https://superdeman.github.io/tidemark-expedition/play/"><img src="images/play-en.svg" alt="Play in browser" height="44"></a>&nbsp; <a href="https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-windows-x64.zip"><img src="images/windows-en.svg" alt="Download the Windows ZIP" height="44"></a>

[Classes](https://superdeman.github.io/tidemark-expedition/?lang=en#classes) · [Downloads](https://github.com/SuperdeMan/tidemark-expedition/releases/tag/v1.0.28) · [Source](https://github.com/SuperdeMan/tidemark-expedition) · [简体中文](../README.md)

</div>

**The game interface is in Simplified Chinese.** This guide pairs menu labels with their English meanings. Use a desktop keyboard or gamepad. The game requires no account or game server.

<a href="https://superdeman.github.io/tidemark-expedition/?lang=en#footage"><picture><source media="(prefers-reduced-motion: reduce)" srcset="images/harbor.jpg"><img src="images/battle.webp" alt="Five gameplay clips showing a hand cannon, close-range combos, spells, a halberd and a sword fight with an ice dragon" width="100%"></picture></a>

## Start a run

1. In the [class explorer](https://superdeman.github.io/tidemark-expedition/?lang=en#classes), search for a class or weapon in English. Copy its Chinese name, then paste it into the search box on the selection screen. Try [百兵剑士 · Weapon Master](https://superdeman.github.io/tidemark-expedition/?lang=en#class-weapon_master) for close combat, [重炮手 · Gunner](https://superdeman.github.io/tidemark-expedition/?lang=en#class-launcher) for ranged attacks, or [镇港 · Harbor Warden](https://superdeman.github.io/tidemark-expedition/?lang=en#class-coral_anchor) for an anchor.
2. Enter a name or leave the name field blank. Choose **创建角色并出发** to enter town.
3. Open **出征地图** (map), choose **松灯林** on **普通** (normal) and click **出征**. Move up or down until your shadow lines up with the target. Press Z to launch an enemy and hold X to follow up. Step out of red attack zones before striking back.
4. Follow the gold route after clearing a room. Flip a reward card after the boss fight and choose **领取奖励并返回城镇** to collect it and return to town.

[![Class search and weapon preview](images/selection.jpg)](https://superdeman.github.io/tidemark-expedition/?lang=en#classes)

| Action | Keyboard | Xbox layout |
| --- | --- | --- |
| Move or dash | Arrow keys, double-tap to dash | Left stick or D-pad |
| Attack / opener / jump | X / Z / C | X / Y / A |
| Interact | Space | B |
| Skill rows | A S D F G H and Q W E R T Y | Hold RB or LT and use face buttons or D-pad |
| Switch hotbar | Backtick | LB |
| Pause | Esc | Start |

In town, use **岑岳修炼场 → 觉醒试演** to preview awakening moves without levelling up first. Press **I** for inventory, **K** for skills and **P** for character stats.

## Play on one computer

Press `/` in town and search for **双人**. Two players can share a keyboard, use two controllers or mix them. The campaign is single-player. Local duels use equalized stats and last up to 90 seconds.

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Claim a side, then confirm | F twice | J twice |
| Movement | W A S D | Arrows |
| Attack / opener | F / G | J / K |
| Jump / grab | Space / H | Numpad 0 / L |
| Four skills | Q E R T | U I O P |

No numpad? Check **无小键盘** to bind the second player's jump to **N**. Choose **开始本地双人对战** once both players are ready.

![A same-screen duel between two classes](images/duel.jpg)

## Download and keep your progress

| Build | How to play |
| --- | --- |
| [Windows x64 ZIP](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-windows-x64.zip) · 270 MiB | Extract the entire archive and run `tidemark-expedition.exe`. Requires WebView2. |
| [Windows x64 installer](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-x64-setup.exe) · 552 MiB | Includes the offline WebView2 installer. Run `Uninstall.exe` in the installation folder to remove the game. |
| [Offline browser ZIP](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/tidemark-expedition-1.0.28-web.zip) · 270 MiB | Extract, run `node serve.mjs` with Node.js 22, then open [127.0.0.1:1423](http://127.0.0.1:1423). |

The Windows builds are unsigned. Compare your download against [SHA256SUMS.txt](https://github.com/SuperdeMan/tidemark-expedition/releases/download/v1.0.28/SHA256SUMS.txt).

**Windows saves.** Both builds share the same progress. Close the game, open `%APPDATA%` in File Explorer and find the folder ending in `tidemarkexpedition`. Copy its entire `saves` folder to back it up.

**Browser saves.** Use the same browser profile and address each time you play. Clearing site data removes that save. Browser and Windows saves are separate.

## Build and contribute

```sh
git clone --depth 1 https://github.com/SuperdeMan/tidemark-expedition.git
cd tidemark-expedition
npm ci
npm run dev
```

Open [127.0.0.1:1422](http://127.0.0.1:1422). Use `npm test` for the suite, `npm run build` for a local web build and `npm run build:site` for the project site and hosted client.

- [TypeScript combat](../src/core/) · [PixiJS rendering](../src/render/) · [React UI](../src/ui/) · [Tauri desktop host](../src-tauri/)
- [Report a bug or share a build](https://github.com/SuperdeMan/tidemark-expedition/issues/new/choose) · [Contributing](../CONTRIBUTING.md)

The [MIT license](../LICENSE) covers original program code that the contributors can license. Artwork, music and game content are outside that grant. See [content and credits](../CONTENT.md) and [third-party notices](../THIRD-PARTY-NOTICES.txt).
