// The rules of a service call: look at the parts, name the one that caused the trouble, then choose
// the repair. Every function takes a job and gives back a new one, and nothing here draws or waits.

const ColdCallRules = (() => {
  const Calls = typeof module !== 'undefined' ? require('./calls.js') : ColdCallCalls;
  const MOST_STARS = 3;

  function shuffled(list, random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // A job for one call. `random` can be replaced so a test knows what it will get.
  function start(call, random = Math.random) {
    const fault = Calls.FAULTS[call.fault];
    if (!fault) throw new Error(`no fault called ${call.fault}`);
    return {
      call,
      stage: 'look', // look: find the cause. fix: choose the repair. done: the cooler is cold.
      side: random() < 0.5 ? 0 : 1, // which fan has stopped, when one has
      looked: [],
      blamed: [], // parts wrongly blamed
      callbacks: [], // repairs that didn't work
      hints: 0,
      fixes: shuffled(fault.fixes.map((fix, i) => i), random),
    };
  }

  const faultOf = (job) => Calls.FAULTS[job.call.fault];

  // A mystery call: any fault but the last one, brought by any customer.
  function mystery(last = null, random = Math.random) {
    const names = Object.keys(Calls.FAULTS).filter((name) => name !== last);
    const who = Calls.MYSTERY[Math.floor(random() * Calls.MYSTERY.length)];
    return { ...who, id: 'mystery', fault: names[Math.floor(random() * names.length)] };
  }

  // What you see at a part on this job, and whether it differs from a healthy cooler.
  function see(job, part) {
    const odd = job.stage !== 'done' && faultOf(job).see[part];
    return { text: odd || Calls.PARTS[part].fine, odd: Boolean(odd) };
  }

  function look(job, part) {
    if (!Calls.PARTS[part]) throw new Error(`no part called ${part}`);
    return job.looked.includes(part) ? job : { ...job, looked: [...job.looked, part] };
  }

  // Say that a part is the cause. Gives { job, right, why }.
  function blame(job, part) {
    if (job.stage !== 'look') return { job, right: false, why: '' };
    const fault = faultOf(job);
    if (part === fault.part) return { job: { ...job, stage: 'fix' }, right: true, why: fault.see[part] };
    const why = fault.not[part] || 'This part looks just like it does on a healthy cooler. Keep looking.';
    // Blaming the same part twice costs nothing more.
    const blamed = job.blamed.includes(part) ? job.blamed : [...job.blamed, part];
    return { job: { ...job, blamed }, right: false, why };
  }

  // Try the repair in the given place on this job's list. Gives { job, right, then }.
  function repair(job, place) {
    const index = job.fixes[place];
    if (job.stage !== 'fix' || index === undefined) return { job, right: false, then: '' };
    const { then } = faultOf(job).fixes[index];
    if (index === 0) return { job: { ...job, stage: 'done' }, right: true, then };
    const callbacks = job.callbacks.includes(index) ? job.callbacks : [...job.callbacks, index];
    return { job: { ...job, callbacks }, right: false, then };
  }

  // The next hint: two in words, then the part itself is pointed out. Hints are free.
  function hint(job) {
    const fault = faultOf(job);
    const given = Math.min(job.hints, fault.hints.length);
    const next = { ...job, hints: Math.min(job.hints + 1, fault.hints.length + 1) };
    if (given < fault.hints.length) return { job: next, text: fault.hints[given], point: null };
    return { job: next, text: `Look at the ${Calls.PARTS[fault.part].name.toLowerCase()}. Tap there to get closer.`, point: fault.part };
  }

  // Three stars for right first time; each wrong turn costs one, and there is always one for the finish.
  function stars(job) {
    if (job.stage !== 'done') return 0;
    return Math.max(1, MOST_STARS - job.blamed.length - job.callbacks.length);
  }

  return { MOST_STARS, start, mystery, faultOf, see, look, blame, repair, hint, stars };
})();

if (typeof module !== 'undefined') module.exports = ColdCallRules;
