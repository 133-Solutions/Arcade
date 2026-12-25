// The cooler's electrical side as a set of rules: which part passes power on to which, and so what
// is running. The glowing wires, the tester's lamps and the sounds all come from here, so they can't
// disagree. Like the real thing, it is two chains joined by the refrigerant: the clock, thermostat
// and solenoid valve let refrigerant into the coil, and the pressure that brings switches the machine on.
// No page and no drawing here, so the tests can run it.

const ColdCallCircuit = (() => {
  // Every wire, from the part that feeds it to the part it feeds.
  const WIRES = {
    main: ['power', 'contactor'], toClock: ['power', 'clock'], toPressure: ['power', 'pressure'], toBlower: ['power', 'blower'],
    toStat: ['clock', 'stat'], toSolenoid: ['stat', 'solenoid'], signal: ['pressure', 'contactor'],
    toCooler: ['contactor', 'cooler'], toMotor: ['contactor', 'motor'], toStarter: ['contactor', 'starter'], kick: ['starter', 'motor'],
  };

  // What the cooler settles into. `power` is the main switch, `calling` is whether the box is warm
  // enough for the thermostat to ask for cold, and `broken` is a part that does nothing with the power it gets.
  // Gives, for each part, whether power reaches it (`in`) and whether it does its job (`out`).
  // The contactor has two feeds: `in` is its signal, and `mains` its big wires, live whenever the switch is on.
  function run({ power = true, calling = true, broken = null } = {}) {
    const into = {}, out = {};
    const part = (name, fed, works = true) => { into[name] = fed; out[name] = fed && works && broken !== name; };
    into.power = true; out.power = power;
    part('blower', out.power);
    part('clock', out.power);
    part('stat', out.clock, calling);
    part('solenoid', out.stat);
    // With the condenser fan stopped the pressure climbs too high, and the safety side trips and stays off.
    const tripped = broken === 'cooler';
    // With the valve shut, the machine empties the coil until the pressure drops and the low side switches off.
    part('pressure', out.power, out.solenoid && !tripped);
    part('contactor', out.pressure);
    part('cooler', out.contactor);
    part('starter', out.contactor);
    part('motor', out.contactor, out.starter);
    const live = {};
    for (const [wire, [from]] of Object.entries(WIRES)) live[wire] = out[from];
    return { in: into, out, live, mains: { contactor: out.power }, tripped, humming: into.motor && !out.motor };
  }

  // The wires that testing these parts tells you about.
  const wiresAt = (parts) => Object.keys(WIRES).filter((wire) => WIRES[wire].some((end) => parts.includes(end)));

  return { WIRES, run, wiresAt };
})();

if (typeof module !== 'undefined') module.exports = ColdCallCircuit;
