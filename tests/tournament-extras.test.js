'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, evalIn, evalJSON, $id, $all, click, setValue } = require('./helpers/load-app');

function seed(dom, { n = 8, format = 'swiss', podSize = 2, numRounds = 4, bestOf = 1, seated = false }) {
  const list = JSON.stringify(Array.from({ length: n }, (_, i) => ({ name: 'P' + i, color: '#e94560' })));
  evalIn(dom, `
    TOURNAMENT = createTournament(${list}, '${format}', ${numRounds}, ${podSize}, ${bestOf});
    TOURNAMENT.seated = ${seated};
    TOURNAMENT.started = true;
    generateNextTournamentRound();
  `);
}

/** Record a random winner on every open table, then advance to the next round. */
const PLAY_ROUND = `(() => {
  const r = TOURNAMENT.currentRound - 1;
  TOURNAMENT.rounds[r].forEach((t, ti) => {
    if (t.result) return;
    setPodWinner(r, ti, t.playerIndices[Math.random() < .5 ? 0 : 1], Math.random() < .5 ? 0 : 1);
  });
})()`;
const NEXT_ROUND = `TOURNAMENT.currentRound++; generateNextTournamentRound();`;

describe('Best of 3', () => {
  test('the Match selector shows only for 1v1 pods and Best of 1 is the default', async () => {
    const dom = await loadApp();
    click(dom, '#mode-tmm-btn');
    assert.equal($id(dom, 'tourn-podsize-sel').value, '2', '1v1 is the default pod size');
    assert.equal($id(dom, 'tourn-bestof-sel').value, '1');
    assert.equal($id(dom, 'tourn-bestof-sel').style.display, '');
    $id(dom, 'tourn-podsize-sel').value = '4';
    $id(dom, 'tourn-podsize-sel').dispatchEvent(new dom.window.Event('change'));
    assert.equal($id(dom, 'tourn-bestof-sel').style.display, 'none');
    $id(dom, 'tourn-podsize-sel').value = '2';
    $id(dom, 'tourn-podsize-sel').dispatchEvent(new dom.window.Event('change'));
    assert.equal($id(dom, 'tourn-bestof-sel').style.display, '');
  });

  test('best of 3 is ignored for 4-player pods', async () => {
    const dom = await loadApp();
    seed(dom, { podSize: 4, bestOf: 3 });
    assert.equal(evalJSON(dom, 'TOURNAMENT.bestOf'), 1);
  });

  test('a BO3 result records the game score and offers 2–0 / 2–1 buttons', async () => {
    const dom = await loadApp();
    seed(dom, { n: 2, bestOf: 3 });
    evalIn(dom, 'renderTMM()');
    const labels = $all(dom, '.pod-player-btn').map(b => b.textContent.trim());
    assert.deepEqual(labels, ['2–0', '2–1', '2–0', '2–1']);
    evalIn(dom, 'setPodWinner(0, 0, TOURNAMENT.rounds[0][0].playerIndices[1], 1)');
    assert.deepEqual(evalJSON(dom, 'TOURNAMENT.rounds[0][0].result.games'), [2, 1]);
    const s = evalJSON(dom, 'computeStandings()');
    const w = evalJSON(dom, 'TOURNAMENT.rounds[0][0].playerIndices[1]');
    assert.equal(s[w].gameWins, 2);
    assert.equal(s[w].gameLosses, 1);
    assert.equal(s[1 - w].gameWins, 1);
    assert.equal(s[1 - w].gameLosses, 2);
  });

  test('a BO1 result has no game score', async () => {
    const dom = await loadApp();
    seed(dom, { n: 2 });
    evalIn(dom, 'setPodWinner(0, 0, TOURNAMENT.rounds[0][0].playerIndices[0])');
    assert.equal(evalJSON(dom, 'TOURNAMENT.rounds[0][0].result.games'), undefined);
  });
});

describe('Tiebreakers', () => {
  test('equal points are broken by opponents\' match-win %', async () => {
    const dom = await loadApp();
    seed(dom, { n: 4 });
    // P0 beat P1, P2 beat P3; then P2 beat P0, P1 beat P3.
    // P0 and P1 are both 1-1, but P0 faced P1 (1-1) and P2 (2-0) while
    // P1 faced P0 (1-1) and P3 (0-2), so P0 ranks higher.
    evalIn(dom, `
      TOURNAMENT.rounds = [
        [{ playerIndices: [0, 1], result: { placement: [0, 1] }, bye: false },
         { playerIndices: [2, 3], result: { placement: [2, 3] }, bye: false }],
        [{ playerIndices: [0, 2], result: { placement: [2, 0] }, bye: false },
         { playerIndices: [1, 3], result: { placement: [1, 3] }, bye: false }],
      ];
      TOURNAMENT.currentRound = 2;
    `);
    const ranked = evalJSON(dom, 'rankStandings(computeStandings()).map(p => p.name)');
    assert.deepEqual(ranked, ['P2', 'P0', 'P1', 'P3']);
    const omw = evalJSON(dom, 'computeStandings().map(p => Math.round(p.omw * 100))');
    assert.equal(omw[0], 75);  // (50% + 100%) / 2
    assert.equal(omw[1], 42);  // (50% + 33% floor) / 2
  });

  test('match-win % is floored at 33% and byes are not counted as opponents', async () => {
    const dom = await loadApp();
    seed(dom, { n: 3 });
    evalIn(dom, `
      TOURNAMENT.rounds = [[
        { playerIndices: [0, 1], result: { placement: [0, 1] }, bye: false },
        { playerIndices: [2], result: { placement: [2] }, bye: true },
      ]];
    `);
    const s = evalJSON(dom, 'computeStandings()');
    assert.equal(s[1].mwp, 1 / 3);
    assert.deepEqual(s[2].opponents, []);
    assert.equal(s[2].points, 3);
  });
});

describe('Swiss duel pairing', () => {
  test('14 players over 4 rounds never get a rematch', async () => {
    const dom = await loadApp();
    for (let run = 0; run < 40; run++) {
      seed(dom, { n: 14, numRounds: 4 });
      for (let r = 1; r < 4; r++) { evalIn(dom, PLAY_ROUND); evalIn(dom, NEXT_ROUND); }
      const pairs = evalJSON(dom, `TOURNAMENT.rounds.flatMap(ts => ts.filter(t => !t.bye).map(t => [...t.playerIndices].sort((a,b)=>a-b).join('-')))`);
      assert.equal(new Set(pairs).size, pairs.length, `rematch in run ${run}: ${pairs}`);
    }
  });

  test('13 players: everyone plays every round except one bye, and no one gets two byes in 4 rounds', async () => {
    const dom = await loadApp();
    for (let run = 0; run < 20; run++) {
      seed(dom, { n: 13, numRounds: 4 });
      for (let r = 1; r < 4; r++) { evalIn(dom, PLAY_ROUND); evalIn(dom, NEXT_ROUND); }
      const byes = evalJSON(dom, 'TOURNAMENT.rounds.map(ts => ts.filter(t => t.bye).map(t => t.playerIndices[0]))');
      byes.forEach(b => assert.equal(b.length, 1));
      assert.equal(new Set(byes.flat()).size, 4);
    }
  });

  test('losers keep playing: every player is paired in every round', async () => {
    const dom = await loadApp();
    seed(dom, { n: 14, numRounds: 3 });
    evalIn(dom, PLAY_ROUND); evalIn(dom, NEXT_ROUND);
    const seated = evalJSON(dom, 'TOURNAMENT.rounds[1].flatMap(t => t.playerIndices).sort((a,b)=>a-b)');
    assert.deepEqual(seated, Array.from({ length: 14 }, (_, i) => i));
  });
});

describe('Draft seating', () => {
  test('applying a seating reorders the roster and round 1 pairs across the table', async () => {
    const dom = await loadApp();
    click(dom, '#mode-tmm-btn');
    for (const n of ['A', 'B', 'C', 'D', 'E', 'F']) { setValue(dom, '#tmm-roster-name', n); evalIn(dom, 'addTmmRosterPlayer()'); }
    evalIn(dom, 'openSeatingModal()');
    assert.ok(!$id(dom, 'seating-modal').classList.contains('hidden'));
    const draw = evalJSON(dom, 'seatingDraw.map(i => tmmRosterDraft[i].name)');
    evalIn(dom, 'applySeating()');
    assert.deepEqual(evalJSON(dom, 'tmmRosterDraft.map(p => p.name)'), draw);
    assert.equal(evalJSON(dom, 'tmmRosterSeated'), true);
    assert.equal($id(dom, 'tmm-seated-note').style.display, '');

    $id(dom, 'tourn-podsize-sel').value = '2';
    click(dom, '#tourn-launch-btn');
    const pairs = evalJSON(dom, 'TOURNAMENT.rounds[0].map(t => t.playerIndices.map(i => TOURNAMENT.players[i].name))');
    assert.deepEqual(pairs, [[draw[0], draw[3]], [draw[1], draw[4]], [draw[2], draw[5]]]);
  });

  test('changing the roster clears the seating', async () => {
    const dom = await loadApp();
    for (const n of ['A', 'B', 'C']) { setValue(dom, '#tmm-roster-name', n); evalIn(dom, 'addTmmRosterPlayer()'); }
    evalIn(dom, 'openSeatingModal(); applySeating()');
    assert.equal(evalJSON(dom, 'tmmRosterSeated'), true);
    setValue(dom, '#tmm-roster-name', 'D'); evalIn(dom, 'addTmmRosterPlayer()');
    assert.equal(evalJSON(dom, 'tmmRosterSeated'), false);
  });

  test('odd seated count: the last seat gets the round-1 bye', async () => {
    const dom = await loadApp();
    seed(dom, { n: 5, seated: true });
    assert.deepEqual(evalJSON(dom, 'TOURNAMENT.rounds[0].map(t => t.playerIndices)'), [[0, 2], [1, 3], [4]]);
  });

  test('reshuffling round 1 ignores the seating', async () => {
    const dom = await loadApp();
    seed(dom, { n: 8, seated: true });
    const before = evalJSON(dom, 'JSON.stringify(TOURNAMENT.rounds[0])');
    let changed = false;
    for (let i = 0; i < 10 && !changed; i++) {
      evalIn(dom, 'reshuffleCurrentRound()');
      changed = evalJSON(dom, 'JSON.stringify(TOURNAMENT.rounds[0])') !== before;
    }
    assert.ok(changed);
  });
});

describe('Draft helper', () => {
  function roster(dom, names = ['A', 'B', 'C', 'D', 'E']) {
    click(dom, '#mode-tmm-btn');
    for (const name of names) {
      setValue(dom, '#tmm-roster-name', name);
      click(dom, '#tmm-roster-add-btn');
    }
    click(dom, '#draft-enabled');
  }

  test('is optional and updates preparation totals as the roster and pack sizes change', async () => {
    const dom = await loadApp();
    assert.ok($id(dom, 'draft-helper').classList.contains('hidden'));
    roster(dom);
    assert.match($id(dom, 'draft-plan').textContent, /15 packs.*225 draftable cards.*45 cards/);
    setValue(dom, '#draft-packs', '7, 2');
    assert.match($id(dom, 'draft-plan').textContent, /10 packs.*45 draftable cards.*9 cards/);
    click(dom, '.tmm-roster-chip-remove');
    assert.match($id(dom, 'draft-plan').textContent, /4 players.*36 draftable cards/);
    click(dom, '#draft-enabled');
    click(dom, '#tourn-launch-btn');
    assert.equal(evalJSON(dom, 'TOURNAMENT.players.length'), 4);
    assert.ok($id(dom, 'draft-helper').classList.contains('hidden'));
  });

  test('allocates only the needed packs from the Tolkien cube and reports unused cards or shortages', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    assert.match($id(dom, 'draft-helper').textContent, /870 cards, enough for 58 packs of 15 cards/);
    assert.match($id(dom, 'draft-plan').textContent, /24 packs.*360 draftable cards.*510 cards remain unused/);
    setValue(dom, '#draft-pick-count', '2');
    assert.match($id(dom, 'draft-plan').textContent, /24 packs.*360 draftable cards.*510 cards remain unused/);
    setValue(dom, '#draft-packs', '15, 15, 15, 15, 15, 15, 15');
    assert.match($id(dom, 'draft-plan').textContent, /56 packs.*840 draftable cards.*30 cards remain unused/);
    assert.ok(!$id(dom, 'draft-start').disabled);
    setValue(dom, '#draft-packs', '15, 15, 15, 15, 15, 15, 15, 15');
    assert.match($id(dom, 'draft-plan').textContent, /64 packs.*960 draftable cards.*Short by 90 cards/);
    assert.ok($id(dom, 'draft-start').disabled);
    setValue(dom, '#draft-available', '');
    assert.ok(!$id(dom, 'draft-start').disabled);
  });

  test('uses applied seating, counts each pick and lap, reverses for the next pack, and finishes exactly', async () => {
    const dom = await loadApp();
    roster(dom);
    evalIn(dom, 'seatingDraw = [4, 2, 0, 3, 1]; applySeating()');
    setValue(dom, '#draft-packs', '7, 2');
    click(dom, '#draft-start');
    assert.deepEqual(evalJSON(dom, 'draftHelper.session.players.map(p => p.name)'), ['E', 'C', 'A', 'D', 'B']);
    assert.match($id(dom, 'draft-status').textContent, /Open a new 7-card pack/);
    assert.match($id(dom, 'draft-counts').textContent, /7 cards in the pack, 0 cards.*After picking: 6 in the pack, 1 in the pool/);
    click(dom, '#draft-next');
    assert.deepEqual($all(dom, '#draft-seats tr')[0].textContent.match(/[ECB]/g), ['E', 'B', 'C']);
    for (let i = 0; i < 4; i++) click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /passed 5 time\(s\), completing 1 full lap/);
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '1. E');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-counts').textContent, /After picking: 0 in the pack, 7 in the pool.*Pack empty/);
    assert.equal($id(dom, 'draft-next').textContent, 'Everyone picked - open next pack');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /Pack 2 of 2, pick 1 of 2.*right \/ counterclockwise/);
    assert.match($id(dom, 'draft-counts').textContent, /2 cards in the pack, 7 cards/);
    assert.equal($all(dom, '#draft-seats tr')[0].children[2].textContent, '5. B');
    click(dom, '#draft-next');
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '2. C');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /complete! Each player has 9 drafted cards/);
    assert.ok($id(dom, 'draft-next').disabled);
    click(dom, '#draft-prev');
    assert.match($id(dom, 'draft-status').textContent, /Pack 2 of 2, pick 2 of 2/);
    assert.ok(!$id(dom, 'draft-next').disabled);
  });

  test('supports right-first passing with two players and single-card packs', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B']);
    setValue(dom, '#draft-packs', '2, 1');
    setValue(dom, '#draft-direction', 'right');
    click(dom, '#draft-start');
    assert.ok($id(dom, 'draft-prev').disabled);
    assert.equal($all(dom, '#draft-seats tr')[0].children[2].textContent, '2. B');
    click(dom, '#draft-next');
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '2. B');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /Open a new 1-card pack.*left \/ clockwise/);
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /Each player has 3 drafted cards/);
  });

  test('rejects invalid pack sizes, invalid supply and insufficient supply without starting', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B']);
    for (const value of ['', '15,', '0, 15', '-1', '1.5', 'abc', '1001']) {
      setValue(dom, '#draft-packs', value);
      assert.ok($id(dom, 'draft-start').disabled, value);
      evalIn(dom, 'startDraftHelper()');
      assert.equal(evalJSON(dom, 'draftHelper.session'), null);
      assert.match(dom.window.__lastAlert, /pack sizes/);
    }
    setValue(dom, '#draft-packs', '3, 2');
    setValue(dom, '#draft-available', '9');
    assert.match($id(dom, 'draft-plan').textContent, /Short by 1 cards/);
    evalIn(dom, 'startDraftHelper()');
    assert.match(dom.window.__lastAlert, /needs 10 draftable cards/);
    setValue(dom, '#draft-available', '10.5');
    assert.match($id(dom, 'draft-plan').textContent, /positive whole number/);
    setValue(dom, '#draft-available', '10');
    assert.ok(!$id(dom, 'draft-start').disabled);
    click(dom, '#draft-start');
    assert.equal(evalJSON(dom, 'draftHelper.session.step'), 0);
  });

  test('snapshots seating, survives hiding and reload, and resets independently of tournament results', async () => {
    const dom = await loadApp();
    roster(dom, ['<A>', 'B', 'C']);
    setValue(dom, '#draft-name', '<Tolkien>');
    setValue(dom, '#draft-packs', '3, 2');
    click(dom, '#draft-start');
    click(dom, '#draft-next');
    assert.equal($all(dom, '#draft-seats tr')[0].children[0].textContent, '1. <A>');
    assert.equal($all(dom, '#draft-seats a').length, 0);
    setValue(dom, '#tmm-roster-name', 'D');
    click(dom, '#tmm-roster-add-btn');
    assert.equal($all(dom, '#draft-seats tr').length, 3);
    click(dom, '#tourn-launch-btn');
    evalIn(dom, 'setPodWinner(0, 0, TOURNAMENT.rounds[0][0].playerIndices[0])');
    const results = evalJSON(dom, 'TOURNAMENT.rounds');
    click(dom, '#draft-enabled');
    const restored = await loadApp({ seedLocalStorage: {
      idtapthat_draft: dom.window.localStorage.getItem('idtapthat_draft'),
      idtapthat_tmm: dom.window.localStorage.getItem('idtapthat_tmm'),
    } });
    click(restored, '#mode-tmm-btn');
    assert.ok($id(restored, 'draft-helper').classList.contains('hidden'));
    click(restored, '#draft-enabled');
    assert.match($id(restored, 'draft-status').textContent, /<Tolkien> - Pack 1 of 2, pick 2 of 3/);
    assert.ok($id(restored, 'draft-packs').disabled);
    click(restored, '#draft-reset');
    assert.equal(evalJSON(restored, 'draftHelper.session'), null);
    assert.ok(!$id(restored, 'draft-packs').disabled);
    assert.match($id(restored, 'draft-plan').textContent, /4 players/);
    assert.deepEqual(evalJSON(restored, 'TOURNAMENT.rounds'), results);
  });

  test('reports corrupted saves and storage failures explicitly', async () => {
    const dom = await loadApp({ seedLocalStorage: { idtapthat_draft: '{"enabled":true,"session":{}}' } });
    assert.match(dom.window.__lastAlert, /Could not restore/);
    roster(dom, ['A', 'B']);
    dom.window.Storage.prototype.setItem = () => { throw new Error('Storage full'); };
    click(dom, '#draft-start');
    assert.match(dom.window.__lastAlert, /Could not save draft progress/);
    assert.match($id(dom, 'draft-status').textContent, /pick 1 of 15/);
  });

  test('two cards per pass tracks passes independently of cards, handles a short final pick and reverses packs', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B', 'C']);
    setValue(dom, '#draft-packs', '9, 4');
    setValue(dom, '#draft-pick-count', '2');
    assert.match($id(dom, 'draft-plan').textContent, /39 draftable cards.*13 cards.*up to 2 card/);
    click(dom, '#draft-start');
    assert.ok($id(dom, 'draft-pick-count').disabled);
    assert.match($id(dom, 'draft-status').textContent, /pick 1 of 5/);
    assert.match($id(dom, 'draft-counts').textContent, /Take 2 card.*9 cards in the pack, 0 cards.*After picking: 7 in the pack, 2 in the pool/);
    click(dom, '#draft-next');
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '3. C');
    click(dom, '#draft-next');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /passed 3 time\(s\), completing 1 full lap/);
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '1. A');
    assert.match($id(dom, 'draft-counts').textContent, /3 cards in the pack, 6 cards.*After picking: 1 in the pack, 8 in the pool/);
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-counts').textContent, /Take 1 card\(s\) each \(only these remain\).*After picking: 0 in the pack, 9 in the pool/);
    assert.equal($all(dom, '#draft-seats tr')[0].children[2].textContent, '-');
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /Pack 2 of 2, pick 1 of 2.*right \/ counterclockwise/);
    assert.match($id(dom, 'draft-counts').textContent, /4 cards in the pack, 9 cards/);
    click(dom, '#draft-prev');
    assert.match($id(dom, 'draft-status').textContent, /Pack 1 of 2, pick 5 of 5/);
    assert.match($id(dom, 'draft-counts').textContent, /1 cards in the pack, 8 cards/);
    click(dom, '#draft-next');
    click(dom, '#draft-next');
    assert.equal($all(dom, '#draft-seats tr')[0].children[1].textContent, '2. B');
    assert.match($id(dom, 'draft-counts').textContent, /After picking: 0 in the pack, 13 in the pool/);
    assert.equal($id(dom, 'draft-next').textContent, 'Everyone picked - finish draft');
    click(dom, '#draft-next');
    assert.equal(evalJSON(dom, 'draftHelper.session.step'), 7);
    assert.match($id(dom, 'draft-status').textContent, /complete! Each player has 13 drafted cards/);
    assert.ok($id(dom, 'draft-next').disabled);
    click(dom, '#draft-prev');
    assert.match($id(dom, 'draft-counts').textContent, /2 cards in the pack, 11 cards/);
  });

  test('rejects invalid cards per pass and allows a pick larger than the remaining pack', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B']);
    for (const value of ['', '0', '-1', '1.5', '1001', 'abc']) {
      setValue(dom, '#draft-pick-count', value);
      assert.ok($id(dom, 'draft-start').disabled, value);
      evalIn(dom, 'startDraftHelper()');
      assert.equal(evalJSON(dom, 'draftHelper.session'), null);
      assert.match(dom.window.__lastAlert, /Cards picked per pass must be a whole number/);
    }
    setValue(dom, '#draft-pick-count', '3');
    setValue(dom, '#draft-packs', '2, 1');
    click(dom, '#draft-start');
    assert.match($id(dom, 'draft-counts').textContent, /Take 2 card.*only these remain.*After picking: 0 in the pack, 2 in the pool/);
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-counts').textContent, /Take 1 card.*After picking: 0 in the pack, 3 in the pool/);
    click(dom, '#draft-next');
    assert.match($id(dom, 'draft-status').textContent, /complete! Each player has 3 drafted cards/);
    assert.equal(evalJSON(dom, 'draftHelper.session.step'), 2);
  });

  test('persists cards per pass and validates saved progress against pick count rather than card count', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B']);
    setValue(dom, '#draft-packs', '5, 4');
    setValue(dom, '#draft-pick-count', '2');
    click(dom, '#draft-start');
    for (let i = 0; i < 3; i++) click(dom, '#draft-next');
    const raw = dom.window.localStorage.getItem('idtapthat_draft');
    const restored = await loadApp({ seedLocalStorage: { idtapthat_draft: raw } });
    click(restored, '#mode-tmm-btn');
    assert.equal($id(restored, 'draft-pick-count').value, '2');
    assert.ok($id(restored, 'draft-pick-count').disabled);
    assert.match($id(restored, 'draft-status').textContent, /Pack 2 of 2, pick 1 of 2/);
    assert.match($id(restored, 'draft-counts').textContent, /4 cards in the pack, 5 cards/);
    const invalid = JSON.parse(raw);
    invalid.session.step = 6; // Only five picks exist, although there are nine cards.
    const corrupt = await loadApp({ seedLocalStorage: { idtapthat_draft: JSON.stringify(invalid) } });
    assert.match(corrupt.window.__lastAlert, /Could not restore/);
    assert.equal(evalJSON(corrupt, 'draftHelper.session'), null);
    click(restored, '#draft-reset');
    assert.ok(!$id(restored, 'draft-pick-count').disabled);
  });

  test('migrates existing one-card draft saves without changing their progress', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B']);
    setValue(dom, '#draft-packs', '3, 2');
    click(dom, '#draft-start');
    for (let i = 0; i < 3; i++) click(dom, '#draft-next');
    const legacy = JSON.parse(dom.window.localStorage.getItem('idtapthat_draft'));
    delete legacy.cardsPerPick;
    const restored = await loadApp({ seedLocalStorage: { idtapthat_draft: JSON.stringify(legacy) } });
    click(restored, '#mode-tmm-btn');
    assert.equal(restored.window.__lastAlert, undefined);
    assert.equal($id(restored, 'draft-pick-count').value, '1');
    assert.match($id(restored, 'draft-status').textContent, /Pack 2 of 2, pick 1 of 2/);
    assert.match($id(restored, 'draft-counts').textContent, /2 cards in the pack, 3 cards/);
    click(restored, '#draft-next');
    click(restored, '#draft-next');
    assert.match($id(restored, 'draft-status').textContent, /complete! Each player has 5 drafted cards/);
  });

  test('restores the pre-tournament draft roster so a reload does not prevent launching seated pairings', async () => {
    const dom = await loadApp();
    roster(dom, ['A', 'B', 'C', 'D']);
    evalIn(dom, 'seatingDraw = [3, 1, 0, 2]; applySeating()');
    click(dom, '#draft-start');
    click(dom, '#draft-next');
    const restored = await loadApp({ seedLocalStorage: {
      idtapthat_draft: dom.window.localStorage.getItem('idtapthat_draft'),
    } });
    click(restored, '#mode-tmm-btn');
    assert.deepEqual(evalJSON(restored, 'tmmRosterDraft.map(p => p.name)'), ['D', 'B', 'A', 'C']);
    click(restored, '#tourn-launch-btn');
    assert.deepEqual(evalJSON(restored, 'TOURNAMENT.rounds[0].map(t => t.playerIndices)'), [[0, 2], [1, 3]]);
    assert.equal(evalJSON(restored, 'draftHelper.session.step'), 1);
  });
});

describe('Match timer', () => {
  test('is off by default and toggles from the tools row', async () => {
    const dom = await loadApp();
    seed(dom, { n: 4 });
    evalIn(dom, 'renderTMM()');
    assert.equal($id(dom, 'tmm-timer-card').style.display, 'none');
    click(dom, '#tmm-timer-toggle-btn');
    assert.equal($id(dom, 'tmm-timer-card').style.display, '');
    assert.equal($id(dom, 'tmm-timer-clock').textContent, '50:00');
  });

  test('start, pause, overtime and reset', async () => {
    const dom = await loadApp();
    seed(dom, { n: 4 });
    evalIn(dom, 'toggleMatchTimerCard(); setMatchTimerMinutes(25)');
    assert.equal($id(dom, 'tmm-timer-clock').textContent, '25:00');
    evalIn(dom, 'startPauseMatchTimer()');
    assert.equal(evalJSON(dom, 'TOURNAMENT.timer.running'), true);
    // Jump past the end of the round.
    evalIn(dom, 'TOURNAMENT.timer.endsAt = Date.now() - 83000; onMatchTimerTick()');
    assert.equal($id(dom, 'tmm-timer-clock').textContent, '+1:23');
    assert.ok($id(dom, 'tmm-timer-clock').classList.contains('overtime'));
    assert.equal(evalJSON(dom, 'TOURNAMENT.timer.alarmed'), true);
    evalIn(dom, 'startPauseMatchTimer()');
    assert.equal(evalJSON(dom, 'TOURNAMENT.timer.running'), false);
    evalIn(dom, 'resetMatchTimer()');
    assert.equal($id(dom, 'tmm-timer-clock').textContent, '25:00');
  });

  test('advancing to the next round resets the timer', async () => {
    const dom = await loadApp();
    seed(dom, { n: 2, numRounds: 3 });
    evalIn(dom, 'toggleMatchTimerCard(); startPauseMatchTimer(); renderTMM()');
    evalIn(dom, PLAY_ROUND);
    click(dom, '#tourn-nextrnd-btn');
    assert.equal(evalJSON(dom, 'TOURNAMENT.timer.running'), false);
    assert.equal(evalJSON(dom, 'TOURNAMENT.timer.remainingMs'), 50 * 60000);
  });

  test('fmtClock formats countdown and overtime', async () => {
    const dom = await loadApp();
    assert.equal(evalJSON(dom, 'fmtClock(50 * 60000)'), '50:00');
    assert.equal(evalJSON(dom, 'fmtClock(59001)'), '1:00');
    assert.equal(evalJSON(dom, 'fmtClock(-5000)'), '+0:05');
  });
});

describe('Projector display', () => {
  test('falls back to an in-page view when popups are unavailable, and shows standings and pairings', async () => {
    const dom = await loadApp();
    dom.window.open = () => null;
    seed(dom, { n: 4 });
    evalIn(dom, 'renderTMM()');
    click(dom, '#tmm-display-btn');
    const frame = dom.window.document.querySelector('#tmm-display-frame-wrap iframe');
    assert.ok(frame);
    const text = frame.contentWindow.document.body.textContent;
    assert.match(text, /Standings/);
    assert.match(text, /Round 1 Pairings/);
    assert.match(text, /P0/);
    click(dom, '#tmm-display-close');
    assert.equal(dom.window.document.getElementById('tmm-display-frame-wrap'), null);
  });
});
