<img src="assets/icon.svg" width="64" height="64" alt="">

# Hammer Climb

You sit in a pot. You have a hammer. There is a mountain.

A browser game in the style of Getting Over It with Bennett Foddy, with friends on the same mountain. The mouse is the only control and there are no checkpoints. The map, character, art, sound and narration are original. "Hammer Climb" is a working title, set in `src/shared/config.ts`.

Play it at https://gameplane.dev. Open it and pick Hammer Climb, or go straight to https://gameplane.dev/play/hammer-climb/.

![Seven moments of a climb, from the garden to the bell](docs/climb.jpg)

## Run it yourself

You need Node 24 or newer.

```sh
npm ci
npm run build
npm start
```

Open http://localhost:4310 and press "Start climbing".

- Move the mouse to move the hammer. Hook things, push off things, swing. A trackpad works, and so does a finger, but a mouse is easier.
- Esc pauses. Mouse sensitivity, volume, subtitles and picture quality are in Settings.
- The browser saves your position every two seconds and more often during a fall. Reloading in mid-air puts you back in mid-air, still falling.

To play with friends, press "Climb with friends" and send them the link. They pick a name and they are in. Everyone climbs their own climb and nobody can block you. If your connection drops you keep climbing, and the game rejoins by itself.

## Work on it

```sh
npm run dev      # room server on 4310, game with live reload on http://localhost:4311
npm run check    # typecheck, unit tests, production build
```

These run against a real browser. Install it once with `npx playwright install chromium`, start the game with `npm run build && npm start`, then:

```sh
node tests/e2e-climb.ts                                   # climbs from the garden to the bell with mouse events only
node tests/e2e-rooms.ts --url http://localhost:4310       # two browsers in one room, one leaves and comes back
node tests/e2e-progress.ts --url http://localhost:4310    # a fall costs height through a pause, a reload and a crash
node tests/e2e-ui.ts --url http://localhost:4310          # every screen at four sizes
```

| Folder | What is in it |
|---|---|
| `src/shared` | Physics, the mountain, the message format. The browser, the server and the tools all run this code. |
| `src/client` | Drawing, sound, menus, saving, input |
| `server` | One Node process. It serves the built game and passes positions around each room. |
| `tools` | The climbing bot, a difficulty estimate, performance measurements, screenshots, the narrator |
| `tests` | Unit tests, and `e2e-*.ts` for the browser |

### Changing the mountain

Each stretch is one file in `src/shared/level/sections`. After an edit, check that it can still be climbed:

```sh
node tools/climb.ts 3         # the bot climbs stretch 3, one rest to the next, and draws it to .artifacts
node tools/playtest.ts 3      # guesses how hard it is for a clumsy player
```

Then prove the whole climb on a fresh build with `node tests/e2e-climb.ts --save`. It starts from the last recording, works out new moves where the old ones no longer fit, and saves the result. That takes a few minutes after a change and about 15 seconds when nothing changed. If you added or removed a rest, run `node tools/climb.ts tape` first, which records from scratch in about 6 minutes.

Changing the physics in `src/shared/sim.ts` or `FEEL` in `src/shared/config.ts` means checking all nine stretches again.

## Host it

```sh
docker build -t hammer-climb .
docker run -p 4310:4310 hammer-climb
```

It is one container with no database. Rooms live in memory, so run a single copy. A restart empties the rooms and players rejoin by themselves. Nobody loses height, because each browser keeps its own save.

- `PORT` sets the port. The default is 4310.
- `PROXY_HOPS` is how many proxies stand in front of the server. The default is 1. The server uses it to tell visitors apart when it limits connections, so set it to 0 if browsers reach the container directly.
- `/healthz` answers when the server is up.
- `SITE_DOMAIN` is a build argument, for example `--build-arg SITE_DOMAIN=example.com`. Shared links need it to show their picture.

### Where it runs now

The game is part of Console, the launcher at https://gameplane.dev, along with the other games. Console keeps its own copy, so merging to `main` here does not change the live game. To update it, run this in the Console folder:

```sh
npm run sync -- hammer-climb    # copies the game from its worktree on this machine, builds it and checks that it starts
npm run deploy                  # puts Console online again, which cuts off everyone who is playing
```

Console copies the worktree, not GitHub, so have the version you want checked out there first.

The game also has a Railway project of its own, `hammer-climb`, which has been off since December 22, 2026. Deploying this repo with `npx @railway/cli up` turns it back on. That makes a second site with separate rooms and a second bill.

If you do want that, keep `PROXY_HOPS` at 2 there. Railway adds its own address after the visitor's, and with 1, everyone behind the same Railway proxy shares one connection limit. The health check and region are in `.railway/railway.ts`, which a deploy does not read. `npx @railway/cli config apply` does.

## Credits

Fonts are Besley, Rammetto One and Mansalva, under the SIL Open Font License. The licences are next to the font files. The narrator is a synthetic voice, and `tools/voice/README.md` says how to make its lines again.

Created in [T3 Code](https://t3.codes).
