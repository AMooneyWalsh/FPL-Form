// Draws share cards (shared/share.ts) as PNG pictures with the canvas, in the
// site's own look: the purple band, cards, colours by meaning. See docs/share-cards.md.

import {
  PITCH_LABELS,
  pitchKey,
  trimToWidth,
  wrapToWidth,
  type FormBlock,
  type HeadlineBlock,
  type HeatBlock,
  type LinesBlock,
  type OutcomeBlock,
  type TrackerBlock,
  type ShareBlock,
  type ShareCard,
  type ShareRow,
  type ShareTag,
  type ShareTone,
  type StatsBlock,
  type TableBlock,
  type Board,
  type BoardsBlock,
  type ColumnsBlock,
  type PillsBlock,
  type PitchBlock,
  type CardPlayer,
  type BattleBlock,
  type FactsBlock,
  type ScoresBlock,
  type PlayerShirt,
  type ScoreboardBlock,
  type ScoreboardSide,
  type SquadsBlock,
  type PitchState,
  type TableCell,
  type VersusBlock,
  type VersusSide,
} from "../../shared/share";

/**
 * Pictures are drawn as if the site were 432px wide at two and a half times the
 * pixels, so every size, space and corner token keeps its proportions. Wider
 * than a phone on purpose: at 360 the type came out huge and names were cut.
 */
const SCALE = 2.5;
export const SHARE_WIDTH = 432 * SCALE;
const SITE = "draftyinhere.com";

/** Draws the card and returns it as a PNG. */
export async function shareImage(card: ShareCard): Promise<Blob> {
  await loadShirts(card);
  const canvas = drawShareCard(card);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't draw the picture."))), "image/png"),
  );
}

/** Every shirt a block needs. */
function shirtsIn(b: ShareBlock): (PlayerShirt | undefined)[] {
  if (b.kind === "pitch") return b.sides.flat(2).map((p) => p.shirt);
  if (b.kind === "squads") return [...b.sides, ...(b.bench ?? [])].flat().map((p) => p.shirt);
  if (b.kind === "versus") return b.sides.flatMap((s) => s.rows.map((r) => r.shirt));
  if (b.kind === "lines") return b.rows.map((r) => r.shirt);
  return b.kind === "columns" ? b.columns.flat().flatMap(shirtsIn) : [];
}

/** Shirt pictures by address, loaded before drawing. One that won't load is left out and its club's letters are drawn instead. */
const shirts = new Map<string, HTMLImageElement>();

function loadShirts(card: ShareCard): Promise<unknown> {
  const wanted = card.blocks.flatMap(shirtsIn).flatMap((x) => (x ? [x.src] : []));
  return Promise.all(
    [...new Set(wanted)]
      .filter((src) => !shirts.has(src))
      .map(
        (src) =>
          new Promise<void>((done) => {
            const img = new Image();
            // Don't keep someone waiting for one slow shirt.
            const timer = window.setTimeout(done, 6000);
            const finish = () => (window.clearTimeout(timer), done());
            img.onload = () => (shirts.set(src, img), finish());
            img.onerror = finish;
            img.src = src;
          }),
      ),
  );
}

/** Draws the card on a new canvas, SHARE_WIDTH wide (twice that if `wide`) and as tall as it needs. */
export function drawShareCard(card: ShareCard): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = cardWidth(card);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw pictures.");
  const t = pageTheme();
  // Measure first, then size the canvas (which clears it) and draw for real.
  const height = Math.ceil(layout({ ctx, t, draw: false }, card, 0));
  canvas.height = height;
  layout({ ctx, t, draw: true }, card, height);
  return canvas;
}

const cardWidth = (card: ShareCard) => (card.wide ? 2 * SHARE_WIDTH : SHARE_WIDTH);

// ---------------------------------------------------------------- theme

interface Theme {
  /** A colour token's light-theme value, e.g. color("--good"). */
  color: (token: string) => string;
  /** A size token in picture pixels, e.g. size("--fs-lg") is 54. */
  size: (token: string) => number;
  family: string;
}

/**
 * The tokens the page is using right now, so a picture matches the mode the
 * viewer is in: dark on a phone in dark mode, light otherwise.
 */
function pageTheme(): Theme {
  const page = getComputedStyle(document.documentElement);
  const token = (name: string) => page.getPropertyValue(name).trim();
  return {
    color: token,
    size: (name) => (parseFloat(token(name)) || 0) * SCALE,
    family: getComputedStyle(document.body).fontFamily || "system-ui, sans-serif",
  };
}

// ---------------------------------------------------------------- drawing helpers

/** The canvas, the theme, and whether to draw or only measure. */
interface Pen {
  ctx: CanvasRenderingContext2D;
  t: Theme;
  draw: boolean;
}

interface TextStyle {
  size: number;
  weight?: number;
  color: string;
  align?: CanvasTextAlign;
  alpha?: number;
  /** Extra space between letters, in ems (for small capitals). */
  tracking?: number;
  /** Line height, in ems. */
  leading?: number;
}

const LINE = 1.25;

function setFont(pen: Pen, s: TextStyle) {
  pen.ctx.font = `${s.weight ?? 400} ${s.size}px ${pen.t.family}`;
  pen.ctx.letterSpacing = `${(s.tracking ?? 0) * s.size}px`;
}

function measure(pen: Pen, s: TextStyle): (text: string) => number {
  setFont(pen, s);
  return (text) => pen.ctx.measureText(text).width;
}

/** One line of text, cut short with "…" if it's wider than `max`. `x` is its left, centre or right per `align`. Returns its height. */
function line(pen: Pen, text: string, x: number, y: number, max: number, s: TextStyle): number {
  const h = s.size * (s.leading ?? LINE);
  if (!pen.draw) return h;
  const { ctx } = pen;
  const fitted = trimToWidth(text, max, measure(pen, s));
  ctx.fillStyle = s.color;
  ctx.globalAlpha = s.alpha ?? 1;
  ctx.textAlign = s.align ?? "left";
  ctx.textBaseline = "middle";
  ctx.fillText(fitted, x, y + h / 2);
  ctx.globalAlpha = 1;
  return h;
}

/** Text that wraps onto up to `maxLines` lines. Returns its height. */
function para(pen: Pen, text: string, x: number, y: number, max: number, s: TextStyle, maxLines = 2): number {
  const lines = wrapToWidth(text, max, measure(pen, s), maxLines);
  return lines.reduce((top, l) => top + line(pen, l, x, y + top, max, s), 0);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** A filled, outlined box, e.g. a card. */
function box(pen: Pen, x: number, y: number, w: number, h: number, look: { fill?: string; stroke?: string; radius: number }) {
  if (!pen.draw) return;
  const { ctx } = pen;
  const edge = SCALE; // 1px borders on the site
  roundRect(ctx, x + edge / 2, y + edge / 2, w - edge, h - edge, look.radius);
  if (look.fill) {
    ctx.fillStyle = look.fill;
    ctx.fill();
  }
  if (look.stroke) {
    ctx.strokeStyle = look.stroke;
    ctx.lineWidth = edge;
    ctx.stroke();
  }
}

/** A card on the page: surface, thin border, large corners. */
function card(pen: Pen, x: number, y: number, w: number, h: number) {
  box(pen, x, y, w, h, { fill: pen.t.color("--surface"), stroke: pen.t.color("--line"), radius: pen.t.size("--r-lg") });
}

/** The site's colour for each meaning. */
/** A tone as a fill with white words on it. */
function toneFill(t: Theme, tone: ShareTone | undefined): string {
  return t.color(tone === "good" ? "--good" : tone === "bad" ? "--bad" : tone === "live" ? "--live" : "--neutral");
}

/** A tone as the colour of the words themselves. */
function toneColor(t: Theme, tone: ShareTone | undefined): string {
  return t.color(tone === "good" ? "--good-ink" : tone === "bad" || tone === "live" ? "--bad-ink" : "--muted");
}

/** A tag pill ("Live", "Won"). `x` is its left, centre or right edge per `align`. Returns its size. */
function pill(pen: Pen, tag: ShareTag, x: number, y: number, align: "left" | "center" | "right", onBrand = false) {
  const { t } = pen;
  const s: TextStyle = { size: t.size("--fs-sm"), weight: 700, color: t.color("--on-color"), align: "center" };
  const w = measure(pen, s)(tag.text) + 2 * t.size("--sp-3");
  const h = s.size * 1.6;
  const left = align === "left" ? x : align === "center" ? x - w / 2 : x - w;
  // On the purple band a grey pill would vanish, so "neither" is a see-through white one there.
  const quiet = onBrand && tag.tone === "neutral";
  const color = quiet ? t.color("--brand-text") : tag.outline ? toneColor(t, tag.tone) : toneFill(t, tag.tone);
  if (quiet) box(pen, left, y, w, h, { fill: t.color("--on-brand-subtle"), stroke: t.color("--on-brand-line"), radius: h / 2 });
  else if (tag.outline) box(pen, left, y, w, h, { stroke: color, radius: h / 2 });
  else box(pen, left, y, w, h, { fill: color, radius: h / 2 });
  line(pen, tag.text, left + w / 2, y + (h - s.size * LINE) / 2, w, { ...s, color: tag.outline || quiet ? color : s.color });
  return { w, h };
}

/** Small capitals over a card or a group, like h3 on the site. */
function heading(pen: Pen, text: string, x: number, y: number, w: number): number {
  const { t } = pen;
  return line(pen, text.toUpperCase(), x, y, w, { size: t.size("--fs-sm"), weight: 700, color: t.color("--muted"), tracking: 0.06 });
}

// ---------------------------------------------------------------- the card

/** Lays out the whole card and returns its height. With pen.draw, draws it into `height` (the footer sits at the bottom). */
function layout(pen: Pen, c: ShareCard, height: number): number {
  const { t, ctx } = pen;
  const gutter = t.size("--sp-4");
  const width = cardWidth(c);
  const inner = width - 2 * gutter;
  if (pen.draw) {
    ctx.fillStyle = t.color("--bg");
    ctx.fillRect(0, 0, width, height);
  }

  // The purple band: league name and tag, title, subtitle.
  const bandH = band({ ...pen, draw: false }, c, gutter, inner);
  if (pen.draw) {
    ctx.fillStyle = t.color("--brand");
    ctx.fillRect(0, 0, width, bandH);
    markings(pen, width, bandH);
    // Painted over, not clipped: some iPhones ignore the clip and the circle ran on below.
    ctx.fillStyle = t.color("--bg");
    ctx.fillRect(0, bandH, width, height - bandH);
    band(pen, c, gutter, inner);
    // A thin line of colour under it, on every picture.
    const edge = ctx.createLinearGradient(0, 0, width, 0);
    edge.addColorStop(0, t.color("--spark"));
    edge.addColorStop(1, t.color("--mine-edge"));
    ctx.fillStyle = edge;
    ctx.fillRect(0, bandH - 3 * SCALE, width, 3 * SCALE);
  }

  let y = bandH + t.size("--sp-3");
  for (const b of c.blocks) y += block(pen, b, gutter, y, inner) + t.size("--sp-3");

  // The bottom line: where it came from, and when, as live numbers go out of date.
  const site: TextStyle = { size: t.size("--fs-sm"), weight: 700, color: t.color("--text") };
  const when: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted"), align: "right" };
  const footH = site.size * LINE + t.size("--sp-3");
  if (pen.draw) {
    const top = height - footH;
    line(pen, SITE, gutter, top, inner, site);
    line(pen, stamp(), width - gutter, top + (site.size - when.size) * (LINE / 2), inner, when);
  }
  return y + footH;
}

/** "Fri 1 Jan, 20:31" */
function stamp(): string {
  const now = new Date();
  const day = now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return `${day}, ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Faint pitch lines at the right of the band: the centre circle and halfway line. */
function markings(pen: Pen, width: number, height: number) {
  const { ctx, t } = pen;
  ctx.strokeStyle = t.color("--on-brand-subtle");
  ctx.lineWidth = 2 * SCALE;
  const x = width - 84 * SCALE;
  for (const r of [26, 62]) {
    ctx.beginPath();
    ctx.arc(x, height / 2, r * SCALE, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, height);
  ctx.stroke();
}

/** The site's mark (app/public/favicon.svg), for the band: a white D and a green ball. */
function mark(pen: Pen, x: number, y: number, size: number) {
  const { ctx, t } = pen;
  if (!pen.draw) return;
  const k = size / 40;
  ctx.save();
  ctx.translate(x - 16 * k, y - 12 * k);
  ctx.scale(k, k);
  ctx.strokeStyle = t.color("--brand-text");
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D("M19 15h13c10.5 0 17 6.6 17 17s-6.5 17-17 17H19z"));
  ctx.beginPath();
  ctx.arc(47, 47, 7, 0, 2 * Math.PI);
  ctx.fillStyle = t.color("--spark");
  ctx.fill();
  ctx.strokeStyle = t.color("--brand");
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/** The band's contents: the mark, then league and title next to it, and the tag at the right. Returns its height. */
function band(pen: Pen, c: ShareCard, x: number, w: number): number {
  const { t } = pen;
  const onBrand = t.color("--brand-text");
  const top = t.size("--sp-3");
  const logo = 34 * SCALE;
  const left = x + logo + t.size("--sp-2");
  const room = w - (left - x);
  const tag = c.tag ? pill({ ...pen, draw: false }, c.tag, 0, 0, "right") : null;
  const beside = room - (tag ? tag.w + t.size("--sp-3") : 0);
  let y = top;
  y += line(pen, c.kicker.toUpperCase(), left, y, beside, { size: t.size("--fs-xs"), weight: 700, color: onBrand, alpha: 0.8, tracking: 0.08 });
  y += fitted(pen, c.title, left, y, beside, { size: t.size("--fs-xl"), weight: 800, color: onBrand, leading: 1.2 }, 0.65);
  mark(pen, x, top + (y - top - logo) / 2, logo);
  if (c.tag) pill(pen, c.tag, x + w, top + (y - top - (tag?.h ?? 0)) / 2, "right", true);
  if (c.subtitle) y += line(pen, c.subtitle, left, y, room, { size: t.size("--fs-sm"), color: onBrand, alpha: 0.8 });
  return y + t.size("--sp-3") + 3 * SCALE;
}

/** One line that gets smaller before it's cut, down to `least` of its size. Takes the same height either way. */
function fitted(pen: Pen, text: string, x: number, y: number, w: number, s: TextStyle, least = 0.78): number {
  const leading = s.leading ?? LINE;
  const wide = measure(pen, s)(text);
  const size = wide > w ? Math.max(s.size * least, (s.size * w * 0.99) / wide) : s.size;
  line(pen, text, x, y + ((s.size - size) * leading) / 2, w, { ...s, size });
  return s.size * leading;
}

function block(pen: Pen, b: ShareBlock, x: number, y: number, w: number): number {
  switch (b.kind) {
    case "versus":
      return versus(pen, b, x, y, w);
    case "headline":
      return headline(pen, b, x, y, w);
    case "stats":
      return stats(pen, b, x, y, w);
    case "lines":
      return lines(pen, b, x, y, w);
    case "form":
      return form(pen, b, x, y, w);
    case "tracker":
      return tracker(pen, b, x, y, w);
    case "outcome":
      return outcome(pen, b, x, y, w);
    case "table":
      return table(pen, b, x, y, w);
    case "heat":
      return heat(pen, b, x, y, w);
    case "boards":
      return boards(pen, b, x, y, w);
    case "pills":
      return pills(pen, b, x, y, w);
    case "columns":
      return columns(pen, b, x, y, w);
    case "scoreboard":
      return scoreboard(pen, b, x, y, w);
    case "squads":
      return squads(pen, b, x, y, w);
    case "facts":
      return facts(pen, b, x, y, w);
    case "scores":
      return scores(pen, b, x, y, w);
    case "battle":
      return battle(pen, b, x, y, w);
    case "pitch":
      return pitch(pen, b, x, y, w);
  }
}

// ---------------------------------------------------------------- blocks

/** Two panels side by side. The rows start at the same height in both, so they line up. */
function versus(pen: Pen, b: VersusBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const gap = t.size("--sp-3");
  const pad = t.size("--sp-4");
  const panelW = (w - gap) / 2;
  const innerW = panelW - 2 * pad;
  const measureOnly = { ...pen, draw: false };
  // Shrinks (the same on both sides) when one is too wide for its panel, e.g. a decimal.
  const hero = t.size("--fs-xxl") * 1.15;
  const widest = Math.max(...b.sides.map((s) => measure(pen, { size: hero, weight: 800, color: "" })(s.big ?? "")));
  const bigSize = widest > innerW ? Math.floor((hero * innerW * 0.98) / widest) : hero;
  const headH = Math.max(...b.sides.map((s) => sideHead(measureOnly, s, 0, 0, innerW, bigSize)));
  const rowsH = Math.max(...b.sides.map((s) => sideRows(measureOnly, s, 0, 0, innerW)));
  const h = pad + headH + rowsH + pad;
  b.sides.forEach((s, i) => {
    const left = x + i * (panelW + gap);
    if (s.highlight) box(pen, left, y, panelW, h, { fill: t.color("--good-bg"), stroke: t.color("--good"), radius: t.size("--r-lg") });
    else card(pen, left, y, panelW, h);
    sideHead(pen, s, left + pad, y + pad, innerW, bigSize);
    sideRows(pen, s, left + pad, y + pad + headH, innerW);
  });
  return h;
}

/** Name, detail, the big number, badge and note, centred. */
function sideHead(pen: Pen, s: VersusSide, x: number, y: number, w: number, bigSize: number): number {
  const { t } = pen;
  const mid = x + w / 2;
  let h = line(pen, s.name, mid, y, w, { size: t.size("--fs-lg"), weight: 700, color: t.color("--text"), align: "center" });
  if (s.detail) h += line(pen, s.detail, mid, y + h, w, { size: t.size("--fs-sm"), color: t.color("--muted"), align: "center" });
  if (s.big !== undefined) {
    const color = s.highlight ? t.color("--good-text") : t.color("--text");
    h += t.size("--sp-2");
    h += line(pen, s.big, mid, y + h, w, { size: bigSize, weight: 800, color, align: "center", leading: 1.05 });
  }
  const small: TextStyle = { size: t.size("--fs-sm"), weight: 600, color: t.color("--muted"), align: "center" };
  if (s.bigLabel) h += line(pen, s.bigLabel, mid, y + h, w, small);
  if (s.badge) h += t.size("--sp-2") + pill(pen, s.badge, mid, y + h + t.size("--sp-2"), "center").h;
  if (s.note) h += t.size("--sp-2") + line(pen, s.note, mid, y + h + t.size("--sp-2"), w, small);
  return h + t.size("--sp-3");
}

/** The side's rows under a dividing line, or its "empty" words. */
function sideRows(pen: Pen, s: VersusSide, x: number, y: number, w: number): number {
  const { t } = pen;
  if (pen.draw) {
    pen.ctx.fillStyle = t.color("--line");
    pen.ctx.fillRect(x, y, w, SCALE);
  }
  const top = t.size("--sp-2");
  if (s.rows.length === 0) {
    return top + (s.empty ? line(pen, s.empty, x, y + top, w, { size: t.size("--fs-md"), color: t.color("--muted") }) : 0);
  }
  return s.rows.reduce((h, r) => h + row(pen, r, x, y + h, w), top);
}

/** A name on the left (after a shirt, for players) and a number on the right. */
function row(pen: Pen, r: ShareRow, x: number, y: number, w: number): number {
  const { t } = pen;
  const size = t.size("--fs-md");
  const h = size * (r.shirt ? 1.9 : 1.5);
  const pad = (h - size * LINE) / 2;
  const valueStyle: TextStyle = {
    size,
    weight: 700,
    color: r.tone && r.tone !== "neutral" ? toneColor(t, r.tone) : t.color("--text"),
    align: "right",
  };
  const valueW = r.value ? measure(pen, valueStyle)(r.value) + t.size("--sp-2") : 0;
  if (r.mine) mineBar(pen, x, y, w, h);
  let left = x;
  if (r.shirt) {
    const shirtW = 22 * SCALE;
    shirtAt(pen, r.shirt, x, y + (h - shirtW) / 2, shirtW);
    left += shirtW + t.size("--sp-2");
  }
  // A neutral row with no number is a small heading, so it's quieter.
  const quiet = r.tone === "neutral" && !r.value;
  const label: TextStyle = r.mine ? { size, weight: 700, color: t.color("--mine-text") } : { size, color: t.color(quiet ? "--muted" : "--text") };
  const room = w - valueW - (left - x);
  fitted(pen, r.label, left, y + pad, room, label);
  if (r.detail) {
    const from = measure(pen, label)(r.label) + t.size("--sp-2");
    const small: TextStyle = { size: t.size("--fs-sm"), color: t.color("--muted") };
    if (room - from > small.size * 2) line(pen, r.detail, left + from, y + (h - small.size * LINE) / 2, room - from, small);
  }
  if (r.value) line(pen, r.value, x + w, y + pad, w, valueStyle);
  return h;
}

/** A club shirt, or the club's letters if the picture didn't load. */
function shirtAt(pen: Pen, shirt: PlayerShirt, x: number, y: number, size: number, alpha = 1, color = "--muted") {
  if (!pen.draw) return;
  const img = shirts.get(shirt.src);
  if (!img) {
    line(pen, shirt.club, x + size / 2, y + size / 2 - pen.t.size("--fs-xs") * (LINE / 2), size * 1.3, { size: pen.t.size("--fs-xs"), weight: 700, color: pen.t.color(color), align: "center", alpha });
    return;
  }
  pen.ctx.globalAlpha = alpha;
  pen.ctx.drawImage(img, x, y, size, size);
  pen.ctx.globalAlpha = 1;
}

/** The top of every match picture: a side each way, the score between them, then the chances as a bar. */
function scoreboard(pen: Pen, b: ScoreboardBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const body = (p: Pen): number => {
    const score: TextStyle = { size: t.size("--fs-xxl") * 1.15, weight: 800, color: "", leading: 1.1 };
    const dash = t.size("--sp-5");
    // Decimals take more room, so the whole score shrinks to leave the names theirs.
    const most = inner * 0.42;
    const wide = () => b.sides.map((s) => measure(p, score)(s.score));
    const total = wide()[0] + wide()[1] + dash;
    if (total > most) score.size *= most / total;
    // The same width each way, so the dash sits in the middle of the picture.
    const numW = Math.max(...wide(), b.xp ? 46 * SCALE : 0);
    const mid = x + w / 2;
    const sideW = inner / 2 - numW - dash / 2 - t.size("--sp-3");
    const small: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted") };
    const top = y + pad;
    const side = (s: ScoreboardSide, right: boolean) => {
      const at = right ? x + w - pad : x + pad;
      const align: CanvasTextAlign = right ? "right" : "left";
      let h = fitted(p, s.name, at, top, sideW, { size: t.size("--fs-lg"), weight: 700, color: t.color("--text"), align });
      if (s.team) h += fitted(p, s.team, at, top + h, sideW, { ...small, align });
      if (s.record) h += line(p, s.record, at, top + h, sideW, { ...small, align });
      if (s.note) h += fitted(p, s.note, at, top + h, sideW, { ...small, weight: 700, align });
      return h;
    };
    const sidesH = Math.max(side(b.sides[0], false), side(b.sides[1], true));
    const color = (i: 0 | 1) => t.color(b.leader === null || b.leader === i ? "--text" : "--muted");
    const scoreH = line(p, b.sides[0].score, mid - dash / 2, top, numW + SCALE, { ...score, color: color(0), align: "right" });
    line(p, b.sides[1].score, mid + dash / 2, top, numW + SCALE, { ...score, color: color(1), align: "left" });
    line(p, "–", mid, top, dash, { ...score, size: score.size * 0.7, leading: 1.1 / 0.7, weight: 400, color: t.color("--muted"), align: "center" });
    let midH = scoreH;
    if (b.xp) midH += line(p, `${b.xp[0]} expected ${b.xp[1]}`, mid, top + midH, inner / 2, { ...small, align: "center" });
    let h = Math.max(sidesH, midH) + t.size("--sp-3");
    h += line(p, b.summary, mid, top + h, inner, { size: t.size("--fs-sm"), weight: 700, color: t.color(b.leader === null ? "--muted" : "--good-text"), align: "center" });
    if (b.chance) {
      const c = b.chance;
      h += t.size("--sp-2");
      const barH = 6 * SCALE;
      chances(p, c, x + pad, top + h, inner, barH);
      h += barH + t.size("--sp-1");
      const words: TextStyle = { ...small, weight: 700, color: t.color("--text") };
      fitted(p, `${b.sides[0].name} ${c.home}%`, x + pad, top + h, inner * 0.38, words);
      if (c.draw > 0) line(p, `Draw ${c.draw}%`, mid, top + h, inner / 3, { ...small, align: "center" });
      h += fitted(p, `${c.away}% ${b.sides[1].name}`, x + w - pad, top + h, inner * 0.38, { ...words, align: "right" });
    }
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + t.size("--sp-3");
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** Both sides' players in two columns: shirt, name, points, expected points. */
function squads(pen: Pen, b: SquadsBlock, x: number, y: number, w: number): number {
  const { t, ctx } = pen;
  const pad = t.size("--sp-4");
  const gap = t.size("--sp-3");
  const colW = (w - 2 * pad - gap) / 2;
  const players = [...b.sides, ...(b.bench ?? [])].flat();
  const hasXp = players.some((p) => p.xp);
  const xpStyle: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted"), align: "right" };
  const xpW = hasXp ? measure(pen, xpStyle)("00.0") + t.size("--sp-2") : 0;
  const value: TextStyle = { size: t.size("--fs-sm"), weight: 800, color: "", align: "center" };
  const boxW = Math.max(24 * SCALE, ...players.map((p) => measure(pen, value)(p.value) + t.size("--sp-3")));
  const rowH = (players.some((p) => p.note) ? 36 : 27) * SCALE;
  const shirtW = 22 * SCALE;
  const small: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted") };
  const one = (p: Pen, c: CardPlayer, left: number, top: number, last: boolean, faint: boolean) => {
    if (!p.draw) return;
    const off = c.state === "off";
    const alpha = faint || off ? 0.7 : 1;
    if (c.shirt) shirtAt(p, c.shirt, left, top + (rowH - shirtW) / 2, shirtW, alpha);
    const nameX = left + shirtW + t.size("--sp-2");
    const name: TextStyle = { size: t.size("--fs-sm"), weight: 600, color: t.color("--text"), alpha };
    const nameW = colW - shirtW - boxW - xpW - 2 * t.size("--sp-2");
    const nameY = top + (rowH - (name.size + (c.note ? small.size : 0)) * LINE) / 2;
    fitted(p, c.name, nameX, nameY, nameW, name);
    if (c.xp) line(p, c.xp, left + colW, top + (rowH - xpStyle.size * LINE) / 2, xpW, xpStyle);
    if (!last) {
      ctx.fillStyle = t.color("--line");
      ctx.fillRect(left, top + rowH - SCALE / 2, colW, SCALE / 2);
    }
    if (c.note) fitted(p, c.note, nameX, nameY + name.size * LINE, nameW + t.size("--sp-1"), { ...small, alpha });
    const boxX = left + colW - xpW - boxW;
    const boxH = value.size * 1.4;
    points(p, c.state ?? "played", boxX, top + (rowH - boxH) / 2, boxW, boxH, "row", faint);
    const solid = c.state === "playing";
    line(p, c.value, boxX + boxW / 2, top + (rowH - value.size * LINE) / 2, boxW, { ...value, color: t.color(solid ? "--on-color" : off || faint ? "--muted" : "--text") });
  };
  const body = (p: Pen): number => {
    let h = 0;
    {
      const head: TextStyle = { size: t.size("--fs-xs"), weight: 700, color: t.color("--muted"), tracking: 0.06 };
      const headH = head.size * LINE;
      [x + pad, x + pad + colW + gap].forEach((left, i) => {
        if (b.names) fitted(p, b.names[i], left, y + pad + h - (small.size * LINE) / 6, colW - xpW - boxW - t.size("--sp-2"), { size: t.size("--fs-sm"), weight: 700, color: t.color("--text") });
        else if (b.title && i === 0) line(p, b.title.toUpperCase(), left, y + pad + h, colW - xpW - boxW, head);
        if (b.sides[i].length === 0) {
          line(p, "Nobody yet", left, y + pad + h + headH + t.size("--sp-2"), colW, { size: t.size("--fs-sm"), color: t.color("--muted") });
          return;
        }
        // Over the columns they label.
        line(p, b.predicted ? "xP" : "PTS", left + colW - xpW - boxW / 2, y + pad + h, boxW, { ...head, tracking: b.predicted ? 0 : head.tracking, align: "center" });
        if (hasXp) line(p, "xP", left + colW, y + pad + h, xpW, { ...head, tracking: 0, align: "right" });
      });
      h += headH + t.size("--sp-1");
    }
    const grid = (pair: [CardPlayer[], CardPlayer[]], faint: boolean) => {
      const n = Math.max(pair[0].length, pair[1].length);
      pair.forEach((list, i) => list.forEach((c, j) => one(p, c, x + pad + i * (colW + gap), y + pad + h + j * rowH, j === list.length - 1, faint)));
      h += n * rowH;
    };
    const groups = [...new Set(b.sides.flat().map((c) => c.group))];
    for (const group of groups) {
      if (group) {
        const head: TextStyle = { ...small, weight: 700, tracking: 0.06, align: "center" };
        h += t.size("--sp-1");
        h += line(p, group.toUpperCase(), x + w / 2, y + pad + h, w - 2 * pad, head) + t.size("--sp-1") / 2;
      }
      grid([b.sides[0].filter((c) => c.group === group), b.sides[1].filter((c) => c.group === group)], false);
    }
    if (b.bench) {
      h += t.size("--sp-2");
      h += heading(p, "Bench", x + pad, y + pad + h, colW) + t.size("--sp-1");
      grid(b.bench, true);
    }
    const key = pitchKey(players.map((c) => c.state));
    // Worth explaining only when there's more than one kind.
    const shown = key.length > 1 ? key : [];
    const about = b.explain ? "xP: expected points" : undefined;
    if (shown.length > 0 || about) h += t.size("--sp-2") + stateKey(p, shown, x + w / 2, y + pad + h + t.size("--sp-2"), w - 2 * pad, about);
    return h;
  };
  const h = t.size("--sp-3") + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  // body() starts a full pad down; the top needs a little less.
  const shift = pad - t.size("--sp-3");
  if (pen.draw) {
    ctx.save();
    ctx.translate(0, -shift);
    body(pen);
    ctx.restore();
  }
  return h;
}

/** Short lines with what each is about in front, in two columns. */
function facts(pen: Pen, b: FactsBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const label: TextStyle = { size: t.size("--fs-sm"), color: t.color("--muted") };
  const text: TextStyle = { size: t.size("--fs-sm"), weight: 600, color: t.color("--text") };
  const labelW = Math.max(0, ...b.facts.filter((f) => f.text).map((f) => measure(pen, label)(f.label))) + t.size("--sp-3");
  const body = (p: Pen): number => {
    let h = heading(p, b.title, x + pad, y + t.size("--sp-3"), inner) + t.size("--sp-1");
    for (const f of b.facts) {
      const top = y + t.size("--sp-3") + h;
      if (f.values) {
        // A number for each side, under their name in the scoreboard.
        const big: TextStyle = { size: t.size("--fs-lg"), weight: 800, color: "" };
        const n = f.values.map(Number);
        f.values.forEach((v, i) => line(p, v, i === 0 ? x + pad : x + w - pad, top, inner / 4, { ...big, color: t.color(n[i] >= n[1 - i] ? "--text" : "--muted"), align: i === 0 ? "left" : "right" }));
        line(p, f.label, x + w / 2, top + ((big.size - label.size) * LINE) / 2, inner / 2, { ...label, align: "center" });
        h += big.size * LINE + t.size("--sp-2");
        continue;
      }
      line(p, f.label, x + pad, top, labelW, label);
      h += Math.max(text.size * LINE, para(p, f.text ?? "", x + pad + labelW, top, inner - labelW, text)) + t.size("--sp-1");
    }
    return h;
  };
  const h = t.size("--sp-3") + body({ ...pen, draw: false }) + t.size("--sp-2");
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** Every match of a gameweek: names out to the sides, the score between them, a thin bar of the chances under it. */
function scores(pen: Pen, b: ScoresBlock, x: number, y: number, w: number): number {
  const { t, ctx } = pen;
  const pad = t.size("--sp-4");
  const mid = x + w / 2;
  const name: TextStyle = { size: t.size("--fs-md"), weight: 600, color: "" };
  const score: TextStyle = { size: t.size("--fs-lg"), weight: 800, color: "" };
  const note: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted") };
  const numW = Math.max(...b.rows.flatMap((r) => r.scores.map((s) => measure(pen, score)(s))));
  const dash = t.size("--sp-4");
  const sideW = w / 2 - pad - numW - dash / 2 - t.size("--sp-3");
  const notes = b.rows.some((r) => r.notes);
  const bars = b.rows.some((r) => r.chance);
  const inRow = t.size("--sp-2");
  const rowH = 2 * inRow + score.size * LINE + (notes ? note.size * LINE : 0) + (bars ? 4 * SCALE + t.size("--sp-1") : 0);
  const h = b.rows.length * rowH + 2 * t.size("--sp-1");
  card(pen, x, y, w, h);
  if (!pen.draw) return h;
  b.rows.forEach((r, n) => {
    const top = y + t.size("--sp-1") + n * rowH;
    if (r.mine) box(pen, x + t.size("--sp-1"), top + SCALE, w - 2 * t.size("--sp-1"), rowH - 2 * SCALE, { fill: t.color("--mine"), radius: t.size("--r-md") });
    else if (n > 0 && !b.rows[n - 1].mine) {
      ctx.fillStyle = t.color("--line");
      ctx.fillRect(x + pad, top, w - 2 * pad, SCALE / 2);
    }
    let at = top + inRow;
    const color = (i: 0 | 1) => t.color(r.leader === null || r.leader === i ? "--text" : "--muted");
    const nameY = at + ((score.size - name.size) * LINE) / 2;
    ([0, 1] as const).forEach((i) => {
      const align: CanvasTextAlign = i === 0 ? "left" : "right";
      const edge = i === 0 ? x + pad : x + w - pad;
      fitted(pen, r.names[i], edge, nameY, sideW, { ...name, weight: r.leader === i ? 700 : 600, color: color(i), align });
      line(pen, r.scores[i], i === 0 ? mid - dash / 2 : mid + dash / 2, at, numW + SCALE, { ...score, color: color(i), align: i === 0 ? "right" : "left" });
      if (r.notes) line(pen, r.notes[i], edge, at + score.size * LINE, sideW + numW, { ...note, align });
    });
    line(pen, "–", mid, at, dash, { ...score, weight: 400, color: t.color("--muted"), align: "center" });
    at += score.size * LINE + (notes ? note.size * LINE : 0) + t.size("--sp-1");
    if (r.chance) chances(pen, r.chance, x + pad, at, w - 2 * pad, 4 * SCALE);
  });
  return h;
}

/** The chances as one bar in three parts. */
function chances(pen: Pen, c: { home: number; draw: number; away: number }, x: number, y: number, w: number, h: number) {
  const { ctx, t } = pen;
  if (!pen.draw) return;
  const gap = 2 * SCALE;
  const parts = ([[c.home, "--side-home"], [c.draw, "--line"], [c.away, "--side-away"]] as [number, string][]).filter(([n]) => n > 0);
  const room = w - gap * (parts.length - 1);
  const all = parts.reduce((n, [v]) => n + v, 0);
  let left = x;
  for (const [v, token] of parts) {
    const partW = (room * v) / all;
    roundRect(ctx, left, y, partW, h, h / 2);
    ctx.fillStyle = t.color(token);
    ctx.fill();
    left += partW + gap;
  }
}

/** Position by position: a bar out from the middle each way, with the winner's number bold and a mark at what was expected. */
function battle(pen: Pen, b: BattleBlock, x: number, y: number, w: number): number {
  const { t, ctx } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const rowH = 23 * SCALE;
  const most = Math.max(1, ...b.rows.flatMap((r) => [...r.values, ...(r.expected ?? [])]));
  const number: TextStyle = { size: t.size("--fs-sm"), weight: 700, color: "" };
  const numW = Math.max(...b.rows.flatMap((r) => r.values.map((v) => measure(pen, number)(v.toFixed(b.decimals))))) + t.size("--sp-2");
  const labelW = 74 * SCALE;
  const barW = (inner - labelW) / 2 - numW;
  const mid = x + w / 2;
  const body = (p: Pen): number => {
    let h = heading(p, b.title, x + pad, y + t.size("--sp-3"), inner);
    if (b.rows.some((r) => r.expected)) {
      line(p, "Line: expected points", x + w - pad, y + t.size("--sp-3") + t.size("--sp-1") / 2, inner / 2, { size: t.size("--fs-xs"), color: t.color("--muted"), align: "right" });
    }
    h += t.size("--sp-1");
    for (const r of b.rows) {
      const top = y + t.size("--sp-3") + h;
      const barH = 8 * SCALE;
      const barY = top + (rowH - barH) / 2;
      const text = top + (rowH - number.size * LINE) / 2;
      line(p, r.label, mid, text, labelW, { size: t.size("--fs-sm"), color: t.color("--muted"), align: "center" });
      r.values.forEach((v, i) => {
        const right = i === 1;
        const ahead = v >= r.values[1 - i];
        const from = mid + (right ? labelW / 2 : -labelW / 2);
        const dir = right ? 1 : -1;
        line(p, v.toFixed(b.decimals), right ? x + w - pad : x + pad, text, numW, { ...number, color: t.color(ahead ? "--text" : "--muted"), align: right ? "right" : "left" });
        if (!p.draw) return;
        const bar = (len: number, token: string, alpha = 1) => {
          if (len <= 0) return;
          roundRect(ctx, right ? from : from - len, barY, len, barH, barH / 2);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = t.color(token);
          ctx.fill();
          ctx.globalAlpha = 1;
        };
        bar(barW, "--line");
        const e = r.expected?.[i];
        if (e !== undefined) bar((e / most) * barW, right ? "--side-away" : "--side-home", 0.25);
        bar((Math.max(0, v) / most) * barW, right ? "--side-away" : "--side-home", ahead ? 1 : 0.5);
        if (e !== undefined) {
          // Edged in the card's colour, so it shows on a full bar too.
          const markX = from + dir * (e / most) * barW;
          ctx.fillStyle = t.color("--surface");
          ctx.fillRect(markX - 2 * SCALE, barY - 2 * SCALE, 4 * SCALE, barH + 4 * SCALE);
          ctx.fillStyle = t.color("--text");
          ctx.fillRect(markX - SCALE, barY - 2 * SCALE, 2 * SCALE, barH + 4 * SCALE);
        }
      });
      h += rowH;
    }
    return h;
  };
  const h = t.size("--sp-3") + body({ ...pen, draw: false }) + t.size("--sp-2");
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** Both XIs on a pitch, and a key to what the boxes mean. */
function pitch(pen: Pen, b: PitchBlock, x: number, y: number, w: number): number {
  const { t, ctx } = pen;
  const rows = [...b.sides[0], ...[...b.sides[1]].reverse()];
  const half = b.sides[0].length;
  const shirt = 30 * SCALE;
  const rowH = shirt + t.size("--fs-sm") * 1.4 + t.size("--fs-xs") * LINE + t.size("--sp-2");
  const pad = t.size("--sp-2");
  const pitchH = rows.length * rowH + 2 * pad;
  if (pen.draw) {
    const band = pitchH / rows.length;
    const corner = t.size("--r-lg");
    // No clipping (see layout): the last stripe has round corners of its own.
    const grass = (top: number, h: number, token: string) => {
      roundRect(ctx, x, top, w, h, corner);
      ctx.fillStyle = t.color(token);
      ctx.fill();
    };
    grass(y, pitchH, "--pitch");
    for (let i = 1; i < rows.length; i += 2) {
      const last = i === rows.length - 1;
      if (last) grass(y + i * band, band, "--pitch-stripe");
      ctx.fillStyle = t.color("--pitch-stripe");
      ctx.fillRect(x, y + i * band, w, last ? band / 2 : band);
    }
    // The markings: halfway line, centre circle, a box at each end.
    ctx.strokeStyle = t.color("--on-brand-line");
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.5 * SCALE;
    const middle = y + pitchH / 2;
    const boxW = w * 0.5;
    // In the gap between the keeper's row and the next, so no line runs through a name.
    const deep = pad + rowH;
    ctx.beginPath();
    ctx.moveTo(x, middle);
    ctx.lineTo(x + w, middle);
    ctx.moveTo(x + w / 2 + 40 * SCALE, middle);
    ctx.arc(x + w / 2, middle, 40 * SCALE, 0, 2 * Math.PI);
    for (const [goal, line18] of [[y, y + deep - t.size("--sp-1")], [y + pitchH, y + pitchH - deep]]) {
      ctx.moveTo(x + (w - boxW) / 2, goal);
      ctx.lineTo(x + (w - boxW) / 2, line18);
      ctx.lineTo(x + (w + boxW) / 2, line18);
      ctx.lineTo(x + (w + boxW) / 2, goal);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    const team: TextStyle = { size: t.size("--fs-sm"), weight: 700, color: t.color("--on-color") };
    const inset = t.size("--sp-3");
    line(pen, b.names[0], x + inset, y + inset, w / 4, team);
    line(pen, b.names[1], x + inset, y + pitchH - inset - team.size * LINE, w / 4, team);
    rows.forEach((players, i) => {
      const cell = Math.min(w / Math.max(players.length, 1), 84 * SCALE);
      const gap = (w - cell * players.length) / (players.length + 1);
      // A little space either side of halfway.
      const top = y + pad + i * rowH + (i < half ? 0 : t.size("--sp-1"));
      players.forEach((p, j) => pitchPlayer(pen, p, x + gap * (j + 1) + cell * (j + 0.5), top, cell, shirt));
    });
  }
  const all = rows.flat();
  const key = pitchKey(all.map((p) => p.state));
  const xp = all.some((p) => p.xp);
  if (key.length === 0 && !xp) return pitchH;
  return pitchH + t.size("--sp-2") + stateKey(pen, key, x + w / 2, y + pitchH + t.size("--sp-2"), w, xp ? "Small number: expected points" : undefined, "pitch-key");
}

/** Swatches saying what each kind of points box means, centred on `mid`, on a second line if they don't fit `room`. */
function stateKey(pen: Pen, key: PitchState[], mid: number, y: number, room: number, extra?: string, on: "key" | "pitch-key" = "key"): number {
  const { t } = pen;
  const text: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted") };
  const swatch = 14 * SCALE;
  const space = t.size("--sp-1");
  const gap = t.size("--sp-3");
  const words = measure(pen, text);
  const h = text.size * LINE;
  const items: { state?: PitchState; label: string; w: number }[] = [
    ...key.map((state) => ({ state, label: PITCH_LABELS[state], w: swatch + space + words(PITCH_LABELS[state]) })),
    ...(extra ? [{ label: extra, w: words(extra) }] : []),
  ];
  const lines: (typeof items)[] = [[]];
  const width = (l: typeof items) => l.reduce((a, i) => a + i.w, 0) + gap * Math.max(0, l.length - 1);
  for (const item of items) {
    if (lines.at(-1)!.length > 0 && width([...lines.at(-1)!, item]) > room) lines.push([]);
    lines.at(-1)!.push(item);
  }
  lines.forEach((l, n) => {
    let left = mid - width(l) / 2;
    const top = y + n * (h + space);
    for (const i of l) {
      const at = i.state ? left + swatch + space : left;
      if (i.state) points(pen, i.state, left, top + (h - 10 * SCALE) / 2, swatch, 10 * SCALE, on);
      line(pen, i.label, at, top, i.w + SCALE, text);
      left += i.w + gap;
    }
  });
  return lines.length * h + (lines.length - 1) * space;
}

/**
 * The box behind a player's points: red while he plays, solid once he has,
 * hollow before, dashed if he didn't. Solid is dark on the pitch and grey on a
 * card, where dark would shout.
 */
function points(pen: Pen, state: PitchState, x: number, y: number, w: number, h: number, on: "pitch" | "row" | "key" | "pitch-key", faint = false) {
  const { t, ctx } = pen;
  const radius = t.size("--r-sm");
  const outline = t.color(on === "pitch" ? "--on-color" : "--neutral");
  const solid = t.color(on === "pitch" || on === "pitch-key" ? "--played-pitch" : "--played");
  if (faint) ctx.globalAlpha = 0.7;
  if (state === "waiting") box(pen, x, y, w, h, { stroke: outline, radius });
  else if (state === "bench") box(pen, x, y, w, h, { fill: t.color(on === "pitch" ? "--on-color" : "--surface"), stroke: t.color("--live"), radius });
  else if (state === "off") {
    ctx.setLineDash([3 * SCALE, 2 * SCALE]);
    box(pen, x, y, w, h, { stroke: outline, radius });
    ctx.setLineDash([]);
  }
  else box(pen, x, y, w, h, { fill: state === "playing" ? t.color("--live") : solid, radius });
  ctx.globalAlpha = 1;
}

/** One player: shirt, points (and expected points) over its foot, name. */
function pitchPlayer(pen: Pen, p: CardPlayer, mid: number, y: number, w: number, size: number) {
  const { t } = pen;
  const white = t.color("--on-color");
  const off = p.state === "off";
  if (p.shirt) shirtAt(pen, p.shirt, mid - size / 2, y, size, off ? 0.4 : 1, "--on-color");
  const value: TextStyle = { size: t.size("--fs-sm"), weight: 800, color: white, align: "center" };
  const xp: TextStyle = { size: t.size("--fs-xs"), color: white };
  const boxW = Math.max(measure(pen, value)(p.value) + t.size("--sp-3"), 26 * SCALE);
  const gap = t.size("--sp-1");
  const left = mid - (boxW + (p.xp ? gap + measure(pen, xp)(p.xp) : 0)) / 2;
  const top = y + size - SCALE;
  const boxH = value.size * 1.35;
  points(pen, p.state ?? "played", left, top, boxW, boxH, "pitch");
  // On the bench is a white box, so its number is red.
  line(pen, p.value, left + boxW / 2, top + (boxH - value.size * LINE) / 2, boxW, p.state === "bench" ? { ...value, color: t.color("--live") } : value);
  if (p.xp) line(pen, p.xp, left + boxW + gap, top + (boxH - xp.size * LINE) / 2, w, xp);
  fitted(pen, p.name, mid, top + boxH, w, { size: t.size("--fs-xs"), weight: 600, color: white, align: "center", alpha: off ? 0.7 : 1 });
}

/** A big statement on a card, with an explanation under it. */
function headline(pen: Pen, b: HeadlineBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const body = (p: Pen) => {
    const color = b.tone && b.tone !== "neutral" ? toneColor(t, b.tone) : t.color("--text");
    let h = line(p, b.text, x + w / 2, y + pad, inner, { size: t.size("--fs-xxl"), weight: 800, color, align: "center" });
    if (b.detail) {
      h += t.size("--sp-1");
      h += para(p, b.detail, x + w / 2, y + pad + h, inner, { size: t.size("--fs-md"), color: t.color("--muted"), align: "center" });
    }
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** Tiles in rows, like a .stat-row. Each row is as tall as its tallest tile. */
function stats(pen: Pen, b: StatsBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const cols = b.columns ?? Math.min(b.items.length, 4);
  const gap = t.size("--sp-2");
  const tileW = (w - gap * (cols - 1)) / cols;
  const pad = t.size("--sp-2");
  // Four across is the site's .stat-row; fewer tiles have room for bigger numbers.
  const valueSize = t.size(cols >= 4 ? "--fs-lg" : cols === 3 ? "--fs-xl" : "--fs-xxl");
  let h = b.title ? heading(pen, b.title, x, y, w) + t.size("--sp-2") : 0;
  for (let i = 0; i < b.items.length; i += cols) {
    const items = b.items.slice(i, i + cols);
    const tile = (p: Pen, s: (typeof items)[number], left: number, top: number) => {
      const mid = left + tileW / 2;
      const inner = tileW - 2 * t.size("--sp-1");
      let th = line(p, s.value, mid, top + pad, inner, { size: valueSize, weight: 700, color: t.color("--text"), align: "center" });
      th += para(p, s.label, mid, top + pad + th, inner, { size: t.size("--fs-sm"), color: t.color("--muted"), align: "center" });
      if (s.rank) {
        const color = s.rank.tone === "neutral" ? t.color("--muted") : toneColor(t, s.rank.tone);
        th += t.size("--sp-1");
        th += para(p, s.rank.text, mid, top + pad + th, inner, { size: t.size("--fs-xs"), weight: 600, color, align: "center" });
      }
      return pad + th + pad;
    };
    const rowH = Math.max(...items.map((s) => tile({ ...pen, draw: false }, s, 0, 0)));
    items.forEach((s, j) => {
      const left = x + j * (tileW + gap);
      card(pen, left, y + h, tileW, rowH);
      tile(pen, s, left, y + h);
    });
    h += rowH + (i + cols < b.items.length ? gap : 0);
  }
  return h;
}

/** A card of rows under an optional title. */
function lines(pen: Pen, b: LinesBlock, x: number, y: number, w: number, atLeast = 0): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const body = (p: Pen) => {
    let h = b.title ? heading(p, b.title, x + pad, y + pad, inner) + t.size("--sp-1") : 0;
    for (const r of b.rows) h += row(p, r, x + pad, y + pad + h, inner);
    return h;
  };
  const h = Math.max(atLeast, pad + body({ ...pen, draw: false }) + pad - t.size("--sp-2"));
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** The purple wash behind the viewer's own row, a little wider than the row's text. */
function mineBar(pen: Pen, x: number, y: number, w: number, h: number) {
  const { t } = pen;
  const out = t.size("--sp-2");
  box(pen, x - out, y, w + 2 * out, h, { fill: t.color("--mine"), radius: t.size("--r-md") });
}

/**
 * A table on a card: small capital column labels, then rows with thin lines
 * between them. Number columns are as wide as their widest entry; the name
 * column gets the rest.
 */
function table(pen: Pen, b: TableBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const gap = t.size(b.compact ? "--sp-3" : "--sp-4");
  const size = t.size(b.compact ? "--fs-sm" : "--fs-md");
  const rowH = size * (b.compact ? 1.8 : 1.55);
  const strong = b.strong ?? b.columns.length - 1;
  const head: TextStyle = { size: t.size("--fs-xs"), weight: 700, color: t.color("--muted"), tracking: 0.06 };
  const cell = (c: string | TableCell | undefined): TableCell => (typeof c === "string" ? { text: c } : (c ?? { text: "" }));
  const subStyle: TextStyle = { size: t.size("--fs-xs"), color: t.color("--muted"), align: "right" };
  const subH = subStyle.size * LINE;
  // measure() sets the font when called, so measure each style just before using it.
  const headW = (text: string) => measure(pen, head)(text);
  const numW = (text: string) => measure(pen, { size, weight: 700, color: "" })(text);
  const subW = (text: string) => measure(pen, subStyle)(text);
  // W/D/L chips, sized to the row like the site's .form.
  const chip = size * 1.2;
  const chipGap = 2 * SCALE;
  const chipsW = (n: number) => (n > 0 ? n * chip + (n - 1) * chipGap : 0);
  const cellW = (c: TableCell) => (c.form ? chipsW(c.form.length) : numW(c.text));
  const want = b.columns.map((label, j) =>
    Math.max(headW(label.toUpperCase()), ...b.rows.map((r) => Math.max(cellW(cell(r.cells[j])), subW(cell(r.cells[j]).sub ?? "")))),
  );
  // Everything fits: the name column gets the spare room. Otherwise the name
  // column keeps what it needs (up to a third) and the rest share what's left,
  // cutting long entries short with "…", but never narrower than their label.
  const room = inner - gap * (b.columns.length - 1);
  const others = want.slice(1).reduce((sum, v) => sum + v, 0);
  const nameKeep = Math.min(want[0], room / 3);
  const squeeze = others + nameKeep > room ? (room - nameKeep) / others : 1;
  const floored = want.map((v, j) => (j === 0 ? 0 : Math.max(headW(b.columns[j].toUpperCase()), v * squeeze)));
  // Many columns with long labels can still crowd the names out: then everything shrinks to fit.
  const used = floored.reduce((sum, v) => sum + v, 0);
  const widths = used > room - nameKeep ? floored.map((v) => (v * (room - nameKeep)) / used) : floored;
  const rights: number[] = [];
  let edge = x + pad + inner;
  for (let j = b.columns.length - 1; j >= 1; j--) {
    rights[j] = edge;
    edge -= widths[j] + gap;
  }
  const nameW = edge + gap - (x + pad) - gap;

  const body = (p: Pen) => {
    let h = b.title ? heading(p, b.title, x + pad, y + pad, inner) + t.size("--sp-2") : 0;
    line(p, b.columns[0].toUpperCase(), x + pad, y + pad + h, nameW, head);
    for (let j = 1; j < b.columns.length; j++) line(p, b.columns[j].toUpperCase(), rights[j], y + pad + h, widths[j], { ...head, align: "right" });
    h += head.size * LINE + t.size("--sp-1");
    b.rows.forEach((r, i) => {
      const top = y + pad + h;
      if (p.draw && i > 0 && !r.mine && !b.rows[i - 1].mine) {
        p.ctx.fillStyle = t.color("--line");
        p.ctx.fillRect(x + pad, top, inner, SCALE);
      }
      const hasSub = r.cells.some((c) => typeof c !== "string" && c.sub);
      const thisH = hasSub ? rowH + subH * 0.8 : rowH;
      if (r.mine) mineBar(p, x + pad, top, inner, thisH);
      const textTop = top + (thisH - size * LINE - (hasSub ? subH : 0)) / 2;
      const name = cell(r.cells[0]);
      line(p, name.text, x + pad, textTop, nameW, r.mine ? { size, weight: 700, color: t.color("--mine-text") } : { size, color: t.color("--text") });
      if (name.sub) line(p, name.sub, x + pad, textTop + size * LINE, nameW, { ...subStyle, align: "left" });
      // When only the name has a line under it, the other cells sit in the middle of the row.
      const numTop = name.sub && r.cells.slice(1).every((c) => typeof c === "string" || !c.sub) ? top + (thisH - size * LINE) / 2 : textTop;
      for (let j = 1; j < b.columns.length; j++) {
        const c = cell(r.cells[j]);
        if (c.form) {
          const fills = { W: t.color("--good"), D: t.color("--neutral"), L: t.color("--bad") };
          const chipTop = top + (thisH - chip) / 2;
          c.form.forEach((res, k) => {
            const left = rights[j] - chipsW(c.form!.length) + k * (chip + chipGap);
            box(p, left, chipTop, chip, chip, { fill: fills[res], radius: t.size("--r-sm") });
            const cs: TextStyle = { size: t.size("--fs-xs"), weight: 700, color: t.color("--on-color"), align: "center" };
            line(p, res, left + chip / 2, chipTop + (chip - cs.size * LINE) / 2, chip, cs);
          });
          continue;
        }
        const color = c.tone && c.tone !== "neutral" ? toneColor(t, c.tone) : r.mine ? t.color("--mine-text") : t.color("--text");
        line(p, c.text, rights[j], numTop, widths[j], { size, weight: j === strong || r.mine ? 700 : 400, color, align: "right" });
        if (c.sub) line(p, c.sub, rights[j], textTop + size * LINE, widths[j], subStyle);
      }
      h += thisH;
    });
    if (b.note) {
      h += t.size("--sp-2");
      h += para(p, b.note, x + pad, y + pad + h, inner, { size: t.size("--fs-sm"), color: t.color("--muted") }, 3);
    }
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/**
 * A shaded grid on a card: names down the left, small capital column labels
 * coloured by their tone, then one tinted cell per column with a thin gap
 * between cells, like the odds page's "Every finishing place".
 */
function heat(pen: Pen, b: HeatBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const size = t.size(b.big ? "--fs-sm" : "--fs-xs");
  const nameStyle: TextStyle = { size: t.size("--fs-sm"), color: t.color("--text") };
  const nameW = Math.min(inner * 0.2, Math.max(...b.rows.map((r) => measure(pen, { ...nameStyle, weight: 700 })(r.name))) + t.size("--sp-2"));
  const cellW = (inner - nameW) / b.columns.length;
  const rowH = (b.rowHeight ?? 15) * SCALE;
  const gap = SCALE;
  const headColor = (tone?: ShareTone) => t.color(tone === "good" ? "--good-text" : tone === "bad" ? "--bad-text" : "--muted");

  const body = (p: Pen) => {
    let h = 0;
    b.columns.forEach((c, j) =>
      line(p, c.label.toUpperCase(), x + pad + nameW + cellW * (j + 0.5), y + pad, cellW, {
        size,
        weight: 700,
        color: headColor(c.tone),
        align: "center",
      }),
    );
    h += size * LINE + t.size("--sp-1");
    b.rows.forEach((r) => {
      const top = y + pad + h;
      if (r.mine) mineBar(p, x + pad, top, nameW, rowH);
      line(p, r.name, x + pad, top + (rowH - nameStyle.size * LINE) / 2, nameW - t.size("--sp-1"),
        r.mine ? { ...nameStyle, weight: 700, color: t.color("--mine-text") } : nameStyle);
      r.cells.forEach((c, j) => {
        const left = x + pad + nameW + cellW * j;
        if (p.draw && c.mix > 0) {
          p.ctx.globalAlpha = Math.min(1, c.mix);
          p.ctx.fillStyle = toneFill(t, c.tone);
          p.ctx.fillRect(left + gap / 2, top + gap / 2, cellW - gap, rowH - gap);
          p.ctx.globalAlpha = 1;
        }
        if (!c.text) return;
        const hot = c.mix >= 0.55;
        line(p, c.text, left + cellW / 2, top + (rowH - size * LINE) / 2, cellW - gap, {
          size,
          weight: hot ? 700 : 400,
          color: hot ? t.color("--on-color") : c.tiny ? t.color("--muted") : t.color("--text"),
          align: "center",
        });
      });
      h += rowH;
    });
    if (b.note) {
      h += t.size("--sp-2");
      h += para(p, b.note, x + pad, y + pad + h, inner, { size: t.size("--fs-sm"), color: t.color("--muted") }, 3);
    }
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** Leaderboard cards with bars, in a grid under group headings. */
function boards(pen: Pen, b: BoardsBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const gap = t.size("--sp-3");
  const colW = (w - gap * (b.columns - 1)) / b.columns;
  // Lay the groups out in rows of cards first.
  const rows: { title: string; boards: Board[]; col: number }[][] = [[]];
  let col = 0;
  for (const g of b.groups) {
    if (col + g.boards.length > b.columns && col > 0) {
      rows.push([]);
      col = 0;
    }
    rows[rows.length - 1].push({ ...g, col });
    col += g.boards.length;
  }
  let h = 0;
  rows.forEach((row, i) => {
    if (i > 0) h += t.size("--sp-4");
    const headH = Math.max(...row.map((g) => heading({ ...pen, draw: false }, g.title, 0, 0, w)));
    const cardH = Math.max(...row.flatMap((g) => g.boards.map((bd) => board({ ...pen, draw: false }, bd, 0, 0, colW, 0))));
    for (const g of row) {
      const left = x + g.col * (colW + gap);
      heading(pen, g.title, left, y + h, g.boards.length * (colW + gap) - gap);
      g.boards.forEach((bd, j) => board(pen, bd, left + j * (colW + gap), y + h + headH + t.size("--sp-2"), colW, cardH));
    }
    h += headH + t.size("--sp-2") + cardH;
  });
  return h;
}

/** One leaderboard card: title, hint, then name, bar and number per row. `height` 0 only measures. */
function board(pen: Pen, b: Board, x: number, y: number, w: number, height: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const size = t.size("--fs-sm");
  const rowH = size * 1.9;
  const nameStyle: TextStyle = { size, color: t.color("--text") };
  const valueStyle: TextStyle = { size, weight: 700, color: t.color("--text"), align: "right" };
  // Names get what the longest needs (up to half), so "Ruairi G" and "Ruairi M" stay apart.
  const nameW = Math.min(inner * 0.5, Math.max(...b.rows.map((r) => measure(pen, { ...nameStyle, weight: 700 })(r.label)), 0) + t.size("--sp-3"));
  const valueW = Math.max(...b.rows.map((r) => measure(pen, valueStyle)(r.value)), 0) + t.size("--sp-2");
  const barX = x + pad + nameW;
  const barW = inner - nameW - valueW;
  const barH = t.size("--sp-2");
  const body = (p: Pen) => {
    let h = line(p, b.title, x + pad, y + pad, inner, { size: t.size("--fs-md"), weight: 700, color: t.color("--text") });
    if (b.hint) h += line(p, b.hint, x + pad, y + pad + h, inner, { size: t.size("--fs-xs"), color: t.color("--muted") });
    h += t.size("--sp-2");
    for (const r of b.rows) {
      const top = y + pad + h;
      if (r.mine) mineBar(p, x + pad, top, inner, rowH);
      const mid = top + (rowH - size * LINE) / 2;
      line(p, r.label, x + pad, mid, nameW - t.size("--sp-2"), r.mine ? { ...nameStyle, weight: 700, color: t.color("--mine-text") } : nameStyle);
      const by = top + (rowH - barH) / 2;
      box(p, barX, by, barW, barH, { fill: t.color("--line"), radius: barH / 2 });
      if (r.fill > 0) {
        const fw = Math.max(barH, barW * Math.min(1, r.fill));
        box(p, barX, by, fw, barH, { fill: t.color(r.mine ? "--mine-edge" : "--good"), radius: barH / 2 });
      }
      line(p, r.value, x + pad + inner, mid, valueW, valueStyle);
      h += rowH;
    }
    return h;
  };
  const h = Math.max(height, pad + body({ ...pen, draw: false }) + pad);
  if (height > 0) {
    card(pen, x, y, w, h);
    body(pen);
  }
  return h;
}

/** Stacks of blocks side by side. Returns the tallest stack's height. */
function columns(pen: Pen, b: ColumnsBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const gap = t.size("--sp-4");
  const weights = b.weights ?? b.columns.map(() => 1);
  const total = weights.reduce((a, c) => a + c, 0);
  const room = w - gap * (b.columns.length - 1);
  // Two lists next to each other get cards of the same height, however many rows each has.
  const alone = b.columns.every((c) => c.length === 1 && c[0].kind === "lines");
  const tallest = alone ? Math.max(...b.columns.map((c, i) => lines({ ...pen, draw: false }, c[0] as LinesBlock, 0, 0, (room * weights[i]) / total))) : 0;
  let left = x;
  return Math.max(
    0,
    ...b.columns.map((stack, i) => {
      if (alone) {
        const listW = (room * weights[i]) / total;
        const from = left;
        left += listW + gap;
        return lines(pen, stack[0] as LinesBlock, from, y, listW, tallest);
      }
      const colW = (room * weights[i]) / total;
      const at = left;
      left += colW + gap;
      let h = 0;
      stack.forEach((child, j) => {
        if (j > 0) h += t.size("--sp-3");
        h += block(pen, child, at, y + h, colW);
      });
      return h;
    }),
  );
}

/** Rows of pills with a label on the left, on one card. */
function pills(pen: Pen, b: PillsBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const size = t.size("--fs-sm");
  const labelStyle: TextStyle = { size, weight: 700, color: t.color("--text") };
  const labelW = Math.max(...b.rows.map((r) => measure(pen, labelStyle)(r.label))) + t.size("--sp-4");
  const pillH = size * 2;
  const padX = t.size("--sp-3");
  const space = t.size("--sp-2");
  const nameStyle: TextStyle = { size, weight: 600, color: t.color("--text") };
  const numStyle: TextStyle = { size, weight: 700, color: toneColor(t, b.tone) };
  const body = (p: Pen) => {
    let h = b.title ? heading(p, b.title, x + pad, y + pad, inner) + t.size("--sp-2") : 0;
    b.rows.forEach((r, i) => {
      if (i > 0) h += t.size("--sp-2");
      line(p, r.label, x + pad, y + pad + h + (pillH - size * LINE) / 2, labelW, labelStyle);
      let px = 0;
      let lineTop = h;
      for (const pl of r.pills) {
        const nameW = measure(p, pl.mine ? { ...nameStyle, weight: 700 } : nameStyle)(pl.label);
        const numW = measure(p, numStyle)(pl.value);
        const pw = padX + nameW + t.size("--sp-1") + numW + padX;
        if (px > 0 && px + pw > inner - labelW) {
          px = 0;
          lineTop += pillH + space;
        }
        const left = x + pad + labelW + px;
        const top = y + pad + lineTop;
        box(p, left, top, pw, pillH, {
          fill: t.color(pl.mine ? "--mine" : "--bg"),
          stroke: t.color(pl.mine ? "--mine-edge" : "--line"),
          radius: pillH / 2,
        });
        const ty = top + (pillH - size * LINE) / 2;
        line(p, pl.label, left + padX, ty, nameW + 1, pl.mine ? { ...nameStyle, weight: 700, color: t.color("--mine-text") } : nameStyle);
        line(p, pl.value, left + padX + nameW + t.size("--sp-1"), ty, numW + 1, numStyle);
        px += pw + space;
      }
      h = lineTop + pillH;
    });
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  body(pen);
  return h;
}

/** "Last five" and W/D/L chips on one card. */
function form(pen: Pen, b: FormBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  // The site's .form: 20px chips, 3px apart.
  const chip = 20 * SCALE;
  const gap = 3 * SCALE;
  const h = chip + 2 * t.size("--sp-3");
  card(pen, x, y, w, h);
  const labelStyle: TextStyle = { size: t.size("--fs-md"), weight: 600, color: t.color("--text") };
  line(pen, b.label, x + pad, y + (h - labelStyle.size * LINE) / 2, w / 2, labelStyle);
  const fills = { W: t.color("--good"), D: t.color("--neutral"), L: t.color("--bad") };
  b.results.forEach((r, i) => {
    const left = x + w - pad - (b.results.length - i) * chip - (b.results.length - 1 - i) * gap;
    const top = y + t.size("--sp-3");
    box(pen, left, top, chip, chip, { fill: fills[r], radius: t.size("--r-sm") });
    const s: TextStyle = { size: t.size("--fs-sm"), weight: 700, color: t.color("--on-color"), align: "center" };
    line(pen, r, left + chip / 2, top + (chip - s.size * LINE) / 2, chip, s);
  });
  return h;
}

/** A share as the site shows it: "<1%", ">99%", else a whole number. */
function pct(p: number): string {
  if (p < 0.005) return "<1%";
  if (p > 0.995) return ">99%";
  return `${Math.round(p * 100)}%`;
}

const BAND_NAMES = ["Prizes", "Prize race", "Mid table", "Danger", "Forfeit zone"];

/**
 * The season tracker chart, drawn like the site's: bands painted top down
 * (each one as "everything below its upper edge"), everyone's lines faint,
 * theirs on top with a marker on the chosen week.
 */
function tracker(pen: Pen, b: TrackerBlock, x: number, y: number, w: number): number {
  const { t, ctx } = pen;
  const pad = t.size("--sp-3");
  const chartH = (b.height ?? 200) * SCALE;
  const h = chartH + 2 * pad;
  card(pen, x, y, w, h);
  if (!pen.draw) return h;

  const axisL = 26 * SCALE;
  const axisB = 18 * SCALE;
  const x0 = x + pad + axisL;
  const x1 = x + w - pad;
  const y0 = y + pad;
  const y1 = y + pad + chartH - axisB;
  const X = (e: number) => x0 + (e / b.stop) * (x1 - x0);
  const clamp = (p: number) => Math.max(0, Math.min(b.top, p));
  const Y = (p: number) => y0 + (1 - clamp(p) / b.top) * (y1 - y0);
  const step = (X(1) - X(0)) / 2;

  const steps = (k: number) => {
    ctx.beginPath();
    b.edges.forEach((edge, i) => {
      const e = i + 1;
      const a = e === 1 ? x0 : X(e) - step;
      const z = e === b.stop ? x1 : X(e) + step;
      const yy = Y(edge[k]);
      if (i === 0) ctx.moveTo(a, yy);
      else ctx.lineTo(a, yy);
      ctx.lineTo(z, yy);
    });
  };

  // Prizes is the base; each band below covers the rest.
  ctx.fillStyle = t.color("--surface");
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = t.color("--good");
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.globalAlpha = 1;
  const fills = [t.color("--good-bg"), t.color("--surface"), t.color("--warn-bg"), t.color("--bad-bg")];
  [3, 2, 1, 0].forEach((k, i) => {
    steps(k);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x0, y1);
    ctx.closePath();
    ctx.fillStyle = fills[i];
    ctx.fill();
  });
  ctx.lineWidth = 1.5 * SCALE;
  steps(3);
  ctx.strokeStyle = t.color("--good");
  ctx.stroke();
  steps(0);
  ctx.strokeStyle = t.color("--bad");
  ctx.setLineDash([4 * SCALE, 3 * SCALE]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Axes.
  const axis: TextStyle = { size: 10 * SCALE, color: t.color("--muted"), align: "right" };
  for (const v of [0, b.top / 2, b.top]) line(pen, String(v), x0 - 4 * SCALE, Y(v) - axis.size * LINE * 0.5, axisL, axis);
  const marks = [1, Math.round(b.stop / 4), Math.round(b.stop / 2), Math.round((3 * b.stop) / 4), b.stop];
  for (const e of marks) line(pen, e === 1 ? "GW1" : String(e), X(e), y1 + 3 * SCALE, 40 * SCALE, { ...axis, align: "center" });

  // Band names, where each band is roomiest over a few weeks.
  const range = (zone: number, i: number): [number, number] => {
    const [a, c, r, p] = b.edges[i].map(clamp);
    return ([[p, b.top], [r, p], [c, r], [a, c], [0, a]] as [number, number][])[zone];
  };
  const labelColors = [t.color("--good-text"), t.color("--good-text"), t.color("--muted"), t.color("--warn-text"), t.color("--bad-text")];
  const minRoom = (b.top / (y1 - y0)) * 16 * SCALE;
  BAND_NAMES.forEach((name, zone) => {
    let best = { e: 0, room: 0, mid: 0 };
    // Right of the chosen week, so names never sit on anyone's line.
    for (let e = Math.max(4, b.gw + 4); e <= b.stop - 4; e++) {
      const room = Math.min(...[-3, 0, 3].map((d) => range(zone, e - 1 + d)).map(([lo, hi]) => hi - lo));
      if (room >= best.room) {
        const [lo, hi] = range(zone, e - 1);
        best = { e, room, mid: (lo + hi) / 2 };
      }
    }
    if (best.room < minRoom) return;
    const s: TextStyle = { size: 11 * SCALE, weight: 700, color: labelColors[zone], align: "center" };
    line(pen, name, X(best.e), Y(best.mid) - s.size * LINE * 0.5, 90 * SCALE, s);
  });

  // Everyone else, the chosen week, then them.
  const path = (pts: number[]) => {
    ctx.beginPath();
    pts.forEach((p, e) => (e === 0 ? ctx.moveTo(X(e), Y(p)) : ctx.lineTo(X(e), Y(p))));
  };
  ctx.lineWidth = 1.2 * SCALE;
  ctx.strokeStyle = t.color("--muted");
  ctx.globalAlpha = 0.3;
  for (const o of b.others) {
    path(o);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(X(b.gw), y0);
  ctx.lineTo(X(b.gw), y1);
  ctx.lineWidth = SCALE;
  ctx.setLineDash([2 * SCALE, 3 * SCALE]);
  ctx.stroke();
  ctx.setLineDash([]);
  const color = t.color(b.mine ? "--series-1" : "--series-2");
  path(b.line);
  ctx.lineWidth = 2.5 * SCALE;
  ctx.strokeStyle = color;
  ctx.stroke();
  b.line.forEach((p, e) => {
    if (e === 0) return;
    ctx.beginPath();
    ctx.arc(X(e), Y(p), (e === b.gw ? 5 : 2.5) * SCALE, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    if (e === b.gw) {
      ctx.lineWidth = 2 * SCALE;
      ctx.strokeStyle = t.color("--surface");
      ctx.stroke();
    }
  });
  return h;
}

/**
 * A small table: Top 3 / Mid table / Bottom 4 across, one row per bar, each
 * row with its green / grey / red bar underneath. The main row is bigger.
 */
function outcome(pen: Pen, b: OutcomeBlock, x: number, y: number, w: number): number {
  const { t } = pen;
  const pad = t.size("--sp-4");
  const inner = w - 2 * pad;
  const labelW = 0;
  const colW = inner / 3;
  const cols: [string, string][] = [
    ["Top 3", "--good-text"],
    ["Mid table", "--text"],
    ["Bottom 4", "--bad-text"],
  ];
  const body = (p: Pen) => {
    let h = 0;
    const head: TextStyle = { size: t.size("--fs-sm"), weight: 600, color: t.color("--muted"), align: "center" };
    cols.forEach(([label], i) => line(p, label, x + pad + labelW + colW * (i + 0.5), y + pad, colW, head));
    h += head.size * LINE + t.size("--sp-2");
    b.bars.forEach((bar, i) => {
      if (i > 0) h += t.size("--sp-3");
      const mid = Math.max(0, 1 - bar.top - bar.bottom);
      const num = t.size(bar.main ? "--fs-xl" : "--fs-md");
      const rowH = num * LINE;
      const title: TextStyle = { size: t.size(bar.main ? "--fs-md" : "--fs-sm"), weight: 700, color: t.color(bar.main ? "--text" : "--muted") };
      h += line(p, bar.title, x + pad, y + pad + h, inner, title);
      [bar.top, mid, bar.bottom].forEach((share, c) => {
        line(p, pct(share), x + pad + labelW + colW * (c + 0.5), y + pad + h, colW, {
          size: num,
          weight: 700,
          color: t.color(cols[c][1]),
          align: "center",
        });
      });
      h += rowH + t.size("--sp-1");
      const barH = (bar.main ? 14 : 10) * SCALE;
      if (p.draw) {
        const { ctx } = p;
        ctx.save();
        roundRect(ctx, x + pad, y + pad + h, inner, barH, barH / 2);
        ctx.clip();
        let left = x + pad;
        for (const [share, token] of [[bar.top, "--good"], [mid, "--neutral"], [bar.bottom, "--bad"]] as [number, string][]) {
          ctx.fillStyle = t.color(token);
          ctx.fillRect(left, y + pad + h, inner * share, barH);
          left += inner * share;
        }
        ctx.restore();
      }
      h += barH;
    });
    if (b.footnote) {
      h += t.size("--sp-3");
      h += para(p, b.footnote, x + pad, y + pad + h, inner, { size: t.size("--fs-sm"), color: t.color("--muted") }, 3);
    }
    return h;
  };
  const h = pad + body({ ...pen, draw: false }) + pad;
  card(pen, x, y, w, h);
  body(pen);
  return h;
}
