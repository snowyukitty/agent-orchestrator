# The public page

One page, three languages, no framework and no request to anywhere.

| File | What it is |
|---|---|
| `copy.mjs` | Every sentence, written separately for each language |
| `pictures.mjs` | Still pictures, drawn with the app's kit; also the no-script version |
| `page.js`, `page.css` | What answers when somebody plays |
| `marks.mjs` | Where a Chinese or Japanese line may end: after a mark, or at a `\|` in the copy |
| `start.js` | Chooses between the played and the still version before the first paint |
| `cards/` | Link cards per language, a scene without words, and the poster frame |
| `fonts/` | Noto Sans TC and JP cut to the characters in use, with their licence |

`npm run site` writes the page into `docs/`, together with copies of the app's
own `scene/`, `trip`, `words` and `cast` modules. The trip on the page is the
app's stage and the app's rules with made-up events, and it says so.

`npm run verify:site` rides the finished page at five widths in each language and
fails when a figure or balloon touches the headline, a heading breaks inside a
phrase, or something is requested from elsewhere.

After changing Japanese or Chinese text, run `site/fonts/subset.py`; the check
names any character the fonts lack. After changing the drawing kit or the
headline, run `npm run pictures` and look at the results.

## What it may say

- Only what the app does today. `docs/limitations.md` settles doubts.
- No download until GitHub Releases has one, and nothing about a licence until
  one is chosen. The check refuses the usual phrases; change it with the facts.
- Sample content is made up and labelled. No invented users, numbers or quotes.
- Quiet is not done, answers are untrusted, L2 is never “isolated”, and the app
  is unofficial.
- A film needs its own review in each language before it is published.

Pages serves `docs/`. A mirror exists at <https://agentorch.pages.dev/>.
Publishing to either is the owner's decision.
