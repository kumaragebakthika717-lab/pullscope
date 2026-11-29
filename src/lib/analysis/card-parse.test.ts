import { describe, expect, it } from "vitest";
import fixture from "./card-ocr-fixture.json";
import { BADGE_RATING, badgeColorFromRgb, buildCardExtraction, detectCardBadges, matchCardLabel, resolvePullerName, type CardOcrInput } from "./card-parse";

describe("card parser on a real OCR capture", () => {
  const result = buildCardExtraction(fixture as CardOcrInput);

  it("reads the match header", () => {
    expect(result.event).toBe("EVW10");
    expect(result.title).toContain("Todd Hutchings vs Kydyrgali Ongarbaev");
    expect(result.left.name).toBe("Kydyrgali Ongarbaev");
    expect(result.right.name).toBe("Todd Hutchings");
  });

  it("rebuilds every verdict from badge colours", () => {
    expect(result.left.ratings).toEqual({
      fingers: -1,
      wrist: -1,
      riser: 1,
      "strategic-fouling": 1,
      "optimal-vector": -1,
      "shoulder-line": -1,
      "refs-grip": 1,
      clamping: -1,
      center: -1,
    });
    expect(result.right.ratings).toEqual({
      fingers: 1,
      depth: 1,
      "strategic-fouling": 1,
      versatility: -1,
      "optimal-vector": 1,
      "shoulder-line": 1,
      center: 1,
    });
    expect(result.left.matchedLabels).toBe(19);
    expect(result.right.matchedLabels).toBe(19);
    expect(result.left.unresolvedBadges).toBe(0);
    expect(result.right.unresolvedBadges).toBe(0);
  });

  it("flags the strap row without failing the import", () => {
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/strap/i);
  });
});

describe("badge colour classification", () => {
  it("recognises the card's green, red and neutral chips", () => {
    expect(badgeColorFromRgb(0x22, 0xc5, 0x5e)).toBe("green");
    expect(badgeColorFromRgb(0xef, 0x44, 0x44)).toBe("red");
    expect(badgeColorFromRgb(0x40, 0x40, 0x40)).toBe("gray");
  });

  it("ignores panel background and text", () => {
    expect(badgeColorFromRgb(0x0a, 0x0a, 0x0b)).toBeNull();
    expect(badgeColorFromRgb(0xf4, 0xf4, 0xf5)).toBeNull();
  });

  it("maps colours to the engine's green/black/red ratings", () => {
    expect(BADGE_RATING).toEqual({ green: 1, red: -1, gray: 0 });
  });
});

describe("badge detection", () => {
  it("finds chip-sized filled rectangles and ignores text-sized blobs", () => {
    const width = 1200;
    const height = 200;
    const data = new Uint8ClampedArray(width * height * 4);
    const paint = (x0: number, y0: number, w: number, h: number, [r, g, b]: number[]) => {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = (y * width + x) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
          data[i + 3] = 255;
        }
      }
    };
    paint(100, 60, 96, 29, [0x22, 0xc5, 0x5e]);
    paint(600, 60, 96, 29, [0xef, 0x44, 0x44]);
    paint(900, 60, 10, 10, [0x40, 0x40, 0x40]);

    const badges = detectCardBadges(data, width, height);
    expect(badges).toHaveLength(2);
    expect(badges.map((badge) => badge.color)).toEqual(["green", "red"]);
    expect(badges[0]).toMatchObject({ x0: 100, y0: 60, x1: 195, y1: 88 });
  });
});

describe("attribute label matching", () => {
  it("resolves exact labels and aliases", () => {
    expect(matchCardLabel("Fingers")).toEqual({ id: "fingers" });
    expect(matchCardLabel("Depth (pronator)")).toEqual({ id: "depth" });
    expect(matchCardLabel("Optimal vector application")).toEqual({ id: "optimal-vector" });
    expect(matchCardLabel("Ref's grip")).toEqual({ id: "refs-grip" });
    expect(matchCardLabel("The turn")).toEqual({ id: "turn" });
  });

  it("tolerates small OCR errors", () => {
    expect(matchCardLabel("Flngers")).toEqual({ id: "fingers" });
    expect(matchCardLabel("Shouider line")).toEqual({ id: "shoulder-line" });
  });

  it("separates the strap row from model attributes", () => {
    expect(matchCardLabel("Strap")).toEqual({ id: "strap" });
    expect(matchCardLabel("eventhough it might not matter")).toBeNull();
  });
});

describe("pull-name reconciliation", () => {
  it("merges transliteration variants into the dataset spelling", () => {
    expect(resolvePullerName("Kydyrgali Ongarbaev", ["Kydyrgali Ongarbayev", "Oleg"])).toBe("Kydyrgali Ongarbayev");
    expect(resolvePullerName("Todd Hutchings", ["Todd Hutchings"])).toBe("Todd Hutchings");
  });

  it("does not merge different people", () => {
    expect(resolvePullerName("Todd Hutchings", ["Kydyrgali Ongarbayev", "Oleg"])).toBeNull();
    expect(resolvePullerName("Irakli Zirakashvili", ["Kydyrgali Ongarbayev"])).toBeNull();
  });
});