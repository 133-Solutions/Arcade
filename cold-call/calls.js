// Everything the game says about the cooler: its parts, the lesson, the five faults, what each fault
// makes you see at every part, and what each repair does. Written for someone who has never opened
// a refrigeration unit, so it uses no numbers. Sources are listed in README.md beside this file.
// No page here, so the tests can read it.

const ColdCallCalls = (() => {
  // In the order the refrigerant meets them, then the two that aren't on the loop.
  // `job` is what the part does; `fine` is what you see there on a healthy cooler.
  const PARTS = {
    compressor: { name: 'Compressor', job: 'It squeezes the cold gas until it is hot, and pushes it round the loop.', fine: 'It hums steadily, and takes a rest when the cooler is cold enough.' },
    condenser: { name: 'Condenser', job: 'It lets the heat out into the kitchen. The hot gas cools down and turns to liquid.', fine: 'The fins are clean. Red goes in at the top, and cooler liquid comes out at the bottom.' },
    tank: { name: 'Receiver tank', job: 'It holds spare liquid until the cooler needs it.', fine: 'About half full, which is just right.' },
    drier: { name: 'Filter drier', job: 'It catches dirt and water before they reach the small parts.', fine: 'The liquid goes in and comes out the same warmth.' },
    glass: { name: 'Sight glass', job: 'It\'s a little window, so you can see the liquid going by.', fine: 'Clear liquid with no bubbles.' },
    joint: { name: 'Pipe joint', job: 'It joins two pipes with a brass nut.', fine: 'Clean, dry and tight.' },
    valve: { name: 'Expansion valve', job: 'It\'s a tiny gap. Liquid squeezes through, its pressure drops, and it turns very cold.', fine: 'Warm liquid goes in, and icy cold comes out.' },
    coil: { name: 'Evaporator coil', job: 'The cold liquid boils in here. Boiling soaks up heat from the air, and that is what cools the food.', fine: 'Blue almost to the end, with a light, even frost that melts away between runs.' },
    fans: { name: 'Evaporator fans', job: 'They blow the air in the box across the cold coil and round the food.', fine: 'Both fans are spinning, and cold air reaches every shelf.' },
    door: { name: 'Door', job: 'It keeps warm, damp kitchen air out. The rubber seal does the work.', fine: 'The seal sits flat all the way round.' },
  };

  // The lesson: once round the loop on a healthy cooler.
  const LESSON = [
    { part: null, title: 'A cooler doesn\'t make cold', text: 'It moves heat. It picks heat up from the food and drops it outside. Follow the refrigerant once round and watch it happen.' },
    { part: 'compressor', title: 'Squeeze', text: 'The compressor squeezes cold gas until it is hot. That push keeps everything moving.' },
    { part: 'condenser', title: 'Let the heat out', text: 'The fan blows kitchen air through the condenser. The heat leaves, and the hot gas turns into liquid.' },
    { part: 'drier', title: 'Store and clean', text: 'Spare liquid waits in the tank. Then the filter drier catches any dirt and water.' },
    { part: 'valve', title: 'Drop the pressure', text: 'The liquid squeezes through the expansion valve\'s tiny gap and turns icy cold.' },
    { part: 'coil', title: 'Soak up heat', text: 'In the coil the cold liquid boils into gas. Boiling takes in heat, so the air around the food gets cold.' },
    { part: 'compressor', title: 'And round again', text: 'The gas carries that heat back to the compressor, and the loop starts over.' },
  ];
  const QUIZ = [
    { ask: 'Tap the part where the food\'s heat goes in.', part: 'coil', right: 'Yes. Boiling refrigerant in the coil soaks it up.' },
    { ask: 'Now tap the part where that heat leaves.', part: 'condenser', right: 'Right. The condenser drops it into the kitchen.' },
    { ask: 'Tap the part that turns warm liquid icy cold.', part: 'valve', right: 'That\'s it. The expansion valve. You know the loop.' },
  ];

  // The five faults. `part` is the cause. `see` is what looks different from healthy; every other part
  // looks fine. `not` says why a part that looks odd isn't the cause.
  // The first fix in each list is the right one; the page shuffles them.
  const FAULTS = {
    fan: {
      name: 'A stopped evaporator fan',
      part: 'fans',
      see: {
        fans: 'One fan is standing still. No air is coming out on that side.',
        coil: 'Thick ice behind one fan, and only a light frost behind the other.',
        compressor: 'The pipe coming back to it is frosty, so it isn\'t picking up much heat.',
      },
      not: {
        coil: 'The ice is real, but something let it build up there. What should be moving air over that side?',
        compressor: 'Too little air crosses the coil to boil all the liquid, so what comes back is too cold. Liquid coming back can wreck a compressor. What moves that air?',
      },
      hints: ['The loop is running. Look at what moves the air inside the box.', 'The ice is only on one side. What is different about that side?'],
      fixes: [
        { text: 'Check the fan has power, fit a new motor and melt the ice', then: 'Air flows across the whole coil again, and the ice melts away.' },
        { text: 'Add more refrigerant', then: 'The fan still isn\'t turning, so the food\'s heat never reaches the coil. Now there is too much refrigerant as well, which can hurt the compressor.' },
        { text: 'Chip the ice off the coil', then: 'The ice grows straight back, because the fan is still stopped. A chisel can also poke a hole in the thin tubes.' },
      ],
      learned: 'A coil needs air moving over it. With no air, the food\'s heat can\'t reach the coil, and the damp in the air freezes onto the coil.',
      trade: 'On the job: turn the power off and lock it off before you reach near a fan.',
    },
    condenser: {
      name: 'A dirty condenser',
      part: 'condenser',
      see: {
        condenser: 'The fins are packed with dust and grease. Hardly any air gets through, and the pipes stay red all the way down.',
        compressor: 'Very hot and working hard. It never gets a rest.',
        drier: 'It is much warmer than it should be. The heat didn\'t get out earlier on.',
      },
      not: {
        compressor: 'It is hot because the heat can\'t get out. Which part is meant to let the heat out?',
        drier: 'It is only passing on hot liquid. That liquid should have cooled down before it got here.',
      },
      hints: ['There is too much red. Heat goes in fine, but it isn\'t getting out.', 'Find the part that lets the heat out into the kitchen, and look closely at its fins.'],
      fixes: [
        { text: 'Turn it off and clean the fins', then: 'Air rushes through the clean fins, and the heat pours out at last.' },
        { text: 'Fit a new compressor', then: 'That was expensive, and the new one gets just as hot. The heat is still trapped behind the dirt.' },
        { text: 'Add more refrigerant', then: 'The pressure was already too high, and this pushes it higher. The dirt is still there.' },
      ],
      learned: 'All the heat from the food has to leave through the condenser. A blanket of dust keeps it in, and everything runs hot.',
      trade: 'On the job: turn the power off and lock it off first, because that fan can start by itself. A regular clean stops this call from ever happening.',
    },
    door: {
      name: 'A worn door seal',
      part: 'door',
      see: {
        door: 'The rubber seal has come away at the top corner. Warm, damp air is rolling in, and water is dripping into a puddle.',
        coil: 'Heavy frost, but even all the way along. The whole coil is working.',
        compressor: 'It sounds healthy, but it never gets a rest.',
        fans: 'Both fans are spinning, and the air is misty.',
      },
      not: {
        coil: 'It is frosting evenly, so it has plenty of refrigerant and air. The extra frost is water. Where is damp air getting in?',
        compressor: 'It is doing its job. It can\'t rest because new heat keeps coming in from somewhere.',
        fans: 'They are both working. The mist is damp air from outside the box.',
      },
      hints: ['Compare the loop with a healthy one. It is nearly the same, so look beyond the pipes.', 'There is water on the floor. Follow it to where the warm air gets in.'],
      fixes: [
        { text: 'Fit a new door seal and check it shuts tight', then: 'The warm air stops coming in, and the cooler catches up.' },
        { text: 'Turn the thermostat colder', then: 'It was already running nonstop, so nothing changes, and more ice builds up. Warm air is still rolling in.' },
        { text: 'Add more refrigerant', then: 'It already had the right amount. Now it has too much, and the warm air is still rolling in.' },
      ],
      learned: 'Not every warm cooler has a refrigeration problem. If the loop looks healthy, look for heat getting in.',
      trade: 'On the job: check the door before you ever connect a gauge. Shut it on a strip of paper, and if the paper slides out easily, the seal is loose.',
    },
    leak: {
      name: 'A refrigerant leak',
      part: 'joint',
      see: {
        joint: 'There is an oily stain on the nut, and a faint hiss. Oil travels with the refrigerant, so where oil gets out, refrigerant does too.',
        glass: 'Full of bubbles. There isn\'t enough liquid to fill the pipe.',
        tank: 'Almost empty.',
        coil: 'Frost only where the refrigerant comes in. The rest is bare, because the liquid runs out early.',
        valve: 'It is spitting a mix of liquid and gas instead of a steady stream.',
        compressor: 'It is running nonstop with very little to pump.',
        condenser: 'Clean, and cooler than usual. There isn\'t much heat to get rid of.',
      },
      not: {
        glass: 'The bubbles tell you the pipe is short of liquid. The window itself is fine. Where did the liquid go?',
        tank: 'The tank is fine, it is just empty. Refrigerant doesn\'t get used up, so where did it go?',
        coil: 'The coil is starved. It isn\'t getting enough refrigerant, so follow the pipe back.',
        valve: 'It can only pass on what reaches it, and not much is. Look back along the pipe.',
        compressor: 'It has too little to pump. Look for where the refrigerant went.',
        condenser: 'It is clean, and its air is moving. It just has little to do.',
      },
      hints: ['The tank is nearly empty. Refrigerant doesn\'t wear out, so it must have gone somewhere.', 'Oil travels with refrigerant. Look for an oily stain on the way to the valve.'],
      fixes: [
        { text: 'Repair the leak, test it, then refill', then: 'The joint holds, the tank fills, and the coil turns blue from end to end.' },
        { text: 'Just top up the refrigerant', then: 'It cools well for a while. Then the phone rings again, because it all leaked out of the same place.' },
        { text: 'Fit a new expansion valve', then: 'The new valve is just as starved as the old one. The refrigerant is still leaking away.' },
      ],
      learned: 'Refrigerant goes round forever. It never gets used up, so if it is low, it leaked. Find the leak before you refill.',
      trade: 'On the job: letting refrigerant out on purpose is against the law in the United States. A certified technician collects what is left, repairs the leak, tests it with nitrogen and removes the air before refilling.',
    },
    drier: {
      name: 'A blocked filter drier',
      part: 'drier',
      see: {
        drier: 'Warm going in, but cold and frosty coming out. Something inside is holding the liquid back.',
        tank: 'Nearly full. Liquid is piling up here.',
        glass: 'Full of bubbles, even though the tank has plenty of liquid.',
        coil: 'Frost only where the refrigerant comes in. The rest is bare, because the liquid runs out early.',
        valve: 'It is spitting a mix of liquid and gas instead of a steady stream.',
        compressor: 'It is running nonstop with very little to pump.',
      },
      not: {
        tank: 'The tank is full because the liquid can\'t get past the next part.',
        glass: 'The window is only showing you the trouble. Plenty of liquid goes in before it, so what is in between?',
        coil: 'The coil is starved, but the tank is full. The liquid is stuck somewhere in between.',
        valve: 'The liquid was already bubbly before it got here, so the trouble is further back.',
        compressor: 'It has too little to pump, because the liquid is stuck somewhere.',
      },
      hints: ['The coil is starved, but the tank is nearly full. The liquid is stuck between them.', 'Feel along the pipe from the tank. One part is warm on one side and cold on the other.'],
      fixes: [
        { text: 'Collect the refrigerant and fit a new filter drier', then: 'The liquid flows freely, and the coil fills from end to end.' },
        { text: 'Add more refrigerant', then: 'There was already plenty. It just piles up behind the blockage, and the coil stays starved.' },
        { text: 'Fit a new expansion valve', then: 'The new valve is just as starved, because the blockage comes before it.' },
      ],
      learned: 'A leak and a blockage look alike at the coil. The tank tells them apart: empty means a leak, and full means the liquid is stuck.',
      trade: 'On the job: a sudden change from warm to cold across a drier means it is blocked. Techs fit a new one whenever they open the system.',
    },
  };

  // The customers, one for each fault, easiest first. What they say never names the fault.
  const CALLS = [
    { id: 'deli', fault: 'fan', who: 'Rosa', place: 'Rosa\'s Deli', says: 'My salads are warm on one side, and there\'s ice up by the ceiling!' },
    { id: 'bbq', fault: 'condenser', who: 'Al', place: 'Big Al\'s Barbecue', says: 'It runs all day and it\'s still warm in there. The machine on top feels like one of my smokers.' },
    { id: 'flowers', fault: 'door', who: 'Daisy', place: 'Daisy\'s Flowers', says: 'My roses are drooping, and I keep slipping on a wet floor.' },
    { id: 'dairy', fault: 'leak', who: 'Sam', place: 'Corner Dairy', says: 'Somebody topped it up last month. It was great for two weeks, and now it\'s warm again.' },
    { id: 'market', fault: 'drier', who: 'Mei', place: 'Night Market', says: 'We had a new compressor put in last week. It hasn\'t been right since.' },
  ];

  // What a customer might say on a mystery call, where it could be anything.
  const MYSTERY = [
    { who: 'Theo', place: 'Harbor Café', says: 'It was fine last night. This morning the milk was warm!' },
    { who: 'Priya', place: 'Spice Garden', says: 'The cooler\'s getting warmer every day. Can you come now?' },
    { who: 'Walt', place: 'Walt\'s Diner', says: 'I don\'t know what\'s wrong with it. It\'s just not cold.' },
    { who: 'Lucia', place: 'Fresh Pasta Co.', says: 'I\'ve a wedding on Saturday and a warm cooler. Help!' },
    { who: 'Ben', place: 'Eastside Grocery', says: 'It\'s making noise, but it isn\'t making cold.' },
  ];

  return { PARTS, LESSON, QUIZ, FAULTS, CALLS, MYSTERY };
})();

if (typeof module !== 'undefined') module.exports = ColdCallCalls;
