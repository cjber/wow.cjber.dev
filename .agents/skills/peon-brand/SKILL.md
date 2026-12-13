---
name: peon-brand
description: Peon's identity and the strict rules that keep peon.gg from looking or reading like a generated site. Use before adding or changing any page, style, icon, map drawing, image or visible text in `peon/`, and when reviewing one.
---

# Peon brand

Peon is an old map of Azeroth that answers questions. A player should feel they have unrolled
something from inside the game's world, and still get the answer in seconds. When something new is
needed, ask how an engraver of an antique atlas would have drawn it.

Two ways to fail, equally bad: a page so clean it could sell accounting software, and a page so
decorated that the answer is hard to find.

## Identity

- **Map.** The largest thing on any page that has one: inked coast, engraved waterlines, hatched
  bare rock, a compass rose. `scripts/tools-data/map.py` draws it and `lib/map.js` letters it. It
  shows real journeys and real positions from `peon/data/`.
- **Journey.** A red dashed line from a ring to a red X, both named. This is the picture people
  remember, so the first screen of the home page and the share image each show one.
- **Name.** "Peon" set in the blackletter. The icon is its capital P in red on framed paper.
- **Colour.** Brown ink on parchment, named in `:root` in `tools.css`, with one light look since
  paper has no dark mode. Red belongs to the journey, the answer, the current page, hover and
  errors. Any other colour must encode something in the game: travel over water, a portal, recipe
  difficulty, a node.
- **Type.** Grenze Gotisch, a blackletter, for the name, headings and the answer. IM Fell English,
  cut from 17th century type, for everything read as text, with its italic for labels and its small
  capitals for navigation and buttons. Its figure one looks like a capital I, so
  `fonts/figure-one.woff2` replaces it.
- **Layout.** The *sheet*: a panel of controls beside a map, in one double-ruled frame. A page
  without a map is a *ledger*: the panel beside tables. Prose explaining the method goes in
  `.notes` on the bare paper below.
- **Answer.** One large red figure and a sentence that qualifies it. Detail follows as an itinerary
  (the legs of a journey) or a table (anything with columns).

## Look

Each line is what to do, then the generated default it replaces.

1. Frame a whole sheet once with a double rule, and separate inside it with a rule or dotted line.
   Replaces cards, boxes in boxes and drop shadows.
2. Corners are square; circles only for map symbols and node swatches. Replaces rounded cards,
   pills and badges.
3. Texture is paper staining, and shade is the worn edge of the map. Replaces gradients, glows and
   blur, and the stock fantasy kit of torn edges, wax seals, gold bevels and leather.
4. Set labels in sentence case in the italic. Replaces spaced capitals, monospaced labels and a
   short label above a heading.
5. Give unequal things unequal size, in the order people need them. Replaces rows of three matching
   blocks, bento grids and stat tiles.
6. Show the tool working, with real data, in the first screen. Replaces a centred headline with two
   buttons.
7. A symbol is a solid ink drawing in `glyphs/` that names a tool or a means of travel, next to its
   words. Replaces icon sets, icons in tinted squares and emoji.
8. Number only what happens in order.
9. Keep still. State changes are immediate; the map moves only when dragged or given a new route.
10. Use native inputs, with a visible label and the browser's own behaviour.
11. Pictures are captures of the site or drawings of its data. Nothing is made by an image model,
    and no Blizzard art, logo or character appears.

## Words

The reader plays the game and wants an answer. Write what a knowledgeable guildmate would say.

1. Name the thing and the fact: "14 materials are priced at what a vendor pays". An adjective of
   praise gets replaced by the fact behind it or deleted.
2. A label, heading or sentence that repeats what the screen already shows is deleted. That covers
   introductions, instructions for obvious controls and closing summaries.
3. Neighbouring descriptions each carry a different fact, so they do not share one sentence shape.
   Three items appear in a list because there are three.
4. State what is so. Contrasts with what it is not, and trailing clauses about why it matters, go.
5. Give the condition behind a caveat: "Waits are averages", with how they are averaged.
6. A button is a verb and its object, "Plan route". A link names its destination.
7. An error says what failed and what to do next. An empty result names the next action.
8. Sentence case. Commas, colons and full stops; no dashes as punctuation, arrows, middle dots or
   exclamation marks.
9. Claims about price, privacy or installation appear once on the site, if at all. User counts,
   quotes and logos appear only with a public source.
10. The name is Peon. Visitors are players, never peons, and no orc jokes or voice lines.
11. Keep the Blizzard trademark line in every footer.

## Check before shipping

`tests/peon-brand.test.js` holds the rules that are facts about files. The rest needs eyes:

1. Capture every changed page at 1280 and 390 wide under the CSP in `_headers`, and look at each
   capture at full size. No console error and no sideways scroll.
2. Cover the name. If the page could belong to another product, find which element came from habit
   and redraw it from the map.
3. Point at each element and say what a player loses without it. If nothing, delete it.
4. Read all changed text aloud in one sitting, against the list above.
5. Text contrast is at least 4.5:1, and map symbols and control edges at least 3:1.
6. Use the page by keyboard alone, with focus always visible.

A change to the identity itself goes to the owner as drawn mockups before it is built. Add a rule
here only with the drift that caused it.
