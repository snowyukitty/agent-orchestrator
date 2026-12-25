# The public page and the guides

GitHub Pages publishes this folder at
<https://snowyukitty.github.io/agent-orchestrator/>, so everything in it is
public. The Markdown guides are written here by hand.

`index.html`, `ja/`, `zh-Hant/` and `site/` are generated. Change them in
[`../site`](../site/README.md) and run `npm run site`. `npm run check` fails when
they differ from their sources.

`assets/readme/` holds the pictures in the README: the real window during a
sample run, with made-up accounts and simulated terminals. `npm run pictures`
takes them again and records each size and SHA-256 in `manifest.json`.

To look at the page, serve the folder, for example with
`python -m http.server 8765 --bind 127.0.0.1 --directory docs`. Opened straight
from disk, a browser refuses its modules and shows the still version.
