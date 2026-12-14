import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  AGY_SNOW_REALTIME_CHANNEL,
  DEFAULT_AGY_SNOW_STATE,
  SNOWFALL_LEVELS,
  parseAgySnowState,
} from "./contract";

export default async function plugin(bb: BbPluginApi) {
  const settings = bb.settings.define({
    snowfall: {
      type: "select",
      label: "Snowfall",
      options: [...SNOWFALL_LEVELS],
      experimental_optionLabels: {
        off: "Off",
        gentle: "Gentle",
        cozy: "Cozy (default)",
        blizzard: "Blizzard",
      },
      default: DEFAULT_AGY_SNOW_STATE.snowfall,
    },
    antigravityBox: {
      type: "boolean",
      label: "Antigravity input box style",
      default: DEFAULT_AGY_SNOW_STATE.antigravityBox,
    },
    snowbank: {
      type: "boolean",
      label: "Curved snowbank",
      default: DEFAULT_AGY_SNOW_STATE.snowbank,
    },
    cornerFrost: {
      type: "boolean",
      label: "Corner frost crystals",
      default: DEFAULT_AGY_SNOW_STATE.cornerFrost,
    },
    wind: {
      type: "boolean",
      label: "Winter breeze drift",
      default: DEFAULT_AGY_SNOW_STATE.wind,
    },
  });

  settings.onChange((next) => {
    bb.realtime.publish(AGY_SNOW_REALTIME_CHANNEL, parseAgySnowState(next));
  });

  bb.log.info("Agy Snow plugin loaded");
}
