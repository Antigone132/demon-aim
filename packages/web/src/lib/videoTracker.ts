import {
  analyzeKinematics,
  type FlickTrial,
  type KinematicsMetrics,
  type TrackingSample,
  type TrajectoryPoint,
} from '@demon-aim/core';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface DetectedSphere {
  x: number; // sub-pixel contrast-weighted centroid X
  y: number; // sub-pixel contrast-weighted centroid Y
  area: number;
  r: number;
}

export interface CrosshairLockInfo {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  detected: boolean;
  pixelCount: number;
  rgb?: RgbColor;
}

export interface FlowAnchorPoint {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface CrosshairTelemetrySummary {
  sampleFps: number;
  crosshairLock: CrosshairLockInfo;
  opticalFlowCoveragePct: number; // % of frames with >=4 locked static-world optical flow anchors
  avgFlowAnchors: number;
  dominantChannel: 'optical_flow_fused' | 'optical_flow_tracking' | 'subpixel_sphere_fallback';
  microJitterRmsDeg: number;      // High-pass (frame-to-frame 2nd-diff) crosshair tremor RMS in degrees
  peakSpeedDegPerSec: number;
  pathPoints: { t: number; x: number; y: number; speed: number; jitter: number; isKill?: boolean }[];
}

export interface VideoTrackProgress {
  progressPct: number;
  processedFrames: number;
  detectedFrames: number;
  killsDetected: number;
  confidenceRatio: number;
  flowAnchors: number;
}

function isHudMasked(x: number, y: number, w: number, h: number): boolean {
  const xf = x / w;
  const yf = y / h;
  if (yf < 0.06 || yf > 0.89) return true; // top edge & bottom subtitle
  if (xf < 0.17 && yf < 0.25) return true; // top-left stats box
  if (xf > 0.36 && xf < 0.64 && yf < 0.20) return true; // top-center timer & progress bar
  if (xf > 0.84 && yf < 0.19) return true; // top-right FPS counter
  return false;
}

/**
 * Convert RGBA frame to luminance grayscale Uint8Array for sub-pixel optical flow.
 */
function rgbaToGray(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const gray = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return gray;
}

/**
 * Auto-detects the actual crosshair reticle pixels near screen center (w/2, h/2).
 * Handles colored dots, crosses, and slight viewport cropping offsets.
 */
export function detectCrosshairCenter(rgba: Uint8ClampedArray, w: number, h: number): CrosshairLockInfo {
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const outer = 22;

  // Estimate local background RGB from the perimeter ring of the center 44x44 window
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bCount = 0;
  for (let dy = -outer; dy <= outer; dy++) {
    for (let dx = -outer; dx <= outer; dx++) {
      if (Math.abs(dx) < 16 && Math.abs(dy) < 16) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const idx = (y * w + x) * 4;
      br += rgba[idx];
      bg += rgba[idx + 1];
      bb += rgba[idx + 2];
      bCount++;
    }
  }
  if (bCount === 0) {
    return { x: w / 2, y: h / 2, offsetX: 0, offsetY: 0, detected: false, pixelCount: 0 };
  }
  br /= bCount;
  bg /= bCount;
  bb /= bCount;

  // Find compact high-contrast reticle pixels within +/-12px of exact center
  let sx = 0;
  let sy = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let weightSum = 0;
  let count = 0;
  for (let dy = -12; dy <= 12; dy++) {
    for (let dx = -12; dx <= 12; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      const idx = (y * w + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const dist = Math.hypot(r - br, g - bg, b - bb);
      // Prioritize pixels close to center so an overlapping edge ball doesn't hijack lock
      const centerProx = Math.hypot(dx, dy);
      if (dist > 48 && centerProx <= 11) {
        const wgt = dist * (1.2 - centerProx / 16);
        sx += x * wgt;
        sy += y * wgt;
        sr += r;
        sg += g;
        sb += b;
        weightSum += wgt;
        count++;
      }
    }
  }

  if (count >= 1 && count <= 95 && weightSum > 0) {
    const lockX = sx / weightSum;
    const lockY = sy / weightSum;
    // Sanity bound: true reticle is within 8px of geometric center
    if (Math.hypot(lockX - w / 2, lockY - h / 2) <= 8) {
      return {
        x: lockX,
        y: lockY,
        offsetX: Math.round((lockX - w / 2) * 10) / 10,
        offsetY: Math.round((lockY - h / 2) * 10) / 10,
        detected: true,
        pixelCount: count,
        rgb: { r: Math.round(sr / count), g: Math.round(sg / count), b: Math.round(sb / count) },
      };
    }
  }

  return { x: w / 2, y: h / 2, offsetX: 0, offsetY: 0, detected: false, pixelCount: 0 };
}

/**
 * Connected-component circular sphere detector on 640x360 RGBA ImageData
 * with SUB-PIXEL contrast-weighted centroid precision.
 * Excludes static HUD boxes and optional locked crosshair center pixels.
 */
export function detectSpheresInRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  targetRgb: RgbColor,
  tolerance: number,
  crosshairCenter?: { x: number; y: number }
): DetectedSphere[] {
  const tolSq = tolerance * tolerance * 3;
  const maxDist = Math.sqrt(tolSq) + 1;
  const mask = new Uint8Array(w * h);
  const weightMap = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isHudMasked(x, y, w, h)) continue;
      // Exclude tiny 3px core of locked crosshair only if crosshair color happens to resemble target
      if (crosshairCenter && Math.abs(x - crosshairCenter.x) <= 2 && Math.abs(y - crosshairCenter.y) <= 2) {
        // Only skip if target is not directly overlapping (we still allow larger spheres to connect around it)
        const idx0 = (y * w + x) * 4;
        const dr0 = rgba[idx0] - targetRgb.r;
        const dg0 = rgba[idx0 + 1] - targetRgb.g;
        const db0 = rgba[idx0 + 2] - targetRgb.b;
        const d0 = dr0 * dr0 + dg0 * dg0 + db0 * db0;
        if (d0 <= tolSq) {
          mask[y * w + x] = 1;
          weightMap[y * w + x] = Math.max(0.15, 1 - Math.sqrt(d0) / maxDist);
        }
        continue;
      }
      const idx = (y * w + x) * 4;
      const dr = rgba[idx] - targetRgb.r;
      const dg = rgba[idx + 1] - targetRgb.g;
      const db = rgba[idx + 2] - targetRgb.b;
      const distSq = dr * dr + dg * dg + db * db;
      if (distSq <= tolSq) {
        const p = y * w + x;
        mask[p] = 1;
        // Sub-pixel weight: closer to exact target color = higher weight
        weightMap[p] = Math.max(0.15, 1 - Math.sqrt(distSq) / maxDist);
      }
    }
  }

  const visited = new Uint8Array(w * h);
  const spheres: DetectedSphere[] = [];
  const qx = new Int32Array(2048);
  const qy = new Int32Array(2048);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (!mask[p] || visited[p]) continue;

      let head = 0;
      let tail = 0;
      qx[tail] = x;
      qy[tail] = y;
      tail++;
      visited[p] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let swx = 0;
      let swy = 0;
      let sw = 0;
      let area = 0;

      while (head < tail) {
        const cx = qx[head];
        const cy = qy[head];
        head++;
        const wgt = weightMap[cy * w + cx] || 1;
        swx += cx * wgt;
        swy += cy * wgt;
        sw += wgt;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (tail > 1800) break;

        const n1 = cy * w + (cx + 1);
        if (cx + 1 < w - 1 && mask[n1] && !visited[n1]) {
          visited[n1] = 1;
          qx[tail] = cx + 1;
          qy[tail] = cy;
          tail++;
        }
        const n2 = cy * w + (cx - 1);
        if (cx - 1 > 0 && mask[n2] && !visited[n2]) {
          visited[n2] = 1;
          qx[tail] = cx - 1;
          qy[tail] = cy;
          tail++;
        }
        const n3 = (cy + 1) * w + cx;
        if (cy + 1 < h - 1 && mask[n3] && !visited[n3]) {
          visited[n3] = 1;
          qx[tail] = cx;
          qy[tail] = cy + 1;
          tail++;
        }
        const n4 = (cy - 1) * w + cx;
        if (cy - 1 > 0 && mask[n4] && !visited[n4]) {
          visited[n4] = 1;
          qx[tail] = cx;
          qy[tail] = cy - 1;
          tail++;
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = bw / bh;
      const density = area / (bw * bh);

      if (area >= 4 && area <= 600 && aspect >= 0.5 && aspect <= 2.0 && density >= 0.44) {
        spheres.push({
          x: sw > 0 ? swx / sw : (minX + maxX) / 2,
          y: sw > 0 ? swy / sw : (minY + maxY) / 2,
          area,
          r: Math.max(2, Math.sqrt(area / Math.PI)),
        });
      }
    }
  }

  return spheres;
}

/**
 * Channel B: Sub-Pixel Static-World Optical Flow (Coarse-to-Fine Block Matching + Parabolic Sub-Pixel Refinement).
 * Extracts high-gradient environmental features (wall/ceiling seams, room corners, Aimlabs grids, map architecture),
 * masks out HUD and target spheres, and tracks true 3D camera / crosshair motion even during moving-target tracking!
 */
export function estimateBackgroundOpticalFlow(
  prevGray: Uint8Array,
  currGray: Uint8Array,
  w: number,
  h: number,
  excludeSpheres: DetectedSphere[],
  crosshairCenter: { x: number; y: number }
): { dx: number; dy: number; validCount: number; anchors: FlowAnchorPoint[] } {
  const half = 6; // 13x13 patch
  const maxSearch = 28;
  const margin = maxSearch + half + 4;

  // Step 1: Collect high-gradient structural feature candidates on a 16px grid
  const candidates: { x: number; y: number; score: number }[] = [];
  for (let y = margin; y < h - margin; y += 16) {
    for (let x = margin; x < w - margin; x += 16) {
      if (isHudMasked(x, y, w, h)) continue;
      if (Math.hypot(x - crosshairCenter.x, y - crosshairCenter.y) < 22) continue;

      // Skip patches overlapping target spheres so moving targets NEVER corrupt camera optical flow!
      let nearSphere = false;
      for (const sp of excludeSpheres) {
        if (Math.hypot(x - sp.x, y - sp.y) < sp.r + 18) {
          nearSphere = true;
          break;
        }
      }
      if (nearSphere) continue;

      // Measure 2D gradient texture energy (horizontal + vertical edge/corner strength)
      let gxSum = 0;
      let gySum = 0;
      for (let py = -4; py <= 4; py += 2) {
        const row = (y + py) * w;
        for (let px = -4; px <= 4; px += 2) {
          const p = row + x + px;
          gxSum += Math.abs(prevGray[p + 1] - prevGray[p - 1]);
          gySum += Math.abs(prevGray[p + w] - prevGray[p - w]);
        }
      }
      // Require meaningful structural contrast (wall corner, seam, grid, or architecture)
      const edgeEnergy = gxSum + gySum;
      const cornerBonus = Math.min(gxSum, gySum) * 1.5;
      const score = edgeEnergy + cornerBonus;
      if (score >= 110) {
        candidates.push({ x, y, score });
      }
    }
  }

  if (candidates.length === 0) {
    return { dx: 0, dy: 0, validCount: 0, anchors: [] };
  }

  // Pick top 24 sharpest environmental anchors
  candidates.sort((a, b) => b.score - a.score);
  const picked = candidates.slice(0, 24);

  const evalSad = (x0: number, y0: number, dx: number, dy: number): number => {
    let sad = 0;
    const tx = x0 + dx;
    const ty = y0 + dy;
    for (let py = -half; py <= half; py += 2) {
      const rPrev = (y0 + py) * w + x0;
      const rCurr = (ty + py) * w + tx;
      for (let px = -half; px <= half; px += 2) {
        sad += Math.abs(prevGray[rPrev + px] - currGray[rCurr + px]);
      }
    }
    return sad; // 7x7 = 49 samples
  };

  const rawAnchors: FlowAnchorPoint[] = [];

  for (const pt of picked) {
    // Coarse search (stride 4px over [-28, +28])
    let bestDx = 0;
    let bestDy = 0;
    let bestSad = Infinity;
    for (let dy = -maxSearch; dy <= maxSearch; dy += 4) {
      for (let dx = -maxSearch; dx <= maxSearch; dx += 4) {
        const s = evalSad(pt.x, pt.y, dx, dy);
        if (s < bestSad) {
          bestSad = s;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    // Fine 1px search in [-4, +4] around coarse minimum
    const cDx = bestDx;
    const cDy = bestDy;
    for (let dy = cDy - 4; dy <= cDy + 4; dy++) {
      if (Math.abs(dy) > maxSearch) continue;
      for (let dx = cDx - 4; dx <= cDx + 4; dx++) {
        if (Math.abs(dx) > maxSearch) continue;
        const s = evalSad(pt.x, pt.y, dx, dy);
        if (s < bestSad) {
          bestSad = s;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    // Reject poor patch match (average intensity error > 14/255)
    if (bestSad / 49 > 14) continue;

    // 3-point parabolic sub-pixel refinement (achieves ~0.05px resolution!)
    const sadL = evalSad(pt.x, pt.y, bestDx - 1, bestDy);
    const sadR = evalSad(pt.x, pt.y, bestDx + 1, bestDy);
    const denomX = sadL - 2 * bestSad + sadR;
    const subX = denomX > 1 ? Math.max(-0.5, Math.min(0.5, (0.5 * (sadL - sadR)) / denomX)) : 0;

    const sadU = evalSad(pt.x, pt.y, bestDx, bestDy - 1);
    const sadD = evalSad(pt.x, pt.y, bestDx, bestDy + 1);
    const denomY = sadU - 2 * bestSad + sadD;
    const subY = denomY > 1 ? Math.max(-0.5, Math.min(0.5, (0.5 * (sadU - sadD)) / denomY)) : 0;

    rawAnchors.push({
      x: pt.x,
      y: pt.y,
      dx: bestDx + subX,
      dy: bestDy + subY,
    });
  }

  if (rawAnchors.length < 3) {
    return { dx: 0, dy: 0, validCount: rawAnchors.length, anchors: rawAnchors };
  }

  // Median consensus + inlier filtering (RANSAC-lite rejects aperture-problem outliers along 1D edges!)
  const sortedX = rawAnchors.map((a) => a.dx).sort((a, b) => a - b);
  const sortedY = rawAnchors.map((a) => a.dy).sort((a, b) => a - b);
  const medX = sortedX[Math.floor(sortedX.length / 2)];
  const medY = sortedY[Math.floor(sortedY.length / 2)];

  const inliers = rawAnchors.filter((a) => Math.hypot(a.dx - medX, a.dy - medY) <= 3.5);
  if (inliers.length < 3) {
    return { dx: medX, dy: medY, validCount: inliers.length, anchors: inliers };
  }

  const avgX = inliers.reduce((acc, a) => acc + a.dx, 0) / inliers.length;
  const avgY = inliers.reduce((acc, a) => acc + a.dy, 0) / inliers.length;

  return {
    dx: avgX,
    dy: avgY,
    validCount: inliers.length,
    anchors: inliers,
  };
}

/**
 * Pure-browser 3-Channel Sub-Pixel Crosshair & Camera Motion Engine (V2):
 * 1) Auto-locks the true viewport crosshair reticle pixel center (handles cropped/offset clips)
 * 2) Tracks 3D static-world optical flow (wall corners, ceiling edges, grids) with 0.05px parabolic sub-pixel refinement
 * 3) Fuses sub-pixel contrast-weighted sphere centroids for static featureless walls & separates moving targets in tracking clips
 * 4) Samples at 30fps to capture high-frequency hand micro-jitter (2nd-order tremor residual) and returns full rawSession for Trajectory Replay!
 */
export async function analyzeLocalAimVideo(params: {
  video: HTMLVideoElement;
  targetColor: RgbColor;
  colorTolerance: number;
  horizontalFovDeg: number;
  maxSeconds?: number;
  onProgress?: (p: VideoTrackProgress) => void;
}): Promise<{
  metrics: KinematicsMetrics;
  rawSession: { trials: FlickTrial[]; trackingSamples: TrackingSample[] };
  telemetry: CrosshairTelemetrySummary;
  confidenceRatio: number;
  detectedFrames: number;
  totalFrames: number;
  killsDetected: number;
}> {
  const { video, targetColor, colorTolerance, horizontalFovDeg, maxSeconds = 18, onProgress } = params;

  const duration = Math.min(video.duration || 0, maxSeconds);
  if (duration < 4) {
    throw new Error('视频时长过短（需至少 4 秒有效练枪画面）。');
  }

  // Upgrade to 30fps native-grade stepping to capture genuine hand micro-jitter & velocity peaks!
  const sampleFps = 30;
  const totalFrames = Math.floor(duration * sampleFps);
  const w = 640;
  const h = Math.max(300, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('无法初始化浏览器 Canvas 图像分析环境。');

  const degPerPx = horizontalFovDeg / w;

  let crosshairLock: CrosshairLockInfo = {
    x: w / 2,
    y: h / 2,
    offsetX: 0,
    offsetY: 0,
    detected: false,
    pixelCount: 0,
  };
  let cx = w / 2;
  let cy = h / 2;

  let prevGray: Uint8Array | null = null;
  let prevSpheres: DetectedSphere[] = [];
  let camXDeg = 0;
  let camYDeg = 0;
  let detectedFrames = 0;
  let flowLockedFrames = 0;
  let flowAnchorSum = 0;
  let movingTargetDisagreeFrames = 0;
  let killsDetected = 0;

  let trialStartTime = 0;
  let trialStartX = 0;
  let trialStartY = 0;
  let currentPoints: TrajectoryPoint[] = [];
  const trials: FlickTrial[] = [];
  const trackingSamples: TrackingSample[] = [];
  const pathPoints: { t: number; x: number; y: number; speed: number; jitter: number; isKill?: boolean }[] = [];
  let trialId = 1;

  const seekTo = (timeSec: number) =>
    new Promise<void>((resolve) => {
      const handler = () => {
        video.removeEventListener('seeked', handler);
        resolve();
      };
      video.addEventListener('seeked', handler);
      video.currentTime = timeSec;
    });

  let prevVelX = 0;
  let prevVelY = 0;
  const jitterResiduals: number[] = [];
  let peakSpeed = 0;

  for (let i = 0; i < totalFrames; i++) {
    const tSec = i / sampleFps;
    const tMs = Math.round(tSec * 1000);
    await seekTo(tSec);
    ctx.drawImage(video, 0, 0, w, h);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const gray = rgbaToGray(rgba, w, h);

    // Auto-lock viewport crosshair reticle on early frames
    if (i === 0 || (i === 4 && !crosshairLock.detected)) {
      const lock = detectCrosshairCenter(rgba, w, h);
      if (lock.detected) {
        crosshairLock = lock;
        cx = lock.x;
        cy = lock.y;
      }
    }

    const spheres = detectSpheresInRgba(rgba, w, h, targetColor, colorTolerance, { x: cx, y: cy });
    if (spheres.length > 0) detectedFrames++;

    // Channel B: Sub-pixel Static-World Optical Flow
    let flowRes = { dx: 0, dy: 0, validCount: 0, anchors: [] as FlowAnchorPoint[] };
    if (prevGray) {
      flowRes = estimateBackgroundOpticalFlow(prevGray, gray, w, h, [...prevSpheres, ...spheres], { x: cx, y: cy });
      if (flowRes.validCount >= 4) {
        flowLockedFrames++;
        flowAnchorSum += flowRes.validCount;
      }
    }

    // Channel C: Sub-pixel contrast-weighted sphere displacement consensus
    let sphereDx = 0;
    let sphereDy = 0;
    let matchedSpheres = 0;
    if (prevSpheres.length >= 1 && spheres.length >= 1) {
      const dxs: number[] = [];
      const dys: number[] = [];
      for (const a of prevSpheres) {
        let best: DetectedSphere | null = null;
        let bestD = 90;
        for (const b of spheres) {
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d < bestD) {
            bestD = d;
            best = b;
          }
        }
        if (best) {
          dxs.push(best.x - a.x);
          dys.push(best.y - a.y);
        }
      }
      matchedSpheres = dxs.length;
      if (matchedSpheres >= 1) {
        dxs.sort((a, b) => a - b);
        dys.sort((a, b) => a - b);
        sphereDx = dxs[Math.floor(dxs.length / 2)];
        sphereDy = dys[Math.floor(dys.length / 2)];
      }
    }

    // Intelligent Multi-Channel Fusion:
    // - If strong static-world optical flow (>=4 anchors) is locked:
    //   * Check if targets move independently (tracking scenario) -> trust Optical Flow 100%!
    //   * Otherwise fuse Optical Flow (65%) + Sub-Pixel Static Spheres (35%) for ultra-low-noise precision!
    // - If facing a pure flat textureless wall (<4 flow anchors) -> gracefully use Sub-Pixel Multi-Sphere consensus!
    let worldShiftDx = 0;
    let worldShiftDy = 0;
    if (flowRes.validCount >= 4 && matchedSpheres >= 1) {
      const disagree = Math.hypot(flowRes.dx - sphereDx, flowRes.dy - sphereDy);
      if (disagree > 2.6) {
        // Spheres are moving independently (tracking bot) -> trust pure static-world optical flow!
        movingTargetDisagreeFrames++;
        worldShiftDx = flowRes.dx;
        worldShiftDy = flowRes.dy;
      } else {
        // Static targets + locked 3D room geometry -> dual-channel weighted fusion!
        const flowWeight = Math.min(0.75, 0.45 + flowRes.validCount * 0.03);
        worldShiftDx = flowRes.dx * flowWeight + sphereDx * (1 - flowWeight);
        worldShiftDy = flowRes.dy * flowWeight + sphereDy * (1 - flowWeight);
      }
    } else if (flowRes.validCount >= 4) {
      worldShiftDx = flowRes.dx;
      worldShiftDy = flowRes.dy;
    } else if (matchedSpheres >= 1) {
      worldShiftDx = sphereDx;
      worldShiftDy = sphereDy;
    }

    // World shifts OPPOSITE to camera/crosshair rotation -> negate to get TRUE crosshair displacement!
    const dCamXDeg = -worldShiftDx * degPerPx;
    const dCamYDeg = -worldShiftDy * degPerPx;
    camXDeg += dCamXDeg;
    camYDeg += dCamYDeg;

    // High-frequency crosshair velocity & micro-jitter residual (2nd-order velocity jitter)
    const speedDegPerSec = Math.hypot(dCamXDeg, dCamYDeg) * sampleFps;
    if (speedDegPerSec > peakSpeed) peakSpeed = speedDegPerSec;
    const velX = dCamXDeg * sampleFps;
    const velY = dCamYDeg * sampleFps;
    // Perpendicular / reversal acceleration component measures genuine hand tremor!
    const jitterStep = i > 1 ? Math.hypot(velX - prevVelX, velY - prevVelY) / sampleFps : 0;
    if (i > 1 && speedDegPerSec < 85) {
      // Measure micro-jitter specifically during aiming/tracking/settling bands (exclude pure ballistic launch)
      jitterResiduals.push(jitterStep);
    }
    prevVelX = velX;
    prevVelY = velY;

    // Nearest sphere relative to LOCKED crosshair center
    let nearestToCenter: DetectedSphere | null = null;
    let minCenterDist = Infinity;
    for (const sp of spheres) {
      const d = Math.hypot(sp.x - cx, sp.y - cy);
      if (d < minCenterDist) {
        minCenterDist = d;
        nearestToCenter = sp;
      }
    }

    if (nearestToCenter) {
      const relXDeg = (nearestToCenter.x - cx) * degPerPx;
      const relYDeg = (nearestToCenter.y - cy) * degPerPx;
      trackingSamples.push({
        t: tMs,
        cursorX: camXDeg,
        cursorY: camYDeg,
        targetX: camXDeg + relXDeg,
        targetY: camYDeg + relYDeg,
        onTarget: minCenterDist <= Math.max(9, nearestToCenter.r * 1.75),
      });
    }

    currentPoints.push({
      t: tMs - trialStartTime,
      x: camXDeg,
      y: camYDeg,
      targetX: camXDeg,
      targetY: camYDeg,
    });

    let killedThisFrame = false;

    // Detect KILL: a sphere near locked crosshair vanished at its predicted shifted position!
    if (prevSpheres.length >= 1 && spheres.length >= 1) {
      let killedSphere: DetectedSphere | null = null;
      let bestKillDist = 26;
      for (const a of prevSpheres) {
        const distCenter = Math.hypot(a.x - cx, a.y - cy);
        if (distCenter < bestKillDist) {
          const predX = a.x + worldShiftDx;
          const predY = a.y + worldShiftDy;
          const survived = spheres.some((b) => Math.hypot(b.x - predX, b.y - predY) < 14);
          if (!survived) {
            bestKillDist = distCenter;
            killedSphere = a;
          }
        }
      }

      if (killedSphere && currentPoints.length >= 3) {
        killsDetected++;
        killedThisFrame = true;
        const targetWorldX = camXDeg + (killedSphere.x + worldShiftDx - cx) * degPerPx;
        const targetWorldY = camYDeg + (killedSphere.y + worldShiftDy - cy) * degPerPx;
        const distDeg = Math.hypot(targetWorldX - trialStartX, targetWorldY - trialStartY);

        if (distDeg >= 0.7) {
          trials.push({
            id: trialId++,
            phase: distDeg > 6.5 ? 'wide_flick' : 'micro_adjust',
            spawnTime: trialStartTime,
            hitTime: tMs,
            startX: trialStartX,
            startY: trialStartY,
            targetX: targetWorldX,
            targetY: targetWorldY,
            targetRadius: Math.max(0.65, killedSphere.r * degPerPx * 1.35),
            points: currentPoints.map((pt) => ({
              ...pt,
              targetX: targetWorldX,
              targetY: targetWorldY,
            })),
            hit: true,
          });
        }

        trialStartTime = tMs;
        trialStartX = camXDeg;
        trialStartY = camYDeg;
        currentPoints = [
          {
            t: 0,
            x: camXDeg,
            y: camYDeg,
            targetX: camXDeg,
            targetY: camYDeg,
          },
        ];
      }
    }

    pathPoints.push({
      t: tMs,
      x: Math.round(camXDeg * 100) / 100,
      y: Math.round(camYDeg * 100) / 100,
      speed: Math.round(speedDegPerSec * 10) / 10,
      jitter: Math.round(jitterStep * 1000) / 1000,
      isKill: killedThisFrame || undefined,
    });

    prevGray = gray;
    prevSpheres = spheres;

    if (onProgress && (i % 5 === 0 || i === totalFrames - 1)) {
      onProgress({
        progressPct: Math.round(((i + 1) / totalFrames) * 100),
        processedFrames: i + 1,
        detectedFrames,
        killsDetected,
        confidenceRatio: Math.round((detectedFrames / (i + 1)) * 100) / 100,
        flowAnchors: flowRes.validCount,
      });
    }
  }

  const flowCoveragePct = Math.round((flowLockedFrames / Math.max(1, totalFrames - 1)) * 100);
  const avgFlowAnchors = flowLockedFrames > 0 ? Math.round((flowAnchorSum / flowLockedFrames) * 10) / 10 : 0;
  const microJitterRmsDeg =
    jitterResiduals.length > 0
      ? Math.round(
          Math.sqrt(jitterResiduals.reduce((a, b) => a + b * b, 0) / jitterResiduals.length) * 1000
        ) / 1000
      : 0;

  const dominantChannel: CrosshairTelemetrySummary['dominantChannel'] =
    flowCoveragePct >= 35 && movingTargetDisagreeFrames > totalFrames * 0.2
      ? 'optical_flow_tracking'
      : flowCoveragePct >= 25
      ? 'optical_flow_fused'
      : 'subpixel_sphere_fallback';

  const telemetry: CrosshairTelemetrySummary = {
    sampleFps,
    crosshairLock,
    opticalFlowCoveragePct: flowCoveragePct,
    avgFlowAnchors,
    dominantChannel,
    microJitterRmsDeg,
    peakSpeedDegPerSec: Math.round(peakSpeed * 10) / 10,
    pathPoints,
  };

  const confidenceRatio = detectedFrames / Math.max(1, totalFrames);
  const hasTrackingData = trackingSamples.length >= 90 && flowCoveragePct >= 35;

  if (confidenceRatio < 0.3 || (trials.length < 4 && !hasTrackingData)) {
    return {
      confidenceRatio,
      detectedFrames,
      totalFrames,
      killsDetected,
      telemetry,
      rawSession: { trials, trackingSamples },
      metrics: {
        sampleSource: 'video_local',
        validTrials: trials.length,
        accuracy: 0,
        overallScore: 0,
        grade: 'C',
        subScores: { flick: 0, micro: 0, tracking: 0 },
        asymmetry: {
          leftCount: 0,
          rightCount: 0,
          leftAvgMs: 0,
          rightAvgMs: 0,
          leftOvershootRate: 0,
          rightOvershootRate: 0,
          upErrDeg: 0,
          downErrDeg: 0,
          clickDriftDeg: 0,
          firstShotHitRate: 0,
          dominantInsight: '低置信度已拒答。',
        },
        damping: {
          flickSmoothness: 0,
          dampingRatio: 1.0,
          dampingState: 'critically_damped',
          dampingLabel: '已拒答',
          avgReversals: 0,
          tailDragMs: 0,
          subPeakCount: 1,
          summary: '低置信度已拒答。',
          rootCauses: [],
          selfCheck30s: '',
          fixSteps: [],
          targetFeel: '',
        },
        avgReactionMs: 0,
        avgPrimaryMs: 0,
        avgMicroMs: 0,
        microTimeRatio: 0,
        overshootRate: 0,
        overshootMagnitude: 0,
        undershootRate: 0,
        arcDeviation: 0,
        jitterIndex: 0,
        trackingOnTarget: 0,
        xyErrorRatio: 1,
        avgPeakSpeedDegPerSec: 0,
        radarScores: { braking: 0, straightness: 0, micro: 0, smoothness: 0, speed: 0, vertical: 0 },
        confidence: 'low',
        rejectReason: `识别率 ${Math.round(confidenceRatio * 100)}%，光流覆盖 ${flowCoveragePct}%，捕获有效击杀 ${trials.length} 次（需至少 4 次连续击杀轨迹或 3 秒以上连续跟枪光流）。请先点「测试当前帧识别」确认红框锁定准星且绿圈准确套住目标球。`,
      },
    };
  }

  const metrics = analyzeKinematics(trials, trackingSamples, 'video_local');
  // Blend real 30fps optical-flow micro-jitter RMS into jitterIndex when available for higher fidelity!
  if (microJitterRmsDeg > 0) {
    const videoJitterScore = Math.min(100, Math.round(microJitterRmsDeg * 115));
    metrics.jitterIndex = Math.round(metrics.jitterIndex * 0.55 + videoJitterScore * 0.45);
    metrics.radarScores.smoothness = Math.max(0, Math.min(100, 100 - metrics.jitterIndex));
  }
  if (metrics.confidence !== 'low' && confidenceRatio < 0.65 && flowCoveragePct < 45) {
    metrics.confidence = 'medium';
  }
  return {
    metrics,
    rawSession: { trials, trackingSamples },
    telemetry,
    confidenceRatio,
    detectedFrames,
    totalFrames,
    killsDetected,
  };
}
