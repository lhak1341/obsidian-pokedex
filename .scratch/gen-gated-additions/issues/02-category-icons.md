# Category icons and the text/icon toggle

Type: prototype
Status: resolved
Claimed: lhak1341 (session 2026-12-11)
Blocked by: —

## Question

Which three Lucide icons stand for Physical, Special and Status in the move table, and does the existing Type icons setting also switch Category between text and icon, or does Category get its own setting? The official symbols are an orange starburst (Physical), blue concentric rings (Special) and a grey yin-yang-like circle (Status); the user's first candidates were astroid/target/eclipse, and none is confirmed to exist in Obsidian's bundled Lucide. Prototype: candidate sets drawn in the real move table at wide and narrow widths, text and icon modes, plus colour (a colour literal goes only in `src/styles/pokemon-colours.css`).

## Answer

Resolved 2026-12-11 with the user, from the prototype [prototypes/02-category-icons.html](../prototypes/02-category-icons.html) (Obsidian's own bundled Lucide, extracted from the installed `obsidian.asar`; the move table at its three widths).

- **Icons:** Physical `astroid`, Special `circle-dot`, Status `eclipse`. All three exist in Obsidian's bundled Lucide; none is a Type icon (the candidate pools excluded `hand-fist`, `zap`, `flame`, `moon`, `tornado`, `droplet`, so a row never repeats a glyph).
- **Looks:** icon mode is a filled circle with a white glyph, as the Type icons draw (`TypeBadge`'s `type-badge-icon`); text mode is a coloured text pill, as the Type badge draws.
- **Colour:** the game-like palette (orange / blue / grey). The prototype's values (`#E8702A`, `#3F7FD6`, `#9A9A9A`) were approximations, not sampled from the games; they go in `src/styles/pokemon-colours.css` as `--pkdx-` variables.
- **Setting:** Category gets its own text/icon toggle, independent of Type icons.

Shown in the prototype but not explicitly confirmed, so still open: the narrow widths (< 400px) always draw the icon whatever the toggle, as the Type column does; header labels Cat / Cat / C; the exact colour values; the new setting's name, default and place in the settings tab.

