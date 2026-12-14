import { z } from "zod";

export const SNOWFALL_LEVELS = ["off", "gentle", "cozy", "blizzard"] as const;
export type SnowfallLevel = (typeof SNOWFALL_LEVELS)[number];

export const snowfallSchema = z.enum(SNOWFALL_LEVELS);

export interface AgySnowState {
  snowfall: SnowfallLevel;
  snowbank: boolean;
  cornerFrost: boolean;
  wind: boolean;
  antigravityBox: boolean;
}

export const DEFAULT_AGY_SNOW_STATE: AgySnowState = {
  snowfall: "cozy",
  snowbank: true,
  cornerFrost: true,
  wind: true,
  antigravityBox: true,
};

export const AGY_SNOW_REALTIME_CHANNEL = "agy-snow:state";

export function parseAgySnowState(raw: Record<string, unknown> | undefined): AgySnowState {
  if (!raw) return DEFAULT_AGY_SNOW_STATE;
  const snowfall = snowfallSchema.safeParse(raw.snowfall);
  return {
    snowfall: snowfall.success ? snowfall.data : DEFAULT_AGY_SNOW_STATE.snowfall,
    snowbank: typeof raw.snowbank === "boolean" ? raw.snowbank : DEFAULT_AGY_SNOW_STATE.snowbank,
    cornerFrost:
      typeof raw.cornerFrost === "boolean" ? raw.cornerFrost : DEFAULT_AGY_SNOW_STATE.cornerFrost,
    wind: typeof raw.wind === "boolean" ? raw.wind : DEFAULT_AGY_SNOW_STATE.wind,
    antigravityBox:
      typeof raw.antigravityBox === "boolean"
        ? raw.antigravityBox
        : DEFAULT_AGY_SNOW_STATE.antigravityBox,
  };
}
