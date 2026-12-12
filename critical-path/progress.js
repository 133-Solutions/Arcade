// What the game remembers between visits: hard hats, personal bests, the company yard,
// the Daily job's one counted run, and the paint and settings the player picked.
// It turns that into text to store and back again; the page decides where the text is kept.
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.

const CriticalPathProgress = (() => {
  const inNode = typeof module !== 'undefined';
  const Rules = inNode ? require('./rules.js') : CriticalPathRules;

  const VERSION = 1;
  const YARD_FLOORS = 160; // the tallest building the yard keeps, floor by floor

  // Rewards are looks only, so nothing earned makes the game easier.
  // `hats` is how many hard hats in total unlock it; `contract` is the job whose side contract does.
  const COSMETICS = {
    crane: [
      { id: 'yellow', name: 'Safety yellow', colour: '#f2b632', hats: 0 },
      { id: 'red', name: 'Primer red', colour: '#c8452f', hats: 3 },
      { id: 'blue', name: 'Harbour blue', colour: '#2f6fb8', hats: 6 },
      { id: 'green', name: 'Site green', colour: '#3d8a55', hats: 10 },
      { id: 'white', name: 'Clean white', colour: '#e9ecef', hats: 14 },
      { id: 'black', name: 'Night black', colour: '#2a2d36', hats: 21 },
    ],
    hat: [
      { id: 'yellow', name: 'Yellow', colour: '#f6c945', hats: 0 },
      { id: 'white', name: 'White', colour: '#f4f5fa', contract: 'corner-shop' },
      { id: 'orange', name: 'Orange', colour: '#f08a3c', contract: 'duplex' },
      { id: 'blue', name: 'Blue', colour: '#4f9ee8', contract: 'school' },
      { id: 'green', name: 'Green', colour: '#59b36b', contract: 'parking-garage' },
      { id: 'pink', name: 'Pink', colour: '#e87aa8', contract: 'high-rise' },
    ],
    facade: [
      { id: 'glass', name: 'Glass and panel', hats: 0 },
      { id: 'brick', name: 'Red brick', contract: 'clinic' },
      { id: 'stone', name: 'Pale stone', contract: 'office-block' },
    ],
  };

  function empty() {
    return {
      version: VERSION,
      jobs: {}, // by job id: { hats, contract, bestScore, bestFloors, tower }
      modes: {}, // open, rush and daily: { bestScore, bestFloors, tower }
      daily: null, // the one run that counts today: { date, score, floors, onSchedule }
      chosen: { crane: 'yellow', hat: 'yellow', facade: 'glass' },
      settings: { low: false },
    };
  }

  function pack(progress) {
    return JSON.stringify(progress);
  }

  // Progress back from its text. Anything this version can't read gives a fresh start, never half a save.
  function unpack(text) {
    let saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return empty();
    }
    if (!saved || saved.version !== VERSION || typeof saved.jobs !== 'object' || saved.jobs === null) return empty();
    const fresh = empty();
    return {
      ...fresh,
      ...saved,
      modes: saved.modes && typeof saved.modes === 'object' ? saved.modes : {},
      chosen: { ...fresh.chosen, ...saved.chosen },
      settings: { ...fresh.settings, ...saved.settings },
    };
  }

  // A building as the yard keeps it: each floor's middle and width, rounded to keep the save small.
  function towerOf(game) {
    return game.floors.slice(0, YARD_FLOORS).map((floor) => [
      Math.round(floor.x * 100) / 100,
      Math.round(floor.width * 100) / 100,
    ]);
  }

  function totalHats(progress) {
    let hats = 0;
    for (const job of Rules.jobs) {
      const saved = progress.jobs[job.id];
      if (saved) hats += saved.hats + (saved.contract ? 1 : 0);
    }
    return hats;
  }

  // A job opens once the one before it has been topped out.
  function jobUnlocked(progress, index) {
    if (index === 0) return true;
    const before = progress.jobs[Rules.jobs[index - 1].id];
    return Boolean(before && before.hats > 0);
  }

  // Rush job opens after the first job; Open bid and the Daily job after the third.
  function modeUnlocked(progress, mode) {
    if (mode === 'job') return true;
    const needs = mode === 'rush' ? 0 : 2;
    const job = progress.jobs[Rules.jobs[needs].id];
    return Boolean(job && job.hats > 0);
  }

  function owned(progress, kind, id) {
    const item = COSMETICS[kind].find((one) => one.id === id);
    if (!item) return false;
    if (item.contract) return Boolean(progress.jobs[item.contract] && progress.jobs[item.contract].contract);
    return totalHats(progress) >= item.hats;
  }

  // Everything of one kind, each marked with whether it's owned and how to earn it.
  function cosmetics(progress, kind) {
    return COSMETICS[kind].map((item) => {
      const job = item.contract ? Rules.jobs.find((one) => one.id === item.contract) : null;
      return {
        ...item,
        owned: owned(progress, kind, item.id),
        chosen: progress.chosen[kind] === item.id,
        how: job ? `Finish the ${job.name} side contract` : `Earn ${item.hats} hard hats`,
      };
    });
  }

  function choose(progress, kind, id) {
    if (!owned(progress, kind, id)) return progress;
    return { ...progress, chosen: { ...progress.chosen, [kind]: id } };
  }

  function setLow(progress, low) {
    return { ...progress, settings: { ...progress.settings, low: Boolean(low) } };
  }

  // The chosen looks, as the colours and names drawing needs.
  function look(progress) {
    const pick = (kind) => COSMETICS[kind].find((item) => item.id === progress.chosen[kind]) || COSMETICS[kind][0];
    return { crane: pick('crane').colour, hat: pick('hat').colour, facade: pick('facade').id };
  }

  // Writes a finished run into the progress. Gives the new progress and what's new about it,
  // for the punch list: a new best, hard hats gained, and anything unlocked.
  // `date` is today as '2026-12-12', used by the Daily job.
  function record(progress, game, date) {
    const list = Rules.punchList(game);
    const news = { newBest: false, hatsGained: 0, contractGained: false, unlocked: [], counted: true };
    const before = snapshot(progress);
    let next = progress;

    if (game.mode === 'job') {
      const job = Rules.jobs[game.job];
      const old = progress.jobs[job.id] || { hats: 0, contract: false, bestScore: 0, bestFloors: 0, tower: null };
      const saved = { ...old };
      if (list.hardHats > old.hats) {
        news.hatsGained = list.hardHats - old.hats;
        saved.hats = list.hardHats;
      }
      if (list.contractMet && !old.contract) {
        news.contractGained = true;
        saved.contract = true;
      }
      if (list.score > old.bestScore) {
        news.newBest = old.bestScore > 0 || list.score > 0;
        saved.bestScore = list.score;
      }
      // The yard shows the tallest version of each building that topped out.
      if (game.atTarget && list.floors >= old.bestFloors) {
        saved.bestFloors = list.floors;
        saved.tower = towerOf(game);
      }
      next = { ...progress, jobs: { ...progress.jobs, [job.id]: saved } };
    } else {
      const old = progress.modes[game.mode] || { bestScore: 0, bestFloors: 0, tower: null };
      const saved = { ...old };
      if (game.mode === 'daily') {
        // Only the first run of the day counts.
        if (progress.daily && progress.daily.date === date) {
          news.counted = false;
        } else {
          next = { ...next, daily: { date, score: list.score, floors: list.floors, onSchedule: list.onSchedule } };
        }
      }
      if (news.counted) {
        if (list.score > old.bestScore) {
          news.newBest = list.score > 0;
          saved.bestScore = list.score;
        }
        if (list.floors >= old.bestFloors && list.floors > 0) {
          saved.bestFloors = list.floors;
          saved.tower = towerOf(game);
        }
        next = { ...next, modes: { ...progress.modes, [game.mode]: saved } };
      }
    }

    const after = snapshot(next);
    for (const name of after) {
      if (!before.includes(name)) news.unlocked.push(name);
    }
    return { progress: next, news };
  }

  // The names of everything open to the player, to spot what a run just unlocked.
  function snapshot(progress) {
    const names = [];
    Rules.jobs.forEach((job, index) => {
      if (jobUnlocked(progress, index)) names.push(job.name);
    });
    if (modeUnlocked(progress, 'rush')) names.push('Rush job');
    if (modeUnlocked(progress, 'open')) names.push('Open bid', 'Daily job');
    for (const item of COSMETICS.crane) if (owned(progress, 'crane', item.id)) names.push(`${item.name} crane paint`);
    for (const item of COSMETICS.hat) if (owned(progress, 'hat', item.id)) names.push(`${item.name} hard hat`);
    for (const item of COSMETICS.facade) if (owned(progress, 'facade', item.id)) names.push(`${item.name} facade`);
    return names;
  }

  // The buildings standing in the company yard, in the order they were first possible.
  function yard(progress) {
    const buildings = [];
    for (const job of Rules.jobs) {
      const saved = progress.jobs[job.id];
      if (saved && saved.tower) {
        buildings.push({ name: job.name, floors: saved.tower.length, tower: saved.tower, hats: saved.hats + (saved.contract ? 1 : 0) });
      }
    }
    for (const [mode, name] of [['open', 'Open bid'], ['daily', 'Daily job']]) {
      const saved = progress.modes[mode];
      if (saved && saved.tower && saved.tower.length >= Rules.storey) {
        buildings.push({ name: `${name} best`, floors: saved.tower.length, tower: saved.tower, hats: 0 });
      }
    }
    return buildings;
  }

  return {
    VERSION, empty, pack, unpack, record, totalHats, jobUnlocked, modeUnlocked,
    cosmetics, choose, setLow, look, yard,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = CriticalPathProgress;
}
