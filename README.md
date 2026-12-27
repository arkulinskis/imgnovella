# ImgNovella

An online visual novel maker, in the spirit of Ren'Py but with no scripting: creators build branching stories with
scenes, characters, expressions, backgrounds, choices, variables, conditions and multiple endings, then publish them
for anyone to play in the browser, or download them as standalone HTML games to sell (itch.io, Gumroad, Ko-fi…).
Built on [Anvil](https://anvil.works).

- **App repo:** github.com/arkulinskis/imgnovella (branch `master`). Anvil pulls `master`.
- **Live:** https://imgnovella.arvifun.com

## What it does

**For readers (no account needed):**
- **Discover** (`#discover`): published novels with covers, genre chips, search, sort (popular / newest / most liked), a Featured shelf.
- **Play** (`#play/<slug>`): the player with a title screen (Start, Continue, Load, Endings, Gallery, Story map, Settings, Credits),
  typewriter text with **bold**, *italic*, colour, big/small/shaking text and pauses, characters with expressions and positions,
  transitions, CG illustrations, built-in music moods and sound effects or the creator's own audio, **10 mini-games**, timed choices, locked choices with hints,
  rollback (Back / Backspace / scroll up), History, Auto and Skip (read text only, or hold Ctrl), 6 save slots + autosave,
  endings collection, a Gallery of unlocked CGs, a Story map to replay from any scene found, text speed / size / volume settings,
  full screen, keyboard shortcuts and **Read aloud** (off by default: the device's own voices, one per character, chosen in Cast). Saves and progress live in the reader's browser.
- **Share this ending:** a spoiler-free picture with how rare the ending is (from 5 readers).
- Likes (signed in), share link, "you found X of Y endings", how readers' endings split, "More by" the creator, Report.
- **How readers chose:** after a pick, "38% of readers chose this" (once 5 readers have chosen in that scene; the creator can
  turn it off in Settings → Publishing). Each choice counts once per visit (`stories.choice_counts`).

**For creators:**
- **Studio** (`#studio`, home after sign-in): their novels with status (Draft / Public / Unlisted / unpublished edits), stats,
  duplicate, delete; **New novel** from a blank page, the starter story ("Cherry Blossom Promise") or an **import from Twine**
  (paste Twee or choose a published Twine 2 .html: passages become scenes, links choices, "Name: line" speakers the cast,
  `<<set>>`/`(set:)` variables, `$var` text `[var]`, dead-end passages endings, other macros writer's notes), portrait (phones) or landscape.
- **Editor** (`#edit/<id>/<tab>/<scene>`), autosaves, undo (Ctrl+Z), Ctrl+S:
  - **Map:** the story graph: drag scenes, pan/zoom, Tidy up (auto-layout), choice / then / jump arrows with labels, START badge,
    ending colours, error dots; side panel to write, playtest from here, add a choice to a new scene, set as start, duplicate, delete.
  - **Write:** scene list, the scene's steps (Line, Background, Show/Hide character, Change variable, Jump, CG, Music, Sound, Effect,
    Pause, Ask the reader, Chapter card, Writer's note, **Mini-game**), an "only if" condition on any step, choices (target or "New scene…",
    condition, hide or show-locked with a hint, effects, once-only), "then go to", timed choices, endings (true / good / neutral /
    bad / secret, title, text), and a live preview of the selected step.
  - **Cast:** characters, name colour, an expression picture each; starter cast (Mira, Ren, Sol, Kuro, Conductor).
  - **Pictures:** upload (shrunk in the browser to the plan's limit), rename, kind, delete, usage counts; the starter art pack (12 backgrounds, 7 characters with expressions: Mira, Ren, Sol, Hana, Kuro the cat,
    Byte the robot, Yoru the fox spirit, the Conductor; CGs and covers).
  - **Sounds:** upload music (loops) and sound effects (MP3, OGG, WAV, M4A), listen, rename, kind, delete, usage counts; the built-in
    moods and effects to listen to. Used by Music / Sound steps and the title screen; packed into exported games.
  - **Mini-games** (a Write step): Perfect timing (stop the slider in the zone), Tic-tac-toe, Memory pairs, Quick draw (reaction),
    Find it in time, Button mash, Repeat the pattern, Whack-a-mole, Crack the code (higher/lower), Rock-paper-scissors. Each has
    Easy / Normal / Hard, a title and instructions, three colours (main, accent, panel) with presets, "if they win" / "if they lose"
    (carry on or go to a scene), "Try again", "Skip" (counts as a loss), a yes/no variable for the result, and "Try it" in the editor.
  - **Variables:** number / yes-no / text, starting values, notes, usage; renaming updates every reference; a syntax cheat sheet.
  - **Routes:** **1,000 test readers** play the novel in the browser with its real conditions and variables: how likely each ending
    is, the shortest way to it, **Walk this route** (the playtest picks the choices by itself), and "Worth a look": where readers get
    stuck, choices never shown, endings nobody can reach. The story also stands in 3D, with thicker paths where more readers went.
    Below: **Where readers stop** (from 5 readers), **How readers chose**, and the scenes not playtested yet.
  - **Text** (nv-text.js, nv-lines.js): proofread every line as one document (Word / txt / print and back), and translations with a fit test.
  - **Release** (nv-release.js, Episodes.py): credits per file, episodes with followers (no e-mail is sent), shop kit with a trailer made in the browser.
  - **Moods** in Cast; **holes** on the Map. Saves carry a fingerprint (`rev`), so two windows never overwrite each other.
  - **Jams** (`#jam`, Jams.py, JamStarters.py): private 48-hour rounds on the server's clock.
  - **Notes:** a private **beta link** (`#beta/<token>`). Testers read the draft with no account and pin notes to a line;
    each note opens that line in Write. The link can be renewed or closed.
  - **Map in 3D:** "Turn in 3D" on the Map tab shows the same map as an object to turn.
  - **Settings:** title, blurb, genre, rating, tags, cover; stage shape, text box style (Sakura, Midnight, Paper, Pixel), accent,
    font, text speed, title picture and music; starting scene, credits; publishing (public / unlisted / unpublish, share link); delete.
  - **Check:** finds dead ends, choices to nowhere, unreachable scenes, deleted pictures/characters, unknown variables and broken conditions,
    and characters who speak without being on stage (it follows every path through the story).
  - **Scene depth** (Settings, off by default): background and characters shift a little with the pointer or tilt; never when the
    reader prefers less motion. **Embed** (Settings, off by default): an iframe (`/_/api/embed/<slug>`) for other websites; reads there are
    counted apart from the plays, for the creator only.
  - **Playtest:** full-screen player from the start or any scene, with live, editable variables and a scene jumper.
  - **Publish:** freezes a snapshot for readers (errors block it); keep editing privately, publish again to update.
  - **Package & sell:** downloads the novel as one self-contained HTML file or an itch.io-ready .zip (index.html + README),
    with every picture embedded, plus a selling guide.
- **Work with your own Claude** (editor/studio **Claude** button, `#claude` page, New novel → "Written by your Claude"):
  the whole novel as a readable **story.novella** script (server_code/NovellaScript.py: lossless both ways, with a checker),
  Claude's version always comes back as a **new draft** (a copy with the original's pictures and sounds, "Claude draft" badge
  with what changed); the original is never overwritten. Three ways:
  1. **Copy for Claude** / paste the answer back (the rules + the story on the clipboard).
  2. **Download for Claude** (.zip: story.novella + CLAUDE.md + novella.py, the checker) / upload story.novella or the zip back.
  3. **Connect directly:** a personal API key (`#claude`) adds ImgNovella to Claude as an MCP connector
     (`/_/api/mcp/<key>` for claude.ai, Desktop and the phone app; `/_/api/mcp` + `Authorization: Bearer` for Claude Code).
     Tools: get_guide, list_novels, read_novel, check_novel, save_novel. Plus an HTTP API at `/_/api/v1/...`.
- **Plans:** Free = pictures up to 400 × 600 (either way round), 5 novels, 40 pictures each, 10 sounds of up to 1 MB,
  "Made with ImgNovella" on exports. Pro = 1200 × 1800, 100 novels, 300 pictures, 60 sounds of up to 4 MB, credit can be removed.
  One Pro, two ways in: an admin switches it on (`#pro` sends a request), or, once the App Secret `stripe_secret_key` is set, it costs
  **$29 once** (server_code/Lifetime.py). Test readers, 3D, depth, Read aloud and embeds are free for everyone; a beta link too
  (Free: 1 novel at a time and 60 notes, Pro: every novel).
- **Guide** (`#guide`): concepts, conditions, text tags, reader controls, a "Coming from Ren'Py" table, selling.

**For everyone:** landing page (creators + readers), sign-up with email and password or Google, profile (name, one-line bio),
feedback form, Privacy & Terms (`#legal`).

**For admins** (`#admin`; your admin email (App Secret `admin_emails`) becomes an admin on first sign-in):
- **Overview** counts; **Feedback inbox** (incl. Pro requests) with notes; **Novels** (feature on Discover, take down);
  **Reports** (dismiss, or take the novel down); **Users** (Pro plan, admin, active); **Demo data** (3 creators, 10 novels that use all 10 mini-games, including *Lantern Night, Again*: a long time-loop mystery with 52 scenes, 7 loops, every mini-game and 6 endings).

## Setting it up in Anvil (once)

1. In the Anvil editor: **Create app → Clone from GitHub**, and paste `https://github.com/arkulinskis/imgnovella`.
2. **Users** service: email + password and "Continue with Google", sign-up allowed (already set in `anvil.yaml`; check it).
3. Open the app in the editor. If it shows a **Schema Mismatch** alert, choose **"The schema of the source code is correct"** so Anvil creates the tables.
4. **Run** it and sign up with **your admin email** (App Secret `admin_emails`) straight away (that account becomes the admin).
5. **Publish** (Publish → public URL, or your own domain).

<!-- libraries:start -->
## Libraries and outside services

What this project uses besides its own code. Generated by `APP_MAKER/tools/libraries.py`; to change it, edit `APP_MAKER/libraries/catalog.py` and re-run the script.

| Name | How it gets in | Used here for |
|---|---|---|
| [YouTube embeds](https://developers.google.com/youtube/player_parameters) | Outside web service | Plays a YouTube video inside the page (the privacy-friendlier youtube-nocookie address). |
| [Google Fonts](https://fonts.google.com) | Loaded from a CDN | Baloo 2, Manrope, Nunito, Sora |

**Built into the browser:** Canvas 2D, Web Audio API, Web Share, localStorage, Clipboard, File downloads (Blob), Fullscreen.

**Anvil platform:** Anvil, Anvil Data Tables, Anvil Email, Anvil JS bridge (anvil.js), Anvil Secrets, Anvil Users, Anvil Google service, Anvil HTTP, Anvil timezones (anvil.tz), Anvil Media.

**Build and test tools (not shipped):** axe-core, Node.js, Headless Chrome (DevTools Protocol), PyYAML.

<!-- libraries:end -->

## Working on it

Native Anvil Forms since November 2026 (branch `forms`): this folder *is* the Anvil app; pushing is the deploy. In short:

```
python tools/check.py                            # Anvil's validator, JS syntax, asset hashes, server tests -> ALL CHECKS PASSED
python -I tools/ui_test.py                       # smoke test in the Anvil App Server (Docker): every page, desktop + phone
python -I tools/make_art.py                      # redraw the starter art pack (theme/assets/demo-*.svg)
python tools/assets.py                           # refresh the ?v= hashes after changing a theme asset
```

## Project layout

```
client_code/    startup.py, router.py (addresses), state.py, auth.py, nv.py (the JavaScript engines seen from Python), legal.py
  Layouts/Shell             header, account menu, footer (Submit feedback, Privacy & Terms, arkvital.com, addanapp.com), tab bar
  Pages/                    Landing, Discover, Play, Studio, Edit, Guide, Pro, Profile, Auth, Admin, Beta, Jam
  Components/               Player (the novel player), Screen (the editor engine), Cover (a novel cover)
  Items/ Dialogs/           RepeatingPanel rows and cards; New novel, Report
theme/assets/   nv-runtime.js   the player (NovellaRuntime): self-contained, also embedded in exported games
                nv-tools.js     NVT: starter art list, picture URLs, story check, resize, layout, export + zip
                nv-editor.js    the editor (map, write, cast, pictures, sounds, variables, settings) + ED (dialogs, playtest)
                nv-readers.js   the test readers (NVR); nv-routes.js: Routes + Notes tabs; nv-story3d.js: the story in 3D (NVS, three.js)
                nv-embed.js     the embed page; nv-example.json: the landing example (node tools/make_example.js); nv-nd.css: their styles
                nv-kit.js       the UI.* helpers the editor uses (server bridge, toasts, confirm, its own dialogs)
                app.css (Sakura Pop tokens + pages), app-kit.js, icons.css, icon.svg + PNG icons, demo-*.svg starter art
server_code/    Stories.py, Images.py (+ /img endpoint), Sounds.py (+ /audio endpoint), DemoStories.py, DemoData.py, Admin.py, Accounts.py, Feedback.py, common.py (plans)
tools/          check.py, ui_test.py + ui/smoke.js, assets.py, build_icons.py, make_icons.py, make_art.py, testing/ (server tests)
```
