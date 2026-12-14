## What you get

Recreates Antigravity's winter prompt box nearly 1:1 across every thread and new-thread composer without shifting message layout or intercepting clicks:

- **Falling snow above the prompt box**: pinpoint snowflakes drift down across a 76 px band above the composer, fade in softly at the top, and land directly on the snowbank.
- **Curved snowbank with live accumulation**: an opaque, uneven snow ridge hugs the top edge and follows the rounded corners of the prompt box or outer bezel.
- **Corner frost crystals**: procedural rime-frost branches and icy dust sit inside the top-right, bottom-right, and bottom-left corners, clipped strictly inside the inner border.
- **Double-bezel prompt frame**: rounded 22 px corners (18 px when collapsed), a 1.5 px inner border, a 6 px dark gutter, and a subtle outer ring that adapts to both dark and light modes.

## Settings

Configure every part live in **Settings -> Plugins -> Agy Snow** or via `bb plugin config agy-snow set <key> <value>`:

- `snowfall`: `off`, `gentle`, `cozy` (default), or `blizzard`
- `antigravityBox`: toggle the rounded double-bezel prompt frame independently of snowfall
- `snowbank`: toggle the curved top snowbank independently of snowfall
- `cornerFrost`: toggle the crystalline corner frost overlay independently of snowfall
- `wind`: toggle gentle horizontal breeze drift

## How it works

The frontend registers one `experimental_appOverlay` slot and portals two `pointer-events: none` canvases onto each visible `[data-composer-box]`. Animation pauses automatically when the tab is hidden and falls back to a static frame when `prefers-reduced-motion` is enabled.

## Requirements

Runs locally inside BB with no external services, accounts, or API keys. Requires BB `>=0.51` and Plugin SDK `>=0.6.216`.
