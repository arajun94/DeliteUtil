# Delite Util — AI / Agent Reference

This file is the machine-oriented reference for AI agents and developers. Human-facing documentation is in [`README.md`](README.md). Detailed feature descriptions with screenshots are in [`FEATURES.md`](FEATURES.md). Change history is in [`CHANGELOG.md`](CHANGELOG.md).

## Project facts

- Manifest V3 Chromium extension, plain JavaScript, no build step.
- Target site: `https://dlt.kitetu.com/`.
- Page outline runs on arbitrary `http` / `https` pages when `page_outline` is enabled. It is off by default.
- The extension uses unofficial, undocumented Delite endpoints and official UI internals. It is not affiliated with Delite.
- Version and permissions are authoritative in `manifest.json`.
- There are no analytics, ads, external servers, or remote code loaders.

## File map and execution context

| File | Context | Responsibility |
| --- | --- | --- |
| `manifest.json` | MV3 | Entry points, permissions, content script matches |
| `content.js` | Delite, `MAIN` world, `document_start` | XHR hooks, official UI patches, auto-insertion, hover/draw ball, delete button, field UI, warnings |
| `bridge.js` | Delite, isolated content script, `document_start` | Forwards `chrome.storage.local` settings to `content.js` via `window.postMessage` |
| `background.js` | Service worker | Delite-origin fetch proxy, toolbar action routing, current-tab settings opening, page-outline toggle |
| `page_outline.js` | Non-Delite `http` / `https`, programmatically injected content script | Shadow-DOM page outline bars, chips, draw ball, page outline creation/lookup |
| `who_settings.js` / `who_settings.css` | `https://dlt.kitetu.com/who*` | Categorized settings tab on Delite |
| `README.md` | Repository | Human documentation |
| `README.ai.md` | Repository | This AI/agent reference |
| `FEATURES.md` | Repository | Detailed feature behavior with real screenshots |
| `docs/images/` | Repository | Screenshots referenced by `FEATURES.md` |
| `CHANGELOG.md` | Repository | Historical changes |

`tools/`, `dist/`, `references/`, test profiles, `registration.json`, `status.json`, and `*.local.*` are intentionally gitignored. They are local development or secret-bearing files and must not be committed.

## Settings storage

Chrome storage keys (used by `/who`, bridge, background, and page outline):

| Logical key | chrome.storage key | Default | Category |
| --- | --- | --- | --- |
| `enabled` | `dltUtilEnabled` | `true` | 全体 |
| `knm` | `dltUtilKnm` | `true` | 描写 |
| `dln` | `dltUtilDln` | `false` | 描写 |
| `copy_dln` | `dltUtilCopyDln` | `true` | 描写 |
| `brace_tab` | `dltUtilBraceTab` | `true` | 描写 |
| `nameless` | `dltUtilNameless` | `true` | 描写 |
| `are_button` | `dltUtilAreButton` | `true` | 描写 |
| `warn_duplicate` | `dltUtilWarnDuplicate` | `true` | 描写 |
| `link_field` | `dltUtilLinkField` | `true` | 引き入れ欄 |
| `prevent_self` | `dltUtilPreventSelf` | `true` | 引き入れ欄 |
| `field_hover_focus` | `dltUtilFieldHoverFocus` | `true` | 引き入れ欄 |
| `draw_form` | `dltUtilDrawForm` | `true` | 描出フォーム |
| `draw_top` | `dltUtilDrawTop` | `false` | 描出フォーム |
| `hover` | `dltUtilHover` | `true` | ホバー |
| `delete_button` | `dltUtilDeleteButton` | `true` | 輪郭の編集 |
| `page_outline` | `dltUtilPageOutline` | `false` | ページ輪郭 |
| `page_public` | `dltUtilPagePublic` | `false` | ページ輪郭 |

`content.js` mirrors the settings into `localStorage` as `dlt_util_*` because it runs in the page's `MAIN` world and cannot read `chrome.storage` directly. `bridge.js` performs the sync.

### Dependencies and independence

- `are_button` requires only `nameless`. Both are in the 描写 category.
- While `nameless` is off, the `are_button` switch is disabled but its stored value is preserved. Re-enabling `nameless` restores the previous `are_button` value.
- `page_public` requires `page_outline`. While page outline is off, its stored value is preserved but the switch is disabled.
- Page outline is off by default. It gates the entire page outline feature, and its content script is injected only on demand.
- No other feature has a feature-level prerequisite.
- `draw_form` handles name/K# resolution inside the draw form; `hover` handles it inside the draw ball; normal outline fields use `link_field`. `draw_form` and `hover` do not depend on `link_field`.
- `prevent_self` and `field_hover_focus` are shared field policies. Turning them off does not disable the field auto-insertion features.
- `enabled` is the master switch and gates every feature.

## Modification-to-setting mapping

| Category | Setting | Main changes |
| --- | --- | --- |
| 全体 | 自動処理 | XHR hooks, extension UI, official-function patches |
| 描写 | 知名の自動引き入れ | Name-field `{...}` search/create/foreground insertion, name-change handling |
| 描写 | 描写の自動引き入れ | `dln` flattening, name-only link search/create/insertion |
| 描写 | 描写の全コピー | Description copy button |
| 描写 | 描写に `{}` を挿入 | Tab wrapping/unwrapping of selected description text |
| 描写 | 無名無描写 | Empty name/description creation, zero-width edit marker |
| 描写 | 「あれ」ボタン | Nameless creation button in foreground/background fields; prerequisite: `nameless` only |
| 描写 | 同名輪郭の警告 | Same-name confirmation before save |
| 引き入れ欄 | 前景・後景の欄に文字列で引き入れ | Normal outline field name/K# resolution (and page outline) |
| 引き入れ欄 | 自分自身を前景・後景に引き入れない | Self-relation filter |
| 引き入れ欄 | 前景・後景欄のホバーフォーカス | Field hover/focus policy |
| 描出フォーム | 描出フォームに引き入れ | Draw form fields, chips, D&D, save, link icons, name/K# resolution, list position preservation |
| 描出フォーム | 描出フォームを一番上に | Move/restore draw form position |
| ホバー | ホバー置き換え | Draw ball, official mini suppression, draw ball fields/links/chips, chip `{}` copy |
| 輪郭の編集 | この輪郭を削除 | Delete button in the edit form |
| ページ輪郭 | ページ輪郭機能 | Page outline feature gate; off by default |
| ページ輪郭 | ページ輪郭を公開する | Page outline public setting; requires `page_outline` |

## Behavior contracts

### Toolbar action

- The extension has no popup. Every action click is handled by `chrome.action.onClicked`.
- On Delite, the toolbar action navigates the current tab to `https://dlt.kitetu.com/who#dlt-util` and activates the Delite Util settings tab.
- While `page_outline` is off, the toolbar action opens the same settings URL in the current tab from any site.
- While `page_outline` is on, the action toggles the page outline overlay on non-Delite `http` / `https` pages. On Delite or non-http pages it still opens the settings URL.
- `page_outline.js` is not a static content script. It is injected by `background.js` only when the user toggles the page outline while the feature is enabled.

### Normal outline fields

- Enter or click resolves names/K# and inserts relations.
- On mobile, a filled field that is not focused requires a first tap to focus and a second tap to insert (two-tap guard).
- During insertion, the input stays enabled and focused; only `aria-busy` and opacity change. The mobile keyboard must remain open.
- Ambiguous names remain in the field with a status; resolved entries are inserted.
- Self entries are filtered when `prevent_self` is on.
- If `link_field` is off, the extension lets the official Delite field handler act. `{A}{B}` is passed through raw and opens the Delite search page in the current tab (normal outline behavior).

### Draw form

- Controlled by `draw_form`; name/K# resolution is independent of `link_field`.
- K# values create official draw-form chips.
- Name-only drag data is allowed for the draw form; list position is preserved after a successful draw.
- If `draw_form` is off, the extension does not replace the official form UI.

### Hover / draw ball

- Controlled by `hover`; field name/K# resolution is independent of `link_field`.
- Insert/remove buttons (`.drg.in` / `.drg.out`) toggle the relation between the draw ball's base outline and the hovered item.
- The page outline's draw-ball `.drg` buttons are wired in `page_outline.js`; after a successful change, the relation list/count is refreshed and the draw ball is closed.
- Chip `{}` copy is part of `hover`; it is enabled only while hover replacement is on. It cannot disable the official site's own desktop chip copy.
- The page outline follows the Delite light/dark theme via the host `data-dlite-theme` attribute. All official `body.drk` selectors are rewritten to `:host([data-dlite-theme="dark"])`, not only the variable block, so the dark button invert, gradients, panel colors, and copy-tip colors apply inside the shadow DOM. The theme is refreshed when the overlay is shown again or the window regains focus.
- The page outline draw ball follows the official `shdw` behavior. The bottom `.shdw.btm` button remains in place and toggles between `.mxmz` and `.mnmz`; expanding adds `.xpd` to `.dln`, and `.shdw.top` is only the scroll gradient. The bottom shadow and button opacity follow the `.dln` scroll position, and scrollable descriptions get 24px bottom padding.
- In the page outline draw ball, both heading and chip `{}` copy on the first click. Chip clicks may also start the preview. Copying adds `cpd` / `seld` to the target and uses the official tip styling.
- Clicking a heading or chip name copies only the name (`data-src`), prevents navigation, adds `cpd` to the name, and shows the official copy tip.
- Hover behavior matches Delite: hovering the heading name adds `.seld` to `.knm`; hovering heading or chip `{}` adds `.seld` to the heading/chip and shows "クリックでコピー"; hovering a chip name adds `.seld` to `.knm` and `.mini_b` to the chip; hovering the heading `K#` sign shows the copy hint, and clicking it copies only the K# value.
- Hover panels are read-only. In the site draw ball, `content.js` blocks the official Ctrl/⌘+double-click and touch double-tap edit entry points on the heading and description. The page outline hover does not show an edit hint.
- Drag payloads match Delite: `application/json` contains `{ikon, kno_fg, kno_bg}` and `text/plain` contains `ikon`. Anchors use native drag; heading names and `{}` knobs become draggable on mousedown. Draw-ball foreground/background fields accept drops.
- Opening a child hover must preserve the parent panel's outer `scrollTop`; panel repositioning temporarily clears `max-height`, so `position_panel` captures and restores the scroll position.
- Nested hovers have no depth limit in either the Delite site draw ball or the page outline.
- Page outline hover close matches the site: leaving the panel schedules a close after 400 ms (220 ms for the official mini), and the timeout re-checks the pointer against the panel and mini rectangles before hiding. A pending hover on another chip is not cancelled when a child panel closes.

### Page outline

- Controlled by `page_outline`; the default is off. While off, the overlay cannot be shown and the action opens settings instead.
- `page_outline.js` is injected on demand by the service worker, not listed as a static content script.
- Created from the current page title and canonicalized URL.
- URL changes are watched every 500 ms. SPA/path/query changes hide the overlay; hash-only changes do not.
- Relation chips use the Delite JSON relation endpoint, which returns at most 10 `oln` entries. The displayed count uses the API `cnt` (total relations), not the chip count.
- If `link_field` is off, name input is passed raw to the Delite search page. The page outline opens that page in a new tab, unlike the normal outline's current-tab navigation.
- On mobile, tapping outside a field blurs it but does not close it. On desktop, outside pointerdown closes fields.
- The page outline's page lookup must not adopt a page outline from a previous URL during an SPA transition.

### Delete button

- `delete_button` gates only the extension's delete button.
- The button is a clone of the official `.sv` save button with `.udrw`.
- It keeps a pink/red theme on focus; the official `.sv:focus` blue background must not override it.
- The official empty-name/description deletion flow remains available independently.

## Delite integration points

- `POST /?fmt=stt` with `ego`, `knm`, `dln`, `upub` for creation; with `fg_drg_in` / `bg_drg_in` for plural relation insertion.
- `POST /KNo.OWNER/ID` with `drg_in` or `drg_out`.
- `GET /KNo.OWNER/ID?fg` / `?bg` / `?fmt=JSON`.
- `GET /?kw=...&fmt=JSON` for name search.
- Official UI selectors: `.bln`, `.mg`, `.oln`, `.ikon`, `.drg_in`, `.sgn_bg`, `.sv`, `.udrw`, `button.drg`, `.mini`.
- Official client globals used from `MAIN` world: `ae`, `ae.DG`, `ae.KNEST`, `ae.oln`, `ae.bln`.
- Official CSS/HTML/SVG is fetched at runtime and injected into the page outline shadow DOM; it is not bundled in the repository.

## Testing and local tools

- `tools/edge/` is local-only and gitignored. It contains Windows Edge automation, a dedicated test profile, login/check/draw/delete commands, and a registration command.
- Do not commit test account credentials, profiles, `registration.json`, `status.json`, or `references/*.local.*`.
- Test outlines must be created with `upub=14` (private).
- Before ad hoc Playwright tests, set the test profile's official draw-form default `Aejs_DG_upub__<ego>` to `14`; otherwise the official form can create public test outlines. After testing, audit own outlines from a logged-out context and convert any public test outline back to private with `POST /KNo...` and `upub=14`. The local, gitignored `tools/edge/private_outlines.py --fix` command performs both steps.
- The public repository contains no test account credentials or account IDs.
- Page outline tests must enable `dltUtilPageOutline` explicitly; the default is off.
- Typical local checks:
  - `node --check` on all JS files
  - ESLint with the local config
  - `python3 -m json.tool manifest.json`
  - Playwright smoke probes for settings, fields, page outline, and draw-ball buttons

## Publication and security notes

- No hardcoded API keys, passwords, cookies, or private keys were found in the tracked source at the time of this split.
- Git history may still contain older author emails, old test-account IDs, or local paths. A full history rewrite is required if those must not be published.
- `tools/`, `dist/`, `references/`, `*.local.*`, test profiles, `registration.json`, and `status.json` are gitignored.
- `manifest.json` currently requests all-site host permissions because the programmatically injected page outline can run on arbitrary pages when enabled. For store publication, consider switching to `activeTab` + programmatic injection.
- `content.js` contains a static `window.eval(...)` to access the official `ae` object. It is not remote code, but store review may flag it.
- Fetched Delite HTML is inserted with `innerHTML` after removing scripts/iframes/event attributes. Re-review the sanitizer for `srcset`, `style`, and other execution/loading paths.
- The repository does not yet include a `LICENSE`, `PRIVACY.md`, or `SECURITY.md`. Add them before public release.
- The extension is unofficial and not affiliated with Delite. Keep the disclaimer in `README.md`.
