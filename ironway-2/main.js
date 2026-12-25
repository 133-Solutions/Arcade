// Wires the rules, drawing, controls and sound together, runs the game loop,
// and fills in the top bar, the info panel and the start and end screens.

(() => {
  const Game = IronwayGame;
  const LONGEST_STEP = 0.1; // seconds; a slow frame never moves the game further than this
  const PANEL_REFRESH = 0.25; // seconds between refreshes of an open panel
  const SAY_SECONDS = 3.5; // how long the one line that answers the player stays up
  const MOST_ALERTS = 30; // the alerts list keeps this many, newest first
  const SHEET_TAP = { half: 'tall', tall: 'collapsed', collapsed: 'half' }; // what a tap on the handle does
  const SHEET_DRAG_SLOP = 6; // pixels the handle moves before it counts as a drag
  const LONGEST_PLAN = 150; // tiles in one planned line of track
  const TRAIN_REACH = 0.9; // a tap this close to a train (in tiles) picks the train
  const CARGO_NAMES = { passengers: 'Passengers', grain: 'Grain', ore: 'Ore', food: 'Food', goods: 'Goods', coal: 'Coal', timber: 'Timber', stone: 'Stone', steel: 'Steel' };
  const KIND_NAMES = { town: 'Town', farm: 'Farm', mine: 'Mine', mill: 'Mill', steelworks: 'Steelworks', forest: 'Lumber camp', coalfield: 'Coalfield', quarry: 'Quarry' };
  const LEVEL_NAMES = ['Not opened yet', 'Small', 'Bigger', 'As big as it gets'];
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const TOOL_HINTS = {
    station: 'Tap empty land or your own track to place a station.',
    train: 'Tap your stations in the order the train should call at them.',
  };
  // The Track tool's four ways of working, and what each one's empty panel says.
  const TRACK_MODES = [
    { id: 'route', name: 'Route', hint: 'Drag from where the line starts to where it goes. It runs in straight lines with right-angle turns, or diagonals too (the switch at the top of the map picks which), finds its way round towns, and follows your finger until you let go. Drag again from its end to carry it on. Track leaves a station straight.' },
    { id: 'freehand', name: 'Freehand', hint: 'Drag across the map to plan a line that follows your finger.' },
    { id: 'connect', name: 'Connect', hint: 'Tap two of your stations to plan the cheapest line between them.' },
    { id: 'second', name: 'Second track', hint: 'Drag along your own track to lay a second one beside it, so trains can pass each other. On new land it lays both at once.' },
    { id: 'signals', name: 'Signals', hint: 'Tap your own track or a station to place a signal, or tap a signal to take it away. A train stops there while another is coming the other way, as far as the next signal.' },
    { id: 'remove', name: 'Remove', hint: 'Drag over your own track to take it up. You get back half of what it would cost to lay now.' },
  ];
  const CONDITION_NAMES = {
    running: 'Running', broken: 'Broken down', works: 'In the works', wreck: 'Crashed', stuck: 'Backing up',
    held: 'At a signal', platform: 'Waiting for a platform', filling: 'Filling up',
  };
  const TROUBLE = ['broken', 'wreck', 'stuck']; // conditions that need a look
  const LOADING_CHOICES = [
    { id: 'leave', name: 'Leave on time', says: 'It takes what is there and goes. Best for passengers.' },
    { id: 'full', name: 'Wait until full', says: 'It waits where there is more to load, for up to 60 days. Good for freight. Passengers left waiting over 2 days get off, and the rest pay less.' },
  ];
  const FLEET_FILTERS = [{ id: 'all', name: 'All' }, { id: 'attention', name: 'Needs a look' }, { id: 'upgrade', name: 'To upgrade' }];
  const FLEET_SORTS = [{ id: 'name', name: 'Number' }, { id: 'earned', name: 'Earnings' }, { id: 'condition', name: 'Condition' }];
  const PATTERN_CHOICES = [
    { id: 'loop', name: 'Loop', says: 'After the last stop it goes on to the first: 1, 2, 3, 1, 2, 3.' },
    { id: 'back', name: 'Back and forth', says: 'After the last stop it comes back the same way: 1, 2, 3, 2, 1.' },
  ];
  const CALLS_CHOICES = [
    { id: 'listed', name: 'Its stops only', says: 'It passes through your other stations without stopping.' },
    { id: 'every', name: 'Every station', says: 'It also stops at each of your stations it passes, to load and unload.' },
  ];

  const byId = (id) => document.getElementById(id);
  const canvas = byId('map');
  const panel = byId('panel');
  const sheet = byId('sheet');
  const view = IronwayDraw.createView(canvas);
  const sound = IronwaySound.create();

  let game = null;
  let tool = 'look';
  let chosen = null; // what Look mode is showing: { kind: 'station' | 'train' | 'place', id } or { kind: 'land', x, y }
  let trackMode = 'route'; // Track mode: 'route', 'freehand', 'connect' or 'remove'
  let plan = []; // Track mode: the tiles of the line being planned, in order
  let planBeforeStroke = []; // the plan as it was when the current drag began
  let strokeBase = []; // Route: the plan the current drag's route is added to
  let strokeHeading = null; // Route: the way the finger first went from the start, as a step such as { x: 1, y: -1 }
  // Route: whether lines may run diagonally, or only in right angles. Remembered for next time.
  const ANGLES_KEY = 'ironway-2-angles';
  let diagonals = false;
  try { diagonals = window.localStorage.getItem(ANGLES_KEY) === 'diagonals'; } catch (error) { /* no storage: right angles */ }
  let routedTo = null; // Route: the tile the current route was worked out for, so it isn't redone
  let joining = null; // Connect: the first station tapped, until the second is
  let removal = []; // Remove: the tiles of track chosen to take up
  let removalBeforeStroke = [];
  let lastChosen = null; // Remove: the last tile the current drag passed over
  let spot = null; // Station mode: the tile tapped for a new station
  let stationSize = 'station'; // Station mode: the size picked for the next station
  let fleetOpen = false; // the sheet is showing the whole fleet
  let knowOpen = false; // the sheet is showing what the railroad can learn
  let areasShown = false; // the map is marking its areas
  let fleetFilter = 'all';
  let fleetSort = 'name';
  let following = false; // the map keeps the chosen train in the middle
  let hardOpen = false; // the start screen is showing the parts of Hard
  let route = []; // Train mode: the station ids tapped so far
  let modelId = null; // Train mode: the model picked, or null for the newest
  let routeSettings = { pattern: 'loop', calls: 'listed', loading: 'leave', express: false }; // Train mode: how the new train runs its stops
  let planCars = null; // Train mode: the new train's cars, or null for a full set of Mixed
  let sellAsked = null; // the train whose Sell button has been pressed once
  let newGameAsked = false; // Money's New game has been pressed once; the second press ends this game
  let editing = null; // Edit stops: { train, stops, pattern, calls } while a train's stops are being changed
  let alerts = []; // what has happened, newest first: { text, kind, train, date }
  let unread = 0; // alerts that arrived since the list was last open
  let alertsOpen = false; // the sheet is showing the alerts list
  let said = null; // the one line answering the player: { age }
  let sheetSize = 'half'; // 'collapsed', 'half' or 'tall'
  let loupe = null; // the magnifier under a held finger: { at, tile, pixelX, pixelY }
  let flashes = []; // payments rising off the map
  let clock = 0; // seconds since the page opened, for blinking
  let landChanged = false;

  // Settings: how the player's railroad looks. Remembered on this device for every game.
  const LOOK_KEY = 'ironway-2-look';
  const STATION_STYLE_NAMES = { A: 'Platform', B: 'Sign', C: 'Building' };
  const look = { stationStyle: 'A', playerColour: IronwayDraw.PLAYER_COLOURS[0].colour };
  try {
    const stored = JSON.parse(window.localStorage.getItem(LOOK_KEY) || '{}');
    if (IronwayDraw.STATION_STYLES.includes(stored.stationStyle)) look.stationStyle = stored.stationStyle;
    if (IronwayDraw.PLAYER_COLOURS.some((each) => each.colour === stored.playerColour)) look.playerColour = stored.playerColour;
  } catch (error) { /* no storage: the usual look */ }
  function applyLook() {
    view.setLook(look);
    document.documentElement.style.setProperty('--player', look.playerColour);
    landChanged = true;
  }
  function keepLook() {
    try { window.localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch (error) { /* plays on */ }
  }
  applyLook();
  let panelAge = 0;
  let panelHeld = false; // a finger is down on the panel, so it isn't redrawn under it

  // ---- Small helpers ----

  const money = (amount) => `${amount < 0 ? '-' : ''}$${Math.abs(Math.round(amount)).toLocaleString('en-US')}`;
  const price = (amount) => `$${amount.toFixed(2)}`;
  const safe = (text) => String(text).replace(/[&<>"]/g, (letter) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[letter]));
  const sentence = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const arrow = (trend) => (
    trend > 0 ? '<span class="up">&#9650;</span>' : trend < 0 ? '<span class="down">&#9660;</span>' : '&ndash;');
  const percent = (share) => `${Math.round(share * 100)}%`;
  const stationAt = (x, y) => game.stations.find((station) => station.x === x && station.y === y) || null;
  const dateText = (date) => `${MONTH_NAMES[date.month - 1]} ${date.day}, Year ${date.year}`;
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

  // Answers something the player just did, in one line over the map for a few seconds.
  // A new line takes the place of the last, so they never stack.
  function say(text, kind = '') {
    const line = byId('says');
    line.textContent = text;
    line.className = `says ${kind}`;
    line.hidden = false;
    said = { age: 0 };
  }

  // Something went wrong in the page itself. It says so in the one line over the map (and in the
  // browser's console), so the player can tell us what it said, and the game carries on.
  function reportFault(error, where) {
    const message = error && error.message ? error.message : String(error);
    if (typeof console !== 'undefined' && console.error) console.error(`Ironway: ${where} failed`, error);
    say(`Something went wrong with ${where}: ${message}`, 'warning');
  }
  const guard = IronwayGuard.createGuard(reportFault);
  // Faults outside the frame too, such as in a tap, are reported the same way.
  window.addEventListener('error', (event) => reportFault(event.error || event.message, 'the page'));
  window.addEventListener('unhandledrejection', (event) => reportFault(event.reason, 'the page'));

  // Files news the player didn't ask for (a breakdown, the rival, something new) under the
  // alerts badge. With a train, tapping the alert in the list opens that train.
  function alert(text, kind = '', train = null) {
    alerts.unshift({ text, kind, train, date: Game.date(game) });
    alerts.length = Math.min(alerts.length, MOST_ALERTS);
    if (!alertsOpen) unread += 1;
    refreshBadge();
  }

  function refreshBadge() {
    const badge = byId('alerts');
    const count = byId('alert-count');
    badge.hidden = alerts.length === 0 || !game || game.phase !== 'playing';
    badge.classList.toggle('unread', unread > 0);
    badge.setAttribute('aria-label', unread > 0 ? `Alerts: ${unread} new` : 'Alerts');
    count.hidden = unread === 0;
    count.textContent = String(unread);
  }

  function openAlerts() {
    if (!game || game.phase !== 'playing') return;
    fleetOpen = false;
    knowOpen = false;
    alertsOpen = true;
    unread = 0;
    editing = null;
    refreshBadge();
    setSheet('half');
    refreshPanel();
  }

  function openFleet() {
    if (!game || game.phase !== 'playing') return;
    if (tool !== 'look') setTool('look');
    alertsOpen = false;
    knowOpen = false;
    editing = null;
    fleetOpen = true;
    setSheet('tall');
    refreshPanel();
  }

  function openKnow() {
    if (!game || game.phase !== 'playing') return;
    if (tool !== 'look') setTool('look');
    alertsOpen = false;
    fleetOpen = false;
    editing = null;
    knowOpen = true;
    setSheet('tall');
    refreshPanel();
  }

  // The know-how button, with how many things can be learned right now, and the one that marks areas.
  let readyKnown = 0;
  function refreshLandButtons() {
    const playing = Boolean(game && game.phase === 'playing');
    byId('know').hidden = !playing || !game.know;
    byId('areas').hidden = !playing || !game.land;
    byId('areas').setAttribute('aria-pressed', String(areasShown));
    const ready = playing && game.know ? Game.knowTree(game).filter((node) => node.ready).length : 0;
    if (ready > readyKnown) say('There is something new to learn.', 'good');
    readyKnown = ready;
    show('know-count', String(ready));
    byId('know-count').hidden = ready === 0;
  }

  // The train button over the map, with how many trains need a look.
  function refreshFleetBadge() {
    const button = byId('fleet');
    const mine = game ? game.trains.filter((train) => train.owner === 'player') : [];
    button.hidden = mine.length === 0 || game.phase !== 'playing';
    const trouble = mine.filter((train) => train.broken > 0 || train.stuck > 0).length;
    show('fleet-count', String(trouble));
    byId('fleet-count').hidden = trouble === 0;
  }

  // The player's train before or after one, round and round.
  function neighbourTrain(id, way) {
    const ids = game.trains.filter((train) => train.owner === 'player').map((train) => train.id);
    const at = ids.indexOf(id);
    if (ids.length === 0) return null;
    return ids[at === -1 ? 0 : (at + way + ids.length) % ids.length];
  }

  // Which trains could meet head-on, worked out again only when a line, a signal or a route changes.
  const risksKnown = new Map();
  function risksIn(state) {
    const mine = (list) => list.filter((each) => each.owner === 'player');
    const about = [state.companies.player.trackTiles, Object.keys(state.second || {}).length, Object.keys(state.signals || {}).join(),
      mine(state.stations).map((each) => `${each.id}${each.size}`).join(),
      mine(state.trains).map((each) => `${each.id}:${each.route.join('.')}${each.pattern}${each.calls}`).join()].join('|');
    if (!risksKnown.has(about)) {
      if (risksKnown.size > 6) risksKnown.clear();
      risksKnown.set(about, Game.crashRisk(state));
    }
    return risksKnown.get(about);
  }

  // ---- The bottom sheet's size ----

  function setSheet(size) {
    sheetSize = size;
    sheet.dataset.size = size;
    sheet.style.height = '';
    sheet.classList.remove('dragging');
  }

  // Opens a collapsed sheet again when something new needs showing.
  function needSheet() {
    if (sheetSize === 'collapsed') setSheet('half');
  }

  // Switches to Look, opens a train's info and puts the train in the middle of the map.
  function jumpToTrain(id) {
    if (!game || game.phase !== 'playing') return;
    const train = Game.describeTrain(game, id);
    if (!train) {
      say('That train is gone.');
      return;
    }
    setTool('look');
    chosen = { kind: 'train', id };
    refreshPanel();
    view.fit(); // the panel has just opened, so the map's space has changed
    view.centreOn(train.x + 0.5, train.y + 0.5);
  }
  // Moving the map by hand lets go of the train it was following.
  for (const move of ['panBy']) {
    const plain = view[move];
    view[move] = (...how) => {
      following = false;
      return plain(...how);
    };
  }

  // ---- Doing things: every change to the game goes through here ----

  // Takes an action's answer: keeps the new state and reacts to what happened,
  // or says why it was refused. Returns whether it worked.
  function take(result) {
    if (!result.ok) {
      say(`${sentence(result.reason)}.`, 'warning');
      sound.play('refused');
      return false;
    }
    game = result.state;
    react(result.events);
    saveGame();
    return true;
  }

  // ---- Keeping the game between visits ----

  // The game is kept in the browser's own storage, so a reload, a turn of the phone or a trip to
  // another app picks up where it was. A finished game isn't kept: the next visit starts afresh.
  const SAVE_KEY = 'ironway-2-save';
  function saveGame() {
    try {
      if (game && game.phase === 'playing') window.localStorage.setItem(SAVE_KEY, IronwaySave.pack(game));
      else window.localStorage.removeItem(SAVE_KEY);
    } catch (error) {
      // Storage can be full or switched off (a private window); the game plays on unsaved.
    }
  }
  function loadGame() {
    try {
      const text = window.localStorage.getItem(SAVE_KEY);
      const saved = text ? IronwaySave.unpack(text) : null;
      return saved && saved.phase === 'playing' ? saved : null;
    } catch (error) {
      return null;
    }
  }

  // Sound, flashes and announcements for what the rules say just happened.
  function react(events) {
    const rival = game.companies.rival.name;
    let flashesHere = 0;
    for (const event of events) {
      const mine = event.company === 'player';
      if (['trackBuilt', 'stationBuilt', 'trackRemoved', 'stationUpgraded', 'stationEnlarged', 'signalsPlaced', 'signalRemoved', 'developed', 'businessStarted', 'townSpread', 'townWoke'].includes(event.type)) landChanged = true;
      if (event.type === 'trackBuilt' && mine) sound.play('trackBuilt');
      if (event.type === 'trackRemoved' && mine) sound.play('money', event.refund);
      if (event.type === 'stationBuilt' && mine) sound.play('stationBuilt');
      if (event.type === 'stationUpgraded' && mine) sound.play('stationBuilt');
      if ((event.type === 'stationEnlarged' || event.type === 'signalsPlaced') && mine) sound.play('stationBuilt');
      if (event.type === 'signalRemoved' && mine) sound.play('money', event.refund);
      if (event.type === 'helperAdded' && mine) sound.play('trainBought');
      if (event.type === 'trainUpgraded' && mine) {
        sound.play('trainBought');
        alert(`${event.was} is now a ${Game.MODELS.find((model) => model.id === event.model).name}, for ${money(event.cost)}. It leaves the works in ${Game.SERVICE.days} days.`, 'good', event.train);
        say(`${event.name} is upgraded.`, 'good');
      }
      if (event.type === 'upgradeShort' && mine) alert(`${trainName(event.train)} is at a Service depot, but its upgrade costs ${money(event.cost)}. It will try again next time.`, 'warning', event.train);
      if (event.type === 'materialsStored' && mine) {
        flashes.push({ x: event.x, y: event.y - flashesHere * 0.5, text: `+${Math.round(event.units)} ${CARGO_NAMES[event.cargo].toLowerCase()}`, age: 0 });
        flashesHere += 1;
      }
      if (event.type === 'developed') {
        sound.play('stationBuilt');
        say(`${event.name} ${{ open: 'is open', repair: 'is mended and working again', expand: 'is bigger', dig: 'has been dug deeper' }[event.does]}.`, 'good');
      }
      if (event.type === 'businessStarted') {
        sound.play('stationBuilt');
        say(`${event.name} is open.`, 'good');
      }
      if (event.type === 'patchLow') alert(`${event.name} is running low: about ${plural(event.months, 'month')} left at this rate. Dig deeper, or open another one.`, 'warning');
      if (event.type === 'patchEmpty') alert(`${event.name} is worked out and gives only a trickle now. Dig deeper, or open another one.`, 'warning');
      if (event.type === 'townSpread' && event.first) alert(`${event.name} is growing onto new land.`, 'good');
      if (event.type === 'townWoke') {
        sound.play('newModel');
        flashes.push({ x: event.x, y: event.y, text: `+${money(event.amount)}`, age: 0 });
        const words = game.story === 'frontier' ? `${event.name} has taken root as a town` : `${event.name} is awake again`;
        alert(`${words}, and gives you ${money(event.amount)} in thanks.`, 'good');
        say(`${words}!`, 'good');
      }
      if (event.type === 'learned') {
        sound.play('newModel');
        say(`Learned: ${event.name}.`, 'good');
      }
      if (event.type === 'spurPaid' && mine) {
        sound.play('money', event.amount);
        flashes.push({ x: event.x, y: event.y, text: `+${money(event.amount)}`, age: 0 });
        alert(`${event.name} has paid ${money(event.amount)} for its rail spur.`, 'good');
        say(`${event.name} paid ${money(event.amount)} for its spur.`, 'good');
      }
      if (['crash', 'nearMiss', 'trainsMet'].includes(event.type) && mine) {
        sound.play('breakdown');
        const [one, two] = event.trains.map(trainName);
        const how = Game.rules(game).handSignals ? 'Signals or a second track keep them apart.' : 'A signal station or a second track keeps them apart.';
        const words = {
          crash: `${one} and ${two} crashed. Both lost their loads, and clearing up cost ${money(event.cost)} and takes ${event.days} days. ${how}`,
          nearMiss: `${one} and ${two} nearly crashed on a single track. The next time they will. ${how}`,
          trainsMet: `${one} and ${two} met on a single track and lose ${event.days} days backing up. ${how}`,
        }[event.type];
        alert(words, 'warning', event.trains[0]);
        if (event.type === 'nearMiss') {
          // The one warning is worth stopping for: it opens the train, whose panel offers the fix.
          setPaused(true);
          jumpToTrain(event.trains[0]);
        }
        say(event.type === 'crash' ? `Crash! ${one} and ${two}` : `${one} and ${two} met head-on.`, 'warning');
      }
      if (event.type === 'standoff' && mine) alert(`${trainName(event.train)} waited ${event.days} days at a signal, facing another train, and was waved past. A signal station nearby looks further ahead.`, 'warning', event.train);
      if (event.type === 'trainServiced' && mine) sound.play('trackBuilt'); // hammers in the works
      if (event.type === 'stationBuilt' && !mine) alert(`${rival} built a station at ${event.name}.`, 'rival');
      if ((event.type === 'trainBought' || event.type === 'trainReplaced') && mine) sound.play('trainBought');
      if (event.type === 'trainArrived' && mine) sound.play('trainArrived');
      if (event.type === 'cargoDelivered' && mine) {
        flashes.push({ x: event.x, y: event.y - flashesHere * 0.5, text: `+${money(event.amount)}`, age: 0 });
        flashesHere += 1;
        sound.play('money', event.amount);
      }
      if ((event.type === 'trainSold' || event.type === 'borrowed') && mine) sound.play('money', event.amount);
      if (event.type === 'breakdown' && mine) {
        sound.play('breakdown');
        const train = game.trains.find((each) => each.id === event.train);
        alert(`${train ? train.name : 'A train'} has broken down for ${event.days} days.`, 'warning', event.train);
      }
      if (event.type === 'cashWarning' && mine) {
        sound.play('cashWarning');
        alert('Cash is below zero. Borrow or sell before the month ends, or the company goes bankrupt.', 'warning');
        setTool('money');
        say('Cash is below zero. Borrow or sell something.', 'warning');
      }
      if (event.type === 'bankrupt' && !mine) alert(`${rival} has gone bankrupt.`, 'rival');
      if (event.type === 'unlocked' && mine) {
        sound.play('newModel');
        alert(`New: ${event.name}. ${event.says}`, 'good');
        say(`New: ${event.name}.`, 'good');
      }
      if (event.type === 'newModel') {
        sound.play('newModel');
        const model = Game.MODELS.find((each) => each.id === event.model);
        alert(`New train on sale: the ${model.name}. Faster, carries ${model.capacity}, costs ${money(model.price)}.`, 'good');
      }
      if (event.type === 'happening') {
        const caught = event.kind === 'storm' && event.stopped.player > 0;
        const kind = { boom: 'good', bumper: 'good', storm: caught ? 'warning' : '' }[event.kind] ?? 'warning';
        if (caught) sound.play('breakdown');
        alert(event.says, kind);
        say(event.says, kind);
      }
      if (event.type === 'yearEnded') {
        sound.play('newModel');
        showReview(event.year, event.review);
      }
      if (event.type === 'gameWon') {
        sound.play('win');
        showEnd();
      }
      if (event.type === 'gameLost') {
        sound.play('gameOver');
        showEnd();
      }
      if (event.type === 'gameFinished') {
        sound.play('win');
        showEnd();
      }
    }
    // Each month end is kept too, so a closed tab loses a month at most.
    if (events.some((event) => ['monthEnded', 'gameWon', 'gameLost', 'gameFinished'].includes(event.type))) saveGame();
  }

  const trainName = (id) => (game.trains.find((train) => train.id === id) || { name: 'A train' }).name;

  function setPaused(paused) {
    game = (paused ? Game.pause(game) : Game.resume(game)).state;
  }

  // Forgets whatever is half chosen: a planned line, track to remove, a station spot, a route.
  function clearChoices() {
    plan = [];
    joining = null;
    removal = [];
    spot = null;
    route = [];
  }

  // Whether anything is half chosen, so the folded strip names the tool rather than its hint.
  function chosenSomething() {
    return plan.length > 0 || joining !== null || removal.length > 0 || spot !== null || route.length > 0;
  }

  function setTool(next) {
    tool = next;
    chosen = null;
    clearChoices();
    sellAsked = null;
    newGameAsked = false;
    editing = null;
    alertsOpen = false;
    fleetOpen = false;
    knowOpen = false;
    following = false;
    if (trackMode === 'connect' && game && !Game.isUnlocked(game, 'connect')) trackMode = 'route';
    // A building tool starts folded down to a slim strip, so the map keeps the screen;
    // the panel opens by itself once there is something to show, or with a tap on the strip.
    setSheet(['track', 'station', 'train'].includes(next) ? 'collapsed' : 'half');
    for (const button of document.querySelectorAll('.tools button')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    }
    refreshPanel();
  }

  // ---- Planning track by dragging ----

  // Carries the plan on from its end to `tile`, one neighbour at a time.
  // Dragging back over the last tile takes it off again.
  function extendPlan(tile) {
    const inside = (at) => at.x >= 0 && at.y >= 0 && at.x < game.map.width && at.y < game.map.height;
    if (!inside(tile)) return;
    for (let guard = 0; guard < 200; guard += 1) {
      const last = plan[plan.length - 1];
      const across = tile.x - last.x;
      const down = tile.y - last.y;
      if (across === 0 && down === 0) return;
      const next = Math.abs(across) >= Math.abs(down)
        ? { x: last.x + Math.sign(across), y: last.y }
        : { x: last.x, y: last.y + Math.sign(down) };
      const previous = plan[plan.length - 2];
      if (previous && previous.x === next.x && previous.y === next.y) plan.pop();
      else if (plan.length < LONGEST_PLAN) plan.push(next);
      else return;
    }
  }

  // Route mode: the plan is what it was when the drag began, plus a route from its end to the
  // finger, in straight runs and right-angle turns, worked out again whenever the finger moves to
  // another tile. It leaves the start the way the finger first went, so up and over goes up first.
  // Over a town or the rival's track there is no route, and the last one stays.
  function routePlan(at) {
    const anchor = strokeBase[strokeBase.length - 1];
    const within = (value, most) => Math.max(0, Math.min(most, value));
    const to = { x: within(at.x, game.map.width - 1), y: within(at.y, game.map.height - 1) };
    if (strokeHeading === null && (to.x !== anchor.x || to.y !== anchor.y)) {
      const across = to.x - anchor.x;
      const down = to.y - anchor.y;
      if (diagonals) {
        // The nearest of the eight ways: a part well under half the other counts as straight.
        const most = Math.max(Math.abs(across), Math.abs(down));
        const part = (value) => (Math.abs(value) >= most * 0.41 ? Math.sign(value) : 0);
        strokeHeading = { x: part(across), y: part(down) };
      } else {
        strokeHeading = Math.abs(across) >= Math.abs(down) ? { x: Math.sign(across), y: 0 } : { x: 0, y: Math.sign(down) };
      }
    }
    if (routedTo && routedTo.x === to.x && routedTo.y === to.y) return;
    routedTo = to;
    const found = Game.routeTrack(game, anchor, to, 'player', strokeHeading, diagonals);
    if (!found.ok) return;
    const routed = strokeBase.concat(found.tiles.slice(1));
    if (routed.length <= LONGEST_PLAN) plan = routed;
  }

  // Remove mode: adds the player's track between the last tile the drag passed and `at`.
  function chooseForRemoval(at) {
    const from = lastChosen || at;
    const steps = Math.max(Math.abs(at.x - from.x), Math.abs(at.y - from.y));
    for (let step = 0; step <= steps; step += 1) {
      const x = Math.round(from.x + ((at.x - from.x) * step) / Math.max(1, steps));
      const y = Math.round(from.y + ((at.y - from.y) * step) / Math.max(1, steps));
      const inside = x >= 0 && y >= 0 && x < game.map.width && y < game.map.height;
      if (!inside || game.track[y * game.map.width + x] !== 'player') continue;
      if (removal.some((tile) => tile.x === x && tile.y === y) || removal.length >= LONGEST_PLAN) continue;
      removal.push({ x, y });
    }
    lastChosen = { x: at.x, y: at.y };
  }

  function moveLine(at, byFinger) {
    if (trackMode === 'remove') chooseForRemoval(at);
    else if (trackMode === 'route' || trackMode === 'second') routePlan(at);
    else extendPlan(at);
    // Under a finger the magnifier follows the end of the line (or, taking track up, the finger).
    const end = trackMode === 'remove' ? at : plan[plan.length - 1] || at;
    loupe = byFinger
      ? { at: { x: end.x + 0.5, y: end.y + 0.5 }, tile: { x: end.x, y: end.y }, pixelX: at.pixelX, pixelY: at.pixelY }
      : null;
    refreshPanel();
  }

  function startLine(at, byFinger) {
    if (trackMode === 'remove') {
      removalBeforeStroke = removal.slice();
      lastChosen = null;
      moveLine(at, byFinger);
      return;
    }
    planBeforeStroke = plan.slice();
    const last = plan[plan.length - 1];
    const joinsOn = last && Math.abs(last.x - at.x) + Math.abs(last.y - at.y) <= 1;
    if (!joinsOn) plan = [{ x: at.x, y: at.y }]; // a drag from somewhere new starts a new line
    strokeBase = plan.slice();
    strokeHeading = null;
    routedTo = null;
    moveLine(at, byFinger);
  }

  // Connect mode: the first tap picks a station, the second plans the cheapest line to it.
  function tappedToConnect(at) {
    const station = stationAt(at.x, at.y);
    if (!station || station.owner !== 'player') {
      say('Tap one of your own stations.');
    } else if (joining === null) {
      joining = station.id;
      plan = [];
    } else if (joining === station.id) {
      say('Tap a different station.');
    } else {
      const found = Game.connectStations(game, joining, station.id);
      joining = null;
      if (found.ok) {
        plan = found.tiles;
      } else {
        say(`${sentence(found.reason)}.`, 'warning');
        sound.play('refused');
      }
    }
  }

  // Remove mode: a tap adds one tile of your track to the choice, or takes it out again.
  function tappedToRemove(at) {
    const already = removal.findIndex((tile) => tile.x === at.x && tile.y === at.y);
    if (already !== -1) removal.splice(already, 1);
    else if (game.track[at.y * game.map.width + at.x] === 'player') removal.push({ x: at.x, y: at.y });
    else say('Tap or drag over your own track.');
  }

  // Signals: a tap places one on your track, or takes away one that is there.
  function tappedForSignal(at) {
    const tile = at.y * game.map.width + at.x;
    if ((game.signals || {})[tile]) take(Game.removeSignal(game, at.x, at.y));
    else take(Game.placeSignals(game, [{ x: at.x, y: at.y }]));
  }

  // ---- Taps on the map ----

  // Edit stops: a tap on one of the player's stations adds it to the end of the list.
  function tappedToAddStop(at) {
    const station = stationAt(at.x, at.y);
    if (!station || station.owner !== 'player') say('Tap one of your own stations.');
    else if (editing.stops[editing.stops.length - 1] === station.id) say('That is already the last stop.');
    else editing.stops.push(station.id);
  }

  function tapped(at) {
    if (game.phase !== 'playing') return;
    alertsOpen = false;
    fleetOpen = false;
    knowOpen = false;
    if (tool === 'track' && trackMode === 'signals') {
      tappedForSignal(at);
      refreshPanel();
      return;
    }
    needSheet();
    if (tool === 'look' && editing) {
      tappedToAddStop(at);
    } else if (tool === 'track' && trackMode === 'connect') {
      tappedToConnect(at);
    } else if (tool === 'track' && trackMode === 'remove') {
      tappedToRemove(at);
    } else if (tool === 'station') {
      spot = { x: at.x, y: at.y };
    } else if (tool === 'train') {
      const station = stationAt(at.x, at.y);
      if (!station || station.owner !== 'player') {
        say('Tap one of your own stations.');
      } else if (route[route.length - 1] !== station.id) {
        route.push(station.id);
      }
    } else if (tool === 'look' || tool === 'money') {
      if (tool === 'money') setTool('look');
      const near = (train) => {
        const where = Game.trainPosition(game, train);
        return Math.hypot(where.x + 0.5 - at.exactX, where.y + 0.5 - at.exactY);
      };
      const train = game.trains.filter((each) => near(each) <= TRAIN_REACH).sort((a, b) => near(a) - near(b))[0];
      const station = stationAt(at.x, at.y);
      const placeId = game.map.placeOn[at.y * game.map.width + at.x];
      sellAsked = null;
      following = false;
      if (train) chosen = { kind: 'train', id: train.id };
      else if (station) chosen = { kind: 'station', id: station.id };
      else if (placeId !== -1 && placeId !== undefined) chosen = { kind: 'place', id: placeId };
      else if (game.land && Game.describeLand(game, at.x, at.y) && !game.track[at.y * game.map.width + at.x]) chosen = { kind: 'land', x: at.x, y: at.y };
      else chosen = null;
    }
    // In Straight and Freehand a tap on its own does nothing: only a drag plans track.
    refreshPanel();
  }

  // ---- The info panel ----

  function cargoRows(lines) {
    return lines.map((line) => (
      `<tr><td>${CARGO_NAMES[line.cargo]}</td><td>${price(line.price)} ${arrow(line.trend)}</td></tr>`)).join('');
  }

  function placeLine(place) {
    const what = place.kind === 'town'
      ? `town of ${Math.round(place.size * 1000).toLocaleString('en-US')}`
      : place.kind;
    const split = place.shared
      ? ` &middot; shared: you ${percent(place.shares.player)}, rival ${percent(place.shares.rival)}`
      : '';
    return `<p>${safe(place.name)} <span class="quiet">(${what})${split}</span></p>`;
  }

  function removePanel() {
    if (removal.length === 0) return '';
    const taking = Game.planRemoval(game, removal);
    let html = '<h2>Remove track</h2>';
    if (taking.ok) {
      html += `<table class="rows"><tr><td>Track to take up</td><td>${plural(taking.tiles.length, 'tile')}</td></tr>
        <tr class="total"><td>Refund</td><td>${money(taking.refund)}</td></tr></table>`;
    } else {
      html += `<p class="warn">${safe(sentence(taking.reason))}.</p>
        <p class="quiet">Tap the tile marked in red to leave it out.</p>`;
    }
    return `${html}<div class="actions">
      <button type="button" class="danger" data-do="remove-track" ${taking.ok ? '' : 'disabled'}>Remove ${taking.ok ? `+${money(taking.refund)}` : ''}</button>
      <button type="button" data-do="cancel">Cancel</button></div>`;
  }

  const trackOptions = () => ({ second: trackMode === 'second' });

  // What a build takes out of the store, and what has to be bought because it isn't there.
  function materialRows(bill) {
    return bill.lines.map((line) => `<tr><td>${CARGO_NAMES[line.kind]} &times; ${line.units}<br><span class="quiet">${line.have} from your store${line.buy > 0 ? `, ${line.buy} to buy` : ''}</span></td><td>${line.buy > 0 ? money(line.cost) : 'Yours'}</td></tr>`).join('');
  }

  function plannedTrack() {
    if (plan.length === 0) return '';
    const cost = Game.planTrack(game, plan, 'player', trackOptions());
    const row = (name, part) => (part.tiles > 0
      ? `<tr><td>${name} &times; ${part.tiles}</td><td>${money(part.cost)}</td></tr>` : '');
    let html = '<h2>Planned track</h2>';
    if (cost.ok) {
      html += `<table class="rows">${row('Flat', cost.parts.flat)}${row('Hill', cost.parts.hill)}${row('Bridge', cost.parts.bridge)}${row('Second track', cost.parts.second)}${row('Diagonal extra', cost.parts.diagonal)}${row('Through a town', cost.parts.through)}${materialRows(cost.materials)}
        <tr class="total"><td>Total</td><td>${money(cost.total)}</td></tr></table>`;
      const mended = game.ruins ? plan.filter((tile) => game.ruins[tile.y * game.map.width + tile.x] && !game.track[tile.y * game.map.width + tile.x]).length : 0;
      if (mended > 0) html += `<p class="good">${plural(mended, 'tile')} of it mends old track, for half the price.</p>`;
      if (cost.parts.spur.tiles > 0) html += `<p class="good">${plural(cost.parts.spur.tiles, 'business').replace('businesss', 'businesses')} will pay ${money(cost.parts.spur.pays)} for a rail spur, once this line joins one of your stations.</p>`;
      if (!cost.affordable) html += '<p class="warn">Not enough cash for this line.</p>';
    } else {
      html += `<p class="warn">${safe(sentence(cost.reason))}.</p>`;
    }
    const canBuild = cost.ok && cost.affordable;
    return `${html}<div class="actions">
      <button type="button" class="main" data-do="build-track" ${canBuild ? '' : 'disabled'}>Build ${cost.ok ? money(cost.total) : ''}</button>
      <button type="button" data-do="cancel">Cancel</button></div>`;
  }

  function trackPanel() {
    const mode = TRACK_MODES.find((each) => each.id === trackMode);
    // Connect only shows once it is unlocked.
    const offered = TRACK_MODES.filter((each) => (each.id !== 'connect' || Game.isUnlocked(game, 'connect'))
      && (each.id !== 'signals' || Game.rules(game).handSignals)); // by hand only on Hard
    const modes = `<div class="modes" role="group" aria-label="Track tools">${offered.map((each) => (
      `<button type="button" data-do="track-mode" data-mode="${each.id}" aria-pressed="${each === mode}">${each.name}</button>`)).join('')}</div>`;
    const chosenHere = trackMode === 'remove' ? removePanel() : plannedTrack();
    if (chosenHere) return modes + chosenHere;
    if (trackMode === 'connect' && joining !== null) {
      const first = game.stations.find((station) => station.id === joining);
      return `${modes}<p>From ${safe(first.name)}. Now tap the station to join it to.</p>
        <div class="actions"><button type="button" data-do="cancel">Cancel</button></div>`;
    }
    const prices = trackMode === 'remove'
      ? 'Track under a station, or track a train needs for its route, has to stay.'
      : trackMode === 'signals'
        ? `A signal costs ${money(Game.SIGNAL_PRICE)}. Within ${Game.signalRange(game)} tiles of a signal station, signals look all the way to the next passing place, and any that are missing are added.`
      : `Flat land ${money(Game.TRACK_COST.flat)} a tile, hills ${money(Game.TRACK_COST.hill)}, bridges over rivers ${money(Game.TRACK_COST.bridge)}. A tile through a town costs ${money(Game.THROUGH_COST.town)} more. A farm, mine or factory pays you ${money(Game.SPUR_PAYS)} for its first spur.${game.materials ? ' Each tile also takes steel and timber from your store, and whatever is missing is bought for you.' : ''}`;
    return `${modes}<p>${mode.hint}</p><p class="quiet">${prices} Two fingers move the map.</p>`;
  }

  // The sizes to pick from, each with its price.
  function sizeChoices() {
    const picked = Game.STATION_SIZES.find((size) => size.id === stationSize);
    return `<div class="modes sizes" role="group" aria-label="Station size">${Game.STATION_SIZES.map((size) => (
      `<button type="button" data-do="station-size" data-value="${size.id}" aria-pressed="${size === picked}">${size.name}<span class="quiet">${money(size.price)}</span></button>`)).join('')}</div>
      <p class="quiet">${picked.does}${picked.platforms > 0 ? ` ${plural(picked.platforms, 'train')} can load at once.` : ''}</p>`;
  }

  function stationPanel() {
    const size = Game.STATION_SIZES.find((each) => each.id === stationSize);
    if (!spot) return `${sizeChoices()}<p>${TOOL_HINTS.station}</p>`;
    const preview = Game.stationPreview(game, spot.x, spot.y, 'player', stationSize);
    let html = `<h2>New ${size.name.toLowerCase()}</h2>${sizeChoices()}`;
    if (!preview.ok) html += `<p class="warn">${safe(sentence(preview.reason))}.</p>`;
    if (preview.old) html += '<p class="good">An old station stands here. Mending it costs half.</p>';
    if (preview.trackCost > 0) {
      html += `<table class="rows"><tr><td>${size.name}</td><td>${money(preview.stationCost)}</td></tr>
        <tr><td>One tile of track under it</td><td>${money(preview.trackCost)}</td></tr>
        <tr class="total"><td>Total</td><td>${money(preview.price)}</td></tr></table>`;
    }
    const buttons = `<div class="actions">
      <button type="button" class="main" data-do="build-station" ${preview.ok ? '' : 'disabled'}>Build ${money(preview.price)}</button>
      <button type="button" data-do="cancel">Cancel</button></div>`;
    if (size.noCargo) return `${html}${buttons}`;
    html += '<h3>Would serve</h3>';
    html += preview.serves.length > 0
      ? preview.serves.map((place) => placeLine(Game.describePlace(game, place.id))).join('')
      : `<p class="quiet">Nothing within ${plural(size.reach, 'tile')}. It would have no cargo.</p>`;
    return html + buttons;
  }

  // A route's stops in order, with how it carries on after the last: round again, or back.
  function routeText(names, pattern) {
    const safeNames = names.map(safe);
    return pattern === 'loop' && names.length > 2
      ? `${safeNames.join(' &rarr; ')} &rarr; ${safeNames[0]}`
      : safeNames.join(' &harr; ');
  }

  // The condition bar: how much of the time between services a train has left. Full is just
  // serviced (or new); empty is due a service, when it breaks down more often.
  function conditionBar(share) {
    const percent = Math.round(share * 100);
    const level = share > 0.5 ? 'good' : share > 0.2 ? 'soon' : 'due';
    return `<span class="meter" role="img" aria-label="Condition ${percent}%">
      <span class="meter-label">Condition</span>
      <span class="meter-track"><span class="meter-fill ${level}" style="width: ${percent}%"></span></span>
    </span>`;
  }

  // The two route settings, as two rows of choices, with a line on what the chosen ones do.
  function settingsChoices(settings) {
    const row = (choices, action, picked) => `<div class="modes">${choices.map((each) => (
      `<button type="button" data-do="${action}" data-value="${each.id}" aria-pressed="${each.id === picked}">${each.name}</button>`)).join('')}</div>`;
    const says = (choices, picked) => choices.find((each) => each.id === picked).says;
    return `<h3>At each stop</h3>${row(LOADING_CHOICES, 'loading', settings.loading || 'leave')}
      <p class="quiet">${says(LOADING_CHOICES, settings.loading || 'leave')}</p>
      <h3>After the last stop</h3>${row(PATTERN_CHOICES, 'pattern', settings.pattern)}
      <h3>Stops at</h3>${row(CALLS_CHOICES, 'calls', settings.calls)}
      <p class="quiet">${says(PATTERN_CHOICES, settings.pattern)} ${says(CALLS_CHOICES, settings.calls)}</p>`;
  }

  // What a train is up to, in the colour that says whether it needs a look.
  const conditionText = (train) => `<span class="${TROUBLE.includes(train.condition) ? 'warn' : 'quiet'}">${CONDITION_NAMES[train.condition]}</span>`;

  function trainRow(train) {
    const marks = [train.express ? 'Express' : '', train.upgradeOrdered ? 'Upgrade ordered' : ''].filter(Boolean).join(' &middot; ');
    return `<button type="button" class="train-row" data-do="open-train" data-train="${train.id}">
        <span class="row-main"><b>${safe(train.name)}</b><span class="quiet">${routeText(train.route, train.pattern)}</span>${marks ? `<span class="mark">${marks}</span>` : ''}</span>
        <span class="row-side">${conditionText(train)}<span>${money(train.earnedThisYear)}</span><span class="quiet">${train.carried} of ${train.capacity}</span></span>
        ${conditionBar(train.serviceShare)}
      </button>`;
  }

  // Every one of the player's trains, each a row to tap.
  function trainList() {
    const list = Game.describeTrains(game);
    let html = '<h2>Your trains</h2>';
    if (list.count === 0) return `${html}<p class="quiet">No trains yet.</p>`;
    html += `<p>${plural(list.count, 'train')} &middot; ${money(list.earnedThisYear)} earned this year</p>`;
    return `${html}<div class="list">${list.trains.map(trainRow).join('')}</div>`;
  }

  // The whole fleet: what it earns, one button for every train that needs an upgrade or a service,
  // and the trains themselves, to narrow down, sort and tap.
  function fleetPanel() {
    const list = Game.describeTrains(game);
    const canService = Game.isUnlocked(game, 'service');
    const needsLook = (train) => TROUBLE.includes(train.condition) || train.serviceShare <= 0.2;
    const keep = {
      all: () => true, attention: needsLook, upgrade: (train) => !train.newest || train.upgradeOrdered,
    }[fleetFilter];
    const order = {
      name: (a, b) => a.id - b.id, earned: (a, b) => b.earnedThisYear - a.earnedThisYear, condition: (a, b) => a.serviceShare - b.serviceShare,
    }[fleetSort];
    const shownTrains = list.trains.filter(keep).sort(order);
    const row = (choices, action, picked) => `<div class="modes">${choices.map((each) => (
      `<button type="button" data-do="${action}" data-value="${each.id}" aria-pressed="${each.id === picked}">${each.name}</button>`)).join('')}</div>`;
    const buttons = [];
    if (list.outdated.count > 0) buttons.push(`<button type="button" class="main" data-do="upgrade-all">Upgrade ${list.outdated.count === 1 ? 'the older one' : `all ${list.outdated.count}`} to ${list.newestModel}</button>`);
    if (canService && list.needService.count > 0) buttons.push(`<button type="button" data-do="service-all">Service ${list.needService.count} for ${money(list.needService.cost)}</button>`);
    let upgrades = '';
    if (list.outdated.count > 0) upgrades += `<p class="quiet">About ${money(list.outdated.cost)} in all, each paid when its train is done. A train is upgraded when it next calls at a station with a Service depot.</p>`;
    if (list.ordered.count > 0) upgrades += `<p>${plural(list.ordered.count, 'upgrade')} on order, about ${money(list.ordered.cost)}.</p>`;
    if ((list.outdated.count > 0 || list.ordered.count > 0) && !list.hasDepot) upgrades += '<p class="warn">You have no Service depot yet. Add one to a station, or build a Terminal, which has one built in.</p>';
    const risk = risksIn(game);
    return `<h2>Your trains</h2>
      <p>${plural(list.count, 'train')} &middot; ${money(list.earnedThisYear)} earned this year</p>
      ${risk.pairs.length > 0 ? riskBox(risk) : ''}
      ${buttons.length > 0 ? `<div class="actions">${buttons.join('')}</div>` : ''}${upgrades}
      <div class="actions"><button type="button" data-do="auto-upgrade" aria-pressed="${list.autoUpgrade}">Order new engines by itself: ${list.autoUpgrade ? 'on' : 'off'}</button></div>
      <h3>Show</h3>${row(FLEET_FILTERS, 'fleet-filter', fleetFilter)}
      <h3>Sort by</h3>${row(FLEET_SORTS, 'fleet-sort', fleetSort)}
      ${shownTrains.length > 0 ? `<div class="list">${shownTrains.map(trainRow).join('')}</div>` : '<p class="quiet">None right now.</p>'}`;
  }

  // A warning that trains could meet head-on, with a button that puts it right.
  function riskBox(risk, train = null) {
    const crashes = Game.rules(game).crashes;
    const { pairs } = risk;
    const others = train === null ? [] : pairs.filter((pair) => pair.includes(train)).map((pair) => trainName(pair.find((id) => id !== train)));
    const who = train === null
      ? (pairs.length === 1 ? `${trainName(pairs[0][0])} and ${trainName(pairs[0][1])}` : `${plural(pairs.length, 'pair')} of trains`)
      : `This train and ${others.length === 1 ? others[0] : `${others.length} others`}`;
    const words = `${safe(who)} can meet on a single track${crashes ? ', and will crash if they do' : ', and lose days when they do'}.`;
    return `<div class="risk"><p>${words}</p>${fixButton(risk.fix)}</div>`;
  }
  function fixButton(fix) {
    if (!fix) return '<p class="quiet">Lay a second track along the line.</p>';
    const can = game.companies.player.cash >= fix.cost ? '' : 'disabled';
    return fix.kind === 'signals'
      ? `<div class="actions"><button type="button" class="main" data-do="fix-signals" ${can}>Add ${plural(fix.tiles.length, 'signal')} ${money(fix.cost)}</button></div>`
      : `<div class="actions"><button type="button" class="main" data-do="fix-station" ${can}>Build a signal station ${money(fix.cost)}</button></div>`;
  }

  // What each kind of car carries, in words.
  function carriesText(kind) {
    const car = Game.CAR_KINDS[kind];
    return kind === 'mixed' ? `${car.holds} of anything` : `${car.holds} ${car.carries.map((cargo) => CARGO_NAMES[cargo].toLowerCase()).join(' or ')}`;
  }

  // The train builder: a row for each kind of car, with buttons for one more and one fewer.
  // `train` is a running train's id, or empty for the new train being planned.
  function carRows(cars, slots, train = '') {
    const count = Game.carCount(cars);
    const rows = Game.CAR_KIND_IDS.map((kind) => `<div class="car-row">
        <span class="car-swatch car-${kind}" aria-hidden="true"></span>
        <span class="row-main"><b>${Game.CAR_KINDS[kind].name}</b><span class="quiet">${carriesText(kind)}</span></span>
        <button type="button" data-do="car-less" data-kind="${kind}" data-train="${train}" aria-label="One ${Game.CAR_KINDS[kind].name} car fewer" ${cars[kind] > 0 && count > 1 ? '' : 'disabled'}>&minus;</button>
        <span class="car-count">${cars[kind]}</span>
        <button type="button" data-do="car-more" data-kind="${kind}" data-train="${train}" aria-label="One ${Game.CAR_KINDS[kind].name} car more" ${count < slots ? '' : 'disabled'}>+</button>
      </div>`).join('');
    return `<div class="cars">${rows}</div>`;
  }

  // The new train's cars, kept to what the picked engine can pull.
  function plannedCars(model) {
    const slots = Game.carSlots(model);
    if (!planCars) return { mixed: slots, coach: 0, hopper: 0, boxcar: 0 };
    const cars = { ...planCars };
    for (const kind of Game.CAR_KIND_IDS.slice().reverse()) {
      while (Game.carCount(cars) > slots && cars[kind] > 0) cars[kind] -= 1;
    }
    return cars;
  }

  const expressChoice = (express, train = '') => `<div class="modes">${[[false, 'Ordinary'], [true, 'Express']].map(([value, name]) => (
    `<button type="button" data-do="express" data-train="${train}" data-value="${value}" aria-pressed="${value === Boolean(express)}">${name}</button>`)).join('')}</div>
    <p class="quiet">Other trains wait aside at signals to let an express by.</p>`;

  function trainPanel() {
    const models = Game.modelsForSale(game);
    const model = models.find((each) => each.id === modelId) || models[models.length - 1];
    let html = `${route.length === 0 ? trainList() : ''}<h2>New train</h2>`;
    if (route.length === 0) {
      html += `<p>${TOOL_HINTS.train}</p>`;
    } else {
      const names = route.map((id) => safe(game.stations.find((station) => station.id === id).name));
      html += `<p>Route: ${names.join(' &rarr; ')}${route.length < 2 ? ' &rarr; &hellip;' : ''}</p>`;
    }
    const problem = route.length >= 2 ? Game.routeProblem(game, route, 'player', routeSettings.pattern) : null;
    if (problem) html += `<p class="warn">${safe(sentence(problem))}.</p>`;
    if (models.length > 1) {
      html += `<div class="actions">${models.map((each) => (
        `<button type="button" data-do="model" data-model="${each.id}" aria-pressed="${each === model}">${each.name}</button>`)).join('')}</div>`;
    }
    const cars = plannedCars(model);
    const spare = Game.carSlots(model) - Game.carCount(cars);
    const speed = model.speed * (1 + Game.SPARE_CAR_SPEEDUP * spare);
    html += `<p class="quiet">${model.name}: pulls ${Game.carSlots(model)} cars, ${money(model.upkeep)} a month to keep.</p>`;
    if (route.length > 0) {
      html += `<h3>Cars <span class="quiet">&middot; ${Game.carCount(cars)} of ${Game.carSlots(model)}, carries ${Game.capacityOf(cars)}, ${speed.toFixed(1)} tiles a day</span></h3>`;
      html += carRows(cars, Game.carSlots(model));
      html += settingsChoices(routeSettings);
      html += `<h3>Priority</h3>${expressChoice(routeSettings.express)}`;
    }
    const bill = Game.engineBill(game, model.id);
    const total = model.price + bill.cost;
    if (bill.lines.length > 0) html += `<table class="rows"><tr><td>${model.name}</td><td>${money(model.price)}</td></tr>${materialRows(bill)}</table>`;
    if (route.length >= 2 && !problem && game.companies.player.cash >= total) {
      const after = Game.buyTrain(game, route, model.id, 'player', { ...routeSettings, cars });
      if (after.ok) {
        const newest = after.state.trains[after.state.trains.length - 1].id;
        if (risksIn(after.state).pairs.some((pair) => pair.includes(newest))) {
          html += `<div class="risk"><p>This train will share a single track with another going the other way${Game.rules(game).crashes ? ', so they could crash' : ''}. Its panel offers a fix once you buy it.</p></div>`;
        }
      }
    }
    const canBuy = route.length >= 2 && !problem && game.companies.player.cash >= total;
    if (route.length >= 2 && !problem && !canBuy) html += '<p class="warn">Not enough cash for this train.</p>';
    return `${html}<div class="actions">
      <button type="button" class="main" data-do="buy-train" data-model="${model.id}" ${canBuy ? '' : 'disabled'}>Buy ${money(total)}</button>
      <button type="button" data-do="cancel" ${route.length > 0 ? '' : 'disabled'}>Clear route</button></div>`;
  }

  // How far Ironway has got toward this game's goal, in the goal's own terms.
  function progressText(progress) {
    if (progress.unit === 'worth' || progress.unit === 'free') return `worth ${money(progress.now)}`;
    const unit = progress.unit === 'awake' ? 'towns awake' : progress.unit;
    return `${progress.now.toLocaleString('en-US')} of ${progress.of.toLocaleString('en-US')} ${unit}`;
  }
  // Whether another railroad is playing: not in a story played for its own goal.
  const hasRival = () => game.rivalActive !== false;
  const rivalRow = () => (hasRival() ? `<tr><td>${safe(game.companies.rival.name)}</td><td>${money(Game.netWorth(game, 'rival'))}</td></tr>` : '');

  // The materials in store, and what each costs to buy.
  function storeTable(stock) {
    if (!stock) return '';
    return `<h3>Building materials in store</h3>
      <table class="rows">${stock.map((line) => `<tr><td>${CARGO_NAMES[line.kind]}<br><span class="quiet">${money(line.price)} each to buy</span></td><td>${line.units.toLocaleString('en-US')}</td></tr>`).join('')}</table>
      <p class="quiet">Track and engines take these first, and buy only what is missing. To gather your own, add a Materials yard to a station and have trains bring steel and timber${game.chains === 'full' ? ' and stone' : ''} there.</p>`;
  }

  // A row for goals that aren't about worth: towns reached, or units delivered.
  function goalRow() {
    const progress = Game.goalProgress(game);
    if (progress.unit === 'worth' || progress.unit === 'free') return '';
    const label = { towns: 'Towns your trains call at', awake: 'Towns awake', people: 'People in all the towns' }[progress.unit] || 'Food and goods delivered';
    return `
        <tr><td>${label}</td><td>${progress.now.toLocaleString('en-US')} of ${progress.of.toLocaleString('en-US')}</td></tr>`;
  }

  // The time left in words, or why there is none: free play, or the goal already reached.
  function timeLeftText(date) {
    if (date.yearsLeft === null) return game.goalReached ? 'goal reached, playing on' : 'no time limit';
    return date.yearsLeft >= 1 ? `${date.yearsLeft.toFixed(1)} years left` : `${plural(Math.ceil(date.yearsLeft * 12), 'month')} left`;
  }

  function moneyPanel() {
    const facts = Game.describeMoney(game);
    const { lastMonth, credit } = facts;
    const prices = facts.prices.filter((each) => each.best).map((each) => (
      `<tr><td>${CARGO_NAMES[each.cargo]}</td>
        <td>${safe(each.best.name)} ${price(each.best.price)} ${arrow(each.best.trend)}<br>
        <span class="quiet">${safe(each.worst.name)} ${price(each.worst.price)} ${arrow(each.worst.trend)}</span></td></tr>`)).join('');
    const date = Game.date(game);
    const left = timeLeftText(date);
    const next = facts.nextUnlock;
    const names = next ? next.features.map((feature) => safe(feature.name)) : [];
    const unlock = next
      ? `<h3>Next to unlock</h3>
        <p><b>${names.join(' and ')}</b> <span class="quiet">at ${safe(next.needs)}.</span></p>`
      : '';
    return `<h2>Money</h2>
      <h3>${Game.goal(game).name} <span class="quiet">&middot; ${left}</span></h3>
      <p class="quiet">${Game.goal(game).says}</p>
      <table class="rows">${goalRow()}
        <tr><td>Ironway is worth</td><td>${money(facts.netWorth)}</td></tr>
        ${rivalRow()}
      </table>
      ${storeTable(facts.stock)}
      ${unlock}
      <h3>Last month</h3>
      <table class="rows">
        <tr><td>Income from deliveries</td><td>${money(lastMonth.income)}</td></tr>
        <tr><td>Track upkeep</td><td>${money(-lastMonth.trackUpkeep)}</td></tr>
        <tr><td>Train upkeep</td><td>${money(-lastMonth.trainUpkeep)}</td></tr>
        <tr><td>Loan interest</td><td>${money(-lastMonth.interest)}</td></tr>
        <tr class="total"><td>Profit</td><td class="${lastMonth.profit < 0 ? 'warn' : ''}">${money(lastMonth.profit)}</td></tr>
      </table>
      <h3>Loans</h3>
      <table class="rows">
        <tr><td>Debt</td><td>${money(credit.debt)}</td></tr>
        <tr><td>Interest</td><td>${Math.round(credit.yearlyRate * 100)}% a year, charged monthly</td></tr>
        <tr><td>Can still borrow</td><td>${money(credit.room)}</td></tr>
      </table>
      <div class="actions">
        <button type="button" data-do="borrow" ${credit.room >= credit.step ? '' : 'disabled'}>Borrow ${money(credit.step)}</button>
        <button type="button" data-do="repay" ${credit.debt >= credit.step && facts.cash >= credit.step ? '' : 'disabled'}>Repay ${money(credit.step)}</button>
      </div>
      <h3>Prices: best and worst place for each cargo</h3>
      <table class="rows">${prices}</table>
      <p class="quiet">Per unit, per tile carried. A delivery pays price &times; units &times; tiles between the two stations.</p>
      <h3>Settings</h3>
      <p class="quiet">Your railroad's colour</p>
      <div class="swatches" role="group" aria-label="Railroad colour">${IronwayDraw.PLAYER_COLOURS.map((each) => (
        `<button type="button" data-do="rail-colour" data-value="${each.colour}" aria-label="${each.name}" aria-pressed="${each.colour === look.playerColour}" style="background:${each.colour}"></button>`)).join('')}</div>
      <p class="quiet">Station design</p>
      <div class="modes" role="group" aria-label="Station design">${IronwayDraw.STATION_STYLES.map((id) => (
        `<button type="button" data-do="station-style" data-value="${id}" aria-pressed="${id === look.stationStyle}">${STATION_STYLE_NAMES[id]}</button>`)).join('')}</div>
      <h3>This game</h3>
      <table class="rows">
        ${game.story ? `<tr><td>Scenario</td><td>${Game.STORIES[game.story].name}</td></tr>` : ''}
        <tr><td>Goal</td><td>${Game.goal(game).name}</td></tr>
        <tr><td>Difficulty</td><td>${Game.DIFFICULTIES[game.difficulty].name}</td></tr>
        <tr><td>Map</td><td>${Game.MAP_SIZES[game.size].name}</td></tr>
        <tr><td>Map seed</td><td>${game.seed}</td></tr>
        <tr><td>Events</td><td>${game.events ? 'On' : 'Off'}</td></tr>
      </table>
      <div class="actions">
        <button type="button" class="${newGameAsked ? 'danger' : ''}" data-do="new-game">${newGameAsked ? 'Tap again to end this game' : 'New game'}</button>
      </div>`;
  }

  function stationInfo(id) {
    const station = Game.describeStation(game, id);
    if (!station) return '';
    const yours = station.owner === 'player';
    const waiting = station.waiting.length > 0
      ? `<div class="chips">${station.waiting.map((line) => `<span class="chip">${CARGO_NAMES[line.cargo]} ${line.units}</span>`).join('')}</div>`
      : '<p class="quiet">Nothing waiting.</p>';
    const accepts = station.accepts.length > 0
      ? `<table class="rows">${cargoRows(station.accepts)}</table>`
      : '<p class="quiet">Nothing. Trains can only load here.</p>';
    const owned = station.upgrades.filter((upgrade) => upgrade.owned);
    // Upgrades that are still locked don't show at all.
    const offered = station.upgrades.filter((upgrade) => !upgrade.owned
      && (upgrade.id === 'stores' ? !station.size.noCargo : station.takesUpgrades && Game.isUnlocked(game, upgrade.unlock)));
    if (station.size.noCargo) {
      return `<h2>${safe(station.name)} <small class="owner-${station.owner}">${yours ? 'yours' : safe(game.companies.rival.name)}</small></h2>
        <p>Signal station. It runs every signal within ${Game.signalRange(game)} tiles by itself, adds the ones that are missing, and lets trains pass each other here.</p>
        <p class="quiet">Its range is outlined on the map. Trains don't stop here.</p>`;
    }
    let upgrades = '';
    if (yours && station.bigger.length > 0) {
      upgrades += `<h3>Make it bigger</h3><div class="list">${station.bigger.map((size) => (
        `<button type="button" data-do="enlarge" data-station="${id}" data-value="${size.id}" ${game.companies.player.cash >= size.cost ? '' : 'disabled'}>
          <span class="row-main"><b>${size.name}</b><span class="quiet">${size.does}</span></span>
          <span class="row-side"><span>${money(size.cost)}</span></span>
        </button>`)).join('')}</div>`;
    }
    if ((yours && offered.length > 0) || owned.length > 0) {
      upgrades += '<h3>Upgrades</h3>';
      upgrades += owned.length > 0
        ? `<div class="chips">${owned.map((upgrade) => `<span class="chip">${upgrade.name}</span>`).join('')}</div>`
        : '<p class="quiet">None yet.</p>';
    }
    if (yours && offered.length > 0) {
      upgrades += `<div class="list">${offered.map((upgrade) => (
        `<button type="button" data-do="upgrade" data-station="${id}" data-upgrade="${upgrade.id}" ${game.companies.player.cash >= upgrade.price ? '' : 'disabled'}>
          <span class="row-main"><b>${upgrade.name}</b><span class="quiet">${upgrade.does}</span></span>
          <span class="row-side"><span>${money(upgrade.price)}</span></span>
        </button>`)).join('')}</div>`;
    }
    const crowd = station.busy > 0 ? `<p class="warn">${plural(station.busy, 'train')} waiting for a platform.</p>` : '';
    return `<h2>${safe(station.name)} <small>${station.size.name.toLowerCase()}</small> <small class="owner-${station.owner}">${yours ? 'yours' : safe(game.companies.rival.name)}</small></h2>${crowd}
      <p class="quiet">${plural(station.platforms, 'platform')}, serves ${plural(station.reach, 'tile')} around.</p>
      <h3>Serves</h3>${station.serves.map(placeLine).join('') || `<p class="quiet">Nothing within ${station.reach} tiles.</p>`}
      <h3>Waiting <span class="quiet">(holds ${station.holds} of each)</span></h3>${waiting}
      <h3>Accepts</h3>${accepts}${upgrades}`;
  }

  // Edit stops: the stops in order, each with buttons to move it up or down or take it off.
  function editStops(train) {
    const { stops } = editing;
    const nameOf = (id) => safe(game.stations.find((station) => station.id === id).name);
    const rows = stops.map((id, index) => (
      `<div class="stop"><span class="quiet">${index + 1}</span><span class="stop-name">&nbsp;${nameOf(id)}</span>
        <button type="button" data-do="stop-up" data-index="${index}" aria-label="Move ${nameOf(id)} up" ${index > 0 ? '' : 'disabled'}>&#9650;</button>
        <button type="button" data-do="stop-down" data-index="${index}" aria-label="Move ${nameOf(id)} down" ${index < stops.length - 1 ? '' : 'disabled'}>&#9660;</button>
        <button type="button" data-do="stop-off" data-index="${index}" aria-label="Take ${nameOf(id)} off">&times;</button>
      </div>`)).join('');
    const settings = { pattern: editing.pattern, calls: editing.calls, loading: editing.loading };
    const problem = Game.stopsProblem(game, train.id, stops, 'player', settings);
    return `<h2>${safe(train.name)} <small>stops</small></h2>
      <div class="stops">${rows || '<p class="quiet">No stops.</p>'}</div>
      <p class="quiet">Tap a station on the map to add it.</p>
      ${settingsChoices(settings)}
      ${problem ? `<p class="warn">${safe(sentence(problem))}.</p>` : ''}
      <div class="actions">
        <button type="button" class="main" data-do="save-stops" data-train="${train.id}" ${problem ? 'disabled' : ''}>Save</button>
        <button type="button" data-do="cancel-stops">Cancel</button></div>
      <p class="quiet">Changing stops is free. The train finishes the leg it is on first.</p>`;
  }

  function trainInfo(id) {
    const train = Game.describeTrain(game, id);
    if (!train) return '';
    const yours = train.owner === 'player';
    if (editing && editing.train === id && yours) return editStops(train);
    const canService = Game.isUnlocked(game, 'service'); // servicing shows once it is unlocked
    const load = train.load.length > 0
      ? train.load.map((lot) => `${lot.units} ${CARGO_NAMES[lot.cargo].toLowerCase()}`).join(', ')
      : 'empty';
    let html = `<h2>${safe(train.name)} <small class="owner-${train.owner}">${yours ? 'yours' : safe(game.companies.rival.name)}</small></h2>`;
    if (yours) {
      const many = game.trains.filter((each) => each.owner === 'player').length;
      html += `<div class="switcher">
        <button type="button" data-do="step-train" data-train="${id}" data-value="-1" aria-label="The train before" ${many > 1 ? '' : 'disabled'}>&#9664;</button>
        <button type="button" data-do="step-train" data-train="${id}" data-value="1" aria-label="The next train" ${many > 1 ? '' : 'disabled'}>&#9654;</button>
        <button type="button" data-do="follow" data-train="${id}" aria-pressed="${following}">${following ? 'Following' : 'Follow'}</button>
        <button type="button" data-do="open-fleet">All trains</button></div>`;
      const doing = {
        wreck: `Crashed. The line is clear in ${plural(train.brokenDays, 'day')}.`,
        stuck: `It met another train head-on and is backing up: ${plural(train.stuckDays, 'more day')}.`,
        held: `Waiting at a signal, ${plural(train.heldDays, 'day')} so far.`,
        platform: 'Waiting for a free platform.',
        filling: `Waiting to be full, ${plural(train.waitedDays, 'day')} so far.`,
      }[train.condition];
      if (doing) html += `<p class="${TROUBLE.includes(train.condition) ? 'warn' : 'quiet'}">${doing}</p>`;
      const risk = risksIn(game);
      if (risk.pairs.some((pair) => pair.includes(id))) html += riskBox(risk, id);
    }
    if (train.condition === 'broken') html += `<p class="warn">Broken down: ${plural(train.brokenDays, 'more day')}.${yours && canService ? ' A service gets it going in 2.' : ''}</p>`;
    if (train.condition === 'works') html += `<p class="warn">In the works: ${plural(train.worksDays, 'more day')}.</p>`;
    // About how many breakdowns a year, at today's chance.
    const aYear = Math.round(train.breakdownsAYear);
    const risk = train.coveredUntil ? 'None while covered'
      : train.breakdownsAYear < 0.95 ? 'Less than 1 breakdown a year'
        : `About ${plural(aYear, 'breakdown')} a year`;
    html += `<p>${routeText(train.route, train.pattern)}</p>`;
    html += `<p class="meter-line">${conditionBar(train.serviceShare)}
      <span class="quiet">${train.serviceShare > 0 ? `Service due ${dateText(train.serviceDue)}` : 'Due a service now'}</span></p>`;
    // Your own train shows its buttons before these figures, so a half-open sheet shows them without scrolling.
    const details = `<table class="rows">
        <tr><td>Load</td><td>${load} (${train.carried} of ${train.capacity})</td></tr>
        <tr><td>Speed</td><td>${train.speed.toFixed(1)} tiles a day</td></tr>
        <tr><td>After the last stop</td><td>${train.pattern === 'loop' ? 'Loops to the first' : 'Comes back'}</td></tr>
        <tr><td>Stops at</td><td>${train.calls === 'every' ? 'Every station' : 'Its stops only'}</td></tr>
        <tr><td>Age</td><td>${train.age.toFixed(1)} years</td></tr>
        <tr><td>Upkeep</td><td>${money(train.upkeep)} a month</td></tr>
        <tr><td>Value</td><td>${money(train.value)}</td></tr>
        <tr><td>Breakdown risk</td><td>${risk}</td></tr>
        ${train.coveredUntil ? `<tr><td>Cover ends</td><td>${dateText(train.coveredUntil)}</td></tr>` : ''}
      </table>
      <h3>History</h3>
      <table class="rows">
        <tr><td>Breakdowns so far</td><td>${train.breakdowns}</td></tr>
        ${canService || train.lastServiced ? `<tr><td>Last serviced</td><td>${train.lastServiced ? dateText(train.lastServiced) : 'never'}</td></tr>` : ''}
        <tr><td>Earned this year</td><td>${money(train.earnedThisYear)}</td></tr>
        <tr><td>Earned last year</td><td>${money(train.earnedLastYear)}</td></tr>
      </table>`;
    if (!yours) return html + details;
    const cash = game.companies.player.cash;
    const serviceNow = !['works', 'wreck'].includes(train.condition) && cash >= train.serviceCost;
    const newer = train.replaceWith && train.replaceWith.id !== train.model.id;
    const replaceName = newer ? `Upgrade to ${train.replaceWith.name}` : `Renew this ${train.model.name}`;
    const replace = train.upgradeOrdered
      ? `<button type="button" data-do="cancel-upgrade" data-train="${id}">Cancel the upgrade</button>`
      : train.replaceWith ? `<button type="button" data-do="order-upgrade" data-train="${id}">${replaceName}, about ${money(train.replaceCost)}</button>` : '';
    // Where the upgrade happens, or what is missing for it to happen at all.
    let where = '';
    if (train.upgradeOrdered || train.replaceWith) {
      const at = train.upgradeAt;
      if (at) where = `<p class="quiet">${train.upgradeOrdered ? 'Upgrade ordered. It is' : 'It would be'} done${at.onRoute ? ` when the train next calls at ${safe(at.name)}` : ` on a trip to the depot at ${safe(at.name)}, and then it goes back to its stops`}, and paid for then. Takes ${Game.SERVICE.days} days.</p>`;
      else if (train.depotAt && Game.isUnlocked(game, 'service')) where = `<p class="${train.upgradeOrdered ? 'warn' : 'quiet'}">An upgrade needs a station with a Service depot, and this train can't reach one.</p>
        <div class="actions"><button type="button" data-do="upgrade" data-station="${train.depotAt.id}" data-upgrade="depot" ${cash >= train.depotAt.price ? '' : 'disabled'}>Add a Service depot at ${safe(train.depotAt.name)} ${money(train.depotAt.price)}</button></div>`;
      else where = `<p class="${train.upgradeOrdered ? 'warn' : 'quiet'}">An upgrade needs a station with a Service depot. A Terminal has one built in${Game.isUnlocked(game, 'service') ? '' : ', and depots for other stations open with your first breakdown'}.</p>`;
    }
    const doubled = Game.planSecondAlong(game, id);
    const another = Game.modelsForSale(game).slice(-1)[0];
    const anotherCost = another.price + Game.engineBill(game, another.id).cost;
    const more = `<h3>More for this train</h3><div class="actions">
      <button type="button" data-do="copy-train" data-train="${id}" ${cash >= anotherCost ? '' : 'disabled'}>Buy another like it ${money(anotherCost)}</button>
      ${train.helper ? '' : `<button type="button" data-do="helper" data-train="${id}" ${cash >= Game.HELPER.price ? '' : 'disabled'}>Add a helper engine ${money(Game.HELPER.price)}</button>`}
      ${doubled && doubled.ok ? `<button type="button" data-do="double-line" data-train="${id}" ${doubled.affordable ? '' : 'disabled'}>Second track all along its way ${money(doubled.total)}</button>` : ''}</div>
      <p class="quiet">${train.helper ? 'Its helper engine takes it over hills well, even full.' : 'A full train is slow on hills. A helper engine takes it over them well.'}</p>`;
    const service = canService
      ? `<button type="button" class="main" data-do="service" data-train="${id}" ${serviceNow ? '' : 'disabled'}>Service ${money(train.serviceCost)}</button>`
      : '';
    return `${html}<div class="actions">
      ${service}
      <button type="button" data-do="edit-stops" data-train="${id}">Edit stops</button>
      ${replace}
      <button type="button" class="${sellAsked === id ? 'danger' : ''}" data-do="sell" data-train="${id}">${sellAsked === id ? 'Tap again to sell' : `Sell for ${money(train.value)}`}</button></div>${where}
      ${canService ? `<p class="quiet">A service takes ${Game.SERVICE.days} days, then the train can't break down for ${Game.SERVICE.coverDays} days.</p>` : ''}
      <h3>At each stop</h3><div class="modes">${LOADING_CHOICES.map((each) => (
        `<button type="button" data-do="train-loading" data-train="${id}" data-value="${each.id}" aria-pressed="${each.id === train.loading}">${each.name}</button>`)).join('')}</div>
      <p class="quiet">${LOADING_CHOICES.find((each) => each.id === train.loading).says}</p>
      <h3>Priority</h3>${expressChoice(train.express, id)}
      ${more}
      <h3>Cars <span class="quiet">&middot; ${train.carCount} of ${train.carSlots}</span></h3>
      ${carRows(train.cars, train.carSlots, id)}
      <p class="quiet">A car more costs ${money(Game.CAR_PRICE)}. Taking one off is free, but its load is left behind.</p>
      ${details}`;
  }

  // An empty tile: what the land there suits, and the businesses that could be started on it.
  function landInfo() {
    const land = Game.describeLand(game, chosen.x, chosen.y);
    if (!land) return '';
    const can = land.starts.some((start) => start.ok || start.reason === 'not enough cash');
    const why = land.starts[0].reason;
    const tile = chosen.y * game.map.width + chosen.x;
    const old = game.ruins && (game.ruinStations[tile] ? 'station' : game.ruins[tile] ? 'track' : '');
    return `<h2>${land.area.name}</h2>${old ? `<p class="good">What the flood left of the old ${old} is here. Mending it costs half of a new ${old === 'track' ? 'line' : 'one'}: use the ${sentence(old)} tool on it.</p>` : ''}<p>${land.area.says}</p>
      ${can ? `<h3>Start a business here</h3><div class="list">${land.starts.map((start) => (
        `<button type="button" data-do="start-business" data-value="${start.kind}" ${start.ok ? '' : 'disabled'}>
          <span class="row-main"><b>${start.name}</b><span class="quiet">${{
    farm: 'Grows grain for a mill.', mill: 'Turns grain into food.', steelworks: `Turns ore into goods, and makes steel${game.chains === 'full' ? ' if it has coal too' : ''}.`,
  }[start.kind]}${start.boost > 1 ? ` <b class="good">${percent(start.boost - 1)} more here.</b>` : ''}</span></span>
          <span class="row-side"><span>${money(start.cost)}</span></span>
        </button>`)).join('')}</div>` : `<p class="quiet">No business can be started here: ${why}.</p>`}`;
  }

  // What the land adds to a place's panel: how far it is opened, what is left, and what can be done.
  function landRows(place) {
    if (place.level === undefined) return '';
    if (place.kind === 'town') {
      const { wakes, brought } = place;
      if (!wakes) return '';
      const words = game.story === 'frontier' ? 'Only a camp so far. It takes root as a town once trains bring' : 'Asleep since the flood. It wakes once trains bring';
      const supplies = wakes.supplies > 0 ? ` and ${wakes.supplies} food or goods (${Math.min(brought.supplies, wakes.supplies)} so far)` : '';
      return `<p>${words} ${wakes.people} passengers (${Math.min(brought.people, wakes.people)} so far)${supplies}. In thanks it gives you ${money(wakes.thanks)}.</p>`;
    }
    const left = place.left === null ? '' : `<tr><td>Left in the ground</td><td>${percent(place.left)}${place.level > 0 ? `<br><span class="quiet">${place.monthsLeft > 0 ? `about ${place.monthsLeft >= 24 ? `${Math.round(place.monthsLeft / 12)} years` : plural(place.monthsLeft, 'month')} at this rate` : 'worked out, only a trickle'}</span>` : ''}</td></tr>`;
    const names = { open: 'Open it', repair: 'Mend it', expand: 'Make it bigger' };
    const cash = game.companies.player.cash;
    const buttons = [];
    if (place.step) buttons.push(`<button type="button" class="main" data-do="develop" data-place="${place.id}" ${cash >= place.step.total ? '' : 'disabled'}>${names[place.step.does]} ${money(place.step.total)}</button>`);
    if (place.dig !== null) buttons.push(`<button type="button" data-do="dig" data-place="${place.id}" ${cash >= place.dig ? '' : 'disabled'}>Dig deeper ${money(place.dig)}</button>`);
    return `<table class="rows"><tr><td>Size</td><td>${place.ruin ? 'In ruins' : LEVEL_NAMES[place.level]}</td></tr>
        <tr><td>Area</td><td>${place.area.name}${place.boost > 1 ? `<br><span class="good">makes ${percent(place.boost - 1)} more</span>` : ''}</td></tr>${left}
        ${place.step && place.step.bill.lines.length > 0 ? materialRows(place.step.bill) : ''}</table>
      ${buttons.length > 0 ? `<div class="actions">${buttons.join('')}</div>` : ''}`;
  }

  // What the railroad knows and what it can learn next, branch by branch.
  function knowPanel() {
    const nodes = Game.knowTree(game);
    const points = Math.floor(game.know.points);
    const steel = Math.floor((game.companies.player.stock || {}).steel || 0);
    const row = (node) => {
      const words = `<span class="row-main"><b>${node.name}</b><span class="quiet">${node.says}</span>${node.problem && node.problem !== `needs ${node.cost} learning` ? `<span class="quiet">${sentence(node.problem)}.</span>` : ''}</span>`;
      if (node.learned) return `<div class="row known">${words}<span class="row-side good">Known</span></div>`;
      return `<button type="button" data-do="learn" data-value="${node.id}" ${node.ready ? '' : 'disabled'}>${words}<span class="row-side"><span>${node.cost} learning</span>${node.steel ? `<span>${node.steel} steel</span>` : ''}</span></button>`;
    };
    return `<h2>${game.story === 'rebuild' ? 'Lost know-how' : 'Know-how'}</h2>
      <p><b>${points} learning</b> to spend${game.chains === 'full' ? `, and ${steel} steel in store` : ''}. Every load your trains deliver teaches the railroad more.</p>
      ${Game.KNOW_BRANCHES.map((branch) => `<h3>${branch.name}</h3><div class="list">${nodes.filter((node) => node.branch === branch.id).map(row).join('')}</div>`).join('')}`;
  }

  function placeInfo(id) {
    const place = Game.describePlace(game, id);
    const served = place.servedBy.player && place.servedBy.rival ? 'you and the rival'
      : place.servedBy.player ? 'you' : place.servedBy.rival ? 'the rival' : 'nobody yet';
    let html = `<h2>${safe(place.name)} <small>${KIND_NAMES[place.kind]}</small></h2>`;
    if (place.kind === 'town') html += `<p>Population ${Math.round(place.size * 1000).toLocaleString('en-US')}. Makes passengers; grows when food and goods arrive.</p>`;
    if (!place.recipe && place.kind !== 'town') html += `<p>${place.level === 0 ? 'Would make' : 'Makes'} ${place.makes} every month.</p>`;
    html += landRows(place);
    if (place.recipe) {
      html += `<p>Turns ${place.recipe.from} into ${place.recipe.to}, but only what trains deliver.</p>
        <table class="rows">
          <tr><td>Took in last month</td><td>${Math.round(place.lastIn)} ${place.recipe.from}</td></tr>
          <tr><td>Made last month</td><td>${Math.round(place.lastOut)} ${place.recipe.to}</td></tr>
          ${place.alsoMakes.includes('steel') ? `<tr><td>Steel made last month</td><td>${Math.round(place.lastSteel)}</td></tr>` : ''}
        </table>`;
      if (place.alsoMakes.includes('steel')) html += `<p class="quiet">Steel is for your own building. ${game.chains === 'full' ? 'It takes coal as well as ore.' : 'It comes with the goods.'} Send it to a station with a Materials yard.</p>`;
    }
    html += `<p>Served by ${served}.${place.shared ? ` Its output is shared: you ${percent(place.shares.player)}, rival ${percent(place.shares.rival)}.` : ''}</p>`;
    if (place.uses.length > 0) html += `<h3>Pays for</h3><table class="rows">${cargoRows(place.uses)}</table>`;
    return html;
  }

  // The alerts list, newest first. A breakdown is a row to tap, which opens its train.
  function alertsPanel() {
    const rows = alerts.map((each) => {
      const words = `<span class="row-main"><span>${safe(each.text)}</span><span class="quiet">${dateText(each.date)}</span></span>`;
      return each.train === null
        ? `<div class="row">${words}</div>`
        : `<button type="button" data-do="open-train" data-train="${each.train}">${words}<span class="row-side quiet">See train</span></button>`;
    }).join('');
    return `<h2>Alerts</h2>${rows ? `<div class="list">${rows}</div>` : '<p class="quiet">Nothing yet.</p>'}`;
  }

  function panelHtml() {
    if (!game || game.phase !== 'playing') return '';
    if (editing && !game.trains.some((train) => train.id === editing.train)) editing = null; // the train is gone
    if (alertsOpen) return '<button type="button" class="close" data-do="close" aria-label="Close">&times;</button>' + alertsPanel();
    if (fleetOpen) return '<button type="button" class="close" data-do="close" aria-label="Close">&times;</button>' + fleetPanel();
    if (knowOpen && game.know) return '<button type="button" class="close" data-do="close" aria-label="Close">&times;</button>' + knowPanel();
    if (tool === 'track') return trackPanel();
    if (tool === 'station') return stationPanel();
    if (tool === 'train') return trainPanel();
    const close = '<button type="button" class="close" data-do="close" aria-label="Close">&times;</button>';
    if (tool === 'money') return close + moneyPanel();
    if (!chosen) return '';
    const info = { station: stationInfo, train: trainInfo, place: placeInfo, land: landInfo }[chosen.kind](chosen.id);
    return info ? close + info : '';
  }

  let panelShown = null;
  // The switch over the map, shown while the Track tool is routing lines.
  function refreshAngles() {
    const button = byId('angles');
    button.hidden = !(game && tool === 'track' && ['route', 'second'].includes(trackMode) && game.phase === 'playing');
    button.setAttribute('aria-pressed', String(diagonals));
    byId('angles-name').textContent = diagonals ? 'Diagonals' : 'Right angles';
    byId('angles-shape').setAttribute('d', diagonals ? 'M5 19l6-6V5h8' : 'M5 19V7h14');
  }

  function refreshPanel() {
    panelAge = 0;
    refreshAngles();
    const html = panelHtml();
    if (html === panelShown) return;
    panelShown = html;
    const scrolled = panel.scrollTop; // a refresh keeps the panel where the player had scrolled it
    panel.innerHTML = html;
    // A sheet that opens, opens half-height, unless a building tool has just folded it to a strip.
    if (sheet.hidden && html !== '' && !(sheetSize === 'collapsed' && ['track', 'station', 'train'].includes(tool) && !chosenSomething())) setSheet('half');
    sheet.hidden = html === '';
    panel.scrollTop = scrolled;
    // The collapsed strip says what the sheet is holding: its heading, or the tool's name.
    const heading = /<h2>(.*?)<\/h2>/.exec(html);
    byId('sheet-title').textContent = alertsOpen ? 'Alerts' : heading && tool !== 'train'
      ? heading[1].replace(/<small.*?<\/small>/g, '').replace(/<[^>]+>/g, '').trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      : stripHint();
  }

  // What the folded strip says for a building tool before anything is chosen: how to start.
  function stripHint() {
    if (chosenSomething()) return sentence(tool);
    if (tool === 'track') return TRACK_MODES.find((mode) => mode.id === trackMode).hint.split('. ')[0].replace(/\.$/, '');
    return { station: 'Tap land or your track to place a station', train: 'Tap your stations in the order to call' }[tool] || sentence(tool);
  }

  // The handle: drag it to size the sheet, or tap it to step between half, tall and collapsed.
  let sheetDrag = null;
  const handle = byId('handle');
  handle.addEventListener('pointerdown', (event) => {
    try { handle.setPointerCapture(event.pointerId); } catch (error) { /* an old browser; taps still work */ }
    sheetDrag = { from: event.clientY, height: sheet.getBoundingClientRect().height, moved: false };
  });
  handle.addEventListener('pointermove', (event) => {
    if (!sheetDrag) return;
    const pulled = sheetDrag.from - event.clientY;
    if (!sheetDrag.moved && Math.abs(pulled) < SHEET_DRAG_SLOP) return;
    sheetDrag.moved = true;
    sheet.classList.add('dragging');
    sheet.dataset.size = 'half'; // so the panel shows while a collapsed sheet is pulled up
    sheet.style.height = `${Math.max(44, Math.min(window.innerHeight * 0.75, sheetDrag.height + pulled))}px`;
  });
  function dropSheet(event, cancelled) {
    if (!sheetDrag) return;
    const drag = sheetDrag;
    sheetDrag = null;
    if (cancelled) {
      setSheet(sheetSize);
    } else if (!drag.moved) {
      setSheet(SHEET_TAP[sheetSize]);
    } else {
      // Let go: settle on whichever size is nearest.
      const height = drag.height + drag.from - event.clientY;
      const tall = window.innerHeight * 0.34;
      setSheet(height < 100 ? 'collapsed' : height > tall + 60 ? 'tall' : 'half');
    }
  }
  handle.addEventListener('pointerup', (event) => dropSheet(event, false));
  handle.addEventListener('pointercancel', (event) => dropSheet(event, true));
  handle.addEventListener('click', (event) => {
    if (event.detail === 0) setSheet(SHEET_TAP[sheetSize]); // pressed from the keyboard
  });

  byId('alerts').addEventListener('click', openAlerts);
  byId('fleet').addEventListener('click', () => (fleetOpen ? closeFleet() : openFleet()));
  function closeFleet() {
    fleetOpen = false;
    refreshPanel();
  }
  byId('know').addEventListener('click', () => {
    if (!knowOpen) openKnow();
    else {
      knowOpen = false;
      refreshPanel();
    }
  });
  byId('areas').addEventListener('click', () => {
    areasShown = !areasShown;
    say(areasShown ? 'Coloured land suits some businesses better. Tap it to see which.' : 'Areas hidden.');
  });
  byId('angles').addEventListener('click', () => {
    diagonals = !diagonals;
    try { window.localStorage.setItem(ANGLES_KEY, diagonals ? 'diagonals' : 'right'); } catch (error) { /* plays on */ }
    routedTo = null;
    refreshAngles();
    say(diagonals ? 'Lines can run diagonally.' : 'Lines turn at right angles only.');
  });
  byId('race').addEventListener('click', () => {
    if (game && game.phase === 'playing') setTool('money');
  });

  panel.addEventListener('pointerdown', () => { panelHeld = true; });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, () => { panelHeld = false; });
  }

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-do]');
    if (!button || button.disabled) return;
    const action = button.dataset.do;
    const train = Number(button.dataset.train);
    if (action === 'build-track' && take(Game.buildTrack(game, plan, 'player', trackOptions()))) plan = [];
    if (action === 'remove-track' && take(Game.removeTrack(game, removal))) removal = [];
    const index = Number(button.dataset.index);
    if (action === 'edit-stops') {
      const now = Game.describeTrain(game, train);
      editing = { train, stops: now.stops, pattern: now.pattern, calls: now.calls, loading: now.loading };
      setSheet('half');
    }
    if (action === 'stop-up' || action === 'stop-down') {
      const other = index + (action === 'stop-up' ? -1 : 1);
      const { stops } = editing;
      if (stops[other] !== undefined) [stops[index], stops[other]] = [stops[other], stops[index]];
    }
    if (action === 'stop-off') editing.stops.splice(index, 1);
    if (action === 'pattern' || action === 'calls' || action === 'loading') {
      const settings = editing || routeSettings;
      settings[action] = button.dataset.value;
    }
    if (action === 'save-stops'
      && take(Game.setStops(game, train, editing.stops, 'player', { pattern: editing.pattern, calls: editing.calls, loading: editing.loading }))) {
      editing = null;
      say('Stops changed.', 'good');
    }
    if (action === 'cancel-stops') editing = null;
    if (action === 'rail-colour' || action === 'station-style') {
      if (action === 'rail-colour') look.playerColour = button.dataset.value;
      else look.stationStyle = button.dataset.value;
      keepLook();
      applyLook();
    }
    if (action === 'track-mode') {
      trackMode = button.dataset.mode;
      joining = null;
      removal = [];
      if (trackMode === 'remove') plan = [];
    }
    if (action === 'upgrade') take(Game.upgradeStation(game, Number(button.dataset.station), button.dataset.upgrade));
    if (action === 'service') take(Game.serviceTrain(game, train));
    if (action === 'open-train') {
      jumpToTrain(train);
      return;
    }
    const { value } = button.dataset;
    if (action === 'develop') take(Game.develop(game, Number(button.dataset.place)));
    if (action === 'dig') take(Game.digDeeper(game, Number(button.dataset.place)));
    if (action === 'learn') take(Game.learn(game, value));
    if (action === 'start-business' && take(Game.startBusiness(game, value, chosen.x, chosen.y))) {
      chosen = { kind: 'place', id: game.map.places.length - 1 };
    }
    if (action === 'station-size') stationSize = value;
    if (action === 'enlarge') take(Game.enlargeStation(game, Number(button.dataset.station), value));
    if (action === 'step-train') {
      const keep = following;
      jumpToTrain(neighbourTrain(train, Number(value)));
      following = keep;
      refreshPanel();
      return;
    }
    if (action === 'follow') following = !following;
    if (action === 'open-fleet') {
      openFleet();
      return;
    }
    if (action === 'fleet-filter') fleetFilter = value;
    if (action === 'fleet-sort') fleetSort = value;
    if (action === 'upgrade-all' && take(Game.orderAllUpgrades(game))) say('Upgrades ordered.', 'good');
    if (action === 'service-all') take(Game.serviceFleet(game));
    if (action === 'auto-upgrade') take(Game.setAutoUpgrade(game, !game.companies.player.autoUpgrade));
    if (action === 'order-upgrade' && take(Game.orderUpgrade(game, train))) say('Upgrade ordered.', 'good');
    if (action === 'cancel-upgrade') take(Game.cancelUpgrade(game, train));
    if (action === 'train-loading') take(Game.setRunning(game, train, { loading: value }));
    if (action === 'express') {
      if (button.dataset.train) take(Game.setRunning(game, train, { express: value === 'true' }));
      else routeSettings.express = value === 'true';
    }
    if (action === 'helper') take(Game.addHelper(game, train));
    if (action === 'copy-train' && take(Game.copyTrain(game, train))) say('Another train is on its way.', 'good');
    if (action === 'double-line') {
      const doubled = Game.planSecondAlong(game, train);
      if (doubled) take(Game.buildTrack(game, doubled.tiles, 'player', { second: true }));
    }
    if (action === 'fix-signals') take(Game.placeSignals(game, risksIn(game).fix.tiles));
    if (action === 'fix-station') {
      const { fix } = risksIn(game);
      take(Game.buildStation(game, fix.x, fix.y, 'player', 'signal'));
    }
    if (action === 'build-station' && take(Game.buildStation(game, spot.x, spot.y, 'player', stationSize))) spot = null;
    if (action === 'car-more' || action === 'car-less') {
      const kind = button.dataset.kind;
      if (button.dataset.train) {
        // A running train: a car more costs a little; a car fewer is free, and loses what no longer fits.
        if (action === 'car-more') take(Game.addCar(game, train, kind));
        else take(Game.removeCar(game, train, kind));
      } else {
        const models = Game.modelsForSale(game);
        const model = models.find((each) => each.id === modelId) || models[models.length - 1];
        planCars = plannedCars(model);
        planCars[kind] += action === 'car-more' ? 1 : -1;
      }
    }
    if (action === 'buy-train' && take(Game.buyTrain(game, route, button.dataset.model, 'player', {
      ...routeSettings,
      cars: plannedCars(Game.MODELS.find((each) => each.id === button.dataset.model)),
    }))) {
      route = [];
      say('Train bought. It is on its way.', 'good');
    }
    if (action === 'model') modelId = button.dataset.model;
    if (action === 'cancel') clearChoices();
    if (action === 'borrow') take(Game.borrow(game));
    if (action === 'repay') take(Game.repay(game));
    if (action === 'sell') {
      if (sellAsked !== train) {
        sellAsked = train; // the first press only asks; the second sells
      } else if (take(Game.sellTrain(game, train))) {
        chosen = null;
      }
    } else {
      sellAsked = null;
    }
    if (action === 'new-game') {
      if (newGameAsked) {
        newGameAsked = false;
        newGame();
        return;
      }
      newGameAsked = true;
    }
    if (action === 'close') {
      if (alertsOpen || fleetOpen || knowOpen) {
        alertsOpen = false;
        knowOpen = false;
        fleetOpen = false;
      } else {
        if (tool === 'money') setTool('look');
        chosen = null;
        editing = null;
      }
    }
    refreshPanel();
  });

  // ---- The top bar ----

  const shown = {};
  function show(id, text) {
    if (shown[id] === text) return;
    shown[id] = text;
    byId(id).textContent = text;
  }

  function refreshTopBar() {
    refreshFleetBadge();
    refreshLandButtons();
    const date = Game.date(game);
    const rivalWorth = Game.netWorth(game, 'rival');
    show('date', dateText(date));
    show('cash', money(game.companies.player.cash));
    show('speed', `${game.speed}x`);
    const aim = Game.goal(game);
    const progress = Game.goalProgress(game);
    const race = `${aim.name}: Ironway ${progressText(progress)}${hasRival() ? `, ${game.companies.rival.name} worth ${money(rivalWorth)}` : ''}. Opens Money.`;
    if (shown.race !== race) byId('race').setAttribute('aria-label', shown.race = race);
    byId('cash').classList.toggle('warn', game.companies.player.cash < 0);
    const width = (share) => `${(Math.max(0, Math.min(1, share)) * 100).toFixed(1)}%`;
    // With nothing to reach or no race, the two bars compare the railroads with each other.
    const worth = Game.netWorth(game, 'player');
    const scale = Math.max(1, worth, rivalWorth);
    const mine = width(progress.share === null || Game.openEnded(game) ? worth / scale : progress.share);
    const theirs = width(aim.rivalWorth && !Game.openEnded(game) ? rivalWorth / aim.rivalWorth : rivalWorth / scale);
    if (shown.worthBar !== mine) byId('worth-bar').style.width = shown.worthBar = mine;
    if (shown.rivalBar !== theirs) byId('rival-bar').style.width = shown.rivalBar = theirs;
    byId('rival-bar').parentElement.hidden = !hasRival();
    const running = game.phase === 'playing' && !game.paused;
    byId('pause').setAttribute('aria-pressed', String(!running));
    byId('pause').setAttribute('aria-label', running ? 'Pause' : 'Play');
    byId('paused').hidden = running || game.phase !== 'playing' || !byId('curtain').hidden;
  }

  byId('pause').addEventListener('click', () => setPaused(!game.paused));
  // The speed button steps 1x, 2x, 4x and round again. Pressed while paused, it only sets the game going.
  byId('speed').addEventListener('click', () => {
    if (!game.paused) {
      const next = Game.SPEEDS[(Game.SPEEDS.indexOf(game.speed) + 1) % Game.SPEEDS.length];
      game = Game.setSpeed(game, next).state;
    }
    setPaused(false);
  });
  for (const button of document.querySelectorAll('.tools button')) {
    button.addEventListener('click', () => setTool(button.dataset.tool === tool && tool !== 'look' ? 'look' : button.dataset.tool));
  }
  byId('mute').addEventListener('click', () => {
    sound.setMuted(!sound.isMuted());
    byId('mute').setAttribute('aria-pressed', String(sound.isMuted()));
  });
  byId('mute').setAttribute('aria-pressed', String(sound.isMuted()));

  // ---- The start, win and game over screens ----

  function showCard(kind, html) {
    byId('card').className = `card ${kind}`;
    byId('card').innerHTML = html;
    byId('curtain').hidden = false;
  }

  const PATCH_CHOICES = { finite: { name: 'Run out slowly' }, forever: { name: 'Last forever' } };
  const EVENT_CHOICES = { on: { name: 'On' }, off: { name: 'Off' } };

  // A row of choices on the start screen, one of them picked.
  function choiceRow(action, ids, all, picked, kind = '') {
    return `<div class="modes ${kind}" role="group">${ids.map((id) => (
      `<button type="button" data-do="${action}" data-value="${id}" aria-pressed="${id === picked}">${all[id].name}</button>`)).join('')}</div>`;
  }

  // The parts of a Custom goal, each a row of choices.
  function customRows() {
    if (game.scenario !== 'custom') return '';
    const words = {
      years: (years) => (years === null ? 'None' : String(years)),
      target: (target) => (target === null ? 'None' : `$${target >= 1000000 ? `${target / 1000000}M` : `${target / 1000}k`}`),
      race: (race) => (race ? 'On' : 'Off'),
    };
    const key = (part, choice) => `${part}:${choice === null ? 'off' : choice === true ? 'on' : choice === false ? 'no' : choice}`;
    return `<div class="custom-parts">${Game.CUSTOM_PART_IDS.map((part) => {
      const all = {};
      const ids = Game.CUSTOM_PARTS[part].choices.map((choice) => {
        all[key(part, choice)] = { name: words[part](choice) };
        return key(part, choice);
      });
      return `<h4>${Game.CUSTOM_PARTS[part].name}</h4>${choiceRow('custom', ids, all, key(part, game.custom[part]))}`;
    }).join('')}</div>`;
  }

  // The parts of Hard, each a row of choices, folded away until asked for.
  function hardRows() {
    if (game.difficulty !== 'hard') return '';
    const toggle = `<button type="button" class="quiet-button" data-do="hard-open" aria-expanded="${hardOpen}">${hardOpen ? 'Hide what makes it hard' : 'Change what makes it hard'}</button>`;
    if (!hardOpen) return toggle;
    return `${toggle}<div class="custom-parts">${Game.HARD_PART_IDS.map((id) => {
      const part = Game.HARD_PARTS[id];
      const all = {};
      const keys = part.choices.map((choice, number) => {
        all[`${id}:${number}`] = { name: part.words[number] };
        return `${id}:${number}`;
      });
      return `<h4>${part.name}</h4>${choiceRow('hard', keys, all, `${id}:${part.choices.indexOf(game.hard[id])}`)}${part.says ? `<p class="quiet">${part.says}</p>` : ''}`;
    }).join('')}</div>`;
  }

  function showStart() {
    const rival = safe(game.companies.rival.name);
    const home = game.rivalHome === null || !hasRival() ? '' : ` It is setting up near ${safe(game.map.places[game.rivalHome].name)}.`;
    const map = Game.MAP_SIZES[game.size];
    const aim = Game.goal(game);
    const goals = { story: { name: 'Its own' }, ...Game.SCENARIOS };
    const story = Game.STORIES[game.story];
    showCard('start', `<h1>Ironway 2</h1>
      <div class="setup"><h3>Scenario</h3>${choiceRow('story', Game.STORY_IDS, Game.STORIES, game.story, 'two-a-row')}</div>
      <p>${story ? story.says : ''}</p>
      <p><b>Goal:</b> ${aim.says.replace('the rival', `the ${rival}`)}${home}</p>
      <div class="setup">
        <h3>Goal</h3>${choiceRow('scenario', ['story', ...Game.SCENARIO_IDS], goals, game.scenario, 'three-a-row')}${customRows()}
        <h3>Raw resources</h3>${choiceRow('patches', ['finite', 'forever'], PATCH_CHOICES, game.patches)}
        <p class="quiet">${game.patches === 'forever' ? 'Mines and other diggings never run out.' : 'Mines and other diggings run out over years. You are told in good time, and there is always somewhere new to dig.'}</p>
        <h3>Events</h3>${choiceRow('events', ['on', 'off'], EVENT_CHOICES, game.events ? 'on' : 'off')}
        <p class="quiet">${game.events ? 'Booms, slumps, bumper harvests, strikes and storms, now and then.' : 'A steady world: nothing happens but what the railroads do.'}</p>
        <h3>Difficulty</h3>${choiceRow('difficulty', Game.DIFFICULTY_IDS, Game.DIFFICULTIES, game.difficulty)}
        <p class="quiet">${hasRival() ? Game.DIFFICULTIES[game.difficulty].says : Game.DIFFICULTIES[game.difficulty].alone}</p>${hardRows()}
        <h3>Map</h3>${choiceRow('size', Game.MAP_SIZE_IDS, Game.MAP_SIZES, game.size)}
        <p class="quiet">${map.width} by ${map.height} tiles, ${plural(game.map.places.filter((place) => place.kind === 'town').length, 'town')}.</p>
        <h3>Map seed</h3>
        <div class="seed-row">
          <input id="seed" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false"
            value="${safe(seedTyped)}" placeholder="${game.seed}" aria-label="Map seed">
          <button type="button" data-do="another-map">New map</button>
        </div>
        <p class="quiet">This map is seed <b>${game.seed}</b>. Type a number or any words to play a map again or share it.</p>
      </div>
      <ol>
        <li><b>Station:</b> tap beside a town, farm, mine, mill or steelworks.</li>
        <li><b>Track:</b> drag to plan a line between stations, then Build.</li>
        <li><b>Train:</b> tap two or more stations, then Buy.</li>
      </ol>
      <p class="quiet">Two trains meeting on a single track ${Game.rules(game).crashes ? 'crash' : 'lose days'}. A signal station${Game.rules(game).handSignals ? ', signals' : ''} or a second track keeps them apart, and the game warns you first.</p>
      <p class="quiet">Farms feed mills and mines feed steelworks; towns want passengers, food and goods, and grow onto new land as they get them. Longer trips pay more.</p>
      <p class="quiet">Track and engines take steel and timber. You start with some, and can buy more or bring your own to a Materials yard. Tap a patch to open it, or empty land to start a business.</p>
      <p class="quiet">Hold a finger on the map for a magnifier. More tools open up as your railroad grows.</p>
      <button type="button" data-do="start">Start</button>`);
  }

  // A kept game, waiting behind a card that says where it had got to.
  let startOverAsked = false; // New game has been pressed once; the second press starts over
  function showWelcomeBack() {
    const date = Game.date(game);
    const rival = safe(game.companies.rival.name);
    showCard('start', `<h1>Welcome back</h1>
      <p>Your railroad is as you left it on ${MONTH_NAMES[date.month - 1]} ${date.day}, Year ${date.year}.</p>
      <table class="rows">
        <tr><td>Goal</td><td>${Game.goal(game).name}</td></tr>${goalRow()}
        <tr><td>Ironway is worth</td><td>${money(Game.netWorth(game, 'player'))}</td></tr>
        ${rivalRow()}
        ${date.yearsLeft === null ? '' : `<tr><td>Time left</td><td>${date.yearsLeft.toFixed(1)} years</td></tr>`}
      </table>
      <button type="button" data-do="start">Carry on</button>
      <button type="button" class="${startOverAsked ? 'danger' : 'quiet-button'}" data-do="start-over">${startOverAsked ? 'Tap again to start over' : 'New game'}</button>`);
  }

  // The card at each year's end: the game waits on it until Continue.
  // Each part is its own table, so a new part (shares, one day) slots in as another.
  function showReview(year, review) {
    const rival = safe(game.companies.rival.name);
    const row = (label, value, kind = '') => `<tr><td>${label}</td><td class="${kind}">${value}</td></tr>`;
    const signedMoney = (amount) => (amount > 0 ? `+${money(amount)}` : money(amount));
    const books = `<h3>Money</h3><table class="rows">
        ${row('Income', money(review.income))}
        ${row('Upkeep', money(-review.upkeep))}
        ${review.interest ? row('Interest', money(-review.interest)) : ''}
        ${row('Profit', signedMoney(review.profit), review.profit >= 0 ? 'good' : 'bad')}
        ${review.building ? row('Spent on building', money(review.building), 'quiet') : ''}</table>`;
    const carried = Object.entries(review.delivered);
    const deliveries = `<h3>Delivered</h3>${carried.length === 0
      ? '<p class="quiet">Nothing yet.</p>'
      : `<table class="rows">${carried.map(([cargo, units]) => row(CARGO_NAMES[cargo] || safe(cargo), units.toLocaleString('en-US'))).join('')}</table>`}`;
    const trains = review.best.length === 0 ? '' : `<h3>Trains</h3><table class="rows">
        ${review.best.map((each, place) => row(`${place === 0 ? 'Best: ' : ''}${safe(each.name)}`, money(each.earned))).join('')}
        ${review.worst ? row(`Weakest: ${safe(review.worst.name)}`, money(review.worst.earned), 'quiet') : ''}</table>`;
    const progress = review.goal;
    let aim = '';
    if (game.goalReached) aim = row('Goal', 'Reached');
    else if (progress.unit === 'worth') aim = row('Goal', `${money(progress.now)} of ${money(progress.of)}`);
    else if (progress.unit !== 'free') {
      aim = row('Goal', `${progress.now.toLocaleString('en-US')} of ${progress.of.toLocaleString('en-US')} ${{ towns: 'towns', awake: 'towns awake', people: 'people' }[progress.unit] || 'units'}`);
    }
    const standing = `<h3>Net worth</h3><table class="rows">
        ${row('Ironway', money(review.netWorth))}
        ${hasRival() ? row(rival, money(review.rivalWorth), 'rival') : ''}
        ${aim}</table>`;
    showCard('review', `<h1>Year ${year} in review</h1>
      <div class="review">${books}${deliveries}${trains}${standing}</div>
      <button type="button" data-do="continue">Continue to Year ${year + 1}</button>`);
  }

  function showEnd() {
    const date = Game.date(game);
    const rival = safe(game.companies.rival.name);
    const won = game.phase === 'won';
    const finished = game.phase === 'finished'; // a timed Custom game with nothing to reach
    const headline = finished ? 'Time is up' : won ? 'You made it!' : {
      time: 'Out of time',
      rival: 'The rival got there first',
      bankrupt: 'Bankrupt',
    }[game.lostBecause];
    const aim = Game.goal(game);
    const progress = Game.goalProgress(game);
    // Free play and timed Custom games have nothing to reach, so no words about reaching it.
    const reached = progress.of === null ? '' : {
      worth: `Ironway is worth more than ${money(progress.of)}`,
      towns: `Ironway's trains call at all ${progress.of} towns`,
      awake: `${progress.of} towns are awake again, and the trains are running`,
      people: `${progress.of.toLocaleString('en-US')} people live where there was open country`,
      units: `Ironway has delivered ${progress.of.toLocaleString('en-US')} units of food and goods`,
    }[progress.unit];
    const shortOf = progress.of === null ? '' : {
      worth: `Ironway fell short of ${money(progress.of)}`,
      towns: `Ironway's trains reached ${progress.now} of ${progress.of} towns`,
      awake: `${progress.now} of ${progress.of} towns woke`,
      people: `the towns grew to ${progress.now.toLocaleString('en-US')} of ${progress.of.toLocaleString('en-US')} people`,
      units: `Ironway delivered ${progress.now.toLocaleString('en-US')} of ${progress.of.toLocaleString('en-US')} units`,
    }[progress.unit];
    const spare = date.yearsLeft === null ? '.' : `, with ${date.yearsLeft.toFixed(1)} years to spare.`;
    const story = finished ? `${aim.years} years are up. This is what Ironway built.` : won ? `${reached}${spare}` : {
      time: `${aim.years} years are up and ${shortOf}.`,
      rival: `The ${rival} reached ${money(aim.rivalWorth)} before you made it.`,
      bankrupt: 'Ironway could not pay its bills two months running.',
    }[game.lostBecause];
    // A win or a finished timed game can be played on; a loss can't.
    const playOn = won || finished;
    showCard(playOn ? 'won' : 'lost', `<h1>${headline}</h1>
      <p>${story}</p>
      <p class="figure">${money(Game.netWorth(game, 'player'))}</p>
      <p class="quiet">${playOn ? 'Net worth' : 'Final net worth'} on ${MONTH_NAMES[date.month - 1]} ${date.day}, Year ${date.year}${hasRival() ? `<br>
        ${rival}: ${money(Game.netWorth(game, 'rival'))}` : ''}</p>
      ${playOn ? `<button type="button" data-do="keep-playing">Keep playing</button>
      <p class="quiet">Carry on with the same railroad, with no time limit.</p>` : ''}
      <button type="button" class="${playOn ? 'quiet-button' : ''}" data-do="again">Play again</button>`);
    setTool('look');
    loupe = null;
    refreshBadge();
  }

  // The seed box: a new seed makes its map as soon as the player is done typing.
  byId('card').addEventListener('change', (event) => {
    if (event.target.id !== 'seed') return;
    seedTyped = event.target.value.trim();
    const seed = Game.seedFromText(seedTyped);
    makeGame(seed === null ? randomSeed() : seed);
  });
  byId('card').addEventListener('keydown', (event) => {
    if (event.target.id === 'seed' && event.key === 'Enter') event.target.blur(); // which counts as done
  });

  byId('card').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-do]');
    if (!button) return;
    if (button.dataset.do === 'again') {
      newGame();
      return;
    }
    if (button.dataset.do === 'keep-playing') {
      take(Game.keepPlaying(game));
      byId('curtain').hidden = true;
      setPaused(false);
      refreshBadge();
      return;
    }
    if (button.dataset.do === 'custom') {
      // One part of a Custom goal: the value is the part and its choice, such as years:20 or race:off.
      const [part, value] = button.dataset.value.split(':');
      const words = { off: null, on: true, no: false };
      const choice = value in words ? words[value] : Number(value);
      setup.custom = { ...setup.custom, [part]: part === 'race' ? choice === true : choice };
      keepSetup();
      makeGame(game.seed);
      return;
    }
    if (button.dataset.do === 'hard-open') {
      hardOpen = !hardOpen;
      showStart();
      return;
    }
    if (button.dataset.do === 'hard') {
      const [part, number] = button.dataset.value.split(':');
      setup.hard = { ...setup.hard, [part]: Game.HARD_PARTS[part].choices[Number(number)] };
      keepSetup();
      const top = byId('card').scrollTop;
      makeGame(game.seed);
      byId('card').scrollTop = top;
      return;
    }
    if (['difficulty', 'size', 'scenario', 'events', 'story', 'patches'].includes(button.dataset.do)) {
      // The map stays on the same seed: a new difficulty keeps the map, a new size redraws it.
      setup[button.dataset.do] = button.dataset.do === 'events' ? button.dataset.value === 'on' : button.dataset.value;
      if (button.dataset.do === 'story') setup.scenario = 'story'; // each story comes with its goal
      keepSetup();
      const top = byId('card').scrollTop;
      makeGame(game.seed);
      byId('card').scrollTop = top;
      return;
    }
    if (button.dataset.do === 'another-map') {
      newGame();
      return;
    }
    if (button.dataset.do === 'start-over') {
      // The first press only asks, so a slip doesn't throw a railroad away.
      if (startOverAsked) newGame();
      else {
        startOverAsked = true;
        showWelcomeBack();
      }
      return;
    }
    byId('curtain').hidden = true;
    setPaused(false);
  });

  // ---- Starting a game: difficulty, map size and seed ----

  // The last choices are remembered, so the next new game starts from them.
  const SETUP_KEY = 'ironway-2-setup';
  let setup = { difficulty: 'normal', size: 'standard', story: 'rebuild', scenario: 'story', patches: 'finite', events: true, custom: {}, hard: {} };
  try {
    const stored = JSON.parse(window.localStorage.getItem(SETUP_KEY) || '{}');
    if (Game.DIFFICULTIES[stored.difficulty]) setup.difficulty = stored.difficulty;
    if (Game.MAP_SIZES[stored.size]) setup.size = stored.size;
    if (Game.STORIES[stored.story]) setup.story = stored.story;
    if (Game.SCENARIOS[stored.scenario] && stored.story) setup.scenario = stored.scenario;
    if (stored.patches === 'forever') setup.patches = 'forever';
    if (typeof stored.events === 'boolean') setup.events = stored.events;
    if (stored.custom && typeof stored.custom === 'object') setup.custom = stored.custom;
    if (stored.hard && typeof stored.hard === 'object') setup.hard = stored.hard;
  } catch (error) { /* no storage: the usual choices */ }
  function keepSetup() {
    try { window.localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch (error) { /* plays on */ }
  }
  let seedTyped = ''; // what the player typed as the seed, shown back in the box

  const randomSeed = () => (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;

  // A game on this seed with the chosen difficulty and size, paused behind the start screen.
  // It takes the kept game's place at once, so the start screen survives a reload too.
  function makeGame(seed) {
    setUpGame(Game.pause(Game.createGame({ seed, ...setup })).state);
    saveGame();
    showStart();
  }

  // A fresh game on a new random map.
  function newGame() {
    seedTyped = '';
    makeGame(randomSeed());
  }

  // The kept game if there is one, paused behind a card that welcomes the player back.
  function startUp() {
    const kept = loadGame();
    if (!kept) {
      newGame();
      return;
    }
    setUpGame(Game.pause(kept).state);
    setup = {
      difficulty: game.difficulty || 'normal', size: game.size || 'standard', story: game.story || setup.story, scenario: game.story ? game.scenario : setup.scenario, patches: game.patches || setup.patches, events: game.events === true,
      custom: game.custom || setup.custom,
      hard: game.hard || setup.hard,
    };
    startOverAsked = false;
    if (game.day === 0) showStart(); // never started: the same map, with the start screen again
    else showWelcomeBack();
  }

  // Clears what the page was showing for the last game, and shows this one.
  function setUpGame(state) {
    game = state;
    flashes = [];
    modelId = null;
    planCars = null;
    risksKnown.clear();
    alerts = [];
    unread = 0;
    trackMode = 'route';
    areasShown = false;
    readyKnown = state.know ? Game.knowTree(state).filter((node) => node.ready).length : 0;
    loupe = null;
    byId('says').hidden = true;
    said = null;
    refreshBadge();
    view.paintLand(game);
    setTool('look');
  }

  // ---- Controls ----

  const controls = IronwayControls.attach(canvas, view, {
    // In Connect mode stations are tapped, so a drag moves the map as usual.
    drawsLines: () => tool === 'track' && !['connect', 'signals'].includes(trackMode) && game.phase === 'playing',
    onTap: tapped,
    onLineStart: startLine,
    onLineMove: moveLine,
    onLineEnd: () => {
      // A wobble that never left its tile plans nothing.
      if (trackMode !== 'remove' && plan.length < 2) plan = planBeforeStroke;
      loupe = null;
      needSheet(); // the line's cost and its Build button
      refreshPanel();
    },
    onLineCancel: () => {
      if (trackMode === 'remove') removal = removalBeforeStroke;
      else plan = planBeforeStroke;
      loupe = null;
      refreshPanel();
    },
    // A held finger: the magnifier shows the tile under it, which letting go will tap.
    onHold: (at) => {
      loupe = at && game.phase === 'playing'
        ? { at: { x: at.exactX, y: at.exactY }, tile: { x: at.x, y: at.y }, pixelX: at.pixelX, pixelY: at.pixelY }
        : null;
    },
    onKey: (key) => {
      if (key === ' ') setPaused(!game.paused);
      else if (key === 'Escape') setTool('look');
      else if (key === '[' || key === ']') {
        const id = neighbourTrain(chosen && chosen.kind === 'train' ? chosen.id : null, key === ']' ? 1 : -1);
        if (id !== null) jumpToTrain(id);
      }
      else return false;
      return true;
    },
  });

  // Turning the phone, resizing the window or leaving the page pauses the game.
  // Nothing else about the state changes, so it carries on from where it was.
  function pauseForAbsence() {
    if (game.phase === 'playing') setPaused(true);
    saveGame();
  }
  // A small change in height alone is the phone's browser bars sliding in or out, not a resize.
  const BARS_SLIDING = 100; // pixels
  let windowSize = { width: window.innerWidth, height: window.innerHeight };
  window.addEventListener('resize', () => {
    const widthChanged = window.innerWidth !== windowSize.width;
    const heightChanged = Math.abs(window.innerHeight - windowSize.height) > BARS_SLIDING;
    windowSize = { width: window.innerWidth, height: window.innerHeight };
    if (widthChanged || heightChanged) pauseForAbsence();
    window.scrollTo(0, 0); // the page never scrolls, but an iPhone can leave it shifted after turning
    view.fit();
  });
  window.addEventListener('orientationchange', () => {
    pauseForAbsence();
    // The new size settles a moment after the turn, so the page is put back at the top then too.
    setTimeout(() => window.scrollTo(0, 0), 300);
  });
  window.addEventListener('pagehide', pauseForAbsence);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseForAbsence();
  });
  // The map also refits when the panel below it opens, closes or changes height,
  // and is painted again at once so it never blinks.
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => guard.attempt('the map', () => {
      view.fit();
      if (game) view.draw(game, showing());
    })).observe(canvas.parentElement);
  }

  // ---- What the map shows on top of the land ----

  // The buttons that lie over the map, as boxes on it, so the names keep clear of them. Measured
  // now and then rather than every frame, since measuring makes the browser lay the page out.
  let buttonsSeen = { at: -1, boxes: [] };
  function buttonBoxes() {
    if (clock - buttonsSeen.at < 0.3 && clock >= buttonsSeen.at) return buttonsSeen.boxes;
    const map = canvas.getBoundingClientRect();
    const boxes = [...document.querySelectorAll('.alerts-badge, .angles, .says, .paused')].filter((each) => !each.hidden).map((each) => {
      const box = each.getBoundingClientRect();
      return { left: box.left - map.left - 3, top: box.top - map.top - 3, right: box.right - map.left + 3, bottom: box.bottom - map.top + 3 };
    });
    buttonsSeen = { at: clock, boxes };
    return boxes;
  }

  function showing() {
    const overlay = { time: clock, flashes, train: chosen && chosen.kind === 'train' ? chosen.id : null };
    if (game.phase !== 'playing') return overlay;
    overlay.loupe = loupe;
    overlay.building = tool === 'track' || tool === 'station'; // the tiles' edges show faintly
    const tilesOf = (places) => places.flatMap((place) => game.map.places[place.id].tiles);
    if (tool === 'track' && trackMode === 'remove' && removal.length > 0) {
      const taking = Game.planRemoval(game, removal);
      overlay.plan = { tiles: removal, bad: taking.ok ? null : taking.tile, removing: true };
    } else if (tool === 'track' && plan.length > 0) {
      const cost = Game.planTrack(game, plan, 'player', trackOptions());
      overlay.plan = { tiles: plan, bad: cost.ok ? null : cost.tile };
    }
    if (tool === 'track' && trackMode === 'connect' && joining !== null) {
      overlay.stops = game.stations.filter((station) => station.id === joining);
    }
    if (tool === 'station' && spot) {
      const preview = Game.stationPreview(game, spot.x, spot.y, 'player', stationSize);
      overlay.catchment = preview.catchment;
      overlay.marks = [{ ...spot, bad: !preview.ok }, ...tilesOf(preview.serves)];
    }
    if (tool === 'train') {
      overlay.stops = route.map((id) => game.stations.find((station) => station.id === id));
    }
    if (tool === 'look' && editing) {
      overlay.stops = editing.stops.map((id) => game.stations.find((station) => station.id === id));
    }
    if (tool === 'look' && chosen && chosen.kind === 'train' && !editing) {
      // The chosen train's stops, numbered, so where it goes shows at a glance.
      const train = game.trains.find((each) => each.id === chosen.id);
      if (train && train.owner === 'player') overlay.stops = train.route.map((id) => game.stations.find((station) => station.id === id));
    }
    if (tool === 'look' && chosen && chosen.kind === 'station') {
      const station = Game.describeStation(game, chosen.id);
      if (station) {
        overlay.catchment = station.catchment; // wider once the station's reach is upgraded
        overlay.marks = tilesOf(station.serves);
      }
    }
    if (tool === 'look' && chosen && chosen.kind === 'place') overlay.marks = game.map.places[chosen.id].tiles;
    if (tool === 'look' && chosen && chosen.kind === 'land') overlay.marks = [{ x: chosen.x, y: chosen.y }];
    overlay.areas = areasShown && Boolean(game.land);
    overlay.following = following;
    overlay.buttons = buttonBoxes();
    return overlay;
  }

  // ---- The loop ----

  let lastTime = null;
  function frame(time) {
    // Ask for the next frame first, and run each part through the guard, so a fault in one part
    // is reported on screen and skipped instead of freezing the clock, the buttons and the map.
    requestAnimationFrame(frame);
    const seconds = lastTime === null ? 0 : Math.min((time - lastTime) / 1000, LONGEST_STEP);
    lastTime = time;
    clock += seconds;

    guard.attempt('the edge scroll', () => controls.edgeScroll(seconds));
    guard.attempt('the game', () => {
      const result = Game.step(game, seconds);
      game = result.state;
      react(result.events);
    });

    if (landChanged) {
      landChanged = false;
      guard.attempt('the land', () => view.paintLand(game));
    }
    for (const flash of flashes) flash.age += seconds;
    flashes = flashes.filter((flash) => flash.age < view.FLASH_SECONDS);

    if (said) {
      said.age += seconds;
      if (said.age >= SAY_SECONDS) {
        byId('says').hidden = true;
        said = null;
      }
    }
    panelAge += seconds;
    if (panelAge >= PANEL_REFRESH && !panelHeld) guard.attempt('the panel', refreshPanel);
    guard.attempt('the top bar', refreshTopBar);
    if (following && chosen && chosen.kind === 'train') {
      guard.attempt('following a train', () => {
        const train = game.trains.find((each) => each.id === chosen.id);
        if (!train) following = false;
        else {
          const at = Game.trainPosition(game, train);
          view.centreOn(at.x + 0.5, at.y + 0.5);
        }
      });
    }
    const drawn = guard.attempt('the map', () => {
      view.draw(game, showing());
      return true;
    }, false);
    if (!drawn) loupe = null; // a magnifier that can't be drawn is put away, so the map comes back
  }

  startUp();
  requestAnimationFrame(frame);
})();
