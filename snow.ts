import type { SnowfallLevel } from "./contract";

export interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  alpha: number;
  depth: 0 | 1 | 2;
}

export interface SnowbankGeometry {
  thickness: Float32Array;
  baseThickness: Float32Array;
  baseArcY: Float32Array;
  startX: number;
  endX: number;
}

export const COMPOSER_SNOW_COUNTS: Record<SnowfallLevel, number> = {
  off: 0,
  gentle: 30,
  cozy: 58,
  blizzard: 105,
};

const MAX_DELTA_SECONDS = 0.05;
const WRAP_MARGIN_PX = 6;
const MAX_SNOWBANK_HEIGHT_PX = 15;
const MAX_EXTRA_DEPOSIT_PX = 2.8;
const SNOW_SETTLE_RATE = 0.08;

function pickDepth(roll: number): 0 | 1 | 2 {
  if (roll < 0.5) return 0;
  if (roll < 0.85) return 1;
  return 2;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function createSnowflake(
  width: number,
  height: number,
  scatterY: boolean,
  rand: () => number = Math.random,
): Snowflake {
  const depth = pickDepth(rand());
  const x = rand() * Math.max(width, 1);
  const y = scatterY ? rand() * Math.max(height, 1) : -4 - rand() * 18;

  if (depth === 0) {
    return {
      x,
      y,
      radius: 0.65 + rand() * 0.45,
      speedY: 12 + rand() * 10,
      driftAmp: 3 + rand() * 4,
      driftFreq: 0.45 + rand() * 0.4,
      phase: rand() * Math.PI * 2,
      alpha: 0.38 + rand() * 0.3,
      depth,
    };
  }
  if (depth === 1) {
    return {
      x,
      y,
      radius: 1.05 + rand() * 0.5,
      speedY: 20 + rand() * 14,
      driftAmp: 5 + rand() * 6,
      driftFreq: 0.55 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
      alpha: 0.62 + rand() * 0.28,
      depth,
    };
  }
  return {
    x,
    y,
    radius: 1.45 + rand() * 0.55,
    speedY: 28 + rand() * 16,
    driftAmp: 7 + rand() * 7,
    driftFreq: 0.6 + rand() * 0.4,
    phase: rand() * Math.PI * 2,
    alpha: 0.78 + rand() * 0.2,
    depth,
  };
}

export function resizeFlakePool(
  flakes: Snowflake[],
  targetCount: number,
  width: number,
  height: number,
  rand: () => number = Math.random,
): Snowflake[] {
  if (targetCount <= 0) return [];
  if (flakes.length === targetCount) return flakes;
  if (flakes.length > targetCount) return flakes.slice(0, targetCount);

  const next = flakes.slice();
  const shouldScatter = flakes.length === 0;
  while (next.length < targetCount) {
    next.push(createSnowflake(width, height, shouldScatter, rand));
  }
  return next;
}

/**
 * Builds the snowbank thickness profile AND the exact bottom corner-arc curve
 * matching the rounded input box / bezel, with convex rounded snow ends (no flat tails).
 */
export function buildSnowbankGeometry(
  width: number,
  baseY: number,
  cornerRadius: number,
): SnowbankGeometry {
  const count = Math.max(2, Math.ceil(width));
  const thickness = new Float32Array(count);
  const baseArcY = new Float32Array(count);
  const rand = seededRandom(20261213);

  const coarseStep = 26;
  const coarseNodes = Math.ceil(count / coarseStep) + 2;
  const coarse = new Float32Array(coarseNodes);
  for (let i = 0; i < coarseNodes; i += 1) {
    coarse[i] = 7.4 + rand() * 4.4;
  }

  const fineStep = 9;
  const fineNodes = Math.ceil(count / fineStep) + 2;
  const fine = new Float32Array(fineNodes);
  for (let i = 0; i < fineNodes; i += 1) {
    fine[i] = (rand() - 0.5) * 2.5;
  }

  // Snow starts/ends part-way down the rounded corner arc so it hugs the curve cleanly.
  const radius = Math.min(cornerRadius, count * 0.25);
  const startX = Math.max(2, Math.round(radius * 0.34));
  const endX = Math.max(startX + 2, count - 1 - startX);
  const domeSpan = Math.max(12, radius * 0.72);

  for (let x = 0; x < count; x += 1) {
    // Circular arc drop along the left and right rounded corners.
    let drop = 0;
    if (x < radius) {
      const dx = radius - x;
      drop = radius - Math.sqrt(Math.max(0, radius * radius - dx * dx));
    } else if (x > count - 1 - radius) {
      const dx = x - (count - 1 - radius);
      drop = radius - Math.sqrt(Math.max(0, radius * radius - dx * dx));
    }
    baseArcY[x] = baseY + drop;

    if (x <= startX || x >= endX) {
      thickness[x] = 0;
      continue;
    }

    const ci = Math.floor(x / coarseStep);
    const ct = smoothstep(0, 1, (x - ci * coarseStep) / coarseStep);
    const cVal = coarse[ci] * (1 - ct) + coarse[ci + 1] * ct;

    const fi = Math.floor(x / fineStep);
    const ft = smoothstep(0, 1, (x - fi * fineStep) / fineStep);
    const fVal = fine[fi] * (1 - ft) + fine[fi + 1] * ft;

    const micro = Math.sin(x * 0.27 + 0.7) * 0.45 + Math.sin(x * 0.63 + 2.1) * 0.28;

    // Convex dome taper (power < 1) curves cleanly into the bezel instead of flattening into a line.
    const leftT = Math.min(1, (x - startX) / domeSpan);
    const rightT = Math.min(1, (endX - x) / domeSpan);
    const edgeEnv = Math.pow(leftT, 0.58) * Math.pow(rightT, 0.58);

    thickness[x] = Math.max(0, (cVal + fVal + micro) * edgeEnv);
  }

  return { thickness, baseThickness: new Float32Array(thickness), baseArcY, startX, endX };
}

export function depositSnow(geometry: SnowbankGeometry, x: number, amount = 0.14): void {
  const { thickness, baseThickness, startX, endX } = geometry;
  const center = Math.round(x);
  if (center < startX + 8 || center > endX - 8) return;

  const spread = 5;
  for (let dx = -spread; dx <= spread; dx += 1) {
    const idx = center + dx;
    if (idx <= startX + 4 || idx >= endX - 4) continue;
    const weight = Math.cos((dx / (spread + 1)) * (Math.PI / 2));
    // Cap relative to each column's organic base profile so accumulation never flattens into a straight ceiling.
    const cap = baseThickness[idx] + MAX_EXTRA_DEPOSIT_PX;
    thickness[idx] = Math.min(cap, thickness[idx] + amount * weight);
  }
}

export function stepSnowflakes(
  flakes: Snowflake[],
  dtSeconds: number,
  elapsedSeconds: number,
  width: number,
  height: number,
  options: { wind: boolean; speedScale: number; snowbank: SnowbankGeometry; hasSnowbank?: boolean },
  rand: () => number = Math.random,
): void {
  const dt = Math.min(Math.max(dtSeconds, 0), MAX_DELTA_SECONDS);
  const breeze = options.wind ? 4 + Math.sin(elapsedSeconds * 0.28) * 4 : 0;
  const { snowbank } = options;
  const hasSnowbank = options.hasSnowbank ?? true;
  const len = snowbank.thickness.length;
  if (hasSnowbank) {
    const settle = Math.min(1, SNOW_SETTLE_RATE * dt);
    for (let x = snowbank.startX; x <= snowbank.endX; x += 1) {
      snowbank.thickness[x] += (snowbank.baseThickness[x] - snowbank.thickness[x]) * settle;
    }
  }

  for (let i = 0; i < flakes.length; i += 1) {
    const flake = flakes[i];
    const sway = Math.sin(elapsedSeconds * flake.driftFreq + flake.phase) * flake.driftAmp;
    const windFactor = flake.depth === 0 ? 0.5 : flake.depth === 1 ? 1.0 : 1.35;

    flake.y += flake.speedY * options.speedScale * dt;
    flake.x += (sway + breeze * windFactor) * dt;

    const col = Math.max(0, Math.min(len - 1, Math.round(flake.x)));
    const surfaceY = hasSnowbank
      ? snowbank.baseArcY[col] - snowbank.thickness[col] + 1
      : snowbank.baseArcY[col] + 1;
    if (flake.y >= surfaceY || flake.y >= height) {
      if (hasSnowbank) {
        depositSnow(snowbank, flake.x, 0.08);
      }
      flakes[i] = createSnowflake(width, height, false, rand);
      continue;
    }

    if (flake.x > width + WRAP_MARGIN_PX) {
      flake.x = -WRAP_MARGIN_PX;
    } else if (flake.x < -WRAP_MARGIN_PX) {
      flake.x = width + WRAP_MARGIN_PX;
    }
  }
}

export function drawSnowflakes(
  ctx: CanvasRenderingContext2D,
  flakes: Snowflake[],
  width: number,
  height: number,
  isDark: boolean,
): void {
  ctx.clearRect(0, 0, width, height);

  const coreRgb = isDark ? "244, 248, 255" : "76, 102, 148";
  const opacityScale = isDark ? 1.0 : 0.72;

  for (let i = 0; i < flakes.length; i += 1) {
    const flake = flakes[i];
    ctx.beginPath();
    ctx.fillStyle = `rgba(${coreRgb}, ${(flake.alpha * opacityScale).toFixed(3)})`;
    ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawSnowbank(
  ctx: CanvasRenderingContext2D,
  geometry: SnowbankGeometry,
  isDark: boolean,
): void {
  const { thickness, baseArcY, startX, endX } = geometry;
  if (endX - startX < 8) return;

  // Trace the top bumpy crest left-to-right, then follow the curved bezel arc back right-to-left.
  ctx.beginPath();
  ctx.moveTo(startX, baseArcY[startX]);
  for (let x = startX + 1; x <= endX; x += 2) {
    ctx.lineTo(x, baseArcY[x] - thickness[x]);
  }
  ctx.lineTo(endX, baseArcY[endX]);
  for (let x = endX - 1; x >= startX; x -= 2) {
    ctx.lineTo(x, baseArcY[x]);
  }
  ctx.closePath();

  const midBase = baseArcY[Math.floor((startX + endX) / 2)];
  const grad = ctx.createLinearGradient(0, midBase - MAX_SNOWBANK_HEIGHT_PX, 0, midBase + 4);
  if (isDark) {
    grad.addColorStop(0, "#f5f8ff");
    grad.addColorStop(0.55, "#e5eefc");
    grad.addColorStop(1, "#c7d7ee");
  } else {
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.65, "#f0f5fc");
    grad.addColorStop(1, "#d5e0f0");
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp highlight ONLY along the raised crest between startX and endX — never a flat tail.
  ctx.beginPath();
  ctx.moveTo(startX + 1, baseArcY[startX + 1] - thickness[startX + 1]);
  for (let x = startX + 2; x < endX; x += 2) {
    ctx.lineTo(x, baseArcY[x] - thickness[x]);
  }
  ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.88)" : "rgba(155, 174, 204, 0.55)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawCornerFrost(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isDark: boolean,
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 80 || height < 36) return;

  const rand = seededRandom(90125);
  const frostRgb = isDark ? "226, 236, 252" : "105, 130, 170";
  const mistScale = isDark ? 1.0 : 0.55;

  const corners = [
    { x: width, y: 0, r: Math.min(145, width * 0.24), a: 0.20 * mistScale },
    { x: width, y: height, r: Math.min(135, width * 0.22), a: 0.16 * mistScale },
    { x: 0, y: height, r: Math.min(82, width * 0.14), a: 0.13 * mistScale },
  ];

  for (const corner of corners) {
    const grad = ctx.createRadialGradient(corner.x, corner.y, 0, corner.x, corner.y, corner.r);
    grad.addColorStop(0, `rgba(${frostRgb}, ${corner.a.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${frostRgb}, ${(corner.a * 0.35).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${frostRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  const drawCrystalBranch = (
    x: number,
    y: number,
    angle: number,
    length: number,
    depth: number,
    alpha: number,
  ) => {
    const nx = x + Math.cos(angle) * length;
    const ny = y + Math.sin(angle) * length;

    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = `rgba(${frostRgb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = depth === 0 ? 0.9 : 0.55;
    ctx.stroke();

    if (depth >= 2 || length < 7) return;

    const branches = depth === 0 ? 2 : 1;
    for (let b = 0; b < branches; b += 1) {
      const t = 0.35 + rand() * 0.5;
      const bx = x + (nx - x) * t;
      const by = y + (ny - y) * t;
      const sign = rand() < 0.5 ? -1 : 1;
      const spread = 0.42 + rand() * 0.52;
      drawCrystalBranch(bx, by, angle + sign * spread, length * (0.45 + rand() * 0.22), depth + 1, alpha * 0.72);
    }
  };

  for (let i = 0; i < 26; i += 1) {
    const alongTop = i < 11;
    const x = alongTop ? width - rand() * Math.min(130, width * 0.22) : width - rand() * 14;
    const y = alongTop ? rand() * 10 : rand() * height;
    const baseAngle = alongTop ? Math.PI * (0.55 + rand() * 0.35) : Math.PI * (0.72 + rand() * 0.56);
    drawCrystalBranch(x, y, baseAngle, 14 + rand() * 34, 0, (0.10 + rand() * 0.24) * mistScale);
  }

  for (let i = 0; i < 9; i += 1) {
    const x = rand() * Math.min(54, width * 0.1);
    const y = height - rand() * Math.min(46, height * 0.55);
    const baseAngle = -Math.PI * (0.05 + rand() * 0.42);
    drawCrystalBranch(x, y, baseAngle, 10 + rand() * 24, 0, (0.09 + rand() * 0.18) * mistScale);
  }

  for (let i = 0; i < 110; i += 1) {
    const isLeft = i < 24;
    const dist = Math.pow(rand(), 1.9);
    const x = isLeft ? dist * 75 : width - dist * 160;
    const y = isLeft ? height - Math.pow(rand(), 1.6) * Math.min(58, height) : rand() * height;
    const alpha = (1 - dist) * (0.14 + rand() * 0.34) * mistScale;
    ctx.beginPath();
    ctx.fillStyle = `rgba(${frostRgb}, ${alpha.toFixed(3)})`;
    ctx.arc(x, y, 0.45 + rand() * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
}
