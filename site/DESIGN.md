# Design note

**One bold decision:** you play the bus first, and then the same moment stands
there as the real window, larger than any drawing. The app looks like the page
because the page runs the app's own stage; the pictures prove it.

- **Reader:** somebody who runs several command-line agents and loses track of
  them. They should leave knowing what it is, what it looks like, and what they
  need to run it.
- **Style:** the app's own (bus, paper grain, six flat grounds, Barlow Condensed).
  No website-art style card is used. Ranking borrowed from `pictures-first`: the
  subject outranks the site's drawings.
- **Cards:** taste (T1, T9, T11, T12), deai, proof, wrap, lingo, comfort, portable.
- **Learned from:** FableQuest, captured live as a full page at 1280 px on
  2026-12-25 and looked at: real pictures lead, the drawings stand beside them,
  and each says something the picture cannot. hitohira-hana was captured the same
  way and only skimmed; the other two favourites were not opened.
- **Changing language:** the bus that stands in the menu does it. It comes to the
  reader and shows the other page through its windscreen; nothing else drives in
  to hide the change. Aboard are the riders the reader put there. A press skips
  it, and with less motion, or in a browser that cannot draw it, the page just
  changes, at the same paragraph.

## Judged first, then scanned

| What failed the reader | What changed |
|---|---|
| 8,500 px of page and not one pixel of the real window. Nobody could tell whether the bus is the app or a metaphor | Four pictures of the real window per language: the stop, a trip waiting, a write-up with its warning, a trip that broke off. A phone gets the part to look at and a link to the whole |
| The first screen was a joke about a frog; what the product is came below it | The joke stays first. Right under it, two short sentences say the whole job; beside the name, that it is a Windows app, and the way to the download |
| "No download" came after nine tenths of the page | The download, since 0.5.0, is linked in that first line and stands above the first picture with its terms |
| On phones the frog's name was cream on green, and the hill ended in a hard line at its feet: a still picture's pattern shared its id with the stage's | Dark name with a halo; the stills have their own pattern |
| The space above the terminals looked unfinished | Whoever hides behind a terminal shows an ear |
| On a phone the waiting picture was a whole window made small, and its steps could not be read | The part a phone shows comes from the smallest window the app opens, where the bus stands right above its step; the whole window is one tap away |
| “Read the code” was words without a link, and the missing licence was said far below | The link is in the sentence, and the sentence says which licence it has |
| Text at 200% ran into the headline; paper printed cream on white with the answers folded; a chosen button looked like the other one in forced colours | Room is measured, print rules, system colours |

**Ledger, conventions kept on purpose.** Flat scenes made of shapes (M3): they are
the product's interface. Pictures repeated down the page (M5): each bus carries a
different state, and that is the point. "No cookies. No trackers. One frog." (C2):
one, and both facts are checked by `npm run check`. Questions that unfold: he is
the driver, and there are six. Two headings of two short sentences remain; the new
one was rewritten into a plain sentence to keep it at that.

**Swap test.** With another product's name, the stop, the empty seat, the tagged
parcel, the little bus and the Wednesday bus stop making sense. "Say it once" and
"Where things stand" would survive the swap; the first is held by who is
listening, the second is plain facts.

**Where the build departs from this note.** The first screen on a wide window is
still the played scene alone; the real window starts below it. The first screen is
the part people try; the line under the headline and the one beside the name carry the facts.
The write-up in the Japanese and Chinese pictures is in English, because the
sample agents only speak English; the captions say so.

## Proof record, 2026-12-25, page edits checked again 2026-12-26

Repeated on 26 December: the frames, large text, spacing, forced colours, no script,
axe-core, the keyboard trip and `verify:site`, in Chrome; the two sizes in Firefox
and WebKit. Reading comfort, page weight and print are from the 25th.

Windows 11, local server, headless. Chrome (installed) unless named; Playwright
Firefox and WebKit builds; device scale 1; motion reduced except where measured.

| Frame | Result |
|---|---|
| 1280×900 and 390×844, three languages: overflow, clipped text, broken pictures, console | pass, also in Firefox and WebKit |
| 320×256 (1280 at 400% zoom), 844×390 | pass: no sideways scroll, nothing cut |
| Text at 200% on 1280 and 390; WCAG text spacing on 390 | pass after fixes |
| Forced colours, dark palette, English | pass after fixes; the drawings keep their own colours |
| Reduced motion | pass; no endless motion without it either |
| Without a script | pass: the still story and all pictures |
| axe-core 4.11.4, WCAG 2.2 A/AA and best practice, 3 languages × 2 widths, folded and unfolded | no violations. It left 21 to 28 text contrasts per page undecided; `verify:site` computes them against their grounds, all 4.5:1 or more |
| Keyboard, whole page and one whole trip up to the opened parcel | pass |
| `verify:site`: 18 trips, 5 wrong addresses | pass. Each trip also doubles the letters once: the scene has to move down, not run under them |
| Reading comfort (website-art tool) | no tight or moving text; nothing under 14 px |
| Page weight, uncompressed | first view 0.76 MB (en), 0.98 MB (zh), 0.87 MB (ja phone); whole page 1.23, 1.45, 1.04 MB. Layout shift 0.01 or less |
| Print, A4 PDF | pass; answers print unfolded, 11 pages |
| Contrast of non-text parts, share card in a real client, a real phone, a real screen reader, native readers of the Japanese and Chinese, both live hosts | unverified |

The maker did all of this. It is not an independent review.
