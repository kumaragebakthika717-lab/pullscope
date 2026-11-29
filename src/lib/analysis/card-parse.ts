import { ATTRIBUTES, findAttribute, type AttributeId } from "./technicality";

export type BadgeColor = "green" | "red" | "gray";

export type CardBadge = { color: BadgeColor; x0: number; x1: number; y0: number; y1: number };
export type CardLine = { text: string; x0: number; x1: number; y0: number; y1: number };
export type CardWord = CardLine;

export type CardOcrInput = {
  width: number;
  height: number;
  badges: CardBadge[];
  header: { lines: CardLine[]; words: CardWord[] };
  left: { lines: CardLine[] };
  right: { lines: CardLine[] };
};

export type CardSideParse = {
  name: string;
  ratings: Partial<Record<AttributeId, number>>;
  /** Distinct blueprint attributes whose row label was read on this side. */
  matchedLabels: number;
  /** Badge verdicts that could not be tied to a label row. */
  unresolvedBadges: number;
};

export type CardExtraction = {
  event: string;
  title: string;
  left: CardSideParse;
  right: CardSideParse;
  warnings: string[];
  errors: string[];
};

export const BADGE_RATING: Record<BadgeColor, number> = { green: 1, red: -1, gray: 0 };

/** Matches the card's fill colours: green #22c55e, red #ef4444, neutral #404040. */
export function badgeColorFromRgb(r: number, g: number, b: number): BadgeColor | null {
  if (g > 90 && g > r + 35 && g > b + 20) return "green";
  if (r > 120 && r > g + 55 && r > b + 40) return "red";
  if (Math.abs(r - g) < 6 && Math.abs(g - b) < 8 && r >= 55 && r <= 75) return "gray";
  return null;
}

/**
 * Finds filled verdict chips by colour and size. Sizes are relative to the
 * 1200 px card design so PNG exports and scaled screenshots both work.
 */
export function detectCardBadges(data: Uint8ClampedArray, width: number, height: number): CardBadge[] {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const color = badgeColorFromRgb(data[i], data[i + 1], data[i + 2]);
      mask[y * width + x] = color === "green" ? 1 : color === "red" ? 2 : color === "gray" ? 3 : 0;
    }
  }

  const seen = new Uint8Array(width * height);
  const scale = width / 1200;
  const minArea = 500 * scale * scale;
  const minW = 60 * scale;
  const maxW = 150 * scale;
  const minH = 14 * scale;
  const maxH = 34 * scale;
  const badges: CardBadge[] = [];
  const stack: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      const value = mask[start];
      if (!value || seen[start]) continue;
      seen[start] = 1;
      stack.length = 0;
      stack.push(start);
      let area = 0;
      let x0 = x;
      let x1 = x;
      let y0 = y;
      let y1 = y;
      while (stack.length) {
        const idx = stack.pop()!;
        const cy = Math.floor(idx / width);
        const cx = idx - cy * width;
        area++;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        const neighbours = [idx - 1, idx + 1, idx - width, idx + width];
        for (const next of neighbours) {
          if (next < 0 || next >= mask.length || seen[next] || mask[next] !== value) continue;
          const ny = Math.floor(next / width);
          if (Math.abs(ny - cy) + Math.abs(next - ny * width - cx) !== 1) continue;
          seen[next] = 1;
          stack.push(next);
        }
      }
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      if (area < minArea || w < minW || w > maxW || h < minH || h > maxH) continue;
      if (area / (w * h) < 0.5) continue;
      badges.push({ color: value === 1 ? "green" : value === 2 ? "red" : "gray", x0, x1, y0, y1 });
    }
  }

  return badges.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

export type CardLabelMatch = { id: AttributeId } | { id: "strap" };

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = temp;
    }
  }
  return previous[b.length];
}

function similarity(a: string, b: string): number {
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);
}

/** Exact aliases first; fuzzy fallback absorbs small OCR errors. */
export function matchCardLabel(text: string): CardLabelMatch | null {
  const value = normalize(text);
  if (!value) return null;
  if (value === "strap" || value === "the strap") return { id: "strap" };
  const direct = findAttribute(value);
  if (direct) return { id: direct.id };

  let best: { id: AttributeId; score: number } | null = null;
  for (const attribute of ATTRIBUTES) {
    for (const candidate of [attribute.label, ...attribute.aliases]) {
      const alias = normalize(candidate);
      if (!alias) continue;
      const score = value.includes(alias) ? 0.95 : similarity(value, alias);
      if (!best || score > best.score) best = { id: attribute.id, score };
    }
  }
  return best && best.score >= 0.82 ? { id: best.id } : null;
}

/**
 * Maps an OCR'd name onto an existing dataset spelling so transliteration drift
 * ("Ongarbaev" / "Ongarbayev") aggregates the same puller instead of cloning them.
 */
export function resolvePullerName(name: string, existing: readonly string[]): string | null {
  const value = normalize(name);
  if (!value) return null;
  const tokens = value.split(" ").filter((token) => token.length >= 3);
  let best: { name: string; score: number } | null = null;
  for (const candidate of existing) {
    const full = normalize(candidate);
    if (!full) continue;
    let score = full === value ? 1 : similarity(value, full);
    const candidateTokens = full.split(" ").filter((token) => token.length >= 3);
    const shared = tokens.filter((token) =>
      candidateTokens.some((other) => other === token || similarity(token, other) >= 0.85),
    );
    if (tokens.length > 0 && shared.length >= Math.min(tokens.length, candidateTokens.length)) {
      score = Math.max(score, 0.95);
    }
    if (!best || score > best.score) best = { name: candidate, score };
  }
  return best && best.score >= 0.9 ? best.name : null;
}

function isNoteLike(text: string): boolean {
  const value = text.trim();
  return value.startsWith("(") || value.startsWith("[") || /round\s*\d/i.test(value) || /\bR\d+\s*[-–:]\s*\d/.test(value);
}

function labelLines(lines: CardLine[], panelLeft: number, width: number): CardLine[] {
  const maxIndent = 0.04 * width;
  return lines.filter((line) => {
    const text = line.text.trim();
    if (!text || isNoteLike(text)) return false;
    if (line.x0 - panelLeft > maxIndent) return false;
    if (line.x1 - line.x0 > 0.42 * width) return false;
    return true;
  });
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

function splitTitle(title: string): { left: string; right: string } | null {
  const beforePipe = title.split("|")[0];
  const parts = beforePipe.split(/\s+vs\.?\s+/i);
  if (parts.length < 2) return null;
  return { left: parts[0].trim(), right: parts.slice(1).join(" vs ").trim() };
}

function resolveTitleName(header: string, names: string[]): string | null {
  const short = normalize(header);
  if (!short) return null;
  const tokens = short.split(" ").filter((token) => token.length >= 4);
  for (const name of names) {
    const full = normalize(name);
    if (!full) continue;
    if (full === short || full.includes(short) || short.includes(full)) return name;
    const fullTokens = full.split(" ");
    if (tokens.some((token) => fullTokens.some((candidate) => candidate === token || similarity(token, candidate) >= 0.8))) {
      return name;
    }
  }
  return null;
}

function headerInfo(input: CardOcrInput): { left: string; right: string; title: string; event: string } {
  const { width, height, header } = input;
  const titleText = header.lines.find((line) => /\bvs\b/i.test(line.text) && line.text.includes("|"))?.text ?? header.lines.find((line) => /\bvs\b/i.test(line.text))?.text ?? "";
  const parts = splitTitle(titleText);

  const band = header.words.filter((word) => {
    const text = word.text.trim();
    if (text.length < 3 || !/^[A-Za-z]/.test(text)) return false;
    return word.y0 >= 0.065 * height && word.y1 <= 0.102 * height;
  });
  const maxHeight = Math.max(0, ...band.map((word) => word.y1 - word.y0));
  const tall = band.filter((word) => word.y1 - word.y0 >= 0.7 * maxHeight);
  const join = (words: CardWord[]) =>
    titleCase(
      words
        .sort((a, b) => a.x0 - b.x0)
        .map((word) => word.text.trim())
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  const rawLeft = join(tall.filter((word) => word.x1 < width / 2));
  const rawRight = join(tall.filter((word) => word.x0 >= width / 2));

  const titles = parts ? [parts.left, parts.right] : [];
  const left = (rawLeft && resolveTitleName(rawLeft, titles)) || rawLeft || "Left puller";
  const right = (rawRight && resolveTitleName(rawRight, titles)) || rawRight || "Right puller";

  const topWord = header.words.find((word) => word.y0 < 0.05 * height && /^[A-Z]{2,8}\d{1,3}$/.test(word.text.trim()));
  const tailEvent = /\|\s*([A-Z]{2,8}\d{1,3})/.exec(titleText)?.[1] ?? "";
  const event = topWord?.text.trim() ?? tailEvent;

  return { left, right, title: titleText, event };
}

function parseSide(lines: CardLine[], badges: CardBadge[], panelLeft: number, width: number, height: number): CardSideParse {
  const labels: { line: CardLine; match: CardLabelMatch }[] = [];
  const seen = new Set<string>();
  for (const line of labelLines(lines, panelLeft, width)) {
    const match = matchCardLabel(line.text);
    if (!match) continue;
    const key = match.id;
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push({ line, match });
  }

  const used = new Set<CardLine>();
  const ratings: Partial<Record<AttributeId, number>> = {};
  let unresolvedBadges = 0;
  const tolerance = 0.02 * height;

  for (const badge of badges) {
    const center = (badge.y0 + badge.y1) / 2;
    let best: { line: CardLine; match: CardLabelMatch; distance: number } | null = null;
    for (const entry of labels) {
      if (used.has(entry.line)) continue;
      const distance = Math.abs((entry.line.y0 + entry.line.y1) / 2 - center);
      if (distance > tolerance) continue;
      if (!best || distance < best.distance) best = { ...entry, distance };
    }
    if (!best) {
      unresolvedBadges++;
      continue;
    }
    used.add(best.line);
    if (best.match.id !== "strap") ratings[best.match.id] = BADGE_RATING[badge.color];
  }

  return {
    name: "",
    ratings,
    matchedLabels: labels.filter((entry) => entry.match.id !== "strap").length,
    unresolvedBadges,
  };
}

export function buildCardExtraction(input: CardOcrInput): CardExtraction {
  const { width, height, badges } = input;
  const { left: leftName, right: rightName, title, event } = headerInfo(input);

  const leftBadges = badges.filter((badge) => (badge.x0 + badge.x1) / 2 < width / 2);
  const rightBadges = badges.filter((badge) => (badge.x0 + badge.x1) / 2 >= width / 2);
  const left = { ...parseSide(input.left.lines, leftBadges, 0.02 * width, width, height), name: leftName };
  const right = { ...parseSide(input.right.lines, rightBadges, 0.52 * width, width, height), name: rightName };

  const warnings: string[] = [];
  const errors: string[] = [];
  const strapSeen = [...input.left.lines, ...input.right.lines].some((line) => normalize(line.text) === "strap");
  if (strapSeen) {
    warnings.push("The card's `strap` row is outside the 19-attribute model and was ignored.");
  }
  for (const [side, parsed] of [["left", left], ["right", right]] as const) {
    if (parsed.unresolvedBadges > 0) {
      warnings.push(
        `${parsed.unresolvedBadges} ${side} verdict${parsed.unresolvedBadges === 1 ? "" : "s"} could not be matched to a row — set ${parsed.unresolvedBadges === 1 ? "it" : "them"} manually below.`,
      );
    }
  }
  if (badges.length === 0) {
    errors.push("No verdict chips were found. Import the card's PNG export or a screenshot of the full card.");
  }
  if (left.matchedLabels < 8 || right.matchedLabels < 8) {
    errors.push("The attribute rows could not be read. Use the card's PNG export, or a sharper, uncropped screenshot.");
  }
  if (left.name === right.name) {
    warnings.push("Both pullers read the same name — correct the names before adding.");
  }

  return { event, title, left, right, warnings, errors };
}