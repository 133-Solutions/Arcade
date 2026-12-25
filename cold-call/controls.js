// The words for the electrical side: the switches and controls that decide when the cooler runs, the
// lesson about them, five faults, and the safe way to switch off before a repair. It is laid out like
// calls.js, and written for the same beginner, so it uses no numbers. Sources are in README.md.
// No page here, so the tests can read it.

const ColdCallControls = (() => {
  // In the order power goes through them. `lamps` are the words beside the tester's two lamps:
  // what comes in, and what the part does with it.
  const IN_OUT = ['Power in', 'Power out'], TURNS = ['Power in', 'Turning'];
  const PARTS = {
    power: { name: 'Power switch', job: 'It turns the whole cooler on and off. It can be locked in the off position.', fine: 'It is on, and power flows to everything.', lamps: IN_OUT },
    clock: { name: 'Defrost clock', job: 'A few times a day it stops the cooling for a while, so frost on the coil can melt.', fine: 'Its little gear is turning, and it lets power through.', lamps: IN_OUT },
    stat: { name: 'Thermostat', job: 'It feels the air. If the box is too warm, it lets power through to ask for cold.', fine: 'Its lamp is lit. It is asking for cold.', lamps: IN_OUT },
    solenoid: { name: 'Solenoid valve', job: 'It\'s an electric tap on the pipe. Power makes a magnet, and the magnet lifts the valve open.', fine: 'It is open, and refrigerant flows through to the coil.', lamps: ['Power in', 'Valve open'] },
    pressure: { name: 'Pressure control', job: 'It turns the machine on when refrigerant arrives, and off when the coil is empty. If the pressure gets dangerous, it shuts everything down.', fine: 'It is switched on, and its red button is pushed in.', lamps: IN_OUT },
    contactor: { name: 'Contactor', job: 'It\'s a big switch worked by a small signal. It feeds the compressor and the condenser fan.', fine: 'It is pulled in tight, and power flows through.', lamps: ['Signal in', 'Power out'] },
    starter: { name: 'Start capacitor', job: 'It saves up a burst of power and gives the compressor a kick to get it turning.', fine: 'The can is clean and flat on top.', lamps: ['Power in', 'Gives a kick'] },
    motor: { name: 'Compressor', job: 'Its motor squeezes the gas and pushes it round the loop.', fine: 'It hums steadily.', lamps: TURNS },
    cooler: { name: 'Condenser fan', job: 'It pulls air through the condenser to carry the heat away.', fine: 'It is spinning fast and blowing warm air.', lamps: TURNS },
    blower: { name: 'Evaporator fans', job: 'They keep the air in the box moving, even while the machine rests.', fine: 'Both fans are spinning.', lamps: TURNS },
  };

  // The lesson: the cooler wakes up one part at a time, then rests. `waits` is the part that hasn't
  // had its turn yet, so power stops there; `calling: false` is the thermostat satisfied.
  const LESSON = [
    { part: null, waits: null, title: 'Who tells it when to run?', text: 'Switches do. Each one passes power to the next, like people passing a bucket down a line. If one stops, everything after it stops.' },
    { part: 'power', waits: 'clock', title: 'Power comes in', text: 'It all starts at the power switch. The fans inside the box get their power straight from here, so they keep running.' },
    { part: 'clock', waits: 'stat', title: 'Is it time to defrost?', text: 'A few times a day the defrost clock stops the cooling, so frost can melt off the coil. The rest of the time it lets power through.' },
    { part: 'stat', waits: 'solenoid', title: 'Is it too warm?', text: 'The thermostat feels the air. Too warm? It passes the power on.' },
    { part: 'solenoid', waits: 'pressure', title: 'Open the tap', text: 'Power turns the solenoid into a magnet. It lifts the valve, and refrigerant flows to the coil.' },
    { part: 'pressure', waits: 'contactor', title: 'Refrigerant is here', text: 'The pressure control feels it arrive and sends a signal. It is a guard too: if the pressure gets dangerous, it stops the machine and its red button pops out.' },
    { part: 'contactor', waits: 'starter', title: 'The big switch', text: 'The compressor needs a lot of power, so a small signal works a big switch. The contactor pulls in, and the condenser fan starts.' },
    { part: 'starter', waits: null, title: 'A kick to get going', text: 'A compressor is hard to start. The start capacitor saves up power and gives it a kick. It can hold that power after the switch is off, so never touch one.' },
    { part: null, waits: null, calling: false, title: 'Cold enough', text: 'The thermostat stops the power, and the valve shuts. The compressor empties the coil, the pressure drops, and the machine switches itself off.' },
    { part: 'power', waits: null, title: 'Electricity can kill', text: 'So before a repair, you switch off, lock the switch, and test that the wires are dead. In real life, only trained people open an electrical box.' },
  ];
  const QUIZ = [
    { ask: 'Tap the part that decides the box is too warm.', part: 'stat', right: 'Yes. The thermostat asks for cold.' },
    { ask: 'Now tap the electric tap that lets refrigerant through.', part: 'solenoid', right: 'Right. Power opens the solenoid valve.' },
    { ask: 'You\'re about to fix a wire. Tap what you turn off and lock first.', part: 'power', right: 'Always. Off, locked and tested, every time.' },
  ];

  // The safe way to switch off, in order. `early` is what you hear if you try to do it too soon.
  const SAFE = [
    { text: 'Switch the power off', early: '' },
    { text: 'Lock the switch and hang your tag on it', early: 'Switch it off first. Then the lock can hold it there.' },
    { text: 'Check the tester on something you know is live', early: 'Make sure nobody can turn the power back on before you start testing.' },
    { text: 'Test that the wires are dead', early: 'Not yet. A broken tester shows nothing, even on a live wire. Prove yours works first.' },
    { text: 'Check the tester again', early: 'That comes last. It proves the tester didn\'t break while you were using it.' },
  ];

  // The five faults, laid out as in calls.js. `part` is also the part that is broken in circuit.js.
  // `see` is only what the eye, ear and nose tell you: finding out where the power gets to is what the tester is for.
  const FAULTS = {
    clock: {
      name: 'A stuck defrost clock',
      part: 'clock',
      see: {
        clock: 'Its little gear isn\'t turning, and the dial has stopped at a blue defrost mark.',
        stat: 'Its lamp is dark, even though the box is warm.',
        solenoid: 'The valve is shut, but its coil looks clean.',
        pressure: 'It is switched off, with its red button still in. The needle on the blue side is low.',
        contactor: 'It hasn\'t pulled in, but its coil looks clean.',
        starter: 'It isn\'t doing anything, but the can is clean and flat on top.',
        motor: 'Silent and cool.',
        cooler: 'Standing still. The blade turns freely.',
      },
      not: {
        stat: 'It can\'t ask for cold with no power. What feeds it?',
        solenoid: 'It can\'t open without power, and none reaches it. Follow the wires back.',
        pressure: 'It is right to be off. No refrigerant is coming, because the valve is shut. Find out why the valve has no power.',
        contactor: 'It is waiting for a signal that never comes. Look earlier in the line.',
        starter: 'It can\'t give a kick with no power. Look earlier in the line.',
        motor: 'Nothing is telling it to run. Look earlier in the line.',
        cooler: 'It starts with the compressor, and nothing is telling either of them to run.',
      },
      hints: ['Follow the power with the tester. Start at the power switch and go along the line.', 'Power goes into one part and doesn\'t come out. Everything after it is dark.'],
      fixes: [
        { text: 'Fit a new defrost clock and set the time', then: 'The gear turns, power flows down the line, and the whole cooler wakes up.' },
        { text: 'Fit a new thermostat', then: 'The new one is just as dark. No power was getting to the old one either.' },
        { text: 'Run a wire past the clock', then: 'It cools for a few days. Then, with no defrost, the coil turns into a block of ice and no air gets through.' },
      ],
      learned: 'Test along the line. Where power goes in and doesn\'t come out, you have found the gap.',
      trade: 'On the job: a clock turns too slowly to see. Mark the dial, wait a few minutes, and look again.',
    },
    contactor: {
      name: 'A burned-out contactor',
      part: 'contactor',
      see: {
        contactor: 'It hasn\'t pulled in, and its wire coil is burned black.',
        starter: 'It isn\'t doing anything, but the can is clean and flat on top.',
        motor: 'Silent and cool.',
        cooler: 'Standing still. The blade turns freely.',
      },
      not: {
        starter: 'No power reaches it, so it has nothing to give. What should be feeding it?',
        motor: 'No power reaches it. Something before it isn\'t passing power on.',
        cooler: 'It is stopped as well, and so is the compressor. What feeds them both?',
      },
      hints: ['The thermostat is asking, and the valve is open. The gap is further along.', 'The compressor and the condenser fan stopped together. One switch feeds them both.'],
      fixes: [
        { text: 'Fit a new contactor that matches', then: 'Clunk. It pulls in, and the compressor and its fan start together.' },
        { text: 'Wedge the old one in so it stays on', then: 'Now nothing can turn the compressor off, not even the safety control. That is how machines burn out and people get hurt. Never do it.' },
        { text: 'Fit a new compressor', then: 'That was expensive, and the new one is silent too. No power is getting past the contactor.' },
      ],
      learned: 'When two things stop together, look for the part that feeds them both.',
      trade: 'On the job: never file burned contacts. It takes off the silver. Fit a new contactor, and find out why the old one failed.',
    },
    starter: {
      name: 'A failed start capacitor',
      part: 'starter',
      see: {
        starter: 'The top of the can has bulged, and oily goo is leaking out.',
        motor: 'It hums for a moment, clicks off, and rests. Then it tries again. Its overload switch is saving it from burning out.',
      },
      not: {
        motor: 'It has power, and it is trying. It hums because it can\'t get turning. What gives it a kick?',
      },
      hints: ['The condenser fan is running, so the contactor works. Power is reaching the compressor.', 'A hum means the compressor is trying. Look at the part that helps it start.'],
      fixes: [
        { text: 'Drain the old capacitor safely, then fit a matching one and a new relay', then: 'One kick, and the compressor is away. The hum turns smooth.' },
        { text: 'Fit a new compressor', then: 'That was expensive, and it only hums as well. Many good compressors get thrown out because of a cheap capacitor.' },
        { text: 'Fit the biggest capacitor in the van', then: 'It starts, but the kick is far too strong for this motor. It will burn out early. A capacitor has to match.' },
      ],
      learned: 'A compressor that hums but won\'t turn has power. Check the small parts that start it before you blame the big one.',
      trade: 'On the job: a capacitor can hold a shock after the power is off. Drain it with a proper discharge tool, and test it before you touch it. The relay switches it out once the motor is turning, so change them as a pair.',
    },
    solenoid: {
      name: 'A burned-out solenoid coil',
      part: 'solenoid',
      see: {
        solenoid: 'The valve is shut. The wire coil on top is scorched, and it smells burned.',
        pressure: 'It is switched off, with its red button still in. The needle on the blue side is low.',
        contactor: 'It hasn\'t pulled in, but its coil looks clean.',
        starter: 'It isn\'t doing anything, but the can is clean and flat on top.',
        motor: 'Silent and cool.',
        cooler: 'Standing still. The blade turns freely.',
      },
      not: {
        pressure: 'It looks guilty, but it is doing its job. It switches on when refrigerant arrives, and none is arriving. What lets refrigerant through?',
        contactor: 'It is waiting for a signal that never comes. Look earlier in the line.',
        starter: 'It can\'t give a kick with no power. Look earlier in the line.',
        motor: 'Nothing is telling it to run. Look earlier in the line.',
        cooler: 'It starts with the compressor, and nothing is telling either of them to run.',
      },
      hints: ['The pressure control is only off because no refrigerant is reaching it. Who should be letting it in?', 'Look for the electric tap. It has power, but is it open?'],
      fixes: [
        { text: 'Fit a new solenoid coil that matches', then: 'Click. The valve lifts, refrigerant flows, the pressure rises, and the compressor starts by itself.' },
        { text: 'Fit a new pressure control', then: 'The new one stays off as well. It is still waiting for refrigerant, and the valve is still shut.' },
        { text: 'Add more refrigerant', then: 'There was plenty. It is all waiting behind the shut valve, and now there is too much.' },
      ],
      learned: 'A switch that is off isn\'t always broken. It may be waiting for something, so find out what.',
      trade: 'On the job: hold a small steel screwdriver near the top of the coil. If the coil is working, you feel the magnet pull.',
    },
    trip: {
      name: 'A seized condenser fan',
      part: 'cooler',
      see: {
        cooler: 'With the power off, you try the blade. It won\'t move at all. The motor has seized, and it smells burned.',
        pressure: 'The red button has popped out. The pressure got dangerously high, so it shut the machine down.',
        contactor: 'It hasn\'t pulled in, but its coil looks clean.',
        starter: 'It isn\'t doing anything, but the can is clean and flat on top.',
        motor: 'Silent, but still very hot.',
      },
      not: {
        pressure: 'It did its job. It stopped the machine before something burst. What made the pressure climb?',
        contactor: 'The guard has cut its signal on purpose. Find out why.',
        starter: 'No power reaches it, because the guard has stopped everything.',
        motor: 'It is hot because the heat couldn\'t get away. What should be carrying it off?',
      },
      hints: ['The red button only pops out when the pressure gets dangerous. Don\'t ask how to push it in. Ask why it came out.', 'Pressure climbs when heat can\'t get away. What moves air through the condenser?'],
      fixes: [
        { text: 'Fit a new fan motor, then press the red button', then: 'The fan spins, the heat blows away, and the pressure stays safe.' },
        { text: 'Press the red button and go', then: 'It runs for a few minutes. Then the pressure climbs, and the button pops out again.' },
        { text: 'Wire past the safety so it can\'t trip', then: 'Now nothing stops the pressure climbing, and a pipe can burst. People get badly hurt this way. Never bypass a safety.' },
      ],
      learned: 'A safety that trips is a clue, not a fault. Fix what set it off, and never bypass it.',
      trade: 'On the job: after a reset, stay and watch the pressure until you\'re sure it holds.',
    },
  };

  const CALLS = [
    { id: 'bakery', fault: 'clock', who: 'Omar', place: 'Omar\'s Bakery', says: 'The fans are blowing, but it isn\'t cold air. The machine on top hasn\'t made a sound all day.' },
    { id: 'burger', fault: 'contactor', who: 'Jess', place: 'Burger Barn', says: 'There was a funny burning smell this morning. Now it\'s gone quiet up there.' },
    { id: 'butcher', fault: 'starter', who: 'Frank', place: 'Frank\'s Butchers', says: 'It goes hum, click. Then nothing. Then hum, click again!' },
    { id: 'juice', fault: 'solenoid', who: 'Nina', place: 'Juice Bar', says: 'My cousin says the pressure thing is broken. Can you just swap it?' },
    { id: 'pizza', fault: 'trip', who: 'Tony', place: 'Tony\'s Pizza', says: 'I pushed a red button and it ran for a bit. Then it quit again.' },
  ];

  return { PARTS, LESSON, QUIZ, SAFE, FAULTS, CALLS };
})();

if (typeof module !== 'undefined') module.exports = ColdCallControls;
