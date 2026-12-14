# bb-plugin-agy-snow

![Agy Snow preview](./screenshots/preview.png)

A nearly 1:1 recreation of Antigravity's winter prompt box for BB — falling snow, a curved snowbank, corner frost crystals, and the double-bezel frame.

- Crisp falling snow above every `[data-composer-box]` (76 px strip with soft top fade, paused when tab is hidden, respects `prefers-reduced-motion`).
- Bumpy white snowbank hugging the top rounded corners of the input box (or outer bezel) with live snow accumulation.
- Crystalline rime-frost needles and dust inside the input box corners.
- Optional Antigravity double-bezel input box styling (`22px` corners, `1.5px` inner border, `6px` dark gutter, `1.5px` outer ring).

## Settings

Configured in **Settings → Plugins → Agy Snow** or via `bb plugin config agy-snow set <key> <value>`:

- `snowfall`: `off` | `gentle` | `cozy` *(default)* | `blizzard`
- `antigravityBox`: `true` *(default)* | `false`
- `snowbank`: `true` *(default)* | `false` (works even when `snowfall` is `off`)
- `cornerFrost`: `true` *(default)* | `false` (works even when `snowfall` is `off`)
- `wind`: `true` *(default)* | `false`

## Install

From the BB community marketplace or directly from GitHub:

```bash
bb plugin install agy-snow@bb-community
# or
bb plugin install https://github.com/exebyt3/bb-plugin-agy-snow
```

From a local checkout:

```bash
npm install
bb plugin install path:$(pwd) --yes
```

## Checks

```bash
npm run typecheck
npm test
```
