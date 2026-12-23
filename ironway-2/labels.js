// Where a place's name goes on the map: beside the place, clear of the track and its trains, the
// buttons over the map and the other names. It only works with boxes on the screen, so it can be
// tested without a page. A box is { left, top, right, bottom }.

const IronwayLabels = (() => {
  const GAP = 3; // pixels between a place and its name
  const EDGE = 5; // and between a name and the map's edge
  const STAY = 0.4; // how much better another spot must be before a name moves to it

  // The part of a box that another one covers, from 0 to 1.
  function covered(box, by) {
    const across = Math.min(box.right, by.right) - Math.max(box.left, by.left);
    const down = Math.min(box.bottom, by.bottom) - Math.max(box.top, by.top);
    if (across <= 0 || down <= 0) return 0;
    return (across * down) / ((box.right - box.left) * (box.bottom - box.top));
  }

  // The spots a name may take, best first: under the place, over it, at its sides, and, for a town
  // big enough, across its own roofs.
  function spots(place, wide, tall, inside) {
    const middle = (place.left + place.right - wide) / 2;
    const level = (place.top + place.bottom - tall) / 2;
    const list = [
      [middle, place.bottom + GAP], [middle, place.top - GAP - tall],
      [place.right + GAP, level], [place.left - GAP - wide, level],
      [place.left, place.bottom + GAP], [place.right - wide, place.bottom + GAP],
      [place.left, place.top - GAP - tall], [place.right - wide, place.top - GAP - tall],
    ];
    if (inside) list.push([middle, place.bottom - tall - 1], [middle, level], [middle, place.top + 1]);
    return list.map(([left, top]) => ({ left, top, right: left + wide, bottom: top + tall }));
  }

  // Picks a spot. `keep` holds boxes a name must never cover, `avoid` ones it had better not.
  // `last` is the number of the spot it had, so a name doesn't hop about as the map moves.
  // Gives { spot, box }, or null where every spot is taken, unless it `must` be shown.
  function choose({ place, wide, tall, inside = false, screen, keep, avoid = [], last = null, must = false }) {
    let best = null;
    let stayed = null;
    spots(place, wide, tall, inside).forEach((wanted, spot) => {
      // Slid back onto the screen if the place is at its edge.
      const slide = (from, to, least, most) => (from < least ? least - from : to > most ? most - to : 0);
      const dx = slide(wanted.left, wanted.right, EDGE, screen.width - EDGE);
      const dy = slide(wanted.top, wanted.bottom, EDGE, screen.height - EDGE);
      const box = { left: wanted.left + dx, top: wanted.top + dy, right: wanted.right + dx, bottom: wanted.bottom + dy };
      const blocked = keep.reduce((sum, each) => sum + covered(box, each), 0);
      const cost = spot * 0.12 + (Math.abs(dx) + Math.abs(dy)) / 40 + blocked * 20
        + avoid.reduce((sum, each) => sum + covered(box, each), 0);
      if (blocked > 0 && !must) return;
      const found = { spot, box, cost };
      if (!best || cost < best.cost) best = found;
      if (spot === last) stayed = found;
    });
    return stayed && stayed.cost < best.cost + STAY ? stayed : best;
  }

  return { choose, covered };
})();

if (typeof module !== 'undefined') module.exports = IronwayLabels;
