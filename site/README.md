# The public page

One page, three languages, no framework, and no request to any other site.

| File | What it is |
|---|---|
| `release.mjs` | The version, name, size and address of the download; `npm run release` stops when the size is wrong |
| `copy.mjs` | Every sentence, written separately for each language |
| `pictures.mjs` | Still pictures, drawn with the app's kit; also the no-script version |
| `page.js`, `page.css` | What answers when somebody plays |
| `marks.mjs` | Where a Chinese or Japanese line may end: after a mark, or at a `\|` in the copy |
| `start.js` | Chooses between the played and the still version before the first paint; keeps the language somebody picked |
| `menu/` | The language menu: `langswitch.js` and `langswitch.css` are its behaviour and layout, shared by several sites and never edited here; `route.css` draws the sign on the roof and the route, with the bus at the language in use; after a choice `crossing.js`, shared as well, keeps the paragraph being read where it is, and `crossing.css` lets the bus of the menu leave its stop and come to the reader, who looks out through its windscreen, over whoever is aboard, at the page in the other language; `menu.mjs` is the markup, for the page and `404.html` |
| `entry.js` | Which language a first visit to the root address opens in |
| `lost.mjs` | `404.html`: one file for any wrong address, at any depth, on both hosts; everything is inside it |
| `foot.mjs`, `foot.css` | The last stop: who made this, on GitHub and by mail. `404.html` has the same in one line |
| `icon/` | The app's icon, the tortoise who carries the bus, with its IconFlow contract and receipt, the built files in `out/`, and the case of the snowflake it replaced |
| `window/` | The real window in each language, whole and as the part a phone shows, from `npm run pictures:window` |
| `DESIGN.md` | Why the page looks like this, what it learned from, and its proof record |
| `cards/` | Link cards per language, a scene without words, and the poster frame |
| `fonts/` | Noto Sans TC and JP cut to the characters in use, with their licence; `names-*` hold only the names in the language menu |

`npm run site` writes the page into `docs/`, together with copies of the app's
own `scene/`, `trip`, `words` and `cast` modules. The trip on the page is the
app's stage and the app's rules with made-up events, and it says so.

## First visit

The root address opens in the reader's saved choice, else in Japanese from Japan,
else in English. A link to a language, and `?lang=en`, opens as linked. The country comes from
`/cdn-cgi/trace`, which only Cloudflare answers, so this works on the mirror. **GitHub Pages gives no country:
there a first visit always opens in English**, and only a saved choice changes that. The foot of the page tells
readers about both; keep that sentence true when this changes.

`npm run verify:site` rides the finished page at six widths in each language and
fails when a figure or balloon touches the headline, a heading breaks inside a
phrase, or something is requested from elsewhere.

After changing Japanese or Chinese text, run `site/fonts/subset.py`; the check
names any character the fonts lack. After changing the drawing kit or the
headline, run `npm run pictures` and look at the results.

The icons come from `icon/master.svg`. After changing it, review it again with IconFlow (`check`, `review`, `score`,
`ship`) and run `npm run icons` and `npm run site`; the check refuses a master that differs from its receipt.

## What it may say

- Only what the app does today. `docs/limitations.md` settles doubts.
- One download: the file in `release.mjs`, straight from GitHub Releases. Beside
  the button, once and in one line, what a stranger needs: version, size, Windows,
  not signed, and Smart App Control. The licence is MIT; say it as a plain word.
- Sample content is made up and labelled. No invented users, numbers or quotes.
- Quiet is not done, answers are untrusted, L2 is never “isolated”, and the app
  is unofficial.
- A film needs its own review in each language before it is published.

## Publishing

Publishing to either host is the owner's decision. Nothing here uploads anything.

`npm run publish-set` lists exactly what each host would serve, and fails on a
file nobody decided to publish, a path from a computer, a private machine or
project name, an address, a secret, or a second canonical address. `npm run
check` runs it too. Add `-- --names` for the list.

0. **The release first.** The page links to a file on GitHub Releases, so that
   file has to be there before the page is.
1. **GitHub Pages** serves all of `docs/` from `main`, the Markdown guides
   included, so **pushing `main` publishes**. The page tells people to clone and
   run `npm run sample`, so the app and the page have to reach `main` together.
2. **Mirror**, afterwards: `npm run publish-set -- --out <new folder>` writes the
   page alone (no guides, no Functions). Upload that folder to the existing Pages
   project, production branch. Static files only: a request costs nothing there,
   and `/cdn-cgi/trace` belongs to the host.
3. The GitHub address is the canonical one on both. Then look at `/`, `/ja/`,
   `/zh-Hant/`, a wrong address, and the language a first visit gets on the
   mirror; the live hosts are not part of any check here.
