# Barrow design

Read this before you change a screen. The values live in `packages/ui/tokens/barrow.tokens.json`; this file says why.

Barrow shares its look with four other tools: Unclash, Vouch, Yardwright and Sitehand. Typeface, greys, corners, shadows and the way buttons work are the same in all five, so do not change those values here. Barrow's own: its green, its name and logo, how large things are on site, and its checks. New parts are small, exact and close together.

## Where it is used

Outside, in sun, with gloves, by people in a hurry who may read English as a second language. So: few words, big targets, strong contrast, one obvious action.

## The four choices

| Layer | Choice |
|---|---|
| Behaviour | Radix Primitives. One behaviour library; do not add another. |
| Motion | Motion, with the duration and ease tokens. Off when the device asks for less motion. |
| Style | Design tokens in the W3C format, turned into CSS variables and Tailwind v4 utilities by `pnpm tokens` |
| Distribution | The `@barrow/ui` workspace package. Components are ours, not a dependency. The shared look gives the token values, the logo files and a few classes (`fam-actions`, `fam-ask-answers`, `fam-chosen` in `base.css`). |

## What we took, and from where

| From | What | Licence |
|---|---|---|
| [shadcn/ui](https://ui.shadcn.com) | The pattern for components (variants, parts, names), one thin edge on fields, a side menu, calm surfaces, small corner steps. No files were copied. | MIT |
| [Inter](https://rsms.me/inter/), [IBM Plex Sans Arabic](https://github.com/IBM/plex) | The typefaces, Latin and Arabic | SIL OFL 1.1 |
| [Lucide](https://lucide.dev) | Icons | ISC |

## Colour

Nearly everything is ink and clean grey, without a green tint. The values are hex.

| Token | Work |
|---|---|
| `brand` (dark; light in the dark theme) | The main button, and what is switched on. One main button on each screen. |
| `accent`, Barrow's green | Says which app this is: the logo and the open menu item. Never a button, a chosen row, a chart or a status. A test fails if another file uses it. |
| `marker` (dark) | "New": the word, and the count on a tab. |
| `success`, `info` | Ink on grey, with an icon and a word. Done is a tick, not a colour. |
| `warning` amber, `danger` red | Only when a person must look: soon; late, stopped, delete. Always with an icon and a word. |

- "Stop work" and "Urgent" are solid red and "Today" is amber. The other priorities are grey, so a list reads at a glance.
- A chosen row in a list is grey with a dark edge (`fam-chosen`). A chosen place or kind is a dark button.
- In a list, use the `tint` button. Keep the solid button for the one main action of a screen.
- A link has the colour of text, so it has a line under it. A link with an icon does not need the line.
- Your own chat messages are dark, others are grey.
- The dark theme has its own values. Both apps start light, because sites are bright. People choose light, dark or "like the device" in Me (phone) and in the menu under their name (console). The sign-in page follows the app.
- `pnpm contrast` checks 154 pairs (4.5:1 for text, 3:1 for edges and icons) and then how far the status colours stay apart for people who cannot see red, green or blue. Red and amber boxes are close for some of them, so there the box and its text count together. This is one more reason why a status always has an icon and a word.
- A plain button is white with a thin line (`border-control`), not a grey block. That line may be pale, because the words in the button carry the meaning. The edge of a field is darker, 3:1.

## Shape and space

- Corners: 4 for tags, 6 for buttons and fields, 8 for groups and the large buttons, 10 for sheets and dialogs. Round for faces, switches and the play button.
- Separate with space first, then a thin line, then a surface. A `Card` is for a group of things in the console, not for each item.
- Shadows only on things that float: menus, sheets, messages.
- `ActionBar` holds the main action of a phone screen, just above the tabs: first the main button, full width, then at most two under it.
- A new page rises 6px in 220ms. Buttons give a little when pressed.

### Three sizes of the same parts

The tokens have one set for a computer. `density` in the token file has two others, and the build writes them as CSS. So a component uses `h-control-md` or `text-md` and never asks where it is.

| | Computer | Small screen, under 1024px | Site: the phone app, always |
|---|---|---|---|
| Set by | nothing | a media query | `data-density="site"` on `<html>` |
| Text, second text | 13, 12 | 14, 12 | 15, 13 |
| Page title | 20 | 20 | 20 |
| Controls | 32 | 44 | 52, small ones 44 |
| Main button, the two under it | 36 | 44 | 60, 52 |
| Icons | 16 | 16 | 20 |

Fields have 16px text on a small screen, or an iPhone zooms in.

## Type

**Inter**, with **IBM Plex Sans Arabic** for Arabic: 400 to read, 500 for names, labels and buttons, 600 for headings. Nothing is smaller than 12px, except the words under a tab icon, a count and the initials in a face (11px). Icon lines are 1.6. Times, tables and counts use figures of equal width.

Both are under the SIL Open Font License and are served from the app.

## Logo

A wheelbarrow in three shapes: tray with handle, leg, wheel. The wheel has Barrow's green. The files in `packages/ui/assets/brand` are final: do not edit them.

- **Inside the app:** `BarrowLogo` (symbol and name) or `BarrowMark` (symbol). They follow the theme.
- **Browser tab and home screen:** the green tile, `favicon.svg` and `app-icon.svg`. `pnpm --filter @barrow/phone assets` makes the icons from them.

## Rules

1. **Tokens only.** No hex, `rgb()`, Tailwind palette class or raw milliseconds in components or apps. `check:tokens` fails otherwise.
2. **52px targets on the phone** (`h-tap`), never under 44px. In the console 32px, and 44px on a small screen.
3. **Never colour alone.** Priority, status, unread and urgent all have words, and an icon where it helps.
4. **Every background has its own text colour** (`marker` with `marker-foreground`).
5. **Reuse, then extend.** Look in `packages/ui` first. Parts used by one app stay in that app.
6. **Icons are lucide**, next to a word unless the meaning is certain.
7. The focus ring is always visible, and a focused field stays clear of the bars.
8. **One wrong click never loses words.** Put `<Unsaved when={...} />` in every dialog or sheet where people write, and make Cancel a `DialogClose`.

## Voice

- **Speaking is the main action** on Notes: the large dark button above the tabs. Typing and photo are under it, find is at the top.
- One tap starts the recording; there is no form before or after. The recorder covers the screen (`FullScreen`), with the time in `text-timer`, bars that move with the voice, and one red Stop. Red here means "it is recording".
- Escape does nothing in the recorder. Cancel asks first after 5 seconds of speech.
- Always say who wrote the words: the computer, or the person who corrected them.
- User text has `dir="auto"`, so Arabic runs from right to left inside an English screen. Fields do the same while you type.

## Evidence

Save first, add later. After a note is saved, one card says so and offers a place, a photo, a video or a file. "Done" closes it; nothing is required. The same three buttons are on the note itself for its writer. A video shows a still picture and loads only when somebody plays it.

## Words

- Say what happens: "I've read this", "It is done", "Stop work". Not "Acknowledge", "Resolve", "Critical".
- Short sentences. Present tense. No idioms, no exclamation marks.
- An error says what to do next. Text from a server or browser never reaches the screen.
- Labels live in `packages/shared/src/taxonomy.ts`, so both apps and emails use the same words.

## Exceptions

| Where | What | Why |
|---|---|---|
| Keycloak login theme | Its own copy of the token CSS | Keycloak cannot read our packages. `pnpm tokens` writes the copy, and the check fails when it is old. |
| Brand SVG files | Hex | Used outside the apps |
| Widths of bars, position in a recording | Inline style | The value is data |
