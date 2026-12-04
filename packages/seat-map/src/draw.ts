import { Container, Graphics, Text } from 'pixi.js';
import { parseVenueSeatId, seatRadius, sectorBounds, seatSector } from '@eventflow/event-contracts';
import { categoryColor, sectorSummaries } from './presentation.js';
import type { Point, Rect, VenueMapViewProps, Viewport } from './types.js';

export type SceneState = {
  props: VenueMapViewProps;
  view: Viewport;
  preview?: { ids: string[]; delta: Point };
  box?: Rect;
};

function buildWorld(props: VenueMapViewProps): {
  world: Container;
  nodes: Map<string, Container>;
  box: Graphics;
} {
  // Pan/zoom changes one GPU transform instead of every seat's world transform.
  const world = new Container({ isRenderGroup: true });
  const nodes = new Map<string, Container>();
  const background = new Graphics()
    .rect(0, 0, props.map.width, props.map.height)
    .fill(0xf8fafc)
    .stroke({ color: 0xcbd5e1, width: 1 });
  world.addChild(background);
  for (const feature of props.map.features) {
    const graphic = new Graphics()
      .roundRect(feature.x, feature.y, feature.width, feature.height, 5)
      .fill({
        color: feature.kind === 'stage' ? 0x334155 : feature.kind === 'aisle' ? 0xe2e8f0 : 0xdbeafe,
        alpha: feature.kind === 'sector' ? 0.35 : 1,
      })
      .stroke({ color: 0x94a3b8, width: 1 });
    world.addChild(graphic);
    const label = new Text({
      text: feature.label,
      style: {
        fontFamily: 'sans-serif',
        fontSize: 14,
        fill: feature.kind === 'stage' ? 0xffffff : 0x334155,
        wordWrap: true,
        wordWrapWidth: Math.max(20, feature.width - 8),
      },
    });
    label.anchor.set(0.5);
    label.position.set(feature.x + feature.width / 2, feature.y + feature.height / 2);
    world.addChild(label);
  }
  const bounds = sectorBounds(props.map);
  if (props.overview) {
    // Mappa generale: un riquadro per settore, colorato in base ai posti liberi.
    for (const sector of sectorSummaries(props)) {
      const rect = bounds.get(sector.id);
      if (!rect) continue;
      const free = props.edit ? sector.total > 0 : sector.available > 0;
      world.addChild(
        new Graphics()
          .roundRect(rect.x, rect.y, rect.width, rect.height, 12)
          .fill({ color: free ? 0x2563eb : 0x94a3b8, alpha: free ? 0.18 : 0.25 })
          .stroke({ color: free ? 0x2563eb : 0x64748b, width: 3 }),
      );
      const label = new Text({
        text: `${sector.label}
${
  props.edit
    ? `${sector.total} posti`
    : sector.available
      ? `${sector.available} liberi su ${sector.total}`
      : 'Esaurito'
}`,
        style: {
          fontFamily: 'sans-serif',
          fontSize: Math.max(18, Math.min(rect.width, rect.height) / 7),
          fontWeight: 'bold',
          align: 'center',
          fill: free ? 0x1e3a8a : 0x334155,
          wordWrap: true,
          wordWrapWidth: Math.max(40, rect.width - 16),
        },
      });
      label.anchor.set(0.5);
      label.position.set(rect.x + rect.width / 2, rect.y + rect.height / 2);
      world.addChild(label);
    }
    const box = new Graphics();
    world.addChild(box);
    return { world, nodes: new Map(), box };
  }
  const focusRect = props.focus ? bounds.get(props.focus) : undefined;
  if (focusRect) {
    const sector = props.map.sectors?.find((s) => s.id === props.focus);
    world.addChild(
      new Graphics()
        .roundRect(focusRect.x, focusRect.y, focusRect.width, focusRect.height, 12)
        .stroke({ color: 0x2563eb, width: 2 }),
    );
    const title = new Text({
      text: `Settore ${sector?.label ?? props.focus}`,
      style: { fontFamily: 'sans-serif', fontSize: 18, fontWeight: 'bold', fill: 0x1e3a8a },
    });
    title.position.set(focusRect.x + 12, focusRect.y + 8);
    world.addChild(title);
  }
  const metadata = new Map(props.seats.map((seat) => [seat.seatId, seat]));
  const selected = new Set(props.selectedIds);
  for (const seat of props.map.seats) {
    if (props.focus && seatSector(seat.seatId) !== props.focus) continue;
    const info = metadata.get(seat.seatId);
    const group = new Container();
    group.position.set(seat.x, seat.y);
    group.rotation = (seat.rotation * Math.PI) / 180;
    const available = info?.state === 'AVAILABLE';
    const color = available
      ? categoryColor(info.categoryId)
      : info?.state === 'HELD'
        ? 0xf59e0b
        : info?.state === 'SOLD'
          ? 0x64748b
          : 0xcbd5e1;
    const graphic = new Graphics()
      .circle(0, 0, seatRadius)
      .fill(color)
      .stroke({
        color: selected.has(seat.seatId) ? 0x0f172a : 0xffffff,
        width: selected.has(seat.seatId) ? 4 : 1,
      });
    graphic.moveTo(-6, -10).lineTo(6, -10).stroke({ color: 0xffffff, width: 2 });
    if (info?.state === 'SOLD' || info?.state === 'DISABLED')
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
  return { world, nodes, box };
}

/** Reuse seat/text objects while panning, zooming and previewing a group drag. */
export function createScene(stage: Container): (state: SceneState) => void {
  let scene: ReturnType<typeof buildWorld> | undefined;
  let previous: VenueMapViewProps | undefined;
  let previousMoving = new Set<string>();
  let hadBox = false;
  return (state) => {
    const { props, view } = state;
    if (
      !scene ||
      previous?.map !== props.map ||
      previous.seats !== props.seats ||
      previous.selectedIds !== props.selectedIds ||
      previous.focus !== props.focus ||
      previous.overview !== props.overview
    ) {
      for (const child of stage.removeChildren()) child.destroy({ children: true });
      scene = buildWorld(props);
      stage.addChild(scene.world);
      previous = props;
      previousMoving = new Set();
      hadBox = false;
    }
    scene.world.position.set(view.x, view.y);
    scene.world.scale.set(view.scale);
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
