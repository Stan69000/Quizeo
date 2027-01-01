# Quizeo

Twenty-eight party games on a big screen, with everybody's phone as the controller. Sixteen of them can also be played on the phones alone. No app to install and no account: scan a QR code, type a first name, play.

The repository also holds the desktop app Quizeo grew out of, which plays the blind test and downloads YouTube and Deezer playlists as MP3 files for offline listening.

The interface is in French; code and documentation are in English.

## The games

One code for as many games as you like: phones follow from one game to the next, and each game counts towards the overall ranking.

Playing is by invitation: a host signs in on `/hote` and shares the code. Anybody can watch the demo on `/demo`: made-up players and two robots, all played by the server.

| Game | In short | Players | Without a TV |
| --- | --- | --- | --- |
| Blind test | Name the song before the others | 2 to 100 | |
| Le Bluff | Make up a false answer and fool the others | 2 to 12 | yes |
| Qui de nous ? | Vote in secret for one of you | 2 to 30 | yes |
| Dessine et devine | Draw on your phone, the others guess | 2 to 12 | |
| Le bon chiffre | The closest number wins | 2 to 30 | yes |
| Photo mystère | Recognise the picture first | 2 to 30 | |
| Tous ensemble | Give the same answer without talking | 2 to 30 | yes |
| Le téléphone dessiné | A sentence, a drawing, a sentence… | 2 to 12 | |
| Le grand écran vivant | Your drawings come alive on the TV, in eight sceneries, with models for those who cannot draw | 2 to 20 | |
| L’orchestre | Each phone is an instrument | 2 to 12 | |
| Synchro | Tap at exactly the same moment | 2 to 16 | |
| L’imposteur | One of you has another word and does not know it | 3 to 12 | yes |
| Le curseur | One clue, one scale, aim for the same spot | 2 to 16 | yes |
| Sans le dire | Make them guess without the forbidden words | 2 to 16 | yes |
| Dis, mot, mime | The same cards: told, in one word, then mimed | 2 to 16 | yes |
| Le petit bac | One letter, five categories, the group judges | 2 to 12 | yes |
| La nuit des loups | Secret roles, one night, one vote | 4 to 16 | yes |
| Deux vrais, un faux | Find the lie of each player | 2 to 12 | yes |
| La patate chaude | Say an idea and pass it on before it explodes | 2 to 16 | yes |
| La course folle | Tap to run, jump the hurdles | 2 to 16 | |
| Le voleur de trésor | Take, guard or steal, all at the same time | 2 to 12 | yes |
| Vrai ou fou ? | True or false, and how much do you bet? | 2 to 30 | yes |
| Défis sportifs | Squats, balance and red light, green light, with the motion sensors of the phone or a tablet to touch | 2 to 12 | |
| Spécial Disney | Questions for everybody and for real fans, with something to discover after each | 2 to 30 | yes |
| L’œil de lynx | Ten seconds to remember a picture | 2 to 30 | |
| Le grand huit | Touch the spark before it burns you | 2 to 16 | |
| Le monstre à plusieurs | A head, a body and legs by three people | 2 to 12 | |
| Le chef d’orchestre secret | Everybody copies someone: whom? | 4 to 16 | yes |

No TV or computer around? Choose “Sans télé” on `/hote`, on a phone: the sixteen games marked above then show everything on the phones, and whoever opened the room plays on theirs, with the host's controls at the bottom. The other games need a big screen.

Not enough people? The host can add up to eight robots. They play the blind test, Le Bluff, Qui de nous ?, Le bon chiffre, Photo mystère, Le grand écran vivant, La course folle, Le voleur de trésor, Vrai ou fou ?, L’œil de lynx, Le grand huit, Le monstre à plusieurs and Spécial Disney: the home page marks these games.

“Démo” on the home page plays a teaser of about ninety seconds in a loop: made-up players and two robots play real games in a separate room that nobody can enter, while the code of the real room stays on screen. It also starts after three minutes without anybody in the room or at the keyboard, and any touch ends it.

With two or three players, some games switch to a common score.

## Run the games

Needs [Node.js](https://nodejs.org/) >= 22.

```bash
npm ci && npm --prefix game-server ci
npm run web
```

Open <http://localhost:3010/hote> on the computer or TV. Phones on the same Wi-Fi can join.

To host it, see `game-server/Dockerfile` and `game-server/docker-compose.snippet.yml`; the environment variables are described at the top of `game-server/server.js`. Reports, corrections and player profiles are kept in `game-server/data` (`DATA_DIR`): back it up.

```bash
node scripts/party-test.mjs   # rules, questions and random games
npm run test:web              # full games in headless Chrome, against the real Deezer API
```

| Path | What |
| --- | --- |
| `game-server/lib/party/` | Rules of the party games, one class each |
| `game-server/lib/questions/` | Questions, words and cards |
| `game-server/public/` | Phone pages, in plain JavaScript |
| `src/components/party/` | Big screen, in React |

# Desktop app

Built with **Tauri v2** (Rust backend + React frontend), using `yt-dlp` and `ffmpeg` under the hood.

## Features

- Blind test on one computer or with phones on the same network
- Paste a YouTube video/playlist URL or a Deezer playlist URL, and pick which songs to download
- MP3 download with a queue and real-time progress
- Deezer integration: fetches playlist tracks via the Deezer API, then finds them on YouTube for download
- Configurable download folder
- Cross-platform: macOS (.dmg) and Windows (.msi / .nsis)

## Prerequisites

- [Node.js](https://nodejs.org/) >= 18
- [Rust](https://www.rust-lang.org/tools/install) >= 1.70
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) in your PATH
- [ffmpeg](https://ffmpeg.org/download.html) in your PATH
- Tauri CLI v2:
  ```bash
  cargo install tauri-cli --version "^2"
  ```

## Getting Started

```bash
# Install frontend dependencies
npm install

# Run in development mode (frontend + backend)
cargo tauri dev
```

The app opens automatically. In dev mode, `yt-dlp` and `ffmpeg` must be in your PATH.

## Build for Production

```bash
cargo tauri build
```

- **macOS**: `.dmg` in `src-tauri/target/release/bundle/dmg/`
- **Windows**: `.msi` in `src-tauri/target/release/bundle/msi/`, `.exe` in `src-tauri/target/release/bundle/nsis/`

### Bundling yt-dlp & ffmpeg

For a standalone app, include the binaries as Tauri sidecars:

```bash
mkdir -p src-tauri/binaries

# macOS (Apple Silicon)
cp $(which yt-dlp) src-tauri/binaries/yt-dlp-aarch64-apple-darwin
cp $(which ffmpeg) src-tauri/binaries/ffmpeg-aarch64-apple-darwin

# macOS (Intel)
# yt-dlp-x86_64-apple-darwin, ffmpeg-x86_64-apple-darwin

# Windows
# yt-dlp-x86_64-pc-windows-msvc.exe, ffmpeg-x86_64-pc-windows-msvc.exe
```

File names must follow the format: `{name}-{target-triple}[.exe]`. Tauri automatically selects the right binary for the platform.

## Tech Stack

| Layer    | Technology                                      |
| -------- | ----------------------------------------------- |
| Frontend | React 19 + TypeScript + Vite                    |
| Backend  | Rust via Tauri v2                                |
| Audio    | yt-dlp (extraction) + ffmpeg (MP3 conversion)   |
| Deezer   | Deezer public API + yt-dlp ytsearch             |

## Project Structure

```
src/                          # Frontend (React + TypeScript)
├── App.tsx                   # Main component, screen routing
├── components/
│   ├── SetupScreen.tsx       # First launch: choose download folder
│   ├── MainScreen.tsx        # Main screen: URL input & analysis
│   ├── TrackList.tsx         # Track list with selection
│   ├── DownloadProgress.tsx  # Download progress display
│   ├── DownloadQueue.tsx     # Download queue
│   ├── Settings.tsx          # Settings modal
│   └── Alert.tsx             # Alert component
└── hooks/
    └── useConfig.ts          # Config management hook

src-tauri/                    # Backend (Rust + Tauri v2)
├── src/
│   ├── main.rs               # Entry point
│   ├── lib.rs                # Module exports
│   ├── commands/
│   │   ├── mod.rs            # Shared types (TrackInfo, DownloadSummary, Config)
│   │   ├── config.rs         # Config read/write
│   │   ├── youtube.rs        # YouTube URL analysis via yt-dlp
│   │   ├── deezer.rs         # Deezer integration
│   │   └── download.rs       # MP3 download with progress
│   └── utils/
│       └── sidecar.rs        # yt-dlp/ffmpeg sidecar management
└── tauri.conf.json           # Tauri configuration
```

## How It Works

1. **YouTube**: calls `yt-dlp --dump-json` to fetch metadata, then `yt-dlp -x --audio-format mp3` to download
2. **Deezer**: fetches the playlist via the Deezer public API, searches each track on YouTube with `yt-dlp "ytsearch1:artist title"`, and downloads the result as MP3

## License

MIT
