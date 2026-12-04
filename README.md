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
- **Optional draft helper** – named cubes (defaults to Tolkien cube) or boosters, configurable pack sizes and cards picked per pass, preparation totals based on player count, seating-aware passing, and per-pick pack/pool card counts with saved progress
- **Placement deciders** – after scheduled rounds, add extra duels for selected players to settle final places; results and updated placements appear on the tournament and projector boards without changing scheduled-round records or points
- **Sound design** – Web Audio API SFX for damage, heal, death, round changes, and ambient drone
- **Accessibility** – ARIA labels, keyboard shortcuts (N/R/M/Escape), high-contrast theme, screen-reader live region, skip link
- **Offline PWA** – installable on any device; fully playable without internet via service worker

## Draft helper

In Tournament Management, add players and optionally apply **Draft Seating**, then enable **Use optional draft helper**. Seats follow roster order clockwise. The default Tolkien cube has **870 cards, enough for 58 packs of 15 cards**. The suggested setup is three 15-card packs per player; only prepare the packs required for the player count, not all 58. For example, eight players need 24 packs (360 cards), leaving 510 cards unused.

Enter comma-separated sizes such as `20, 20, 20` or `14, 15, 14` for other cubes or boosters. Count only draftable cards, not tokens or cards removed before drafting. The optional available-card count defaults to `870`; change it for your supply or leave it blank to skip the supply check.

Set **Cards picked per pass** to `1` (default), `2`, or another positive whole number. Each player takes that many cards, then passes once; if fewer remain, take all remaining cards. For example, a 15-card pack with two cards per pick has eight picks, with one card taken on the final pick. This changes the number of passes, not the total cards needed or the final drafted pool.

Start the draft to lock its seating and settings. Everyone takes the configured number of cards before advancing; the helper shows how many to take, cards in each pack and drafted pool before and after the pick, who opened the current pack, and who receives it next. Passing reverses with each new pack, starting in the configured direction. **Previous pick** corrects an accidental advance, and **New draft** clears progress without changing tournament results. Hiding the helper does not discard it; settings and started-draft progress survive reloads. Older saved drafts retain one card per pick. If the tournament has not launched, reloading also restores the draft's roster and seating for launching it. Basic lands added for deckbuilding are not part of the draft totals.

## Placement deciders

After all scheduled Swiss rounds or the elimination final are recorded, use **Placement deciders** to choose two players and adjacent places at stake (for example, `3 / 4`). Only those players play an extra duel. Record the winner to assign third and fourth; the other players retain their relative order. Deciders override final placement, not the scheduled W–L records, points, or tiebreaker percentages. Best-of-three duel events offer 2–0 and 2–1 results; other events use a single extra duel.

Multiple deciders can cover different players and non-overlapping places. Results survive reloads and appear on the projector when pairings are shown. Unset or remove a decider to correct it; finishing and celebrating are disabled while any decider is pending. If a scheduled result is unset, deciders are hidden and placement overrides suspended until the scheduled rounds are complete again.
