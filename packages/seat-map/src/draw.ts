import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import {
  curvedFeaturePoints,
  parseVenueSeatId,
  seatRadius,
  seatSector,
  sectorOutlines,
  sectorTitle,
  type SectorOutline,
} from '@eventflow/event-contracts';
import {
  categoryColor,
  categoryPalette,
  HELD_COLOR,
  paletteColors,
  sectorAvailability,
  sectorSummaries,
  SOLD_COLOR,
  SOLD_OUT_COLOR,
} from './presentation.js';
import type { MapSeat, Point, Rect, VenueMapViewProps, Viewport } from './types.js';

export type SceneState = {
  props: VenueMapViewProps;
  view: Viewport;
  preview?: { ids: string[]; delta: Point };
  box?: Rect;
  /** Settore sotto il puntatore nella mappa generale: la sua forma si illumina. */
  hover?: string;
};

type LabelNode = { node: Container; width: number; height: number };
/**
 * Etichetta di un settore in due versioni: corta (solo il nome) e completa (nome e posti
 * liberi). La completa si vede al passaggio del mouse, oppure sempre se il settore è esaurito.
 */
type Label = {
  id: string;
  open: boolean;
  outline: SectorOutline;
  short: LabelNode;
  full: LabelNode;
};
type World = {
  world: Container;
  nodes: Map<string, Container>;
  box: Graphics;
  /** Solo nella mappa generale. */
  outlines: Map<string, SectorOutline>;
  highlight?: Graphics;
  labels: Label[];
};

const STAGE_COLOR = 0x64748b;
const OFF_COLOR = 0xdde3ea;
const SECTOR_COLOR = 0x2563eb;
const HOVER_COLOR = 0x1d4ed8;

function seatColor(info: MapSeat | undefined, colors: Map<string, number>) {
  if (info?.state === 'LIBERO')
    return colors.get(info.categoryId) ?? categoryColor(info.categoryId);
  if (info?.state === 'RISERVATO') return HELD_COLOR;
  if (info?.state === 'VENDUTO') return SOLD_COLOR;
  return OFF_COLOR;
}

const flat = (points: readonly Point[]) => points.flatMap((point) => [point.x, point.y]);
/** Spessore del bordo in proporzione al settore, così resta visibile a ogni ingrandimento. */
const outlineWidth = (outline: SectorOutline) =>
  Math.min(24, Math.max(3, Math.max(outline.bounds.width, outline.bounds.height) / 160));

function drawFeatures(world: Container, props: VenueMapViewProps) {
  for (const feature of props.map.features) {
    const curved = feature.shape === 'curved';
    const graphic = new Graphics();
    if (curved) graphic.poly(flat(curvedFeaturePoints(feature)));
    else graphic.roundRect(feature.x, feature.y, feature.width, feature.height, 5);
    graphic
      .fill({
        color:
          feature.kind === 'stage' ? STAGE_COLOR : feature.kind === 'aisle' ? 0xe2e8f0 : 0xdbeafe,
        alpha: feature.kind === 'sector' ? 0.35 : 1,
      })
      .stroke({ color: 0x94a3b8, width: 1 });
    world.addChild(graphic);
    const label = new Text({
      text: feature.label,
      style: {
        fontFamily: 'sans-serif',
        fontSize: curved ? Math.max(16, Math.min(40, feature.height / 4)) : 14,
        fontWeight: curved ? 'bold' : 'normal',
        letterSpacing: curved ? 2 : 0,
        fill: feature.kind === 'stage' ? 0xffffff : 0x334155,
        wordWrap: true,
        wordWrapWidth: Math.max(20, feature.width - 8),
      },
    });
    label.anchor.set(0.5);
    // Nel palco curvo il centro visivo è più in alto, verso il lato dritto.
    label.position.set(
      feature.x + feature.width / 2,
      feature.y + feature.height * (curved ? 0.4 : 0.5),
    );
    world.addChild(label);
  }
}

/**
 * Riquadro bianco con una o più righe di testo. Resta sempre della stessa grandezza sullo
 * schermo, a qualsiasi ingrandimento (vedi `paint`).
 */
function labelNode(lines: string[], open: boolean): LabelNode {
  const text = new Text({
    text: lines.join('\n'),
    style: {
      fontFamily: 'sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      align: 'center',
      lineHeight: 17,
      fill: open ? 0x1e3a8a : 0x334155,
    },
  });
  text.anchor.set(0.5);
  const width = text.width + 14,
    height = text.height + 6;
  const background = new Graphics()
    .roundRect(-width / 2, -height / 2, width, height, 6)
    .fill({ color: 0xffffff, alpha: 0.88 })
    .stroke({ color: open ? 0x93c5fd : 0xcbd5e1, width: 1 });
  const node = new Container();
  node.addChild(background, text);
  return { node, width, height };
}

/** L'etichetta entra nel settore, alla grandezza attuale della piantina. */
const labelFits = (outline: SectorOutline, label: LabelNode, scale: number) =>
  outline.bounds.width * scale >= label.width * 0.9 &&
  outline.bounds.height * scale >= label.height * 1.2;

function buildOverview(world: Container, props: VenueMapViewProps, dot: Texture): World {
  const outlines = sectorOutlines(props.map);
  const summaries = new Map(sectorSummaries(props).map((summary) => [summary.id, summary]));
  const free = (id: string) => {
    const summary = summaries.get(id);
    return props.edit ? (summary?.total ?? 0) > 0 : (summary?.available ?? 0) > 0;
  };
  // Forme dei settori, sotto i posti.
  for (const [id, outline] of outlines) {
    const open = free(id);
    const color = open ? SECTOR_COLOR : SOLD_OUT_COLOR;
    world.addChild(
      new Graphics()
        .poly(flat(outline.points))
        .fill({ color, alpha: open ? 0.07 : 0.12 })
        .stroke({ color, width: outlineWidth(outline), alpha: 0.55, join: 'round' }),
    );
  }
  const highlight = new Graphics();
  world.addChild(highlight);
  // I posti come pallini colorati per categoria: uno sprite per posto, tutti con la stessa
  // texture, così anche 20.000 posti si disegnano in fretta.
  const dots = new Container({ isRenderGroup: true });
  const colors = paletteColors(categoryPalette(props.seats));
  const metadata = new Map(props.seats.map((seat) => [seat.seatId, seat]));
  for (const seat of props.map.seats) {
    const sprite = new Sprite(dot);
    sprite.anchor.set(0.5);
    sprite.position.set(seat.x, seat.y);
    sprite.width = sprite.height = seatRadius * 1.7;
    sprite.tint = seatColor(metadata.get(seat.seatId), colors);
    dots.addChild(sprite);
  }
  world.addChild(dots);
  const labels: Label[] = [];
  for (const [id, outline] of outlines) {
    const summary = summaries.get(id);
    if (!summary) continue;
    const open = free(id);
    const title = sectorTitle(summary.label);
    const short = labelNode([title], open);
    const full = labelNode([title, sectorAvailability(summary, props.edit)], open);
    for (const part of [short, full]) {
      part.node.position.set(outline.label.x, outline.label.y);
      world.addChild(part.node);
    }
    // L'etichetta completa, più grande, sta sopra le etichette corte dei settori vicini.
    full.node.zIndex = 1;
    labels.push({ id, open, outline, short, full });
  }
  const box = new Graphics();
  world.addChild(box);
  return { world, nodes: new Map(), box, outlines, highlight, labels };
}

function buildWorld(props: VenueMapViewProps, dot: Texture): World {
  // Pan/zoom changes one GPU transform instead of every seat's world transform.
  const world = new Container({ isRenderGroup: true });
  const nodes = new Map<string, Container>();
  world.addChild(
    new Graphics()
      .rect(0, 0, props.map.width, props.map.height)
      .fill(0xf8fafc)
      .stroke({ color: 0xcbd5e1, width: 1 }),
  );
  drawFeatures(world, props);
  if (props.overview) return buildOverview(world, props, dot);
  const focusOutline = props.focus ? sectorOutlines(props.map).get(props.focus) : undefined;
  if (focusOutline) {
    const sector = props.map.sectors?.find((s) => s.id === props.focus);
    world.addChild(
      new Graphics()
        .poly(flat(focusOutline.points))
        .stroke({ color: SECTOR_COLOR, width: 2, join: 'round' }),
    );
    const title = new Text({
      text: sectorTitle(sector?.label ?? props.focus ?? ''),
      style: { fontFamily: 'sans-serif', fontSize: 18, fontWeight: 'bold', fill: 0x1e3a8a },
    });
    title.position.set(focusOutline.bounds.x + 12, focusOutline.bounds.y + 8);
    world.addChild(title);
  }
  const colors = paletteColors(categoryPalette(props.seats));
  const metadata = new Map(props.seats.map((seat) => [seat.seatId, seat]));
  const selected = new Set(props.selectedIds);
  for (const seat of props.map.seats) {
    if (props.focus && seatSector(seat.seatId) !== props.focus) continue;
    const info = metadata.get(seat.seatId);
    const group = new Container();
    group.position.set(seat.x, seat.y);
    group.rotation = (seat.rotation * Math.PI) / 180;
    const available = info?.state === 'LIBERO';
    const graphic = new Graphics()
      .circle(0, 0, seatRadius)
      .fill(seatColor(info, colors))
      .stroke({
        color: selected.has(seat.seatId) ? 0x0f172a : 0xffffff,
        width: selected.has(seat.seatId) ? 4 : 1,
      });
    graphic.moveTo(-6, -10).lineTo(6, -10).stroke({ color: 0xffffff, width: 2 });
    if (info?.state === 'VENDUTO' || info?.state === 'DISATTIVATO')
      graphic
        .moveTo(-5, -4)
        .lineTo(5, 4)
        .moveTo(5, -4)
        .lineTo(-5, 4)
        .stroke({ color: 0xffffff, width: 1.5 });
    group.addChild(graphic);
    const number = new Text({
      text: String(info?.number ?? parseVenueSeatId(seat.seatId)?.number ?? ''),
      style: {
        fontFamily: 'sans-serif',
        fontSize: 10,
        fontWeight: 'bold',
        fill: available ? 0xffffff : 0x0f172a,
      },
    });
    number.anchor.set(0.5);
    number.y = 3;
    group.addChild(number);
    world.addChild(group);
    nodes.set(seat.seatId, group);
  }
  const box = new Graphics();
  world.addChild(box);
  return { world, nodes, box, outlines: new Map(), labels: [] };
}

/** Reuse seat/text objects while panning, zooming and previewing a group drag. */
export function createScene(stage: Container, dot: Texture): (state: SceneState) => void {
  let scene: World | undefined;
  let previous: VenueMapViewProps | undefined;
  let previousMoving = new Set<string>();
  let hadBox = false;
  let hovered: string | undefined;
  return (state) => {
    const { props, view } = state;
    if (
      !scene ||
      previous?.map !== props.map ||
      previous.seats !== props.seats ||
      previous.selectedIds !== props.selectedIds ||
      previous.focus !== props.focus ||
      previous.overview !== props.overview ||
      previous.edit !== props.edit
    ) {
      for (const child of stage.removeChildren()) child.destroy({ children: true });
      scene = buildWorld(props, dot);
      stage.addChild(scene.world);
      previous = props;
      previousMoving = new Set();
      hadBox = false;
      hovered = undefined;
    }
    scene.world.position.set(view.x, view.y);
    scene.world.scale.set(view.scale);
    const hover = state.hover && scene.outlines.has(state.hover) ? state.hover : undefined;
    // Le etichette dei settori restano della stessa grandezza sullo schermo. Di solito mostrano
    // solo il nome, così non coprono i posti; i posti liberi compaiono al passaggio del mouse
    // (sempre, se il settore è esaurito). Se il settore è troppo piccolo, l'etichetta si
    // nasconde, tranne quella del settore sotto il mouse.
    for (const label of scene.labels) {
      const pointed = label.id === hover;
      const showFull =
        (pointed || !label.open) && (pointed || labelFits(label.outline, label.full, view.scale));
      label.full.node.visible = showFull;
      label.short.node.visible = !showFull && labelFits(label.outline, label.short, view.scale);
      label.full.node.scale.set(1 / view.scale);
      label.short.node.scale.set(1 / view.scale);
    }
    if (scene.highlight && hover !== hovered) {
      scene.highlight.clear();
      const outline = hover ? scene.outlines.get(hover) : undefined;
      if (outline)
        scene.highlight
          .poly(flat(outline.points))
          .fill({ color: HOVER_COLOR, alpha: 0.16 })
          .stroke({ color: HOVER_COLOR, width: outlineWidth(outline) * 2, join: 'round' });
      hovered = hover;
    }
    const moving = new Set(state.preview?.ids);
    if (moving.size || previousMoving.size) {
      for (const seat of props.map.seats) {
        if (!moving.has(seat.seatId) && !previousMoving.has(seat.seatId)) continue;
        const delta = moving.has(seat.seatId) ? state.preview?.delta : undefined;
        scene.nodes
          .get(seat.seatId)
          ?.position.set(seat.x + (delta?.x ?? 0), seat.y + (delta?.y ?? 0));
      }
    }
    previousMoving = moving;
    // Clearing even an empty Graphics invalidates its group's cached render instructions.
    if (state.box || hadBox) scene.box.clear();
    if (state.box)
      scene.box
        .rect(state.box.x, state.box.y, state.box.width, state.box.height)
        .fill({ color: 0x2563eb, alpha: 0.1 })
        .stroke({ color: 0x2563eb, width: 1.5 / view.scale });
    hadBox = Boolean(state.box);
  };
}
