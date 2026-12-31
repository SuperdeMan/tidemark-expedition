import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '@core/physics';

/**
 * Atmospheric Pungjin Martial Dojo (风振武道修炼场) 2.5D Background Stage.
 * Renders warm cedar-and-iron Hendon Myre architectural backdrop + crisp Y-depth
 * wooden floorboards so players read horizontal alignment naturally without debug boxes.
 */
export function buildDojoStage(): Container {
  const stage = new Container();

  // 1. Back Wall (Upper Dusk Timber & Stone Hall, Y: 0..WALKABLE_Y_MIN)
  const wall = new Graphics();
  wall.rect(0, 0, WORLD_WIDTH, WALKABLE_Y_MIN).fill(0x161219);
  // Subtle warm horizontal wood paneling bands
  wall.rect(0, 148, WORLD_WIDTH, WALKABLE_Y_MIN - 148).fill(0x21191d);
  wall.rect(0, 145, WORLD_WIDTH, 4).fill(0x4c3728);
  wall.rect(0, WALKABLE_Y_MIN - 6, WORLD_WIDTH, 6).fill(0x5c422c);

  // Shoji / Tidemark arched dusk windows
  const windowXs = [190, 480, 800, 1090];
  for (const wx of windowXs) {
    wall.roundRect(wx - 68, 28, 136, 108, 6).fill(0x1b2438).stroke({ color: 0x5c432d, width: 4 });
    // Mullion lattice
    for (let gx = wx - 34; gx <= wx + 34; gx += 34) {
      wall.moveTo(gx, 30).lineTo(gx, 134).stroke({ color: 0x3b2c22, width: 2 });
    }
    wall.moveTo(wx - 66, 82).lineTo(wx + 66, 82).stroke({ color: 0x3b2c22, width: 2 });
  }

  // Timber pillars
  const pillarXs = [60, 335, 640, 945, 1220];
  for (const px of pillarXs) {
    wall.rect(px - 18, 0, 36, WALKABLE_Y_MIN).fill(0x2b1e1b).stroke({ color: 0x120c0b, width: 2 });
    wall.rect(px - 10, 0, 5, WALKABLE_Y_MIN).fill({ color: 0x453129, alpha: 0.45 });
    // Brass corner band
    wall.rect(px - 20, WALKABLE_Y_MIN - 24, 40, 8).fill(0x9a7538);
  }

  // Center Dojo Plaque (风振武道修炼场)
  wall
    .roundRect(WORLD_WIDTH / 2 - 145, 22, 290, 56, 4)
    .fill(0x1f1414)
    .stroke({ color: 0xc99c4a, width: 3 });
  wall
    .roundRect(WORLD_WIDTH / 2 - 138, 28, 276, 44, 2)
    .stroke({ color: 0x6b4e24, width: 1 });

  // Hanging crimson martial banners
  for (const bx of [335, 945]) {
    wall.poly([bx - 22, 54, bx + 22, 54, bx + 22, 165, bx, 186, bx - 22, 165]).fill(0x6e1a22).stroke({
      color: 0xc99c4a,
      width: 2,
    });
  }

  // Warm paper lanterns emitting radial amber halo
  for (const lx of [190, 640, 1090]) {
    wall.circle(lx, 118, 52).fill({ color: 0xff9f38, alpha: 0.08 });
    wall.roundRect(lx - 10, 102, 20, 28, 8).fill(0xffb84d).stroke({ color: 0x5c3014, width: 2 });
  }
  stage.addChild(wall);

  const plaqueTitle = new Text({
    text: '风 振 武 道 修 炼 场',
    style: new TextStyle({
      fontFamily: '"Noto Serif SC", "Songti SC", Georgia, serif',
      fontSize: 22,
      fontWeight: 'bold',
      fill: '#F3D287',
      letterSpacing: 4,
      dropShadow: { color: '#000000', blur: 4, distance: 2, alpha: 0.9 },
    }),
  });
  plaqueTitle.anchor.set(0.5);
  plaqueTitle.position.set(WORLD_WIDTH / 2, 50);
  stage.addChild(plaqueTitle);

  for (const [bx, char] of [
    [335, '武'],
    [945, '极'],
  ] as const) {
    const t = new Text({
      text: char,
      style: new TextStyle({
        fontFamily: '"Noto Serif SC", Georgia, serif',
        fontSize: 24,
        fontWeight: 'bold',
        fill: '#F5D692',
      }),
    });
    t.anchor.set(0.5);
    t.position.set(bx, 112);
    stage.addChild(t);
  }

  // 2. Walkable 2.5D Wooden Arena Floor (Y: WALKABLE_Y_MIN..WALKABLE_Y_MAX)
  const floor = new Graphics();
  floor
    .rect(0, WALKABLE_Y_MIN, WORLD_WIDTH, WALKABLE_Y_MAX - WALKABLE_Y_MIN)
    .fill(0x2a201b);

  // Horizontal Y-depth alignment wood planks (every 34px = natural Y-lane visual ruler!)
  const laneStep = 34;
  for (let y = WALKABLE_Y_MIN; y <= WALKABLE_Y_MAX; y += laneStep) {
    const shade = ((y - WALKABLE_Y_MIN) / laneStep) % 2 === 0 ? 0x31251f : 0x291f1a;
    floor.rect(0, y, WORLD_WIDTH, Math.min(laneStep, WALKABLE_Y_MAX - y)).fill(shade);
    floor.moveTo(0, y).lineTo(WORLD_WIDTH, y).stroke({ color: 0x1a1310, width: 1.5, alpha: 0.75 });
  }

  // Perspective radial plank seams converging softly toward top center
  const vanishX = WORLD_WIDTH / 2;
  for (let x = -200; x <= WORLD_WIDTH + 200; x += 140) {
    const topX = vanishX + (x - vanishX) * 0.78;
    floor
      .moveTo(topX, WALKABLE_Y_MIN)
      .lineTo(x, WALKABLE_Y_MAX)
      .stroke({ color: 0x1c1411, width: 1.2, alpha: 0.45 });
  }

  // Center Dojo Arena Medallion (elliptical perspective ring)
  const centerY = (WALKABLE_Y_MIN + WALKABLE_Y_MAX) / 2;
  floor
    .ellipse(WORLD_WIDTH / 2, centerY, 220, 74)
    .stroke({ color: 0x8f6b36, width: 3, alpha: 0.55 });
  floor
    .ellipse(WORLD_WIDTH / 2, centerY, 175, 58)
    .stroke({ color: 0x5c4223, width: 1.5, alpha: 0.55 });
  // Center crosshairs for quick range gauging
  floor
    .moveTo(WALKABLE_X_MIN, centerY)
    .lineTo(WALKABLE_X_MAX, centerY)
    .stroke({ color: 0x9b7941, width: 1, alpha: 0.22 });

  // Boundary wood curbs
  floor
    .rect(WALKABLE_X_MIN - 6, WALKABLE_Y_MIN, 6, WALKABLE_Y_MAX - WALKABLE_Y_MIN)
    .fill(0x4b3525);
  floor
    .rect(WALKABLE_X_MAX, WALKABLE_Y_MIN, 6, WALKABLE_Y_MAX - WALKABLE_Y_MIN)
    .fill(0x4b3525);

  // Foreground dark apron below WALKABLE_Y_MAX (reserved for HUD bar)
  floor
    .rect(0, WALKABLE_Y_MAX, WORLD_WIDTH, WORLD_HEIGHT - WALKABLE_Y_MAX)
    .fill(0x110e12);
  floor.rect(0, WALKABLE_Y_MAX, WORLD_WIDTH, 4).fill(0x6d5030);

  stage.addChild(floor);
  return stage;
}
