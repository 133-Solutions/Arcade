// Ironway's map: a grid of flat land, hills and rivers, with towns and industries on it.
// Made from a seed, so the same seed always gives the same map. The map never changes during a game.
// No browser APIs here.

const IronwayMap = (() => {
  const Random = typeof module !== 'undefined' ? require('./random.js') : IronwayRandom;

  const WIDTH = 32; // tiles; taller than wide, to fill a phone held upright
  const HEIGHT = 48;
  // The sizes a map can be. Bigger maps keep the same spread of towns, industries, hills and
  // rivers, so there are more of each. Standard is the map the game has always had.
  const SIZES = {
    standard: { name: 'Standard', width: WIDTH, height: HEIGHT },
    large: { name: 'Large', width: 48, height: 72 },
    huge: { name: 'Huge', width: 64, height: 96 },
  };
  const SIZE_IDS = ['standard', 'large', 'huge'];
  const TOWN_CELL = { width: 16, height: 12 }; // each town gets a patch of the map this big
  const CATCHMENT = 2; // a station serves every place within this many tiles, corners included
  const TOWN_SIZES = [3, 3, 2, 2, 2, 1, 1, 1]; // one town per eighth of the map
  const TOWN_FOOTPRINTS = { 1: [2, 1], 2: [2, 2], 3: [3, 2] }; // tiles across and down, by size
  const TOWN_SPACING = 5; // tiles between one town and the next, at least
  const INDUSTRIES = [
    // Makers first, so the mills and steelworks can be put within reach of one.
    { kind: 'farm', count: 5 },
    { kind: 'mine', count: 4 },
    { kind: 'mill', count: 3, near: 'farm' },
    { kind: 'steelworks', count: 3, near: 'mine' },
  ];
  const INDUSTRY_SPACING = 3; // tiles between an industry and any other place, at least
  const REACH = { nearest: 5, furthest: 18 }; // how far a mill sits from a farm, in tiles
  const NAME_STARTS = ['Ash', 'Bram', 'Cold', 'Dun', 'Elm', 'Fen', 'Glen', 'Hart', 'Kel', 'Lang',
    'Mar', 'Nor', 'Oak', 'Pen', 'Red', 'Stan', 'Thorn', 'Wil', 'Yar', 'Bex', 'Cor', 'Hol', 'Lin',
    'Mos', 'Rav', 'Sel', 'Tor', 'Whit', 'Wex', 'Brook', 'Crow', 'Eld', 'Fair', 'Gold', 'Hazel'];
  const NAME_ENDS = ['ford', 'by', 'ton', 'wick', 'ham', 'mere', 'field', 'stead', 'combe', 'well',
    'dale', 'holt', 'worth', 'mouth', 'ley'];
  const KIND_NAMES = { farm: 'Farm', mine: 'Mine', mill: 'Mill', steelworks: 'Steelworks' };

  function index(map, x, y) {
    return y * map.width + x;
  }

  function inside(map, x, y) {
    return x >= 0 && y >= 0 && x < map.width && y < map.height;
  }

  function terrainAt(map, x, y) {
    return map.terrain[index(map, x, y)];
  }

  // The town or industry standing on a tile, or null.
  function placeAt(map, x, y) {
    const id = map.placeOn[index(map, x, y)];
    return id === -1 ? null : map.places[id];
  }

  // Tiles apart, going only up, down, left and right, as track does.
  function distance(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  // Tiles apart when corners count as one step. A station's catchment is measured this way,
  // which makes it a square.
  function squareDistance(a, b) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  // How far a point is from the nearest tile of a place.
  function distanceToPlace(place, point, measure = distance) {
    return Math.min(...place.tiles.map((tile) => measure(tile, point)));
  }

  // Every place with a tile inside the catchment of a station at (x, y).
  // `reach` is how many tiles the catchment stretches; an upgraded station reaches further.
  function placesInCatchment(map, x, y, reach = CATCHMENT) {
    return map.places.filter((place) => distanceToPlace(place, { x, y }, squareDistance) <= reach);
  }

  // An all-flat map with nothing on it.
  function blank(width, height) {
    return {
      width,
      height,
      terrain: new Array(width * height).fill('flat'),
      places: [],
      placeOn: new Array(width * height).fill(-1), // which place stands on each tile, or -1
    };
  }

  // Puts a town or industry on the map. Towns may cover several tiles; (x, y) is the first.
  function addPlace(map, { kind, name, x, y, size = 1, tiles }) {
    const place = {
      id: map.places.length,
      kind,
      name: name || `${kind} ${map.places.length}`,
      x,
      y,
      size, // a town's starting size; industries are all size 1
      tiles: tiles || [{ x, y }],
    };
    map.places.push(place);
    for (const tile of place.tiles) map.placeOn[index(map, tile.x, tile.y)] = place.id;
    return place;
  }

  // A small map written out by hand, for tests: each row is a string, one letter per tile.
  // '.' is flat, 'h' is a hill and '~' is river. Places are listed separately.
  function handmade(rows, places = []) {
    const map = blank(rows[0].length, rows.length);
    const letters = { '.': 'flat', h: 'hill', '~': 'river' };
    rows.forEach((row, y) => {
      [...row].forEach((letter, x) => {
        map.terrain[index(map, x, y)] = letters[letter];
      });
    });
    for (const place of places) addPlace(map, place);
    return map;
  }

  // Rough round patches of hills.
  // How many times bigger than a standard map this one is.
  function scale(map) {
    return (map.width * map.height) / (WIDTH * HEIGHT);
  }

  function addHills(map, dice) {
    const patches = dice.between(Math.round(8 * scale(map)), Math.round(10 * scale(map)));
    for (let patch = 0; patch < patches; patch += 1) {
      const centre = { x: dice.whole(map.width), y: dice.whole(map.height) };
      const radius = dice.between(2, 4);
      for (let y = centre.y - radius; y <= centre.y + radius; y += 1) {
        for (let x = centre.x - radius; x <= centre.x + radius; x += 1) {
          if (!inside(map, x, y)) continue;
          const away = Math.hypot(x - centre.x, y - centre.y);
          if (away <= radius - 1 || (away <= radius && dice.random() < 0.6)) {
            map.terrain[index(map, x, y)] = 'hill';
          }
        }
      }
    }
  }

  // A river wanders from one edge toward the other. `along` is the axis it flows down.
  // Each sideways step also fills the corner, so the only way across is a bridge.
  // A second river stops where it meets the first.
  function addRiver(map, dice, along) {
    const length = along === 'y' ? map.height : map.width;
    const breadth = along === 'y' ? map.width : map.height;
    const wet = (step, across) => {
      const tile = along === 'y' ? index(map, across, step) : index(map, step, across);
      const wasRiver = map.terrain[tile] === 'river';
      map.terrain[tile] = 'river';
      return wasRiver;
    };
    let across = dice.between(6, breadth - 7);
    for (let step = 0; step < length; step += 1) {
      if (wet(step, across) && along === 'x') return;
      if (dice.random() < 0.45) {
        let turn = dice.random() < 0.5 ? -1 : 1;
        if (across + turn < 2 || across + turn > breadth - 3) turn = -turn;
        across += turn;
        if (wet(step, across) && along === 'x') return;
      }
    }
  }

  function addRivers(map, dice) {
    addRiver(map, dice, 'y');
    if (dice.random() < 0.6) addRiver(map, dice, 'x');
    if (scale(map) >= 2 && dice.random() < 0.6) addRiver(map, dice, 'y'); // a big map can have a third
  }

  const nameFrom = (dice) => dice.pick(NAME_STARTS) + dice.pick(NAME_ENDS);

  // A name no other place on the map has.
  function freshName(map, dice) {
    for (;;) {
      const name = dice.pick(NAME_STARTS) + dice.pick(NAME_ENDS);
      if (!map.places.some((place) => place.name.startsWith(name))) return name;
    }
  }

  // True when every tile is on land, on the map away from its edge, and far enough from other places.
  function roomFor(map, tiles, spacing) {
    return tiles.every((tile) => tile.x >= 1 && tile.y >= 1
      && tile.x < map.width - 1 && tile.y < map.height - 1
      && terrainAt(map, tile.x, tile.y) !== 'river'
      && map.places.every((place) => distanceToPlace(place, tile, squareDistance) >= spacing));
  }

  // One town in each patch of the map (two across and four down on a standard map), so they spread out.
  function addTowns(map, dice) {
    const across = Math.max(1, Math.round(map.width / TOWN_CELL.width));
    const down = Math.max(1, Math.round(map.height / TOWN_CELL.height));
    const cell = { width: map.width / across, height: map.height / down };
    const sizes = dice.shuffle(Array.from({ length: across * down }, (_, number) => TOWN_SIZES[number % TOWN_SIZES.length]));
    sizes.forEach((size, number) => {
      const left = Math.floor((number % across) * cell.width);
      const top = Math.floor(Math.floor(number / across) * cell.height);
      const [wide, tall] = TOWN_FOOTPRINTS[size];
      for (let attempt = 0; attempt < 80; attempt += 1) {
        const x = left + dice.whole(Math.floor(cell.width) - wide + 1);
        const y = top + dice.whole(Math.floor(cell.height) - tall + 1);
        const tiles = [];
        for (let dy = 0; dy < tall; dy += 1) {
          for (let dx = 0; dx < wide; dx += 1) tiles.push({ x: x + dx, y: y + dy });
        }
        if (!roomFor(map, tiles, TOWN_SPACING)) continue;
        // Towns stand on level ground.
        for (const tile of tiles) map.terrain[index(map, tile.x, tile.y)] = 'flat';
        addPlace(map, { kind: 'town', name: freshName(map, dice), x, y, size, tiles });
        return;
      }
    });
  }

  // Farms, mines, mills and steelworks, one tile each. Mines go on hills where they can.
  // A mill is kept within reach of a farm, and a steelworks of a mine, so each chain can be built.
  function addIndustries(map, dice) {
    for (const { kind, count, near } of INDUSTRIES) {
      for (let number = 0; number < Math.round(count * scale(map)); number += 1) {
        for (let attempt = 0; attempt < 400; attempt += 1) {
          const tile = { x: dice.whole(map.width), y: dice.whole(map.height) };
          const careful = attempt < 300; // after many tries, take any free spot
          if (!roomFor(map, [tile], INDUSTRY_SPACING)) continue;
          const terrain = terrainAt(map, tile.x, tile.y);
          if (careful && (kind === 'mine') !== (terrain === 'hill')) continue;
          if (careful && near) {
            const makers = map.places.filter((place) => place.kind === near);
            const closest = Math.min(...makers.map((place) => distance(place, tile)));
            if (closest < REACH.nearest || closest > REACH.furthest) continue;
          }
          addPlace(map, { kind, name: `${freshName(map, dice)} ${KIND_NAMES[kind]}`, ...tile });
          break;
        }
      }
    }
  }

  // The whole map for a seed and a size.
  function generate(seed, sizeId = 'standard') {
    const dice = Random.from(seed);
    const size = SIZES[sizeId] || SIZES.standard;
    const map = blank(size.width, size.height);
    addHills(map, dice);
    addRivers(map, dice);
    addTowns(map, dice);
    addIndustries(map, dice);
    return map;
  }

  return {
    WIDTH, HEIGHT, CATCHMENT, SIZES, SIZE_IDS,
    nameFrom, generate, blank, addPlace, handmade,
    index, inside, terrainAt, placeAt, distance, squareDistance, distanceToPlace, placesInCatchment,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayMap;
}
