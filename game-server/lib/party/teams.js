/** Party games where teams score, not players: every member has the points of the team, so that the room can rank both. */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');

class TeamGame extends PartyGame {
  constructor(...args) {
    super(...args);
    this.groups = this.groupCount(this.members.size);
    this.teamOf = new Map();
    this.scores = Array(this.groups).fill(0);
    if (this.groups > 1) {
      // Without `team()`, the room gives a ranking of the teams.
      this.team = null;
      this.room.options.teams = this.groups;
    }
    for (const p of shuffle([...this.members])) this.place(p);
    this.room.playersChanged();
  }

  /** Below four, one team plays against the clock. */
  groupCount(count) { return count < 4 ? 1 : 2; }

  mates(team) { return [...this.members].filter((p) => this.teamOf.get(p) === team); }

  /** In the smallest team, with the points it already has. */
  place(player) {
    const sizes = this.scores.map((_, team) => this.mates(team).length);
    const team = sizes.indexOf(Math.min(...sizes));
    this.teamOf.set(player, team);
    player.team = this.groups > 1 ? team : null;
    player.score = this.scores[team];
  }

  join(player) {
    super.join(player);
    // Whoever only watches must not lower the average of a team.
    if (!this.members.has(player)) player.team = null;
    else if (!this.teamOf.has(player)) this.place(player);
  }

  /** What each team wins this round. */
  award(gains) {
    this.gains = gains;
    gains.forEach((gain, team) => { this.scores[team] += gain; });
    for (const p of this.members) this.entry(p).gain = gains[this.teamOf.get(p)];
  }

  squads(extra = () => ({})) {
    return this.scores.map((_, team) => ({ team: this.groups > 1 ? team : null, names: this.mates(team).map((p) => p.name), ...extra(team) }));
  }
}

module.exports = { TeamGame };
