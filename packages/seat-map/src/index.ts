'use client';
export { VenueMapView } from './view.js';
export {
  createGridMap,
  moveSeats,
  rotateSeats,
  seatsInRect,
  hitSeat,
  fitViewport,
  screenToWorld,
  worldToScreen,
  zoomViewport,
  fitRect,
  hitSector,
  SEAT_SPACING,
  sectorBlockSize,
  createSectorMap,
  addSector,
  rebuildSector,
  renameSector,
  removeSector,
  sectorSeatIds,
  nextSectorId,
  toSectorMap,
} from './geometry.js';
export { sectorSummaries, describeSector, type SectorSummary } from './presentation.js';
export type { MapSeat, VenueMapViewProps, Point, Rect, Viewport } from './types.js';
