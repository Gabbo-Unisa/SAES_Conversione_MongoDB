import { Application, Graphics, isWebGLSupported, type Texture } from 'pixi.js';
import { createScene, type SceneState } from './draw.js';
import { sectorBounds } from '@eventflow/event-contracts';
import { fitRect, fitViewport, zoomViewport } from './geometry.js';
import { bindInteractions } from './interactions.js';
import type { VenueMapViewProps } from './types.js';

export type MapRenderer = {
  update: (props: VenueMapViewProps) => void;
  fit: () => void;
  zoom: (factor: number) => void;
  destroy: () => void;
};

/** Inquadra il settore scelto oppure tutta la sala. */
function framing(props: VenueMapViewProps, width: number, height: number) {
  const rect = props.focus ? sectorBounds(props.map).get(props.focus) : undefined;
  return rect ? fitRect(rect, width, height) : fitViewport(props.map, width, height);
}

export async function createRenderer(
  host: HTMLElement,
  initial: VenueMapViewProps,
  hover: (text: string) => void,
  lost: () => void,
  signal: AbortSignal,
): Promise<MapRenderer> {
  if (!isWebGLSupported()) throw new Error('WebGL non disponibile');
  const app = new Application();
  // Texture create da questo renderer: vanno distrutte con lui.
  const textures: Texture[] = [];
  const dispose = () => {
    for (const texture of textures.splice(0))
      try {
        texture.destroy(true);
      } catch {
        /* Texture of a renderer that never started. */
      }
    // Initialization may fail before all plugins have been created.
    try {
      app.destroy(true, { children: true });
    } catch {
      try {
        app.renderer?.destroy(true);
      } catch {
        /* Partially initialized renderer. */
      }
    }
  };
  try {
    await app.init({
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      preference: 'webgl',
      resolution: Math.min(2, window.devicePixelRatio || 1),
      autoDensity: true,
      autoStart: false,
      sharedTicker: false,
      antialias: true,
      background: 0xf1f5f9,
    });
  } catch (error) {
    dispose();
    throw error;
  }
  if (signal.aborted) {
    dispose();
    throw new Error('Unmounted');
  }
  let destroyed = false,
    contextLost = false;
  const state: SceneState = {
    props: initial,
    view: framing(initial, host.clientWidth, host.clientHeight),
  };
  // Pallino bianco condiviso da tutti i posti della mappa generale: lo sprite lo colora.
  const circle = new Graphics().circle(32, 32, 32).fill(0xffffff);
  const dot = app.renderer.generateTexture({ target: circle, antialias: true });
  textures.push(dot);
  circle.destroy();
  const paint = createScene(app.stage, dot);
  // Native host handlers own input; Pixi must not hit-test the same scene again.
  app.stage.eventMode = 'none';
  const draw = () => {
    if (!destroyed && !contextLost) {
      paint(state);
      app.render();
    }
  };
  const canvas = app.canvas;
  const onLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    lost();
  };
  let unbind: (() => void) | undefined;
  let resize: ResizeObserver | undefined;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    resize?.disconnect();
    unbind?.();
    canvas.removeEventListener('webglcontextlost', onLost);
    dispose();
  };
  const fit = () => {
    state.view = framing(state.props, host.clientWidth, host.clientHeight);
    draw();
  };
  try {
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.addEventListener('webglcontextlost', onLost);
    host.appendChild(canvas);
    unbind = bindInteractions(host, { get: () => state, draw, hover });
    resize = new ResizeObserver(() => {
      if (destroyed || contextLost) return;
      app.renderer.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight));
      fit();
    });
    resize.observe(host);
    draw();
    return {
      update(props) {
        const resized =
          props.map.width !== state.props.map.width ||
          props.map.height !== state.props.map.height ||
          props.focus !== state.props.focus ||
          props.overview !== state.props.overview;
        state.props = props;
        if (resized) fit();
        else draw();
      },
      fit,
      zoom(factor) {
        state.view = zoomViewport(state.view, factor, {
          x: host.clientWidth / 2,
          y: host.clientHeight / 2,
        });
        draw();
      },
      destroy,
    };
  } catch (error) {
    destroy();
    throw error;
  }
}
