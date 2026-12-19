import { escapeHtml } from "./games/shared.js?v=12";

const fold = name => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
const searchKey = name => fold(name).normalize("NFD").replace(/\p{M}/gu, "");
const groupKey = ids => JSON.stringify([...ids].sort());

// Use profile IDs so partner changes, seat swaps and name edits don't create new groups.
export function previousGroups(state, nextMatch) {
  const players = new Map(state.players.map(p => [p.id, p.name]));
  const records = [
    nextMatch,
    ...Object.values(state.activeMatches || {}),
    ...(Array.isArray(state.teamGroups) ? state.teamGroups : []),
    ...state.matches
  ];
  const groups = new Map();
  for (const record of records) {
    const sides = record?.sidePlayerIds || record?.sides?.map?.(side => side?.playerIds);
    if (!Array.isArray(sides) || sides.length !== 2 ||
        !sides.every(side => Array.isArray(side) && side.length === 2)) continue;
    const ids = sides.flat();
    if (!ids.every(id => players.get(id)) || new Set(ids).size !== 4) continue;
    const key = groupKey(ids);
    const time = Date.parse(record.startedAt || record.endedAt) || 0;
    if (groups.has(key) && groups.get(key).time >= time) continue;
    groups.set(key, { key, time, sidePlayerIds: sides, names: ids.map(id => players.get(id)) });
  }
  return [...groups.values()].sort((a, b) => b.time - a.time);
}

// Retain groups even when a match is replaced before it reaches match history.
export function rememberGroups(state, nextMatch) {
  return previousGroups(state, nextMatch).map(({ sidePlayerIds, time }) => ({
    sidePlayerIds, startedAt: new Date(time).toISOString()
  }));
}

export function teamChoices(state, query = "", limit = 3) {
  const selected = state.setup.names.flat().map(fold).filter(Boolean);
  const words = searchKey(query).split(" ").filter(Boolean);
  const matches = names => words.every(word => names.some(name => searchKey(name).includes(word)));
  const groups = previousGroups(state);
  // Put groups containing the players already chosen at the top.
  const overlap = names => names.filter(name => selected.includes(fold(name))).length;
  const results = groups.map((group, index) => ({ ...group, index }))
    .filter(group => matches(group.names))
    .sort((a, b) => overlap(b.names) - overlap(a.names));
  const recent = new Map();
  for (const group of results) {
    for (const id of group.sidePlayerIds.flat()) if (!recent.has(id)) recent.set(id, recent.size);
  }
  const players = state.players.map((p, index) => ({ ...p, index }))
    .filter(p => !selected.includes(fold(p.name)) && matches([p.name]))
    .sort((a, b) => (recent.get(a.id) ?? Infinity) - (recent.get(b.id) ?? Infinity) ||
      b.index - a.index);
  const cards = results.slice(0, limit).map(({ names, index }) => `
    <button type="button" class="group-card" data-action="use-group" data-index="${index}">
      <span>${names.slice(0, 2).map(escapeHtml).join(" &amp; ")}</span>
      <small>vs</small>
      <span>${names.slice(2).map(escapeHtml).join(" &amp; ")}</span>
    </button>`).join("");
  const chips = selected.length === 4 ? "" : players.slice(0, limit * 2)
    .map(p => `<button type="button" class="secondary" data-action="pick-player" data-index="${p.index}">+ ${escapeHtml(p.name)}</button>`).join("");
  const more = results.length > limit || (selected.length < 4 && players.length > limit * 2);
  return `${cards ? `<strong>${words.length ? "Matching groups" : "Recent groups"}</strong>${cards}` : ""}
    ${chips ? `<div class="player-picks">${chips}</div>` : ""}
    ${more ? `<button class="secondary" data-action="more-groups" data-limit="${limit + 6}">Show more</button>` : ""}
    ${!cards && !chips && words.length ? "<span>No matches. Enter new names below.</span>" : ""}`;
}

export function pairingChoices(names) {
  const all = names.flat();
  if (all.some(n => !fold(n)) || new Set(all.map(fold)).size !== 4) return "";
  return `<div class="partner-picker">
    <strong>Who partners ${escapeHtml(all[0])}?</strong>
    <div class="player-picks">${all.slice(1).map((name, i) =>
      `<button class="secondary" data-action="partner" data-index="${i + 1}" aria-pressed="${i === 0}">${escapeHtml(name)}</button>`
    ).join("")}</div>
    <div class="team-preview" role="status">${names.map(pair => `<b>${pair.map(escapeHtml).join(" &amp; ")}</b>`).join("<small>vs</small>")}</div>
    <button class="secondary" data-action="shuffle-teams">⇄ Shuffle teams</button>
  </div>`;
}

export function teamPicker(state) {
  const full = state.setup.names.flat().every(n => fold(n));
  return `<div class="team-picker">
    <div class="group-header"><strong>Choose players</strong>
      <button class="secondary" data-action="new-teams">New teams</button>
    </div>
    ${state.players.length ? `<details class="group-browser" ${full ? "" : "open"}>
      <summary>Previous groups &amp; players</summary>
      <div class="field"><input type="search" data-action="find-group" aria-label="Find groups or players" placeholder="Search by one or more names"></div>
      <div id="team-results">${teamChoices(state)}</div>
    </details>` : ""}
    <div id="team-pairings">${pairingChoices(state.setup.names)}</div>
  </div>`;
}

export function changeTeams(state, { action, index }) {
  const all = state.setup.names.flat();
  const i = Number(index);
  switch (action) {
    case "new-teams": return [["", ""], ["", ""]];
    case "use-group": {
      const group = previousGroups(state)[i];
      return group ? [group.names.slice(0, 2), group.names.slice(2)] : null;
    }
    case "pick-player": {
      const slot = all.findIndex(n => !fold(n));
      const player = state.players[i];
      if (slot < 0 || !player || all.some(n => fold(n) === fold(player.name))) return null;
      all[slot] = player.name;
      break;
    }
    case "shuffle-teams":
    case "partner": {
      // Holding one player fixed gives exactly three distinct partnerships.
      const partner = action === "shuffle-teams" ? 2 + Math.floor(Math.random() * 2) : i;
      if (![1, 2, 3].includes(partner)) return null;
      [all[1], all[partner]] = [all[partner], all[1]];
      break;
    }
    default: return null;
  }
  return [all.slice(0, 2), all.slice(2)];
}
