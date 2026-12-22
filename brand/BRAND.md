# Talli brand kit and design system

Talli keeps a tally of your benefits: what lands, when, and what you can still earn.

## The icon
Four white strokes stand in blue hills under the North Shore mountains. A gold fifth crosses them and closes the count.

- `../tools/icon.mjs` draws it as six layers and is the source of truth. `node tools/make-icons.mjs` writes every icon file from it: the Icon Composer bundle (`../Talli.icon`), the light, dark and tinted iPhone icons, the Watch and Mac icons, and the web sizes. Never edit those files by hand.
- Light mode is dawn, dark mode is the same place at night, tinted is greys on black.
- `mark.svg` is the tally in one ink (`currentColor`), for places too small or too plain for the scene. Clear space is one stroke wide.
- No text, no outline, no extra objects.

## The scene
The site's hero, the App Store banner and the trailer are the icon made wide: sky, range, hills. Things stand in the hills, and the section below is the ground. Files are `../web/art/range-*.svg` and `hills-*.svg`.

## Colour
| Role | Light (dawn) | Dark (night) |
|---|---|---|
| Sky, top to horizon | `#1A4C9C` `#2F74C8` `#8FC4F2` `#FFD9A0` `#FFB067` | `#050E22` `#0F2C5E` `#1F4A8C` `#B8735A` `#E0884C` |
| Hill, ground | `#2A5CA0` `#0A2850` | `#0F2A58` `#030B1C` |
| Gold | `#FFBC2F`, deep `#FF9A1F` | same |
| Buttons | `#2F6FB0`, white text 5.2:1 | same |
| Links | `#2F6FB0` | `#7FB6E3` |
| Text, background, surface | `#1d1d1f` `#ffffff` `#f5f5f7` | `#f5f5f7` `#000000` `#1c1c1e` |

Blue is for actions and links. Gold means counted: a cheque that landed, a bar that filled, a label on the ground. Gold is never a button and never text on white.

Neutrals are cool greys. Never beige, brown, purple or teal in the interface.

## Type
The system font: `-apple-system, BlinkMacSystemFont, "SF Pro Text", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif`. Scale 34/41 bold, 22/28, 17/24, 15/20, 13/18. No webfonts.

The one exception is the Home amount: SF Pro Rounded bold (`ui-rounded` on the web, `.rounded` design on Apple), proportional figures, 56 points at most, with the $ at half size, grey and raised.

## Space and shape
- Space on the 8 point grid: 4, 8, 12, 16, 24, 32, 48. Side margin 20. Reading column 680.
- Radii: cards and grouped lists 20, fields 12, controls fully round, icon 22 percent.
- Controls are 48 points tall capsules, one height in a row. Focus is a 4 point ring at 30 percent accent.
- Motion is 0.2 s ease and honours reduced motion.

`tokens.css` holds the app's own colours. Everything else comes from the shared token file.
