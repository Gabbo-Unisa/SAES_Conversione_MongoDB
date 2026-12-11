import { sectorOutlines } from '@eventflow/event-contracts';
import {
  hitSeat,
  hitSector,
  normalizedRect,
  screenToWorld,
  seatsInRect,
  zoomViewport,
} from './geometry.js';
import { canSelect, describeSeat, describeSector, sectorSummaries } from './presentation.js';
import type { SceneState } from './draw.js';
import type { Point } from './types.js';

type Gesture = {
  start: Point;
  last: Point;
  world: Point;
  kind: 'pan' | 'box' | 'move' | 'click' | 'sector';
  id?: string;
  ids: string[];
  additive: boolean;
  moved: boolean;
};
type Control = { get: () => SceneState; draw: () => void; hover: (label: string) => void };
/** Compare sotto la piantina se si usa la rotellina senza Ctrl. */
export const WHEEL_ZOOM_HINT = 'Per ingrandire la piantina tieni premuto Ctrl e usa la rotellina.';
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function bindInteractions(host: HTMLElement, control: Control): () => void {
  const pointers = new Map<number, Point>();
  let gesture: Gesture | undefined;
  // Forme e riepiloghi dei settori cambiano solo con i dati: non ricalcolarli a ogni movimento.
  let cached:
    | {
        props: SceneState['props'];
        outlines: ReturnType<typeof sectorOutlines>;
        summaries: ReturnType<typeof sectorSummaries>;
      }
    | undefined;
  const sectors = (props: SceneState['props']) => {
    if (cached?.props !== props)
      cached = { props, outlines: sectorOutlines(props.map), summaries: sectorSummaries(props) };
    return cached;
  };
  const cursor = (value: string) => {
    // Il cursore a mano indica che il settore si può aprire.
    if ('style' in host && host.style) host.style.cursor = value;
  };
  /** Illumina la forma del settore sotto il puntatore (oppure nessuna). */
  const setHover = (id: string | undefined) => {
    const state = control.get();
    if (state.hover === id) return;
    if (id) state.hover = id;
    else delete state.hover;
    cursor(id && state.props.onSectorSelect ? 'pointer' : '');
    control.draw();
  };
  let pinched = false;
  const position = (event: MouseEvent): Point => {
    const rect = host.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const clearPreview = () => {
    const state = control.get();
    delete state.preview;
    delete state.box;
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const point = position(event),
      state = control.get(),
      props = state.props;
    host.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point);
    if (pointers.size > 1) {
      pinched = true;
      gesture = undefined;
      clearPreview();
      control.draw();
      return;
    }
    pinched = false;
    const world = screenToWorld(point, state.view);
    if (props.overview) {
      // Mappa generale: un clic su un settore lo apre, altrove si trascina la mappa.
      const sector = props.onSectorSelect ? hitSector(sectors(props).outlines, world) : undefined;
      gesture = {
        start: point,
        last: point,
        world,
        kind: sector && props.tool !== 'pan' ? 'sector' : 'pan',
        ids: [],
        additive: false,
        moved: false,
        ...(sector ? { id: sector } : {}),
      };
      return;
    }
    const hit = hitSeat(props.map, world, props.focus);
    const seat = props.seats.find((s) => s.seatId === hit);
    const id = seat && canSelect(seat, props) ? hit : undefined;
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const kind =
      props.tool === 'pan'
        ? 'pan'
        : id
          ? props.edit && props.onMove
            ? 'move'
            : 'click'
          : props.edit && props.onBoxSelect
            ? 'box'
            : 'pan';
    gesture = {
      start: point,
      last: point,
      world,
      kind,
      ids: id ? (props.selectedIds.includes(id) ? [...props.selectedIds] : [id]) : [],
      additive,
      moved: false,
      ...(id ? { id } : {}),
    };
  };
  const move = (event: PointerEvent) => {
    const point = position(event),
      state = control.get();
    const old = pointers.get(event.pointerId);
    if (old && pointers.size >= 2) {
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      pointers.set(event.pointerId, point);
      if (other) {
        const before = midpoint(old, other),
          after = midpoint(point, other);
        state.view = zoomViewport(
          state.view,
          distance(point, other) / Math.max(1, distance(old, other)),
          before,
        );
        state.view.x += after.x - before.x;
        state.view.y += after.y - before.y;
        control.draw();
      }
      return;
    }
    if (old) pointers.set(event.pointerId, point);
    if (gesture && old && !pinched) {
      gesture.moved ||= distance(point, gesture.start) > 4;
      if ((gesture.kind === 'click' || gesture.kind === 'sector') && gesture.moved)
        gesture.kind = 'pan';
      const world = screenToWorld(point, state.view);
      if (gesture.kind === 'pan') {
        state.view = {
          ...state.view,
          x: state.view.x + point.x - gesture.last.x,
          y: state.view.y + point.y - gesture.last.y,
        };
      } else if (gesture.moved && gesture.kind === 'move') {
        state.preview = {
          ids: gesture.ids,
          delta: { x: world.x - gesture.world.x, y: world.y - gesture.world.y },
        };
      } else if (gesture.moved && gesture.kind === 'box')
        state.box = normalizedRect(gesture.world, world);
      gesture.last = point;
      control.draw();
      return;
    }
    const world = screenToWorld(point, state.view);
    if (state.props.overview) {
      const { outlines, summaries } = sectors(state.props);
      const id = hitSector(outlines, world);
      const sector = id ? summaries.find((s) => s.id === id) : undefined;
      setHover(sector?.id);
      control.hover(sector ? describeSector(sector, state.props.edit) : '');
      return;
    }
    setHover(undefined);
    const id = hitSeat(state.props.map, world, state.props.focus);
    const seat = state.props.seats.find((s) => s.seatId === id);
    control.hover(seat ? describeSeat(seat, state.props.currency) : '');
  };
  const up = (event: PointerEvent) => {
    const state = control.get(),
      props = state.props;
    pointers.delete(event.pointerId);
    if (!pinched && gesture) {
      if (gesture.moved && gesture.kind === 'move' && state.preview && !props.disabled) {
        if (gesture.id && !props.selectedIds.includes(gesture.id))
          props.onSelect(gesture.id, gesture.additive);
        props.onMove?.(gesture.ids, state.preview.delta.x, state.preview.delta.y);
      } else if (gesture.moved && gesture.kind === 'box' && state.box && !props.disabled) {
        props.onBoxSelect?.(seatsInRect(props.map, state.box, props.focus), gesture.additive);
      } else if (!gesture.moved && gesture.kind === 'sector' && gesture.id) {
        props.onSectorSelect?.(gesture.id);
      } else if (!gesture.moved && gesture.id && gesture.kind !== 'pan') {
        const seat = props.seats.find((s) => s.seatId === gesture!.id);
        if (seat && canSelect(seat, props)) props.onSelect(gesture.id, gesture.additive);
      }
    }
    gesture = undefined;
    clearPreview();
    control.draw();
    if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId);
  };
  const cancel = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    gesture = undefined;
    clearPreview();
    control.draw();
  };
  /**
   * Zoom solo con Ctrl + rotellina. Anche il gesto con due dita sul touchpad arriva con Ctrl
   * premuto, quindi funziona lo stesso. La rotellina da sola fa scorrere la pagina, come fuori
   * dalla piantina, e sotto la piantina compare come ingrandirla.
   */
  const wheel = (event: WheelEvent) => {
    if (!event.ctrlKey) {
      control.hover(WHEEL_ZOOM_HINT);
      return;
    }
    event.preventDefault();
    const state = control.get();
    state.view = zoomViewport(
      state.view,
      Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) * 0.008),
      position(event),
    );
    control.draw();
  };
  const leave = () => {
    setHover(undefined);
    control.hover('');
  };
  host.addEventListener('pointerdown', down);
  host.addEventListener('pointermove', move);
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', cancel);
  host.addEventListener('pointerleave', leave);
  host.addEventListener('wheel', wheel, { passive: false });
  return () => {
    host.removeEventListener('pointerdown', down);
    host.removeEventListener('pointermove', move);
    host.removeEventListener('pointerup', up);
    host.removeEventListener('pointercancel', cancel);
    host.removeEventListener('pointerleave', leave);
    host.removeEventListener('wheel', wheel);
    for (const id of pointers.keys())
      if (host.hasPointerCapture(id)) host.releasePointerCapture(id);
    pointers.clear();
  };
}
