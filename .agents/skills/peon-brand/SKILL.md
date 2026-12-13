---
name: peon-brand
description: Peon's identity and the strict rules that keep peon.gg from looking or reading like a generated site. Use before adding or changing any page, style, icon, map drawing, image or visible text in `peon/`, and when reviewing one.
---

# Peon brand

Peon is a road atlas for WoW: Forever. The terrain map is what the site has that others do not, and
a peon was first someone who travels on foot. Every choice below follows from that. When something
new is needed, ask what a printed road atlas does, and do that.

## Identity

- **Map.** The map is the largest thing on any page that has one, and it runs out of the header
  with no frame. It draws real journeys and real positions from `peon/data/`.
- **Mark.** A red lowercase "p": a ring on a post. The same shape marks the start (ink) and the
  finish (red) on the map. `favicon.svg` is the mark and the header SVG is the wordmark; redraw
  neither.
- **Colour.** Sampled from the map and named in `:root` in `tools.css`. Sea is the header and
  footer, ink is text and the main button, white is the sheet. Red belongs to the route, the mark,
  link hover and errors. A new colour must encode something on the map or in the game, as the
  difficulty squares do.
- **Type.** Overpass, drawn from American road signs, self-hosted. Size and weight carry all
  hierarchy. Figures in columns are tabular.
- **Layout.** The *sheet*: an index column beside a map that fills the window. A page without a map
  is a *ledger*: the index column beside tables. Prose explaining the method goes in `.notes` at
  the foot of the page.
- **Answer.** A result is one large figure and a sentence that qualifies it. Detail follows as a
  strip map (steps of a journey) or a table (anything with columns).

## Look

Each line is what to do, then the generated default it replaces.

1. Separate with space, a table rule or the edge of the map. Replaces cards, boxes in boxes,
   shadows and coloured side borders.
2. Corners are 2 px on controls and square elsewhere; circles only for map symbols. Replaces one
   large radius, pills and badges.
3. Fill with flat colour. Replaces gradients, glows, blur and textures.
4. Set labels in sentence case at text size, in Overpass. Replaces small spaced capitals,
   monospaced labels, and a short label above a heading.
5. Give unequal things unequal size, in the order people need them. Replaces rows of three matching
   blocks, bento grids and stat tiles.
6. Show the tool working, with real data, in the first screen. Replaces a centred headline with two
   buttons.
7. Use words. The only symbols are ones the map also draws. Replaces icon sets, icons in tinted
   squares and emoji.
8. Number only what happens in order.
9. Keep still. State changes are immediate; the map moves only when dragged or given a new route.
10. Use native inputs, with a visible label and the browser's own behaviour.
11. Pictures are captures of the site or drawings of its data. Nothing is made by an image model,
    and no Blizzard art, logo or character appears.

Dark mode is the same page after dark: deep sea blue with the map dimmed. Check both schemes.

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

1. Capture every changed page at 1280 and 390 wide, in light and dark, under the CSP in
   `_headers`, and look at each capture at full size. No console error and no sideways scroll.
2. Cover the wordmark. If the page could belong to another product, it has drifted: find which
   element came from habit and replace it with something from the atlas.
3. Point at each element and say what a player loses without it. If nothing, delete it.
4. Read all changed text aloud in one sitting, against the list above.
5. Text contrast is at least 4.5:1, and map symbols and control edges at least 3:1, in both schemes.
6. Use the page by keyboard alone, with focus always visible.

Passing the list is the floor. Banning one habit tends to bring in the next most common one, so
settle a doubt by returning to the atlas, and add a rule here only with the drift that caused it.
