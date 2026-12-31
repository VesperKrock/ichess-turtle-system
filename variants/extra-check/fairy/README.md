# Fairy-Stockfish for iChess 8×8 variants

Fairy-Stockfish by Fabian Fichter and contributors is distributed under GPLv3. The engine runs in its own browser Worker and exchanges UCI position and move commands with iChess. This directory contains the notices and source for the distributed engine.

- [Complete corresponding source and build instructions](fairy-stockfish-corresponding-source.tar.gz)
- [GNU General Public License v3](Copying.txt)
- [Authors](AUTHORS)
- [Upstream WASM port at the exact revision](https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/b2e693ef1e111233ce3fb40685921708b3276ed6)
- [iChess changes to the upstream port](single-worker.patch)

The build uses UCI variants `3check`, `kingofthehill`, `chess` with `UCI_Chess960`, and `duck`, with Fairy-Stockfish's classical variant evaluations. For Duck Chess the Worker sends and receives paired piece and duck moves in one UCI command. It includes no external weights. It uses one search thread inside the dedicated browser Worker, so GitHub Pages and mobile browsers can load it with ordinary cross-origin isolation settings.

To rebuild, extract the corresponding source and run from its root in a Docker-capable shell. The exact Docker image is `emscripten/emsdk@sha256:af45409f3199d88db4b1b03af0098532c8fb33a375ac257463eeb0a622870d06`.

```sh
docker run --rm -v "$PWD:/fairy" -w /fairy/src emscripten/emsdk@sha256:af45409f3199d88db4b1b03af0098532c8fb33a375ac257463eeb0a622870d06 make -j 6 all ARCH=wasm nnue=no largeboards=no EM_COMMIT=b2e693e EM_UPSTREAM=b2e693e EM_EMSCRIPTEN=3.1.74
```

The generated outputs are `src/stockfish.js` and `src/stockfish.wasm`. The source archive includes the engine's modified source and Makefiles. iChess downloads the Worker when a variant Bot needs its first move.
