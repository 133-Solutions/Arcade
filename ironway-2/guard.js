// Keeps the game going when one part of a frame fails.
// Each frame runs in parts (move the game on, fill in the screen, paint the map). A part that
// throws is reported and skipped for that frame, and the next frame still comes, so a single
// fault can never freeze the clock, the buttons and the map together.
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.

const IronwayGuard = (() => {
  // `report(error, name)` hears about each failure, but only the first time a given part fails
  // with a given message, so a fault that repeats every frame isn't reported sixty times a second.
  function createGuard(report) {
    const reported = new Set();
    let failures = 0;

    // Runs `part`; if it throws, reports the error and returns `fallback` instead.
    function attempt(name, part, fallback) {
      try {
        return part();
      } catch (error) {
        failures += 1;
        const message = error && error.message ? error.message : String(error);
        const key = `${name}: ${message}`;
        if (!reported.has(key)) {
          reported.add(key);
          try {
            report(error, name);
          } catch (reportError) {
            // Reporting must never be what stops the game.
          }
        }
        return fallback;
      }
    }

    return { attempt, failures: () => failures };
  }

  return { createGuard };
})();

if (typeof module !== 'undefined') module.exports = IronwayGuard;
