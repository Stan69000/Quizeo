/**
 * La nuit des loups: a secret role, one night, one debate, one vote. Nobody is ever out of the game.
 * At night everybody touches a name, so that nobody looks busier than the others.
 */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');

const ROLE_MS = 30_000;
const NIGHT_MS = 30_000;
const DAWN_MS = 25_000;
const DEBATE_MS = 150_000;
const VOTE_MS = 30_000;
const REVEAL_MS = 22_000;
const WON = 1000;
const FOOL_FROM = 7;

const wolvesFor = (count) => (count < 6 ? 1 : count < 10 ? 2 : count < 14 ? 3 : 4);
function rolesFor(count) {
  const roles = [...Array(wolvesFor(count)).fill('wolf'), 'seer', 'thief', 'watcher'];
  if (count >= FOOL_FROM) roles.push('fool');
  while (roles.length < count) roles.push('villager');
  return roles.slice(0, count);
}

class Wolf extends PartyGame {
  needs() { return this.rules.min; }

  /** `role` is the one received, `now` the one after the night. */
  blank() { return { role: null, now: null, target: null, ready: false, vote: null, learned: null }; }

  begin() {
    this.question = { text: '' };
    this.order = shuffle(this.active());
    const roles = shuffle(rolesFor(this.order.length));
    this.order.forEach((p, i) => { Object.assign(this.entry(p), { role: roles[i], now: roles[i] }); });
    Object.assign(this, { out: [], votes: [], winners: null });
    this.enter('role', ROLE_MS);
  }

  playing() { return this.order.filter((p) => this.members.has(p)); }
  withRole(role, key = 'role') { return this.playing().filter((p) => this.entry(p)[key] === role); }

  next() {
    for (const e of this.entries.values()) e.ready = false;
    if (this.stage === 'role') this.enter('night', NIGHT_MS);
    else if (this.stage === 'night') { this.endNight(); this.enter('dawn', DAWN_MS); }
    else if (this.stage === 'dawn') this.enter('debate', DEBATE_MS);
    else if (this.stage === 'debate') this.enter('vote', VOTE_MS);
    else this.reveal();
  }

  /** Always in this order: the seer looks, the thief swaps, the watcher looks at the result. */
  endNight() {
    for (const p of this.withRole('seer')) {
      const { target } = this.entry(p);
      if (target && this.members.has(target)) this.entry(p).learned = { name: target.name, role: this.entry(target).role };
    }
    for (const p of this.withRole('thief')) {
      const me = this.entry(p);
      if (!me.target || !this.members.has(me.target)) continue;
      const other = this.entry(me.target);
      [me.now, other.now] = [other.now, me.now];
      me.learned = { name: me.target.name, role: me.now };
    }
    for (const p of this.withRole('watcher')) this.entry(p).learned = { name: p.name, role: this.entry(p).now };
  }

  /** Those with the most votes go, unless nobody has two. */
  score() {
    const all = this.playing();
    this.votes = all.map((p) => ({ player: p, voters: all.filter((v) => this.entry(v).vote === p) })).filter((v) => v.voters.length).sort((a, b) => b.voters.length - a.voters.length);
    const top = this.votes[0]?.voters.length ?? 0;
    this.out = top > 1 ? this.votes.filter((v) => v.voters.length === top).map((v) => v.player) : [];
    const gone = this.out.map((p) => this.entry(p).now);
    const wolves = this.withRole('wolf', 'now');
    if (gone.includes('fool')) this.winners = 'fool';
    else if (wolves.length ? gone.includes('wolf') : !gone.length) this.winners = 'village';
    else this.winners = 'wolf';
    for (const p of all) {
      const { now } = this.entry(p);
      const side = now === 'wolf' || now === 'fool' ? now : 'village';
      // A fool wins alone, and only by being chosen.
      if (side === this.winners && (side !== 'fool' || this.out.includes(p))) this.entry(p).gain = WON;
    }
  }

  revealMs() { return REVEAL_MS; }
  asking() { return this.playing().filter((p) => p.ws); }

  hasPlayed(player) {
    const { target, vote, ready } = this.entry(player);
    return this.stage === 'night' ? target !== null : this.stage === 'vote' ? vote !== null : ready;
  }

  receive(player, msg) {
    const entry = this.entry(player);
    if (!entry.role) return false;
    if (this.stage === 'night' || this.stage === 'vote') {
      const key = this.stage === 'night' ? 'target' : 'vote';
      const chosen = this.playing().find((p) => p.name === msg.name);
      if (msg.type !== 'party_pick' || msg.stage !== this.stage || !chosen || chosen === player || entry[key]) return false;
      entry[key] = chosen;
      return true;
    }
    if (msg.type !== 'party_ok' || msg.stage !== this.stage) return false;
    entry.ready = true;
    return true;
  }

  cast() {
    const counts = {};
    for (const p of this.playing()) counts[this.entry(p).role] = (counts[this.entry(p).role] ?? 0) + 1;
    return counts;
  }

  outcome() {
    if (this.stage !== 'reveal') return {};
    return {
      winners: this.winners, out: this.out.map((p) => p.name),
      people: this.playing().map((p) => ({ name: p.name, role: this.entry(p).role, now: this.entry(p).now, votes: this.votes.find((v) => v.player === p)?.voters.length ?? 0, out: this.out.includes(p) })),
    };
  }

  forHost() { return { wolf: { cast: this.cast(), ...this.outcome() } }; }

  forPlayer(player, { role, now, target, ready, vote, learned }) {
    const over = this.stage === 'reveal';
    const mates = role === 'wolf' ? this.withRole('wolf').filter((p) => p !== player).map((p) => p.name) : [];
    return {
      role, mates, ready, target: target?.name ?? null, vote: vote?.name ?? null, names: this.playing().filter((p) => p !== player).map((p) => p.name),
      learned: ['dawn', 'debate', 'vote', 'reveal'].includes(this.stage) ? learned : null, now: over ? now : null, ...(over ? { winners: this.winners, out: this.out.map((p) => p.name) } : {}),
    };
  }
}

module.exports = { Wolf, rolesFor };
