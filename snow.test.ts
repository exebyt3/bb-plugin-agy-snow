import assert from "node:assert/strict";
import test from "node:test";
import { parseAgySnowState } from "./contract.ts";
import { buildSnowbankGeometry, depositSnow, resizeFlakePool, stepSnowflakes } from "./snow.ts";

test("parseAgySnowState falls back to defaults on invalid input", () => {
  assert.deepEqual(parseAgySnowState(undefined), {
    snowfall: "cozy",
    cornerFrost: true,
    wind: true,
    antigravityBox: true,
  });
  assert.deepEqual(
    parseAgySnowState({ snowfall: "hail", cornerFrost: false, wind: "yes", antigravityBox: false }),
    {
      snowfall: "cozy",
      cornerFrost: false,
      wind: true,
      antigravityBox: false,
    },
  );
});

test("buildSnowbankGeometry curves downward along rounded corners and never flattens under heavy deposit", () => {
  const geom = buildSnowbankGeometry(600, 76, 29);
  assert.equal(geom.thickness.length, 600);
  assert.equal(geom.thickness[0], 0);
  assert.equal(geom.thickness[599], 0);
  assert.ok(geom.baseArcY[geom.startX] > 76, "snow ends should follow the downward bezel arc");
  assert.equal(geom.baseArcY[300], 76, "mid section should sit flat on top edge");
  assert.ok(geom.thickness[300] >= 5 && geom.thickness[300] <= 15);

  const before = geom.thickness[300];
  depositSnow(geom, 300, 0.5);
  assert.ok(geom.thickness[300] > before);

  // Heavy repeated snow across the entire ridge must preserve organic bumps instead of clamping flat.
  for (let round = 0; round < 60; round += 1) {
    for (let x = 50; x < 550; x += 6) {
      depositSnow(geom, x, 0.5);
    }
  }
  let minH = Infinity;
  let maxH = -Infinity;
  for (let x = 60; x < 540; x += 1) {
    minH = Math.min(minH, geom.thickness[x]);
    maxH = Math.max(maxH, geom.thickness[x]);
  }
  assert.ok(maxH - minH >= 3.5, `expected organic relief >= 3.5px, got ${(maxH - minH).toFixed(2)}px`);
});

test("stepSnowflakes lands flakes on curved snowbank and respawns them above", () => {
  const fixedRand = () => 0.5;
  const geom = buildSnowbankGeometry(400, 76, 29);
  const flakes = resizeFlakePool([], 5, 400, 76, fixedRand);
  flakes[0].x = 200;
  flakes[0].y = 75;

  stepSnowflakes(flakes, 0.04, 1.0, 400, 90, { wind: true, speedScale: 1, snowbank: geom }, fixedRand);
  assert.ok(flakes[0].y < 0);
});
