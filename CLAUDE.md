# Voyage DL

## Context

Desktop app for a kid travelling without a phone. The idea: download music as MP3 from YouTube or Deezer before leaving, so it can be played offline.

Initial inspiration: https://github.com/TannerNelson16/playlistdl (a Python/Flask web app). This project keeps the same idea but ships as a native desktop app built with Tauri.

**Note:** the app UI is in French on purpose (it's meant for the author's kid). Code, comments, commits and docs are in English.

## What the app does

The app has two modules, accessible from a home screen:

### Download module
1. The user pastes a URL (YouTube video/playlist, or Deezer playlist)
2. The app parses the URL and fetches the track list
3. For a playlist, the user picks which songs to download
4. Download as MP3 (or M4A) into the chosen folder
5. A persistent download queue handles multiple jobs; a MiniPlayer lets the user listen to already-downloaded tracks while downloading

### Quiz module (blind test)
- Loads a Deezer playlist and plays 30-second previews (or streams via yt-dlp when offline)
- **5 modes**: QCM (multiple choice), free text input, multiplayer (keyboard buzzers), chrono, elimination
- **3 guess targets**: title / artist / both / decade
- **4 difficulty levels** + customisable extract duration + pre-round countdown
- **Jukebox mode**: auto-advance between rounds, plays the full track in the MiniPlayer after each reveal
- Buzz sounds generated via Web Audio API (no external audio files)
- Playlist history with star ratings, best scores, and best chrono times
- Track enrichment: Wikipedia snippet (FR/EN, track > album > artist priority) + MusicBrainz metadata (label, country, year, genres)

## Tech stack

- **Frontend**: React 18 + TypeScript + Vite
- **Backend**: Rust via Tauri v2
- **Downloading**: `yt-dlp` (audio extraction) + `ffmpeg` (MP3 conversion), bundled as Tauri sidecars
- **Deezer**: Deezer public API to fetch playlists, then YouTube lookup via `yt-dlp ytsearch` for each track

## Layout

```
src/                    # React + TypeScript frontend
  App.tsx               # Top-level component, screen routing, download queue state
  types.ts              # Shared TypeScript types
  components/
    SetupScreen.tsx     # First launch: pick the download folder
    HomeScreen.tsx      # Home hub: navigate to Download or Quiz
    MainScreen.tsx      # Download screen: URL input + analysis
    TrackList.tsx       # Track list with selection
    DownloadProgress.tsx # Per-job download progress
    DownloadQueue.tsx   # Multi-job download queue
    MiniPlayer.tsx      # In-app audio player (downloaded files + jukebox)
    QuizScreen.tsx      # Full quiz/blind-test module (~2300 lines)
    Settings.tsx        # Settings modal
    Alert.tsx           # Alert component
  hooks/
    useConfig.ts        # Config read/write hook
    useDownloadedFiles.ts # Scan download folder + fuzzy isDownloaded()
    useTheme.ts         # Dark/light theme toggle (persisted in localStorage)

src-tauri/              # Rust + Tauri v2 backend
  src/
    main.rs             # Entry point
    lib.rs              # Module exports + Tauri state registration
    commands/
      mod.rs            # Shared types (TrackInfo, DownloadSummary, Config)
      config.rs         # Config read/save
      youtube.rs        # YouTube URL analysis via yt-dlp
      deezer.rs         # Deezer playlist fetch + YT search per track
      download.rs       # MP3/M4A download with progress events
      analyze.rs        # Cancel/pause state for Deezer YT-search loop
      cache.rs          # Two-level disk cache (URL→tracks, query→track)
      enrichment.rs     # Wikipedia + MusicBrainz enrichment; yt-dlp stream URLs
    utils/
      sidecar.rs        # Bundled yt-dlp/ffmpeg binary management
  scripts/
    build-ffmpeg-slim.sh # Custom slim ffmpeg build (macOS only)
```

### Navigation flow

```
setup → home → main (download)
             ↘ quiz
```

## Web version

Same React app without Tauri, served by `game-server/` with the multiplayer rooms.

- `/` is the players' phone page (`game-server/public/`), `/hote` the host app (`dist/`), protected by Authentik (OIDC) or `HOST_CODE`
- `/demo` is the only part of the host app open to everybody (`PublicDemo.tsx`): robots play in a room that nobody can enter. `connectVisitor()` in `rooms.js` caps these rooms and `DEMO_COMMANDS` lists all they may do. A demo never marks a question as seen, and shows neither code nor QR code
- The server is open to anybody. `mayConnect()` in `server.js` refuses a WebSocket before it costs anything (other sites, too many per address, server full, but never the host); messages in endless pieces are cut; `send()` in `rooms.js` hangs up on whoever no longer reads; every message goes through `onMessage()`, so that a strange one never stops the server. Five wrong codes a minute per address (`createLimiter`), and a player's token always gets in, since a whole party shares one address. `isForeign()` refuses other sites on all of `/api`. The host can lock the room (`lock`): nobody new gets in, players may come back
- Never write « soirée » or « ce soir » on screen: people play at any time of the day. `evening` remains the name in the code for a series of games
- With or without a big screen, chosen on the home page (`phones` in `rooms.js`, remembered by the browser). Without one, only the games marked `phones` in `lib/party.js` start (same list, `PHONE_GAMES`, in `games.tsx`), each phone also gets `board`, which is `hostView()`, and `public/board.js` draws it under the player's own page: whatever a game adds to `forHost()` for one of these games must be added there too. `party_board` changes that part alone, so that nobody loses what they are typing. Texts on the phones of these games must not send people to « le grand écran » when `msg.board` is there
- Without a big screen the host plays too: `SeatFrame.tsx` shows the players' page in a frame, above the host's controls (`/?pin=…#siege=<first name>`, `useSeat.ts`). That page and `/demo` are the only ones that may be framed, by our own pages only. The host's phone may sleep: the game goes on and the room waits 15 minutes for it
- `src/lib/platform.ts` is the only place that knows whether it runs in Tauri or on the web
- `game-server/lib/`: `rooms.js` (game state, server-side timing), `deezer.js`, `films.js` (film, series or cartoon of each track: from its title, or from the song itself on Wikidata), `enrichment.js`, `auth.js` (host session), `oidc.js` (Authentik), `reports.js` (reported mistakes and corrections), `profiles.js` (opt-in progress), `store.js` (JSON files in `DATA_DIR`)
- Room options: buzzers (first to buzz answers aloud, host judges, a wrong answer locks for 5 s), three lives (excludes teams), jokers (exclude buzzers). The server clock freezes during a pause or an answer
- `/animateur` turns a phone into the host's remote (`animateur.js`), opened by a QR code holding a per-room key. It alone gets the answer before the reveal, and may only send `REMOTE_COMMANDS`
- Players have no account: a random key on the phone identifies a profile, the server keeps only its hash. Profiles unused for a year are erased
- A room outlives its game: after the podium the host replays or changes the music (`new_game`), same code, same phones. It closes after 2 h on the podium, 12 h at most
- One room for the whole evening, opened by the shared home (`src/components/party/GamesHome.tsx`) before any game is chosen, and found again when the big screen is reloaded. Each finished game gives evening points by rank (`EVENING_POINTS`), so that games of different scales add up
- Party games (`game-server/lib/party.js` lists them, one class each in `game-server/lib/party/`: Le Bluff, Qui de nous ?, Dessine et devine, Le bon chiffre, Photo mystère, Tous ensemble, Le téléphone dessiné, Le grand écran vivant, L’orchestre, Synchro, L’imposteur, Le curseur, Sans le dire, Dis, mot, mime, Le petit bac, La nuit des loups, Deux vrais, un faux, La patate chaude): the server alone draws the questions, times, checks and scores. The big screen sends only `start_party`, `party_next`, `pause`, `resume` and `end_game`. Neither it nor the guessers' phones receive the answer before the reveal, except the picture of Photo mystère, whose address goes to the big screen only
- Dessine et devine: strokes go from the phone (`game-server/public/drawing.js`) to the server in batches, then to the big screen (`PartyBoards.tsx`), in a square of 1000 by 1000. Palette and sizes are written in both that file and `src/components/party/strokes.ts`
- Photo mystère shows pictures straight from Wikimedia Commons (allowed in the CSP of `server.js`), with author and licence at the reveal
- Tous ensemble has one score for all: no podium, no winner, but evening points for everybody
- Le téléphone dessiné (`chain.js`, `StoryBoard.tsx`) and Le grand écran vivant (`world.js`, `WorldBoard.tsx`) have no score at all: `team()` returns `best: 0`, which hides points everywhere
- L’orchestre (`band.js`, `songs.js`, `BandBoard.tsx`): each phone plays its own notes itself, so that a touch is heard at once; the big screen also plays every instrument, loud when nobody has it or when its player is in time, almost silent after missed notes. The tune starts after an unscored rehearsal. Both follow the server's clock through `party_clock`. Sounds are in `game-server/public/instruments.js`, shared by the phones and the big screen: phone speakers play nothing below 400 Hz or so, so each low sound needs something higher. Sound is unlocked at the end of a touch, not at its start. Tunes must be in the public domain
- Synchro (`sync.js` on both sides, `SyncBoard.tsx`): taps on the same beats, on the clock of L’orchestre. A tap is compared with those of the other members of the team, not with the beat. Below four players everybody plays together; above, the room gets teams, a ranking and a podium. Levels are in `LEVELS`, always from the first to the last one
- The eight games played aloud share `TalkBoards.tsx` (big screen) and `public/talk.js` (phones). Their rules are known ones, their names and cards are ours: names of published games are trademarks. Secrets (words, roles, targets, cards) go only to the phones that may see them
- Everything can be played by two, except L’imposteur (3) and La nuit des loups (4), where a secret among two is no secret. `duo` in `lib/party.js` says up to how many players the rules change; `shareScore()` then gives one score for all, with no podium. Games in teams extend `TeamGame` (`teams.js`), with a single team below four players
- `needs()` is the number of players a round cannot do without: the game waits when phones are asleep, and ends when people have left
- A game's class on the big screen is `pg-<id>`: never use it for something else. Names, rules and `duo` lines are in `games.tsx` for the big screen and `party.js` for the phones
- Le grand écran vivant never mirrors nor breaks up a drawing, and shows each one alone on its sheet at the end. The limits of a sheet are written in both `lib/party/sheet.js` and `public/drawing.js`, so that a phone never shows a line the server refused
- First names seen on the big screen stay in its browser (`src/lib/names.ts`) and are offered on the phones that scan the code (`GET /api/guests?pin=`)
- Questions are in `game-server/lib/questions/`. Le Bluff: a `source` for each answer, four `lies` written like the truth, 40 characters at most. Qui de nous ?: kind, playable at nine, no gendered agreement. Le bon chiffre: a `source` for each number. Photo mystère: free licence, `credit` and `focus`, looked at one by one. Tous ensemble: a few obvious answers. Questions already seen come back last. L’imposteur: two close words. Sans le dire: four forbidden words. `node scripts/party-test.mjs` checks them and the scoring, then plays every game at random, with people leaving and coming back
- `jibes.js` writes the teasing line of each reveal: no gendered agreement, no elision before a name, never the same person or kind twice in a row
- `result-image.js` draws the picture of the results for the phones and for the host app, so the Docker build stage copies it too
- `src/lib/menuMusic.ts` plays excerpts in the menus, never during a round. Browsers block it until the first click
- Rounds follow by themselves by default. Songs already heard come last in the next games
- Online screens are sized with `--u` (`.net-screen` in `src/party.css`), so that they fill a TV
- Track info is sent to the server with each round for reports, never to the players before the reveal
- Spotify is not an option: its developer policy forbids games and quizzes
- Not on the web: downloads, full songs, cinema mode (all need `yt-dlp`)
- Look: colours in `src/index.css`, party styles in `src/party.css`, phone pages in `game-server/public/theme.css`. Fonts are self-hosted in `game-server/public/fonts/`
- In the blind test, from its menu to the first song in two clicks: "Partie surprise" and the themes pick a playlist by themselves; rules and settings share one screen, rarer options are folded
- The decade target is hidden unless every track has a year: Deezer omits it from playlists and only knows the reissue date

```bash
npm ci && npm --prefix game-server ci
npm run web             # build, then serve on http://localhost:3010/hote
npm run test:web        # plays every mode in headless Chrome, against the real Deezer API
```

## Dev prerequisites

- Node.js >= 18
- Rust >= 1.70
- `yt-dlp` and `ffmpeg` on PATH (for dev) — in production the app ships its own sidecars
- Tauri CLI v2: `cargo install tauri-cli --version "^2"`

## Commands

```bash
npm install             # Install frontend deps
cargo tauri dev         # Run in dev mode
cargo tauri build       # Production build (.dmg / .msi)
```

## Conventions

- UI copy is French on purpose (see Context). Everything else — code, comments, commit messages, docs — is English.
- Shared Rust types live in `commands/mod.rs`
- External binaries (yt-dlp, ffmpeg) are managed through Tauri's sidecar system
- On macOS, ffmpeg is built slim from source (~2.5 MB) via `src-tauri/scripts/build-ffmpeg-slim.sh`; on Windows a prebuilt fat binary is downloaded
