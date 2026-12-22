import type { GameId } from './types.js';

export const GAME_YAW: Record<GameId, number> = {
  cs2: 0.022,
  valorant: 0.07,
};

export const GAME_HFOV: Record<GameId, { native16x9: number; stretched4x3?: number }> = {
  cs2: { native16x9: 106.26, stretched4x3: 90.0 },
  valorant: { native16x9: 103.0 },
};

/**
 * Calculate physical centimeters required for a full 360° in-game turn.
 * Formula: cm/360 = (360 * 2.54) / (DPI * Sensitivity * Yaw)
 */
export function calcCm360(game: GameId, dpi: number, sens: number): number {
  if (dpi <= 0 || sens <= 0) return 0;
  const yaw = GAME_YAW[game];
  const raw = (360 * 2.54) / (dpi * sens * yaw);
  return Math.round(raw * 10) / 10;
}

/**
 * Calculate in-game sensitivity from target cm/360° and DPI.
 */
export function calcSensFromCm360(game: GameId, dpi: number, cm360: number): number {
  if (dpi <= 0 || cm360 <= 0) return 0;
  const yaw = GAME_YAW[game];
  const raw = (360 * 2.54) / (dpi * cm360 * yaw);
  return Math.round(raw * 1000) / 1000;
}

/**
 * Convert sensitivity accurately between CS2 and Valorant (preserving exact cm/360°).
 */
export function convertSensitivity(
  fromGame: GameId,
  toGame: GameId,
  sourceDpi: number,
  sourceSens: number,
  targetDpi: number = sourceDpi
): { targetSens: number; cm360: number; sourceEdpi: number; targetEdpi: number } {
  const cm360 = calcCm360(fromGame, sourceDpi, sourceSens);
  const targetSens = calcSensFromCm360(toGame, targetDpi, cm360);
  return {
    targetSens,
    cm360,
    sourceEdpi: Math.round(sourceDpi * sourceSens * 10) / 10,
    targetEdpi: Math.round(targetDpi * targetSens * 10) / 10,
  };
}

/**
 * Convert raw mouse counts (Pointer Lock movementX / movementY) directly into real in-game degrees.
 * 1 count at DPI D = 2.54 / D cm; degrees = (cm / cm360) * 360 = (counts * 914.4) / (DPI * cm360)
 * Which simplifies mathematically to: counts * sens * yaw!
 */
export function mouseCountsToDegrees(counts: number, game: GameId, sens: number): number {
  return counts * sens * GAME_YAW[game];
}

/**
 * Perspective projection: pixel distance from screen center for a horizontal angle offset (degrees).
 * Matches exact game camera projection: halfWidth * tan(deg) / tan(hFov / 2)
 */
export function degreesToScreenOffsetPx(
  angleDeg: number,
  viewportWidthPx: number,
  horizontalFovDeg: number
): number {
  const rad = (angleDeg * Math.PI) / 180;
  const halfFovRad = ((horizontalFovDeg / 2) * Math.PI) / 180;
  return (viewportWidthPx / 2) * (Math.tan(rad) / Math.tan(halfFovRad));
}

export function getEffectiveHorizontalFov(game: GameId, cs2Stretched: boolean): number {
  if (game === 'cs2') {
    return cs2Stretched ? 90.0 : 106.26;
  }
  return 103.0;
}
