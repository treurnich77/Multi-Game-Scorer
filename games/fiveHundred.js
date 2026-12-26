import { clone, escapeHtml, numberOptions, signed } from "./shared.js";

const SUITS = [
  { key: "S", label: "♠", name: "Spades", red: false },
  { key: "C", label: "♣", name: "Clubs", red: false },
  { key: "D", label: "♦", name: "Diamonds", red: true },
  { key: "H", label: "♥", name: "Hearts", red: true },
  { key: "NT", label: "NT", name: "No Trump", red: false }
];

const SCORE_TABLE = {
  S: { 6: 40, 7: 140, 8: 240, 9: 340, 10: 440 },
  C: { 6: 60, 7: 160, 8: 260, 9: 360, 10: 460 },
  D: { 6: 80, 7: 180, 8: 280, 9: 380, 10: 480 },
  H: { 6: 100, 7: 200, 8: 300, 9: 400, 10: 500 },
  NT: { 6: 120, 7: 220, 8: 320, 9: 420, 10: 520 }
};

function score(contractType, suit, bid, tricks) {
  if (contractType === "misere") return tricks === 0 ? 250 : -250;
  if (contractType === "openMisere") return tricks === 0 ? 500 : -500;
  const value = SCORE_TABLE[suit][bid];
  return tricks >= bid ? value : -value;
}

function renegePoints(m, offender) {
  const value = Math.abs(score(m.contractType, m.suit, m.bid, 0));
  return offender === m.contractTeam ? [-value, 100] : [value, 0];
}

function renegeDialog(g) {
  const m = g.mode;
  const bidder = escapeHtml(g.teams[m.contractTeam]);
  const defender = escapeHtml(g.teams[1 - m.contractTeam]);
  return `<dialog id="renege" aria-labelledby="renege-title">
    <form method="dialog">
      <h2 id="renege-title">Who reneged?</h2>
      <p>Corrected before the next trick was led? Cancel and carry on. Leave the exposed card face up and play it at the first legal opportunity.</p>
      ${g.teams.map((team, i) => {
        const [bid, defence] = renegePoints(m, i);
        return `<label><input type="radio" name="offender" value="${i}" required>
          <span><strong>${escapeHtml(team)} · ${i === m.contractTeam ? "Bidders" : "Defenders"}</strong>
          <span>${bidder} <b>${signed(bid)}</b><br>${defender} <b>${signed(defence)}</b></span></span></label>`;
      }).join("")}
      <button type="button" class="primary" data-action="500-confirm">Confirm &amp; end hand</button>
      <button type="button" class="secondary" data-action="500-cancel">Cancel</button>
    </form>
  </dialog>`;
}

function describe(m) {
  if (m.contractType === "misere") return "Misere";
  if (m.contractType === "openMisere") return "Open Misere";
  const suit = SUITS.find((item) => item.key === m.suit);
  return `${m.bid} ${suit ? suit.label : m.suit}`;
}

function validTricks(value) {
  return Number.isInteger(value) && value >= 0 && value <= 10;
}

export const fiveHundred = {
  key: "fiveHundred",
  label: "500",
  fullName: "Five Hundred",
  target: 500,

  createState() {
    return {
      teams: ["Us", "Them"],
      scores: [0, 0],
      history: [],
      undone: [],
      target: 500,
      dealer: 0,
      mode: {
        contractTeam: 0,
        contractType: "normal",
        suit: "S",
        bid: 6,
        tricks: null,
        locked: false
      }
    };
  },

  scoreCardMeta(g, index) {
    return g.mode.locked && g.mode.contractTeam === index ? ["Winning bid"] : [];
  },

  renderResult(g, win) {
    return `
      <section class="winner winner-result five-result" tabindex="-1">
        <div role="status">
          <span class="five-caption">🏆 Game over</span>
          <strong>${escapeHtml(win)}!</strong>
        </div>
        <div class="five-final">
          ${g.teams.map((team, i) => `<div><span>${escapeHtml(team)}</span><b>${g.scores[i]}</b></div>`).join("")}
        </div>
        <button class="primary" data-action="new-match">Play Again</button>
        <button class="secondary" data-action="undo" ${g.history.length ? "" : "disabled"}>Undo last hand</button>
      </section>`;
  },

  winner(g) {
    const losingIndex = g.scores.findIndex((score) => score <= -g.target);
    if (losingIndex !== -1 && g.teams.length === 2) {
      return `${g.teams[losingIndex === 0 ? 1 : 0]} wins`;
    }

    const hand = g.history?.[0];
    const team = hand?.modeBefore?.contractTeam;
    if ((team !== 0 && team !== 1) || !(hand.deltas?.[team] > 0) || !(g.scores[team] >= g.target)) return "";
    return `${g.teams[team]} wins`;
  },

  renderEntry(g) {
    const m = g.mode;
    const controls = `
      <button class="secondary" data-action="undo" ${g.history.length ? "" : "disabled"}>Undo</button>
      <button class="secondary" data-action="redo" ${g.undone.length ? "" : "disabled"}>Redo</button>`;
    if (m.locked) {
      const team = escapeHtml(g.teams[m.contractTeam]);
      const suit = SUITS.find(item => item.key === m.suit);
      const bid = m.contractType === "normal"
        ? `<b class="five-bid" data-suit="${suit.key}">${m.bid}
            ${suit.key === "NT" ? "" : `<span aria-hidden="true">${suit.label}︎</span>`}
            ${suit.name}</b>`
        : `<b class="five-bid">${describe(m)}</b>`;
      const trickRow = (start, count) => Array.from({ length: count }, (_, i) => {
        const n = start + i;
        return `<button type="button" data-action="500-tricks" value="${n}" aria-pressed="${m.tricks === n}">${n}</button>`;
      }).join("");
      const ready = validTricks(m.tricks);
      return `
        <section class="panel five-entry">
          <div class="five-contract" role="status" tabindex="-1">
            <span class="five-caption">Winning bid · Locked in</span>
            <strong>${team}</strong>
            ${bid}
          </div>
          <div class="five-tricks" role="group" aria-labelledby="tricks-title">
            <h2 id="tricks-title">Tricks won by ${team}</h2>
            <div>${trickRow(0, 6)}</div>
            <div>${trickRow(6, 5)}</div>
          </div>
          ${ready ? `<div class="grid two" aria-live="polite">
            <div class="mini-pill">${team}: ${signed(score(m.contractType, m.suit, m.bid, m.tricks))}</div>
            <div class="mini-pill">${escapeHtml(g.teams[1 - m.contractTeam])}: ${signed((10 - m.tricks) * 10)}</div>
          </div>` : ""}
          <div class="actions">
            <button class="primary" data-action="submit" ${ready ? "" : "disabled"}>Submit Hand</button>
            <button class="secondary" data-action="500-edit">Edit Bid</button>
            <button class="secondary" data-action="500-renege" aria-haspopup="dialog">Renege</button>
            ${controls}
          </div>
          ${renegeDialog(g)}
        </section>`;
    }
    return `
      <section class="panel five-entry">
        <h2>Who won the bid?</h2>
        <div class="grid">
          <fieldset class="field">
            <legend>Contract</legend>
            <div class="segmented">
              <button aria-pressed="${m.contractType === "normal"}" class="chip ${m.contractType === "normal" ? "active" : ""}" data-action="500-type" data-type="normal">Bid</button>
              <button aria-pressed="${m.contractType === "misere"}" class="chip ${m.contractType === "misere" ? "active" : ""}" data-action="500-type" data-type="misere">Misere</button>
              <button aria-pressed="${m.contractType === "openMisere"}" class="chip ${m.contractType === "openMisere" ? "active" : ""}" data-action="500-type" data-type="openMisere">Open Misere</button>
            </div>
          </fieldset>
          <fieldset class="field">
            <legend>Bidding team</legend>
            <div class="segmented">
              <button aria-pressed="${m.contractTeam === 0}" class="chip ${m.contractTeam === 0 ? "active" : ""}" data-action="500-team" data-team="0">${escapeHtml(g.teams[0])}</button>
              <button aria-pressed="${m.contractTeam === 1}" class="chip ${m.contractTeam === 1 ? "active" : ""}" data-action="500-team" data-team="1">${escapeHtml(g.teams[1])}</button>
            </div>
          </fieldset>
          <div class="grid two ${m.contractType === "normal" ? "" : "hidden"}">
            <div class="field">
              <label for="bid">Bid</label>
              <select id="bid" data-action="500-bid">${numberOptions(10, m.bid, 6)}</select>
            </div>
            <fieldset class="field">
              <legend>Suit</legend>
              <div class="suits">
                ${SUITS.map((suit) => `
                  <button class="suit ${suit.red ? "red" : ""} ${suit.key === "NT" ? "nt" : ""} ${m.suit === suit.key ? "active" : ""}"
                    data-action="500-suit" data-suit="${suit.key}" aria-label="${suit.name}" aria-pressed="${m.suit === suit.key}">${suit.label}︎</button>
                `).join("")}
              </div>
            </fieldset>
          </div>
        </div>
        <div class="actions">
          <button class="primary" data-action="500-lock">Submit Bid</button>
          ${controls}
        </div>
      </section>
    `;
  },

  renderTable() {
    const rows = [6, 7, 8, 9, 10].map((bid) => `
      <tr>
        <td>${bid}</td>
        <td>${SCORE_TABLE.S[bid]}</td>
        <td>${SCORE_TABLE.C[bid]}</td>
        <td class="red-text">${SCORE_TABLE.D[bid]}</td>
        <td class="red-text">${SCORE_TABLE.H[bid]}</td>
        <td>${SCORE_TABLE.NT[bid]}</td>
      </tr>
    `).join("");
    return `
      <section class="panel">
        <h2>500 Scoring Table</h2>
        <table class="score-table" aria-label="Five Hundred scoring table">
          <thead>
            <tr><th>Bid</th><th>♠</th><th>♣</th><th class="red-text">♦</th><th class="red-text">♥</th><th>NT</th></tr>
          </thead>
          <tbody>
            ${rows}
            <tr><td>Misere</td><td colspan="5">+250 if no tricks, otherwise -250</td></tr>
            <tr><td>Open Misere</td><td colspan="5">+500 if no tricks, otherwise -500</td></tr>
          </tbody>
        </table>
      </section>
    `;
  },

  renderRules() {
    return `
      <section class="panel rules">
        <h2>500 Rules</h2>
        <h3>Players and Deck</h3>
        <p>Four players play as two partnerships. A common AU/NZ setup uses a 43-card deck: remove the 2s, 3s, and black 4s from a standard deck, then add the Joker. Ten cards are dealt to each player and three cards form the kitty.</p>
        <h3>Card Rank</h3>
        <p>In a trump suit, the Joker is highest, followed by the right bower, the left bower, ace, king, queen, 10, 9, 8, 7, 6, 5, and 4 where present. In No Trump, the Joker is highest, then ace down in the led suit.</p>
        <h3>Bidding</h3>
        <p>Players bid for 6 to 10 tricks in a suit or No Trump. At the same trick level, the order is spades, clubs, diamonds, hearts, then No Trump. Misere and Open Misere are contracts to take no tricks.</p>
        <h3>Play</h3>
        <p>The high bidder takes the kitty, discards back to ten cards, and leads. Players follow suit if able. Trump cards beat non-trumps, and the highest legal card wins the trick.</p>
        <h3>Renege (Clubs NZ Rule 8)</h3>
        <p>If someone fails to follow suit when able, they can correct it before the next trick is led. Leave the exposed card face up and play it at the first legal opportunity. No points change.</p>
        <p>Otherwise the hand ends immediately. If the bidders reneged, deduct their bid and give the defenders 100. If the defenders reneged, award the bidders their bid and the defenders zero.</p>
        <h3>Scoring</h3>
        <p>If the bidding team makes the contract, it scores the table value. If it fails, it loses that value. The defending team scores 10 points per trick taken. A team wins when it successfully makes its own contract and finishes that hand with at least 500 points. Defensive tricks alone cannot win the game, even above 500. A team that reaches -500 loses immediately.</p>
      </section>
    `;
  },

  handleChange(g, el) {
    const m = g.mode;
    if (this.winner(g)) return null;
    if (!m.locked && el.dataset.action === "500-bid") return { mode: { ...m, bid: Number(el.value) } };
    return null;
  },

  handleClick(g, button) {
    const m = g.mode;
    const { action, team, type, suit } = button.dataset;
    if (this.winner(g)) return null;
    if (m.locked) {
      if (action === "500-tricks" && button.value !== "" && validTricks(Number(button.value))) {
        return { mode: { ...m, tricks: Number(button.value) } };
      }
      return action === "500-edit" ? { mode: { ...m, locked: false, tricks: null } } : null;
    }
    if (action === "500-lock") return { mode: { ...m, locked: true, tricks: null }, undone: [] };
    if (action === "500-type") return { mode: { ...m, contractType: type } };
    if (action === "500-team") return { mode: { ...m, contractTeam: Number(team) } };
    if (action === "500-suit") return { mode: { ...m, suit } };
    return null;
  },

  submit(g, offender = null) {
    const m = g.mode;
    const penalty = offender === 0 || offender === 1;
    if (!m.locked || this.winner(g)) return null;
    if (!penalty && (offender !== null || !validTricks(m.tricks))) return null;
    const defendingTeam = 1 - m.contractTeam;
    const [contractPoints, defenderPoints] = penalty
      ? renegePoints(m, offender)
      : [score(m.contractType, m.suit, m.bid, m.tricks), (10 - m.tricks) * 10];
    const scores = g.scores.slice();
    scores[m.contractTeam] += contractPoints;
    scores[defendingTeam] += defenderPoints;
    const next = { scores, dealer: (g.dealer + 1) % 4, mode: { ...m, locked: false, tricks: null } };
    const hand = {
      gameBefore: { scores: g.scores, dealer: g.dealer, mode: clone(m) },
      gameAfter: next,
      summary: `${describe(m)} by ${g.teams[m.contractTeam]}`,
      detail: penalty ? `Renege by ${g.teams[offender]}` : `${m.tricks} tricks won`,
      deltas: [m.contractTeam === 0 ? contractPoints : defenderPoints, m.contractTeam === 1 ? contractPoints : defenderPoints],
      scoresBefore: g.scores,
      scoresAfter: scores,
      modeBefore: clone(m)
    };
    return {
      ...next,
      history: [hand, ...g.history].slice(0, 100),
      undone: []
    };
  }
};
