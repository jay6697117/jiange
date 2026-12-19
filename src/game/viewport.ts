import { WORLD_HEIGHT, WORLD_WIDTH } from '../engine/data';
import { clamp } from '../engine/math';
import type { GameState } from '../engine/types';

export interface Viewport {
  layout: 'wide' | 'landscape' | 'portrait';
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  commandHeight: number;
  dockHeight: number;
  briefingHeight: number;
}

export type Camera = Viewport & { left: number; top: number };

export const RESERVE_HEIGHT = 48;

export function getViewport(width: number, height: number, wave: number): Viewport {
  const layout = width <= height ? 'portrait' : width > 1100 && height >= 790 ? 'wide' : 'landscape';
  const wings = layout === 'landscape';
  const x = wings ? Math.min(144, Math.floor(width * 0.21)) : 0;
  const commandHeight = wings ? (height < 364 ? 52 : 64) : layout === 'wide' ? 88 : 104;
  const dockHeight = wings ? 0 : layout === 'wide' ? 156 : 220;
  const briefingHeight = wave <= 3 ? 70 : 54;
  const y = commandHeight + briefingHeight + (wings ? RESERVE_HEIGHT : 0);
  const bottom = dockHeight + (wings ? 0 : RESERVE_HEIGHT);
  const w = Math.max(1, width - 2 * x);
  const h = Math.max(1, height - y - bottom);
  const span = wave === 11 ? 546 : 486;
  return { layout, x, y, width: w, height: h, scale: Math.min(1, w / span, h / span), commandHeight, dockHeight, briefingHeight };
}

type CameraState = Pick<GameState, 'cameraX' | 'cameraY' | 'cameraTrauma' | 'elapsed' | 'wave'>;

function axis(center: number, extent: number, length: number, shake: number): number {
  if (extent > length) return (length - extent) / 2;
  return clamp(center - extent / 2 + shake, 0, length - extent);
}

export function getCamera(s: CameraState, width: number, height: number): Camera {
  const view = getViewport(width, height, s.wave);
  const magnitude = s.cameraTrauma * s.cameraTrauma * 15;
  const dx = magnitude > 0.2 ? Math.sin(s.elapsed * 67) * magnitude : 0;
  const dy = magnitude > 0.2 ? Math.cos(s.elapsed * 59) * magnitude : 0;
  return {
    ...view,
    left: axis(s.cameraX, view.width / view.scale, WORLD_WIDTH, dx) - view.x / view.scale,
    top: axis(s.cameraY, view.height / view.scale, WORLD_HEIGHT, dy) - view.y / view.scale,
  };
}

export function project(camera: Camera, x: number, y: number) {
  return { x: (x - camera.left) * camera.scale, y: (y - camera.top) * camera.scale };
}

export function unproject(camera: Camera, x: number, y: number) {
  return { x: camera.left + x / camera.scale, y: camera.top + y / camera.scale };
}
