import { describe, expect, it } from "vitest";
import type { Sprite, Texture } from "pixi.js";
import type { EnemyImpact } from "../src/core/enemyFeedback";
import {
  HITSTOP_TREMBLE_PX,
  computeHitFeedback,
  paintEnemyPose,
} from "../src/render/enemyMotion";
import { resolveFloatingNumberPresentation } from "../src/render/dungeonViewport";
import {
  breakInAir,
  campaignDefeat,
  campaignTell,
  dojoTrial,
} from "../scripts/qa/enemy-probes";

describe("enemy motion follows resolved combat", () => {
  it("shows light and heavy reactions only on landed hits", () => {
    const light = dojoTrial("light"),
      heavy = dojoTrial("heavy");
    expect(light.hits.map((h) => h.weight)).toEqual(["light", "light"]);
    expect(heavy.hits.map((h) => h.weight)).toEqual(["heavy"]);
    expect(heavy.hits[0].uid).toBe(0);
    expect(light.transitions.some((t) => t.pose === "flinch")).toBe(true);
    expect(heavy.transitions.some((t) => t.pose === "stagger")).toBe(true);
    for (const trial of ["miss", "immune"] as const) {
      const result = dojoTrial(trial);
      expect(result.hits).toEqual([]);
      expect(result.landings).toEqual([]);
      expect(result.transitions.every((t) => t.pose === "ready")).toBe(true);
    }
  });
  it("follows the full uppercut arc and ground recovery on a light target", () => {
    const t = dojoTrial("uppercut");
    expect(t.hits.length).toBe(1);
    expect(t.landings.length).toBe(1);
    expect(t.transitions.map((p) => p.pose)).toEqual([
      "ready",
      "lift",
      "fall",
      "down",
      "rise",
      "ready",
    ]);
    expect(t.transitions.find((p) => p.pose === "down")?.tick).toBe(
      t.landings[0],
    );
  });
  it("keeps an anchored opponent planted under the same uppercut", () => {
    const t = dojoTrial("anchor");
    expect(t.hits.length).toBe(1);
    expect(t.landings).toEqual([]);
    expect(
      t.transitions.some((p) =>
        ["lift", "fall", "down", "stagger"].includes(p.pose),
      ),
    ).toBe(false);
  });
  for (const mode of ["dojo", "campaign"] as const)
    it(mode + " falls while broken, preserving the v4 replay path", () => {
      const now = breakInAir(mode, 5),
        then = breakInAir(mode, 4);
      expect(now.map((x) => x.event)).toEqual([
        "groggy_break",
        "enemy_landed",
        "refilled",
      ]);
      expect(now[1].remaining).toBeGreaterThan(0);
      expect(now[1].phase).toBe("groggy");
      expect(then.map((x) => x.event)).toEqual([
        "groggy_break",
        "refilled",
        "enemy_landed",
      ]);
      expect(now[2].tick).toBe(then[1].tick);
    });
  it("keeps an armored boss tell aligned with its eventual damage bounds", () => {
    const t = campaignTell(true),
      w = t.lastTell!;
    expect(t.events.find((e) => e.event === "counter")).toMatchObject({
      warn: true,
      pose: "windup",
    });
    expect(w.progress).toBe(1);
    expect(w.facing).toBe(-1);
    expect(t.firstBox).toEqual({
      xMin: w.x - w.halfW,
      xMax: w.x + w.halfW,
      yMin: w.y - w.halfY,
      yMax: w.y + w.halfY,
      zMin: 0,
      zMax: w.zMax,
    });
  });
  it("removes the tell on actual interruption or toughness break", () => {
    const regular = campaignTell(false),
      boss = campaignTell(true, true);
    expect(regular.events.find((e) => e.event === "counter")).toMatchObject({
      warn: false,
    });
    expect(boss.events.find((e) => e.event === "groggy_break")).toMatchObject({
      warn: false,
      pose: "broken",
    });
    expect(regular.firstBox).toBeUndefined();
    expect(boss.firstBox).toBeUndefined();
  });
  it("emits exactly one non-targetable corpse from an actual kill", () => {
    const d = campaignDefeat();
    expect(d.deaths.length).toBe(1);
    expect(d.deaths[0]).toMatchObject({
      species: "mob_goblin_thrower",
      room: "0_0",
    });
    expect(d.alive).toBe(false);
    expect(d.hitsAfter).toEqual([]);
    expect(d.end?.done).toBe(true);
  });

  it("applies deterministic ±3px hitstop tremble and bright flash overlay, honoring reduceShake and pool reset", () => {
    const light: EnemyImpact = { tick: 100, direction: 1, weight: "light", stop: 3 };
    const heavy: EnemyImpact = { tick: 200, direction: -1, weight: "heavy", stop: 6, accent: "counter" };
    const zeroStop: EnemyImpact = { tick: 300, direction: 1, weight: "light", stop: 0 };

    // Light hitstop: age 0..2 alternates +3, -3, +3; age 3 (post-stop) immediately returns 0
    expect(computeHitFeedback(100, light, false).trembleDx).toBe(HITSTOP_TREMBLE_PX);
    expect(computeHitFeedback(101, light, false).trembleDx).toBe(-HITSTOP_TREMBLE_PX);
    expect(computeHitFeedback(102, light, false).trembleDx).toBe(HITSTOP_TREMBLE_PX);
    expect(computeHitFeedback(103, light, false).trembleDx).toBe(0);

    // Bright additive flash active for age 0..2 and off at age 3
    expect(computeHitFeedback(100, light, false).flashAlpha).toBeGreaterThan(0.5);
    expect(computeHitFeedback(102, light, false).flashAlpha).toBeGreaterThan(0);
    expect(computeHitFeedback(103, light, false).flashAlpha).toBe(0);

    // Heavy hitstop with negative direction & counter accent: last tick (age 5) still trembles, age 6 is 0
    expect(computeHitFeedback(200, heavy, false)).toMatchObject({
      trembleDx: -HITSTOP_TREMBLE_PX,
      flashTint: 0xfff3a0,
    });
    expect(computeHitFeedback(205, heavy, false).trembleDx).toBe(HITSTOP_TREMBLE_PX);
    expect(computeHitFeedback(206, heavy, false).trembleDx).toBe(0);

    // Zero hitstop never trembles even on tick 0, while flash still registers
    expect(computeHitFeedback(300, zeroStop, false).trembleDx).toBe(0);
    expect(computeHitFeedback(300, zeroStop, false).flashAlpha).toBeGreaterThan(0);

    // reduceShake disables tremble but keeps non-displacement bright flash cue
    expect(computeHitFeedback(100, light, true).trembleDx).toBe(0);
    expect(computeHitFeedback(100, light, true).flashAlpha).toBeGreaterThan(0.5);

    // Deterministic redraw at same tick produces identical sprite & flash overlay transforms
    const makeStubSprite = () => ({
      texture: null as unknown as Texture,
      anchor: { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } },
      position: { x: 0, y: 0, set(x: number, y: number) { this.x = x; this.y = y; } },
      scale: { x: 1, y: 1, set(x: number, y: number) { this.x = x; this.y = y; } },
      rotation: 0,
      tint: 0xffffff,
      alpha: 1,
      blendMode: "normal",
      visible: false,
    });
    const frames = Array.from({ length: 16 }, (_, i) => ({ id: i }) as unknown as Texture);
    const pixelA = makeStubSprite();
    const flashA = makeStubSprite();
    const pixelB = makeStubSprite();
    const flashB = makeStubSprite();

    paintEnemyPose(pixelA as unknown as Sprite, frames, "stagger", 112, 1, 201, heavy, false, false, flashA as unknown as Sprite);
    paintEnemyPose(pixelB as unknown as Sprite, frames, "stagger", 112, 1, 201, heavy, false, false, flashB as unknown as Sprite);
    expect(pixelA.position.x).toBe(pixelB.position.x);
    expect(flashA.position.x).toBe(pixelA.position.x);
    expect(flashA.visible).toBe(true);
    expect(flashA.blendMode).toBe("add");
    expect(flashA.alpha).toBe(flashB.alpha);

    // Repeated hit resets age and refreshes flash; clearing impact hides flash overlay cleanly
    const secondHit: EnemyImpact = { tick: 210, direction: 1, weight: "heavy", stop: 5, accent: "break" };
    paintEnemyPose(pixelA as unknown as Sprite, frames, "stagger", 112, 1, 210, secondHit, false, false, flashA as unknown as Sprite);
    expect(flashA.visible).toBe(true);
    expect(flashA.tint).toBe(0xe9ccff);

    paintEnemyPose(pixelA as unknown as Sprite, frames, "ready", 112, 1, 220, undefined, false, false, flashA as unknown as Sprite);
    expect(flashA.visible).toBe(false);
    expect(flashA.alpha).toBe(0);
    expect(pixelA.position.x).toBe(0);
  });

  it("differentiates pooled dungeon floating damage number tiers cleanly", () => {
    const normal = resolveFloatingNumberPresentation({ kind: "yellow", value: 1200 });
    const white = resolveFloatingNumberPresentation({ kind: "white", value: 300 });
    const back = resolveFloatingNumberPresentation({ kind: "yellow", value: 1500, isBack: true });
    const counter = resolveFloatingNumberPresentation({ kind: "yellow", value: 1800, isCounter: true });
    const crit = resolveFloatingNumberPresentation({ kind: "crit", value: 2400 });
    const critCounter = resolveFloatingNumberPresentation({ kind: "crit", value: 3200, isCounter: true });
    const poise = resolveFloatingNumberPresentation({ kind: "poise_break", value: 0, label: "破韧!" });

    expect(white.tier).toBe("white");
    expect(normal.tier).toBe("yellow");
    expect(back.tier).toBe("back");
    expect(back.text).toContain("背击");
    expect(counter.tier).toBe("counter");
    expect(counter.text).toContain("破招");
    expect(crit.tier).toBe("crit");
    expect(critCounter.tier).toBe("crit_counter");
    expect(critCounter.text).toContain("破招");
    expect(poise.tier).toBe("poise_break");

    // Visual scale hierarchy: white < normal < crit < crit_counter
    expect(white.baseScale).toBeLessThan(normal.baseScale);
    expect(normal.baseScale).toBeLessThan(crit.baseScale);
    expect(crit.baseScale).toBeLessThan(critCounter.baseScale);
    expect(poise.baseScale).toBeGreaterThan(normal.baseScale);
  });
});
