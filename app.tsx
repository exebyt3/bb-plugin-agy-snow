import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { definePluginApp, useRealtime, useSettings } from "@get-bb/plugin-sdk/app";
import {
  AGY_SNOW_REALTIME_CHANNEL,
  parseAgySnowState,
  type AgySnowState,
  type SnowfallLevel,
} from "./contract";
import {
  COMPOSER_SNOW_COUNTS,
  buildSnowbankGeometry,
  drawCornerFrost,
  drawSnowbank,
  drawSnowflakes,
  resizeFlakePool,
  stepSnowflakes,
  type SnowbankGeometry,
  type Snowflake,
} from "./snow";

const COMPOSER_SNOW_AIR_HEIGHT_PX = 76;
const SNOW_CORNER_OVERLAP_PX = 14;
const COMPOSER_SNOW_HEIGHT_PX = COMPOSER_SNOW_AIR_HEIGHT_PX + SNOW_CORNER_OVERLAP_PX;
const SNOWBANK_CLEARANCE_PX = 18;
const BEZEL_OUTER_PX = 7;
const COMPOSER_SELECTOR = "[data-composer-box]";
const elementKeys = new WeakMap<HTMLElement, number>();
let nextElementKey = 1;

// BB overlaps the edit header with the composer. Keep its controls above the decoration.
const editorSpacingCss = (clearance: number) => `
[data-inline-message-editor-frame="cap"]:has([data-composer-box]) > :first-child {
  padding-bottom: calc(0.75rem + ${clearance}px);
}
[data-inline-message-editor-frame="embedded"]:has([data-composer-box]) > :first-child {
  padding-bottom: ${clearance}px;
}
`;

const ANTIGRAVITY_BOX_CSS = `
[data-composer-box] {
  margin-bottom: 6px;
}
[data-composer-box] [data-promptbox] {
  border-radius: 22px !important;
  transition: border-color 160ms ease, box-shadow 160ms ease, border-radius 160ms ease;
}
[data-composer-box] [data-promptbox][data-promptbox-compact] {
  border-radius: 18px !important;
}
.dark [data-composer-box] [data-promptbox] {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.032) 0%, rgba(255, 255, 255, 0.006) 100%), var(--surface-raised-solid, #151419) !important;
  border: 1.5px solid rgba(255, 255, 255, 0.22) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.08),
    0 0 0 6px rgba(10, 11, 15, 0.96),
    0 0 0 7.5px rgba(255, 255, 255, 0.13),
    0 12px 30px rgba(0, 0, 0, 0.50) !important;
}
.dark [data-composer-box] [data-promptbox]:focus-within {
  border-color: rgba(255, 255, 255, 0.32) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.10),
    0 0 0 6px rgba(10, 11, 15, 0.98),
    0 0 0 7.5px rgba(255, 255, 255, 0.18),
    0 12px 32px rgba(0, 0, 0, 0.56) !important;
}
:root:not(.dark) [data-composer-box] [data-promptbox] {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(247, 248, 252, 0.98) 100%) !important;
  border: 1.5px solid rgba(15, 23, 42, 0.18) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.95),
    0 0 0 6px rgba(238, 241, 247, 0.95),
    0 0 0 7.5px rgba(15, 23, 42, 0.11),
    0 10px 24px rgba(15, 23, 42, 0.07) !important;
}
:root:not(.dark) [data-composer-box] [data-promptbox]:focus-within {
  border-color: rgba(15, 23, 42, 0.28) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.98),
    0 0 0 6px rgba(238, 241, 247, 0.98),
    0 0 0 7.5px rgba(15, 23, 42, 0.16),
    0 10px 26px rgba(15, 23, 42, 0.09) !important;
}
`;

function getElementKey(element: HTMLElement): number {
  let key = elementKeys.get(element);
  if (key === undefined) {
    key = nextElementKey;
    nextElementKey += 1;
    elementKeys.set(element, key);
  }
  return key;
}

function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark"),
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function useAgySnowState(): AgySnowState {
  const { values } = useSettings();
  const [state, setState] = useState<AgySnowState>(() =>
    parseAgySnowState(values as Record<string, unknown> | undefined),
  );

  useEffect(() => {
    setState(parseAgySnowState(values as Record<string, unknown> | undefined));
  }, [values]);

  useRealtime(AGY_SNOW_REALTIME_CHANNEL, (payload) => {
    if (payload && typeof payload === "object") {
      setState(parseAgySnowState(payload as Record<string, unknown>));
    }
  });

  return state;
}

function speedScaleFor(level: SnowfallLevel): number {
  if (level === "blizzard") return 1.45;
  if (level === "cozy") return 1.1;
  return 0.9;
}

function useComposerBoxes(enabled: boolean): HTMLElement[] {
  const [boxes, setBoxes] = useState<HTMLElement[]>([]);

  useEffect(() => {
    if (!enabled) {
      setBoxes([]);
      return;
    }

    const collect = () => {
      const found = Array.from(document.querySelectorAll<HTMLElement>(COMPOSER_SELECTOR));
      setBoxes((prev) => {
        if (prev.length === found.length && prev.every((el, idx) => el === found[idx])) {
          return prev;
        }
        return found;
      });
    };

    collect();
    const observer = new MutationObserver(collect);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [enabled]);

  return boxes;
}

function parsePixelRadius(raw: string, fallback: number): number {
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function ComposerSnowPortal({
  target,
  state,
  isDark,
}: {
  target: HTMLElement;
  state: AgySnowState;
  isDark: boolean;
}) {
  const snowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frostCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const flakesRef = useRef<Snowflake[]>([]);
  const snowbankRef = useRef<SnowbankGeometry | null>(null);
  const snowbankRadiusRef = useRef<number>(-1);
  const configRef = useRef({ state, isDark });
  configRef.current = { state, isDark };

  const [borderRadius, setBorderRadius] = useState(state.antigravityBox ? "22px" : "12px");

  useEffect(() => {
    const prevPosition = target.style.position;
    if (window.getComputedStyle(target).position === "static") {
      target.style.position = "relative";
    }
    return () => {
      target.style.position = prevPosition;
    };
  }, [target]);

  useEffect(() => {
    const snowCanvas = snowCanvasRef.current;
    const frostCanvas = frostCanvasRef.current;
    if (!snowCanvas || !frostCanvas) return;

    const snowCtx = snowCanvas.getContext("2d");
    const frostCtx = frostCanvas.getContext("2d");
    if (!snowCtx || !frostCtx) return;

    const targetCount = COMPOSER_SNOW_COUNTS[state.snowfall];
    const bezelOutset = state.antigravityBox ? BEZEL_OUTER_PX : 0;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const snowHeight = COMPOSER_SNOW_HEIGHT_PX;
    const snowBaseY = COMPOSER_SNOW_AIR_HEIGHT_PX;
    let boxWidth = Math.max(target.clientWidth, 120);
    let snowWidth = boxWidth + bezelOutset * 2;
    let boxHeight = Math.max(target.clientHeight, 44);

    let currentDpr = Math.min(window.devicePixelRatio || 1, 2);

    const paintFrost = () => {
      const fw = Math.max(boxWidth - 3, 1);
      const fh = Math.max(boxHeight - 3, 1);
      // Re-apply DPR transform every paint: iOS WebKit resets 2D context state when reclaiming GPU buffers in background.
      frostCtx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      if (!configRef.current.state.cornerFrost) {
        frostCtx.clearRect(0, 0, fw, fh);
        return;
      }
      drawCornerFrost(frostCtx, fw, fh, configRef.current.isDark);
    };

    const paintSnow = () => {
      snowCtx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
      const { state: currentState, isDark: dark } = configRef.current;
      if (currentState.snowfall !== "off") {
        drawSnowflakes(snowCtx, flakesRef.current, snowWidth, snowHeight, dark);
      } else {
        snowCtx.clearRect(0, 0, snowWidth, snowHeight);
      }
      if (currentState.snowbank && snowbankRef.current) {
        drawSnowbank(snowCtx, snowbankRef.current, dark);
      }
    };

    const syncGeometry = (forcePaint = false) => {
      const innerForm = target.querySelector<HTMLElement>("form");
      let innerRadiusPx = state.antigravityBox ? 22 : 12;
      if (innerForm) {
        const radiusStr = window.getComputedStyle(innerForm).borderRadius;
        if (radiusStr && radiusStr !== "0px") {
          setBorderRadius(radiusStr);
          innerRadiusPx = parsePixelRadius(radiusStr, innerRadiusPx);
        }
      }
      const outerCornerRadius = innerRadiusPx + bezelOutset;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      currentDpr = dpr;
      const nextBoxWidth = Math.max(target.clientWidth, 120);
      const nextSnowWidth = nextBoxWidth + bezelOutset * 2;
      const nextBoxHeight = Math.max(target.clientHeight, 44);
      const prevSnowWidth = snowbankRef.current?.thickness.length ?? 0;
      const geometryMismatch =
        Math.abs(prevSnowWidth - Math.ceil(nextSnowWidth)) > 2 ||
        Math.abs(snowbankRadiusRef.current - outerCornerRadius) > 0.5;

      boxWidth = nextBoxWidth;
      snowWidth = nextSnowWidth;
      boxHeight = nextBoxHeight;

      const snowPixelW = Math.floor(snowWidth * dpr);
      const snowPixelH = Math.floor(snowHeight * dpr);
      const snowBufferChanged = snowCanvas.width !== snowPixelW || snowCanvas.height !== snowPixelH;
      if (snowBufferChanged) {
        snowCanvas.width = snowPixelW;
        snowCanvas.height = snowPixelH;
        snowCanvas.style.width = `${snowWidth}px`;
        snowCanvas.style.height = `${snowHeight}px`;
        snowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const frostCssW = Math.max(boxWidth - 3, 1);
      const frostCssH = Math.max(boxHeight - 3, 1);
      const frostPixelW = Math.floor(frostCssW * dpr);
      const frostPixelH = Math.floor(frostCssH * dpr);
      const frostBufferChanged = frostCanvas.width !== frostPixelW || frostCanvas.height !== frostPixelH;
      if (frostBufferChanged) {
        frostCanvas.width = frostPixelW;
        frostCanvas.height = frostPixelH;
        frostCanvas.style.width = `${frostCssW}px`;
        frostCanvas.style.height = `${frostCssH}px`;
        frostCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (frostBufferChanged || forcePaint) {
        paintFrost();
      }

      if (geometryMismatch) {
        snowbankRef.current = buildSnowbankGeometry(snowWidth, snowBaseY, outerCornerRadius);
        snowbankRadiusRef.current = outerCornerRadius;
        if (prevSnowWidth > 0 && Math.abs(prevSnowWidth - Math.ceil(snowWidth)) > 2) {
          const scaleX = snowWidth / prevSnowWidth;
          for (const flake of flakesRef.current) {
            flake.x *= scaleX;
          }
        }
      }
      flakesRef.current = resizeFlakePool(flakesRef.current, targetCount, snowWidth, snowBaseY);
      if (snowBufferChanged || geometryMismatch || forcePaint) {
        paintSnow();
      }
    };

    syncGeometry(true);
    const resizeObserver = new ResizeObserver(() => syncGeometry(false));
    resizeObserver.observe(target);

    if (reducedMotion || state.snowfall === "off") {
      return () => {
        resizeObserver.disconnect();
      };
    }

    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderFrame = (now: number) => {
      frameId = 0;
      if (document.hidden || !snowbankRef.current) return;

      const dt = (now - lastTime) / 1000;
      lastTime = now;
      elapsed += Math.min(dt, 0.05);

      const { state: currentState } = configRef.current;
      stepSnowflakes(flakesRef.current, dt, elapsed, snowWidth, snowHeight, {
        wind: currentState.wind,
        speedScale: speedScaleFor(currentState.snowfall),
        snowbank: snowbankRef.current,
        hasSnowbank: currentState.snowbank,
      });
      paintSnow();

      frameId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (frameId === 0 && !document.hidden) {
        lastTime = performance.now();
        frameId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (frameId !== 0) {
          window.cancelAnimationFrame(frameId);
          frameId = 0;
        }
      } else {
        syncGeometry(true);
        startLoop();
      }
    };

    const onPageShow = () => {
      syncGeometry(true);
      startLoop();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    startLoop();

    return () => {
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      if (frameId !== 0) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [target, state.snowfall, state.snowbank, state.cornerFrost, state.antigravityBox, isDark]);

  // Align snowBaseY flush with the outer top bezel edge while letting the canvas
  // overlap downward by SNOW_CORNER_OVERLAP_PX so the snowbank follows the curved corners.
  const bezelTopOffset = state.antigravityBox ? BEZEL_OUTER_PX : 0;
  const snowBottom = `calc(100% + ${(state.antigravityBox ? bezelTopOffset - 2 : 0) - SNOW_CORNER_OVERLAP_PX}px)`;

  return createPortal(
    <>
      <canvas
        ref={snowCanvasRef}
        aria-hidden="true"
        style={{
          position: "absolute",
          left: -bezelTopOffset,
          bottom: snowBottom,
          pointerEvents: "none",
          zIndex: 15,
          maskImage: "linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 42%, black 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.85) 42%, black 100%)",
        }}
      />
      <canvas
        ref={frostCanvasRef}
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 1.5,
          borderRadius,
          pointerEvents: "none",
          zIndex: 15,
        }}
      />
    </>,
    target,
  );
}

function AgySnowOverlay() {
  const state = useAgySnowState();
  const isDark = useIsDarkTheme();
  const needsPortal = state.snowfall !== "off" || state.snowbank || state.cornerFrost;
  const composerBoxes = useComposerBoxes(needsPortal);
  const editClearance =
    (state.snowbank ? SNOWBANK_CLEARANCE_PX : 0) + (state.antigravityBox ? BEZEL_OUTER_PX : 0);

  return (
    <>
      {editClearance > 0 && <style>{editorSpacingCss(editClearance)}</style>}
      {state.antigravityBox && <style>{ANTIGRAVITY_BOX_CSS}</style>}
      {needsPortal &&
        composerBoxes.map((box) => (
          <ComposerSnowPortal key={getElementKey(box)} target={box} state={state} isDark={isDark} />
        ))}
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({
    id: "composer-snow",
    component: AgySnowOverlay,
  });
});
