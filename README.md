<p align="center">
  <img src="img/hero.gif" width="720" alt="A heart made of terminal characters spins over a dot grid; ls turns into eza; the heart returns over the line: your terminal has standards now. aduneer.github.io/sudoswipe">
</p>

<h1 align="center">sudoswipe</h1>

<p align="center">
  <b>A dating app for your terminal.</b><br>
  Keep ripgrep, nope your 2009 .bashrc, and leave with a ready-to-paste install list.<br><br>
  <a href="https://aduneer.github.io/sudoswipe/"><b>Swipe at aduneer.github.io/sudoswipe</b></a>
</p>

---

You get one terminal tool at a time: what it does, what it replaces, a little hand-drawn terminal demo, stars, language, license, a green flag and a red flag. Drag right to keep, left to nope, up for **★ would alias** (or use the arrow keys).

At the end you get your terminal profile:

- **Install commands** for macOS (`brew`), Arch and Omarchy (`pacman` + `yay` for the AUR), Debian and Ubuntu (`apt`, split by release), and Nix (`nix profile` or a home-manager list).
- **A dotfiles snippet** for zsh, bash or fish: `alias ls='eza --icons'`, the `zoxide`/`starship`/`atuin`/`fzf` init lines, and the git config for `delta`. On Debian it knows `bat` is `batcat` and `fd` is `fdfind`.
- **A personality**: rust maximalist, tui enjoyer, unix greybeard, grep purist (touches grass), and a few more.
- **A share card** (PNG, drawn in your browser) and a link with your picks in the `#hash`. Send it to a friend, they swipe theirs, and they see how compatible you are.

There's quiet music while you swipe, synthesised in your browser from code (no audio files, no samples), with a heartbeat the ASCII heart beats along to. It starts with your first date; ♪ in the top bar or `m` mutes it.

<p align="center">
  <img src="img/share-rust.png" width="49%" alt="Share card: rust maximalist, 20 matches">
  <img src="img/share-purist.png" width="49%" alt="Share card: grep purist, touches grass, 2 matches">
</p>

## The deck

96 tools people genuinely love: ripgrep, fzf, zoxide, bat, eza, btop, lazygit, yazi, jj, uv, atuin, zellij, helix, k9s, yt-dlp and so on. **Quick date** is the 25 essentials (about 2 minutes); **speed dating** is all of them.

Every package name was checked, not guessed:

- `brew`, `pacman`, AUR and `apt` names come from the [Repology](https://repology.org) API, per repository (Ubuntu 24.04, Ubuntu 26.04, Debian 13).
- Nix attribute names were checked against nixpkgs master (`pkgs/by-name` and `all-packages.nix`).
- A few that Repology merges oddly (pandoc, cava, llm) were checked by hand against Debian's archive.
- The "ships with omarchy" badge comes from Omarchy's `install/omarchy-base.packages`.
- Stars, language and license come from the GitHub API.

The pitches, bios and flags are my own words. The terminal demos are drawn as text, not screenshots.

## Blind dates

Finish a round and the results page unlocks a **blind date**: 12 underrated tools picked from 30 that just missed the main deck (browsh, visidata, ast-grep, television, presenterm, sshx, git-absorb, harlequin and friends). Every one is still maintained, in nixpkgs plus at least one of brew, pacman/AUR or apt, and under 20k stars.

They're set up by what you kept. Each blind date lists the main-deck tools it gets along with, so keeping lazygit and delta gets you introduced to gitu and git-absorb, and noping tmux makes weechat less likely. The card says who set you up. Matches land in the same install list, dotfiles snippet and share link, and if you keep enough of them you might come out a terminal hipster.

## Privacy

It's a static page. No account, no cookies, no analytics, no requests to anyone else: the fonts are self-hosted, the share card is drawn on a canvas in your browser, and the music is synthesised there too. If you mute the music, that choice is kept in your browser's local storage, and that's the only thing the page ever stores. The X and Bluesky buttons are plain links that open in a new tab with the text filled in, and nothing loads from those sites until you click one.

## Run it locally

```sh
python -m http.server 8000
# then open http://localhost:8000
```

No build step. `data/tools.json` is the only data file the page loads.

## Add or fix a tool

1. Add a line to `scripts/candidates.txt`: `id|repology-project|github-owner/repo`. Always append new tools at the end of `data/tools.src.json` too, because share links encode picks by position.
2. Write the card in `data/tools.src.json` (pitch, bio, flags, demo; demo colors use `{g}green{/}`, `{r}`, `{y}`, `{b}`, `{m}`, `{c}`, `{d}` dim, `{w}` bold, `{u}` link). For a blind date, add `"niche": true` and `"kin": [...]` with the ids of the main-deck tools it gets along with; the build checks that each one exists.
3. Rebuild:

```sh
python scripts/fetch_repology.py   # cached, 1 request per second
python scripts/fetch_github.py     # needs the gh CLI, logged in
python scripts/build_data.py
```

## Credits

- [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) with [Nerd Fonts](https://github.com/ryanoasis/nerd-fonts) glyphs, under the SIL Open Font License (see `fonts/`). The whole site is set in it, like a terminal.
- Package data from [Repology](https://repology.org). Tool names and trademarks belong to their projects.

Also from me: [**Meatbench**](https://meatbench.github.io), when did AI pass you?

## License

MIT
