// The lighting that gives Deep Field's table its depth. The table's fixed parts are painted three
// times: once in colour, once as heights (how far each point stands off the playfield) and once
// as gloss (how shiny it is). This file turns those three pictures into one lit picture: every
// point is shaded by which way its surface faces the light, shiny things get a
// highlight, tall things cast shadows on what is beside them, and corners sit a little darker.
// It is done once when the page opens, not every frame.
// No browser APIs here: it works on plain arrays of pixels, so it runs in Node's tests too.

const DeepFieldLight = (() => {
  // Smooths a field of numbers by averaging each with its neighbours `radius` away, across then down.
  function blur(source, width, height, radius) {
    if (radius < 1) return source;
    const across = new Float32Array(source.length);
    const out = new Float32Array(source.length);
    const span = radius * 2 + 1;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      let sum = 0;
      for (let x = -radius; x <= radius; x += 1) sum += source[row + Math.min(width - 1, Math.max(0, x))];
      for (let x = 0; x < width; x += 1) {
        across[row + x] = sum / span;
        sum += source[row + Math.min(width - 1, x + radius + 1)] - source[row + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let y = -radius; y <= radius; y += 1) sum += across[Math.min(height - 1, Math.max(0, y)) * width + x];
      for (let y = 0; y < height; y += 1) {
        out[y * width + x] = sum / span;
        sum += across[Math.min(height - 1, y + radius + 1) * width + x] - across[Math.max(0, y - radius) * width + x];
      }
    }
    return out;
  }

  // Lights a picture. `job` has:
  //   width, height   the picture's size in pixels
  //   colour          its colours, 4 bytes a pixel (red, green, blue, alpha)
  //   heights         4 bytes a pixel; red is the height, 0 to 255
  //   gloss           4 bytes a pixel; red is how strong the highlight is, green how metallic
  //   tall            how many pixels high a height of 255 is
  //   soften          how far to smooth the heights, in pixels (rounds off the steps they were painted in)
  //   sun             { x, y, z } the way to the light, the same everywhere (z is up off the table)
  //   pool            optional { x, y, reach, edge }: the light is fullest at x, y and falls away
  //                   to `edge` of that at `reach` pixels off, like a lamp hung over the middle
  //   ambient         light that reaches everywhere, 0 to 1
  // It gives back the lit colours, 4 bytes a pixel, with the same alpha as `colour`.
  function shade(job) {
    const { width, height, colour, heights, gloss, pool } = job;
    const count = width * height;
    const ambient = job.ambient === undefined ? 0.38 : job.ambient;
    let field = new Float32Array(count);
    const scale = job.tall / 255;
    for (let i = 0; i < count; i += 1) field[i] = heights[i * 4] * scale;
    const soften = Math.max(0, Math.round(job.soften || 0));
    if (soften > 0) field = blur(blur(field, width, height, soften), width, height, soften);
    const wide = blur(field, width, height, Math.max(2, soften * 4));

    // The way to the light, and the way halfway between it and the eye looking straight down.
    const sunLength = Math.hypot(job.sun.x, job.sun.y, job.sun.z);
    const lx = job.sun.x / sunLength;
    const ly = job.sun.y / sunLength;
    const lz = job.sun.z / sunLength;
    const halfLength = Math.hypot(lx, ly, lz + 1);
    const hx = lx / halfLength;
    const hy = ly / halfLength;
    const hz = (lz + 1) / halfLength;
    const level = lz; // how much light a flat part of the table gets, so that it comes out as painted
    const flat = Math.hypot(lx, ly);
    const sx = flat > 0 ? lx / flat : 0;
    const sy = flat > 0 ? ly / flat : 0;
    const rise = flat > 0 ? lz / flat : 0; // how fast a ray toward the light climbs

    const out = new Uint8ClampedArray(count * 4);
    const steps = 12;
    const stride = Math.max(1, job.tall / 14); // how far apart the shadow is tested, toward the lamp
    for (let y = 0; y < height; y += 1) {
      const up = y > 0 ? -width : 0;
      const down = y < height - 1 ? width : 0;
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        const o = i * 4;
        if (colour[o + 3] === 0) continue;
        const here = field[i];
        // Which way the surface faces, from the slope of the heights round it.
        let nx = -(field[i + (x < width - 1 ? 1 : 0)] - field[i - (x > 0 ? 1 : 0)]) * 0.5;
        let ny = -(field[i + down] - field[i + up]) * 0.5;
        const nl = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= nl;
        ny *= nl;
        const nz = nl;
        const facing = Math.max(0, nx * lx + ny * ly + nz * lz) / level;

        // Is something taller in the way of the light? Walk toward it and see.
        let lit = 1;
        if (flat > 0) {
          for (let s = 1; s <= steps; s += 1) {
            const far = s * stride;
            const px = Math.round(x + sx * far);
            const py = Math.round(y + sy * far);
            if (px < 0 || py < 0 || px >= width || py >= height) break;
            const over = field[py * width + px] - (here + far * rise);
            if (over > 0) {
              const shade = 1 - Math.min(1, over / (stride * 0.9));
              if (shade < lit) lit = shade;
              if (lit <= 0) break;
            }
          }
        }
        // Corners and feet of walls: darker where the ground round a point is higher than it.
        const sunk = wide[i] - here;
        const open = sunk > 0 ? 1 - Math.min(0.42, sunk * 0.09) : 1;

        // The highlight: strongest where the surface mirrors the light toward the eye above.
        const mirror = Math.max(0, nx * hx + ny * hy + nz * hz);
        const strength = gloss[o] / 255;
        const metal = gloss[o + 1] / 255;
        const m2 = mirror * mirror;
        const m8 = m2 * m2 * m2 * m2;
        const m32 = m8 * m8 * m8 * m8;
        const glint = (m32 * m32 * 0.9 + m8 * 0.16) * strength * (0.25 + 0.75 * lit);

        let light = (ambient + (1 - ambient) * facing * (0.3 + 0.7 * lit)) * open;
        if (pool) {
          const off = Math.min(1, Math.hypot(x - pool.x, y - pool.y) / pool.reach);
          light *= 1 - (1 - pool.edge) * off * off * (3 - 2 * off);
        }
        for (let c = 0; c < 3; c += 1) {
          const base = colour[o + c];
          // A metal's highlight takes the metal's own colour; anything else glints white.
          const tint = 255 * (1 - metal) + Math.min(255, base * 1.7 + 40) * metal;
          out[o + c] = base * light + tint * glint;
        }
        out[o + 3] = colour[o + 3];
      }
    }
    return out;
  }

  return { shade, blur };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldLight;
}
