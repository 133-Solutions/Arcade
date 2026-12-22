// Ironway's shaders: the small programs the phone's graphics chip runs to light the map.
//   ground  - grass, crags, fields, river and snow, all in one pass
//   solid   - everything built out of corners by sculpt.js, standing still or moving
//   depth   - the same things seen from the sun, to find what lies in shadow
//   puff    - steam, smoke, dust and the glow of lamps
// They hold no rules.

const IronwayShaders = (() => {
  // Where a spot on the map lands on the screen. The ground keeps its square tiles; height
  // lifts a thing up the screen, and whatever is nearer the viewer hides what is behind it.
  const VIEW = `
    uniform vec4 u_view;   // the camera's left and top, and tiles to screen, across and down
    uniform vec2 u_depth;  // the farthest depth in view, and one over the range
    const float LIFT = 0.72;
    vec4 toScreen(vec3 p) {
      float across = (p.x - u_view.x) * u_view.z - 1.0;
      float down = 1.0 - ((p.y - u_view.y) - p.z * LIFT) * u_view.w;
      float near = (p.y - u_view.y) * 1.037 + p.z * 0.694;
      return vec4(across, down, 1.0 - 2.0 * (near - u_depth.x) * u_depth.y, 1.0);
    }
  `;

  const HEAD = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
  `;

  const LIGHT = `
    uniform vec3 u_sunWay;    // toward the sun, or the moon at night
    uniform vec3 u_sunLight;
    uniform vec3 u_skyLight;
    uniform vec3 u_groundLight;
    uniform float u_time;
    uniform float u_night;
    uniform float u_snow;
    uniform float u_glow;     // how bright the picture is developed
    uniform mat4 u_shadowMat;
    uniform sampler2D u_shadow;
    uniform sampler2D u_noise;
    uniform vec4 u_shadowSize; // texels across, one over that, and two small margins against false shadows
    uniform vec4 u_edge;       // the middle of the picture and one over its half size, in pixels
    const vec3 EYE = vec3(0.0, 0.72, 0.694);

    float shadowAt(vec2 at, float depth) {
      vec4 held = texture2D(u_shadow, at);
      return step(depth, dot(held, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)));
    }
    float smoothShadow(vec2 at, float depth) {
      vec2 cell = at * u_shadowSize.x - 0.5;
      vec2 f = fract(cell);
      vec2 base = (floor(cell) + 0.5) * u_shadowSize.y;
      float s = u_shadowSize.y;
      float a = shadowAt(base, depth);
      float b = shadowAt(base + vec2(s, 0.0), depth);
      float c = shadowAt(base + vec2(0.0, s), depth);
      float d = shadowAt(base + vec2(s, s), depth);
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float sunlit(vec3 p, vec3 n) {
      vec4 q = u_shadowMat * vec4(p + n * u_shadowSize.w, 1.0);
      vec3 at = q.xyz * 0.5 + 0.5;
      if (at.x < 0.005 || at.y < 0.005 || at.x > 0.995 || at.y > 0.995 || at.z > 0.999) return 1.0;
      float depth = at.z - u_shadowSize.z;
      #ifdef SOFT
      float s = u_shadowSize.y * 0.9;
      return 0.25 * (smoothShadow(at.xy + vec2(-s, -s * 0.4), depth) + smoothShadow(at.xy + vec2(s * 0.4, -s), depth)
        + smoothShadow(at.xy + vec2(s, s * 0.4), depth) + smoothShadow(at.xy + vec2(-s * 0.4, s), depth));
      #else
      return smoothShadow(at.xy, depth);
      #endif
    }
    // Slow cloud shadows sliding over the land.
    float cloudShade(vec2 p) {
      float cloud = texture2D(u_noise, p * 0.021 + vec2(u_time * 0.0042, u_time * 0.0021)).r;
      return mix(1.0, 1.0 - smoothstep(0.5, 0.68, cloud) * 0.5, 1.0 - u_night);
    }
    vec3 daylight(vec3 n, float lit) {
      float up = n.z * 0.5 + 0.5;
      return u_sunLight * max(0.0, dot(n, u_sunWay)) * lit + mix(u_groundLight, u_skyLight, up);
    }
    vec3 develop(vec3 c) {
      c *= u_glow;
      c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
      vec2 off = (gl_FragCoord.xy - u_edge.xy) * u_edge.zw;
      c *= 1.0 - 0.16 * dot(off, off);
      return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
    }
    vec3 ink(vec3 c) { return c * c * (c * 0.305 + 0.682) + c * 0.0125; } // sRGB to light
  `;

  const GROUND_VERTEX = `
    precision highp float;
    attribute vec3 a_place;
    attribute vec4 a_facing;  // xyz the way it faces, w unused
    attribute vec4 a_land;    // hilliness, distance to the river, cleared by track, built on
    attribute vec4 a_extra;   // farm field, chance, flow x, flow y
    ${VIEW}
    varying vec3 v_place;
    varying vec3 v_facing;
    varying vec4 v_land;
    varying vec4 v_extra;
    void main() {
      v_place = a_place;
      v_facing = a_facing.xyz;
      v_land = a_land;
      v_extra = vec4(a_extra.xy, a_extra.zw * 2.0 - 1.0);
      gl_Position = toScreen(a_place);
    }
  `;

  const GROUND_FRAGMENT = `${HEAD}
    varying vec3 v_place;
    varying vec3 v_facing;
    varying vec4 v_land;
    varying vec4 v_extra;
    uniform vec3 u_grassA;
    uniform vec3 u_grassB;
    uniform vec3 u_grassC;
    uniform vec3 u_cropA;
    uniform vec3 u_cropB;
    uniform float u_flowers;
    uniform float u_ice;
    uniform vec2 u_grid;    // how strong the tile lines are, and how wide a pixel is in tiles
    ${LIGHT}

    vec3 skyColour(vec3 way) {
      float up = clamp(way.z, 0.0, 1.0);
      return mix(u_skyLight * 1.5 + u_sunLight * 0.06, u_skyLight * 0.75, up);
    }

    vec3 water(vec2 p, float away, vec2 flow, float lit) {
      // The ripples ride the current: two copies slide along it, fading in and out in turn, so
      // the pattern never stretches out of shape.
      float beat = u_time * 0.35;
      float one = fract(beat);
      float two = fract(beat + 0.5);
      float turn = abs(one * 2.0 - 1.0);
      vec4 a = texture2D(u_noise, p * 0.42 - flow * one * 0.16);
      vec4 b = texture2D(u_noise, p * 0.42 + 0.37 - flow * two * 0.16);
      vec4 fine = texture2D(u_noise, p * 1.3 - flow * u_time * 0.05);
      vec2 tilt = mix(a.ba, b.ba, turn) * 2.0 - 1.0 + (fine.ba * 2.0 - 1.0) * 0.6;
      vec3 n = normalize(vec3(tilt * 0.2 * (1.0 - u_ice * 0.8), 1.0));
      float deep = clamp(1.0 - away / 0.4, 0.0, 1.0);
      vec3 body = mix(vec3(0.075, 0.27, 0.30), vec3(0.012, 0.085, 0.155), smoothstep(0.0, 0.85, deep));
      body *= (u_skyLight * 1.1 + u_sunLight * (0.25 + 0.5 * lit));
      vec3 back = reflect(-EYE, n);
      float glance = 0.045 + 0.95 * pow(1.0 - max(0.0, dot(n, EYE)), 4.0);
      float cloud = texture2D(u_noise, p * 0.05 + back.xy * 0.22 + u_time * 0.004).r;
      vec3 c = mix(body, skyColour(back) * (0.8 + smoothstep(0.4, 0.8, cloud) * 0.5), clamp(glance * 1.5, 0.0, 0.6));
      float glint = pow(max(0.0, dot(n, normalize(u_sunWay + EYE))), 260.0);
      c += u_sunLight * glint * lit * 3.2;
      // Foam where the water works along its banks, and here and there in the stream.
      float lace = mix(a.r, b.r, turn);
      float foam = smoothstep(0.335, 0.405, away + (lace - 0.5) * 0.1) * (0.35 + 0.4 * fine.r);
      foam += smoothstep(0.88, 1.0, fine.g * 0.6 + lace * 0.5) * 0.1;
      vec3 white = (u_skyLight * 0.9 + u_sunLight * 0.75 * lit);
      c = mix(c, white, foam * (1.0 - u_ice * 0.5));
      // Ice creeping out from the banks in winter.
      float ice = u_ice * smoothstep(0.12, 0.3, away + (fine.r - 0.5) * 0.2);
      return mix(c, white * vec3(0.72, 0.82, 0.9), ice * 0.85);
    }

    void main() {
      vec2 p = v_place.xy;
      float away = v_land.y * 1.6;
      vec4 broad = texture2D(u_noise, p * 0.037);
      vec4 patches = texture2D(u_noise, p * 0.17 + 0.3);
      vec4 grain = texture2D(u_noise, p * 0.9);
      vec4 fine = texture2D(u_noise, p * 3.1);
      float edge = away + (patches.g - 0.5) * 0.05;
      vec3 n = normalize(v_facing);
      float lit = sunlit(v_place, n);
      float cloud = cloudShade(p);
      lit *= cloud;
      vec2 line = abs(fract(p + 0.5) - 0.5);
      float seam = (1.0 - smoothstep(u_grid.y * 0.5, u_grid.y * 1.5, min(line.x, line.y))) * u_grid.x;
      if (edge < 0.4) {
        gl_FragColor = vec4(develop(mix(water(p, edge, v_extra.zw, lit), vec3(0.8), seam * 0.6)), 1.0);
        return;
      }
      float hill = v_land.x;
      float steep = 1.0 - n.z;
      // Fine bumps, so the light plays over the turf and the stone.
      float rough = smoothstep(0.25, 0.75, hill);
      vec2 bump = (fine.ba * 2.0 - 1.0) * mix(0.16, 0.5, rough) + (grain.ba * 2.0 - 1.0) * mix(0.1, 0.45, rough);
      n = normalize(n + vec3(bump, 0.0));

      vec3 grass = mix(u_grassA, u_grassB, smoothstep(0.3, 0.7, broad.r * 0.55 + patches.r * 0.45));
      grass = mix(grass, u_grassC, smoothstep(0.52, 0.72, broad.g) * 0.6);
      grass *= 0.72 + 0.56 * (fine.r * 0.6 + grain.g * 0.4);
      // Wild flowers, in drifts of little dots.
      vec2 spot = p * 12.0;
      vec4 luck = texture2D(u_noise, (floor(spot) + 0.5) * 0.0371);
      float petal = 1.0 - smoothstep(0.08, 0.17, length(fract(spot) - 0.5 + clamp((luck.ba - 0.5) * 1.2, -0.3, 0.3)));
      float bloom = petal * step(0.7, luck.r) * smoothstep(0.5, 0.62, patches.g) * u_flowers;
      grass = mix(grass, mix(vec3(0.72, 0.5, 0.06), vec3(0.6, 0.3, 0.45), step(0.5, broad.g)), bloom * 0.85);

      // Hills: heather and scree low down, banded stone where it is steep or high.
      vec3 heath = mix(vec3(0.17, 0.155, 0.06), vec3(0.235, 0.17, 0.095), patches.r) * (0.75 + 0.5 * fine.r);
      float band = 0.5 + 0.5 * sin(v_place.z * 46.0 + grain.r * 7.0);
      vec3 stone = mix(vec3(0.21, 0.185, 0.155), vec3(0.37, 0.325, 0.265), band * 0.55 + fine.r * 0.45);
      float stony = smoothstep(0.17, 0.42, steep + (grain.r - 0.5) * 0.22) * smoothstep(0.2, 0.5, hill);
      stony = max(stony, smoothstep(0.62, 0.9, v_place.z + (grain.g - 0.5) * 0.35));
      vec3 c = mix(grass, heath, smoothstep(0.18, 0.62, hill + (patches.g - 0.5) * 0.3) * 0.88);
      c = mix(c, stone, stony);

      // Ploughed fields round the farms, each with rows of its own.
      vec2 inField = abs(fract(p) - 0.5);
      float rim = max(inField.x, inField.y) + (grain.g - 0.5) * 0.03;
      float field = step(0.02, v_extra.x) * (1.0 - smoothstep(0.435, 0.455, rim));
      if (field > 0.0) {
        float kind = texture2D(u_noise, (floor(p) + 0.5) * 0.0713).r;
        float which = step(0.5, kind);
        float along = mix(p.x, p.y, which);
        float row = 0.5 + 0.5 * sin(along * 75.4 + (grain.r - 0.5) * 1.5);
        vec3 crop = mix(u_cropA, u_cropB, which * 0.9) * (0.5 + 0.55 * row) * (0.7 + 0.6 * grain.r);
        crop *= 0.62 + 0.38 * smoothstep(0.45, 0.37, rim);
        c = mix(c, crop, field);
        float lean = cos(along * 75.4) * 0.3 * field;
        n = normalize(n + vec3(lean * (1.0 - which), lean * which, 0.0));
      }
      // Trodden earth beside the track, setts in the towns, and sand along the river.
      vec3 earth = mix(vec3(0.22, 0.165, 0.105), vec3(0.32, 0.25, 0.165), fine.r * 0.6 + grain.g * 0.4);
      c = mix(c, earth, smoothstep(0.72, 1.0, v_land.z + (grain.r - 0.5) * 0.4) * 0.75);
      vec2 sett = abs(fract(p * vec2(9.0, 14.0) + vec2(0.5 * step(0.5, fract(p.y * 7.0)), 0.0)) - 0.5);
      vec3 paving = mix(vec3(0.42, 0.37, 0.30), vec3(0.34, 0.30, 0.25), grain.r) * (0.88 + 0.12 * step(max(sett.x, sett.y), 0.44));
      float built = smoothstep(0.45, 0.62, v_land.w + (grain.g - 0.5) * 0.25);
      c = mix(c, paving, built * 0.9);
      vec3 sand = mix(vec3(0.42, 0.34, 0.215), vec3(0.3, 0.235, 0.15), fine.r);
      float bank = 1.0 - smoothstep(0.42, 0.56, edge + (grain.r - 0.5) * 0.12);
      c = mix(c, sand, bank * 0.9);
      c *= mix(0.55, 1.0, smoothstep(0.4, 0.44, edge)); // wet at the very edge

      // Snow lies thick on the hilltops and thin on the fields, and not where it is steep,
      // trodden or built on.
      float cover = u_snow * (0.5 + 1.35 * smoothstep(0.1, 0.5, v_place.z)) + (patches.r - 0.5) * 0.42 + (broad.g - 0.5) * 0.3 + (grain.r - 0.5) * 0.14 + (fine.r - 0.5) * 0.2
        - steep * 0.8 - v_land.z * 0.25 - built * 0.2 - bank * 0.3;
      float snow = smoothstep(0.12, 0.85, cover) * smoothstep(0.0, 0.2, u_snow);
      c = mix(c, vec3(0.52, 0.57, 0.66) * (0.86 + 0.2 * fine.r + 0.12 * grain.g), snow);

      vec3 light = daylight(n, lit);
      c *= light;

      c = mix(c, mix(vec3(0.9), vec3(0.03), snow), seam);
      gl_FragColor = vec4(develop(c), 1.0);
    }
  `;

  // Placing a corner of something built: where it stands, or, for the moving models, where each
  // copy of it is, which way it points and how it leans.
  const PLACING = `
    attribute vec3 a_place;
    attribute vec3 a_facing;
    attribute float a_mat;
    #ifdef MOVING
    attribute vec4 a_where;   // x, y, z and how far round its wheels are
    attribute vec4 a_turn;    // cosine and sine of its heading, its lean, its size
    #endif
    uniform float u_time;
    uniform float u_bare;     // how bare the trees are
    vec3 placed;
    vec3 facing;
    void place() {
      placed = a_place;
      facing = a_facing;
      #ifdef MOVING
        if (a_mat > 8.5 && a_mat < 9.5) placed += vec3(sin(a_where.w), 0.0, cos(a_where.w)) * 0.026;
        #ifdef SPUN
          float c = cos(a_where.w);
          float s = sin(a_where.w);
          placed.xz = vec2(placed.x * c - placed.z * s, placed.x * s + placed.z * c);
          facing.xz = vec2(facing.x * c - facing.z * s, facing.x * s + facing.z * c);
        #endif
        placed *= a_turn.w;
        placed.z += placed.x * a_turn.z;
        placed.xy = vec2(placed.x * a_turn.x - placed.y * a_turn.y, placed.x * a_turn.y + placed.y * a_turn.x);
        facing.xy = vec2(facing.x * a_turn.x - facing.y * a_turn.y, facing.x * a_turn.y + facing.y * a_turn.x);
        placed += a_where.xyz;
      #else
        if (a_mat > 0.5 && a_mat < 2.5) {
          if (a_mat < 1.5) placed -= facing * 0.045 * u_bare;
          float gust = sin(u_time * 1.3 + placed.x * 1.7 + placed.y * 0.9) * 0.5 + sin(u_time * 2.9 + placed.x * 3.1 - placed.y * 2.3) * 0.3;
          placed.x += gust * 0.008;
        } else if (a_mat > 5.5 && a_mat < 6.5) {
          placed.x += sin(u_time * 1.9 + placed.x * 6.0 + placed.y * 3.0) * 0.012 * facing.z;
        }
      #endif
    }
  `;

  const SOLID_VERTEX = `
    precision highp float;
    ${PLACING}
    attribute vec4 a_colour;
    #ifdef MOVING
    attribute vec4 a_paint;
    varying vec4 v_paint;
    #endif
    ${VIEW}
    varying vec3 v_place;
    varying vec3 v_facing;
    varying vec4 v_colour;
    varying float v_mat;
    void main() {
      place();
      v_place = placed;
      v_facing = facing;
      v_colour = a_colour;
      v_mat = a_mat;
      #ifdef MOVING
      v_paint = a_paint;
      #endif
      gl_Position = toScreen(placed);
    }
  `;

  const SOLID_FRAGMENT = `${HEAD}
    varying vec3 v_place;
    varying vec3 v_facing;
    varying vec4 v_colour;
    varying float v_mat;
    #ifdef MOVING
    varying vec4 v_paint;
    #endif
    uniform vec3 u_leafA;
    uniform vec3 u_leafB;
    uniform vec3 u_leafC;
    uniform vec3 u_pineA;
    uniform float u_bare;
    uniform vec3 u_cropTint;
    ${LIGHT}
    void main() {
      vec3 n = normalize(v_facing);
      vec3 base = ink(v_colour.rgb);
      float chance = v_colour.a;
      float shine = 0.0;
      float tight = 30.0;
      vec3 glowing = vec3(0.0);
      float through = 0.0;
      float snowy = 1.0;
      float mat = floor(v_mat + 0.5);
      vec4 grain = texture2D(u_noise, (v_place.xy + v_place.z * vec2(0.37, 0.73)) * 2.3);
      if (mat == 1.0) {
        // Leaves: each tree has its own share of the season's colours.
        vec3 leaf = mix(mix(u_leafA, u_leafB, smoothstep(0.1, 0.6, chance)), u_leafC, smoothstep(0.7, 0.8, chance));
        base *= leaf * (0.65 + 0.7 * grain.r);
        n = normalize(n + vec3(grain.ba * 2.0 - 1.0, 0.0) * 0.9);
        through = 0.35;
        snowy = 0.75;
      } else if (mat == 2.0) {
        base *= u_pineA * (0.75 + 0.5 * chance) * (0.6 + 0.8 * grain.r);
        n = normalize(n + vec3(grain.ba * 2.0 - 1.0, 0.25) * 0.7);
        through = 0.15;
        snowy = 0.6;
      } else if (mat == 3.0) {
        // Window glass: dark by day with a gleam of sky, lit from inside at night.
        shine = 0.6;
        tight = 60.0;
        snowy = 0.0;
        float on = step(fract(chance * 7.31), 0.72) * smoothstep(0.25 + chance * 0.4, 0.45 + chance * 0.4, u_night);
        base = mix(base, vec3(0.3, 0.16, 0.06), on) + u_skyLight * 0.09;
        glowing = vec3(1.5, 0.78, 0.28) * on;
      } else if (mat == 4.0) {
        snowy = 0.0;
        glowing = vec3(1.9, 1.25, 0.6) * smoothstep(0.2, 0.5, u_night) + base * 0.12;
      } else if (mat == 5.0) {
        snowy = 0.0;
        float flicker = 0.8 + 0.2 * sin(u_time * 7.0 + v_place.x * 40.0) + 0.15 * sin(u_time * 13.0 + v_place.z * 60.0);
        glowing = base * (1.3 + 0.8 * u_night) * flicker;
      } else if (mat == 6.0) {
        base *= u_cropTint * (0.7 + 0.6 * grain.g);
        through = 0.25;
      } else if (mat == 7.0) {
        shine = 0.9;
        tight = 38.0;
        snowy = 0.25;
      } else if (mat == 9.0) {
        shine = 0.8;
        snowy = 0.0;
      } else if (mat == 10.0) {
        base *= 0.72 + 0.56 * grain.r;
        n = normalize(n + vec3(grain.ba * 2.0 - 1.0, 0.0) * 0.35);
      } else if (mat == 11.0) {
        // Roofs: courses of tiles across the slope.
        float course = fract(v_place.z * 34.0);
        base *= (0.84 + 0.16 * smoothstep(0.0, 0.35, course)) * (0.86 + 0.28 * grain.r);
      }
      if (mat == 12.0) snowy = 0.0; // swept clear, so a railroad's colours always show
      #ifdef MOVING
      if (mat == 8.0) {
        base *= ink(v_paint.rgb);
        shine = v_paint.a;
        tight = 45.0;
      }
      snowy *= 0.12;
      #endif
      float snow = smoothstep(0.45, 0.85, n.z) * smoothstep(0.25, 0.7, u_snow + (grain.g - 0.5) * 0.5) * snowy;
      base = mix(base, vec3(0.55, 0.6, 0.69), snow * 0.88);
      float lit = sunlit(v_place, n) * cloudShade(v_place.xy);
      vec3 c = base * daylight(n, lit);
      c += base * u_sunLight * lit * through * max(0.0, 0.4 - dot(n, u_sunWay) * 0.6);
      if (shine > 0.0) {
        vec3 halfway = normalize(u_sunWay + EYE);
        c += u_sunLight * lit * shine * pow(max(0.0, dot(n, halfway)), tight) * 0.9;
        vec3 back = reflect(-EYE, n);
        c += u_skyLight * shine * 0.28 * smoothstep(-0.1, 0.9, back.z) * (0.35 + 0.65 * pow(1.0 - max(0.0, dot(n, EYE)), 2.0));
      }
      gl_FragColor = vec4(develop(c + glowing), 1.0);
    }
  `;

  const DEPTH_VERTEX = `
    precision highp float;
    ${PLACING}
    uniform mat4 u_shadowMat;
    varying float v_depth;
    void main() {
      place();
      gl_Position = u_shadowMat * vec4(placed, 1.0);
      v_depth = gl_Position.z * 0.5 + 0.5;
    }
  `;

  const DEPTH_FRAGMENT = `${HEAD}
    varying float v_depth;
    void main() {
      vec4 c = fract(clamp(v_depth, 0.0, 0.9999) * vec4(1.0, 255.0, 65025.0, 16581375.0));
      gl_FragColor = c - c.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
    }
  `;

  const PUFF_VERTEX = `
    precision highp float;
    attribute vec4 a_where;   // x, y, z and its size in tiles
    attribute vec4 a_look;    // red, green, blue (already as light), and how solid it is
    attribute vec2 a_kind;    // 1 for a glow, 0 for smoke; and its own chance
    uniform float u_scale;    // pixels a tile
    ${VIEW}
    varying vec4 v_look;
    varying vec2 v_kind;
    void main() {
      v_look = a_look;
      v_kind = a_kind;
      gl_Position = toScreen(a_where.xyz);
      if (a_kind.x > 0.5) gl_Position.z = -0.99;
      gl_PointSize = max(1.0, a_where.w * u_scale);
    }
  `;

  const PUFF_FRAGMENT = `${HEAD}
    varying vec4 v_look;
    varying vec2 v_kind;
    ${LIGHT}
    void main() {
      vec2 at = gl_PointCoord * 2.0 - 1.0;
      float out2 = dot(at, at);
      if (out2 > 1.0) discard;
      if (v_kind.x > 0.5) {
        float g = (1.0 - out2);
        gl_FragColor = vec4(v_look.rgb * g * g * v_look.a, 0.0);
        return;
      }
      float wisp = texture2D(u_noise, gl_PointCoord * 0.32 + v_kind.y).r;
      float solid = smoothstep(1.0, 0.25, out2 + (wisp - 0.5) * 1.5) * v_look.a;
      vec3 n = normalize(vec3(at.x, at.y * 0.8, 0.6 - at.y * 0.55) + vec3((wisp - 0.5) * 1.2, 0.0, 0.0));
      vec3 light = u_sunLight * (0.32 + 0.6 * max(0.0, dot(n, u_sunWay))) + mix(u_groundLight, u_skyLight, 0.75);
      gl_FragColor = vec4(develop(v_look.rgb * light) * solid, solid);
    }
  `;

  return {
    GROUND_VERTEX, GROUND_FRAGMENT, SOLID_VERTEX, SOLID_FRAGMENT, DEPTH_VERTEX, DEPTH_FRAGMENT, PUFF_VERTEX, PUFF_FRAGMENT,
  };
})();

if (typeof module !== 'undefined') module.exports = IronwayShaders;
