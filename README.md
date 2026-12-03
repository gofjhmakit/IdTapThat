# I'd Tap That – MTG Life Calculator

A Magic: The Gathering life tracker with commander damage, poison counters, timers, match history, tournament mode, Scryfall card-art backgrounds, sound design, and full accessibility support. Installable as an offline PWA on any device.

Also functions as Tournament tool (1v1 or 1v1v1v1).

You can test and use it [here](https://gofjhmakit.github.io/IdTapThat/).

## Features

- **Life tracking** – +/− buttons with hold-to-repeat, custom amounts, double-tap to set
- **Commander damage & poison** – full 21-damage and 10-poison elimination tracking
- **Timers** – total, round, turn, and per-player time tracking
- **Match history** – all games saved to localStorage; view career win/loss stats per player
- **Scryfall art** – enter a commander name in setup to theme each player's panel with card art
- **Tournament mode** – Swiss rounds or single elimination, 1v1 (best of 1 or best of 3) or 4-player pods, rematch-free Swiss pairing, MTG-style tiebreakers (OMW% / GW% / OGW%), draft seating roulette, optional match timer, and a resizable projector display for timer, standings and pairings
- **Optional draft helper** – named cubes (defaults to Tolkien cube) or boosters, configurable pack sizes, preparation totals based on player count, seating-aware passing, and per-pick pack/pool card counts with saved progress
- **Sound design** – Web Audio API SFX for damage, heal, death, round changes, and ambient drone
- **Accessibility** – ARIA labels, keyboard shortcuts (N/R/M/Escape), high-contrast theme, screen-reader live region, skip link
- **Offline PWA** – installable on any device; fully playable without internet via service worker

## Draft helper

In Tournament Management, add players and optionally apply **Draft Seating**, then enable **Use optional draft helper**. Seats follow roster order clockwise. The suggested setup is three 15-card packs per player; enter comma-separated sizes such as `20, 20, 20` or `14, 15, 14` for other cubes or boosters. Count only draftable cards, not tokens or cards removed before drafting. Enter an optional available-card count to check supply against the required total.

Start the draft to lock its seating and settings. Everyone takes one card before advancing; the helper shows cards in each pack and drafted pool before and after the pick, who opened the current pack, and who receives it next. Passing reverses with each new pack, starting in the configured direction. **Previous pick** corrects an accidental advance, and **New draft** clears progress without changing tournament results. Hiding the helper does not discard it; settings and started-draft progress survive reloads. If the tournament has not launched, reloading also restores the draft's roster and seating for launching it. Basic lands added for deckbuilding are not part of the draft totals.
