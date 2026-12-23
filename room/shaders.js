// The small programs that run on the graphics chip: the room, a cabinet, the dust in the air,
// and the glow that lamps and screens leave on the lens.

const RoomShaders = (() => {
  const { NEON, CAB, HALL } = RoomBuild, { DOOR, GAP } = RoomLayout;
  const f = (n) => Number(n).toFixed(4);

  const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DArray;
`;

  const SHARED = `
uniform sampler2DArray uLight;
uniform vec3 uEye;
uniform vec4 uRoom; // half width, height, length, time
vec3 lit(vec2 uv, float layer) { return texture(uLight, vec3(uv, layer)).rgb; }
vec3 onFloor(vec2 p) { return lit(vec2(p.x / uRoom.x * 0.5 + 0.5, clamp(-p.y / uRoom.z, 0.0, 1.0)), 0.0); }
// What a shiny surface at p sees along r: the zigzag of neon on the ceiling and the row of signs across the aisle.
vec3 mirror(vec3 p, vec3 r, float blur) {
  vec3 c = vec3(0.004, 0.003, 0.012);
  if (r.y > 0.02) {
    vec2 q = p.xz + r.xz * ((${f(NEON.y)} - p.y) / r.y);
    float across = abs(q.x) / ${f(NEON.wide)};
    float along = (${f(NEON.first)} - q.y - ${f(NEON.point)} * (1.0 - across)) / ${f(NEON.every)};
    float d = abs(fract(along + 0.5) - 0.5) * ${f(NEON.every)};
    vec3 tint = mod(floor(along + 0.5), 2.0) < 0.5 ? vec3(1.0, 0.16, 0.62) : vec3(0.1, 0.75, 1.0);
    c += tint * smoothstep(0.05 + blur, 0.0, d) * step(across, 1.0) * 1.6 * exp(-0.1 * length(q - p.xz));
  }
  if (abs(r.x) > 0.02) {
    float t = (sign(r.x) * 1.85 - p.x) / r.x;
    if (t > 0.4) {
      vec3 q = p + r * t;
      float gap = smoothstep(0.42 + blur, 0.3, abs(fract((-q.z - ${f(DOOR)}) / ${f(GAP)} + 0.5) - 0.5) * ${f(GAP)}) * step(q.z, ${f(0.6 - DOOR)}) * step(-uRoom.z + 1.7, q.z);
      float sign_ = smoothstep(0.16 + blur, 0.08, abs(q.y - 1.8)), screen = smoothstep(0.34 + blur, 0.2, abs(q.y - 1.33));
      c += (mix(vec3(1.0, 0.5, 0.75), vec3(0.4, 0.75, 1.0), 0.5 + 0.5 * sin(q.z * 2.7)) * sign_ * 0.8 + vec3(0.35, 0.45, 0.9) * screen * 0.4) * gap;
    }
  }
  return c;
}
vec3 haze(vec3 c, vec3 p) { float d = distance(p, uEye); return mix(vec3(0.022, 0.010, 0.060), c, exp(-0.030 * d)); }
// Squeeze bright light into what a screen can show, and mark how much of it should glow.
// The brightest colour is squeezed most, so neon keeps its colour in place of turning white.
vec4 film(vec3 c, float glow) { float m = max(max(c.r, max(c.g, c.b)), 1e-4); c = mix(1.0 - exp(-c * 1.7), c * (1.0 - exp(-m * 1.7)) / m, 0.72); c = mix(c, c * c * (3.0 - 2.0 * c), 0.35); return vec4(pow(c, vec3(0.4545)), clamp(glow, 0.0, 1.0)); }
`;

  const VERTEX = `${HEAD}
layout(location=0) in vec3 aAt; layout(location=1) in vec3 aOut; layout(location=2) in vec2 aUv; layout(location=3) in vec4 aColour; layout(location=4) in float aKind;
uniform mat4 uView; uniform vec4 uPlace; // where it stands, and the cosine and sine of its turn
out vec3 vAt; out vec3 vOut; out vec2 vUv; out vec4 vColour; out vec3 vOwn; flat out float vKind;
vec3 turned(vec3 v) { return vec3(v.x * uPlace.z + v.z * uPlace.w, v.y, -v.x * uPlace.w + v.z * uPlace.z); }
void main() { vOwn = aAt; vAt = turned(aAt) + vec3(uPlace.x, 0.0, uPlace.y); vOut = turned(aOut); vUv = aUv; vColour = aColour; vKind = aKind; gl_Position = uView * vec4(vAt, 1.0); }`;

  const INPUTS = 'in vec3 vAt; in vec3 vOut; in vec2 vUv; in vec4 vColour; in vec3 vOwn; flat in float vKind; out vec4 oColour;';

  const ROOM = `${HEAD}${INPUTS}
uniform sampler2D uCarpet, uMural, uEnd, uDoor;
${SHARED}
void main() {
  vec3 look = normalize(vAt - uEye); vec2 along = vec2(0.0, -vAt.z / uRoom.z);
  float up = vAt.y / uRoom.y, across = vAt.x / uRoom.x * 0.5 + 0.5;
  if (vKind < ${HALL.floor}.5) {
    vec3 t = texture(uCarpet, vUv / 2.3).rgb; t *= t;
    vec3 l = lit(vec2(across, along.y), 0.0);
    oColour = film(haze(t * (l * 17.0 + vec3(0.07, 0.05, 0.13)) + l * 0.16, vAt), 0.0);
  } else if (vKind < ${HALL.ceiling}.5) {
    vec3 l = lit(vec2(across, along.y), 1.0);
    vec2 tile = abs(fract(vUv / 0.58) - 0.5); float seam = smoothstep(0.485, 0.497, max(tile.x, tile.y));
    vec3 near = vec3(0.0); // the neon lights the ceiling it hangs from
    float side = abs(vUv.x) / ${f(NEON.wide)}, k = (${f(NEON.first)} - vUv.y - ${f(NEON.point)} * (1.0 - min(side, 1.0))) / ${f(NEON.every)};
    float d = length(vec2(abs(fract(k + 0.5) - 0.5) * ${f(NEON.every)} * 0.85, max(0.0, abs(vUv.x) - ${f(NEON.wide)})));
    float real = step(k, floor((uRoom.z + ${f(NEON.first)} - ${f(NEON.point)} - 0.25) / ${f(NEON.every)}) + 0.5) * step(-0.5, k);
    near = (mod(floor(k + 0.5), 2.0) < 0.5 ? vec3(1.0, 0.16, 0.62) : vec3(0.1, 0.75, 1.0)) * 0.004 / (d * d + 0.012) * real;
    oColour = film(haze((vec3(0.10, 0.09, 0.16) * (l * 5.0 + 0.05) + near * 0.35) * (1.0 - 0.7 * seam), vAt), 0.0);
  } else if (vKind < ${HALL.right}.5) {
    float right = step(${HALL.left}.5, vKind);
    vec3 t = texture(uMural, vec2(vUv.x / 4.64, 1.0 - up)).rgb; t *= t;
    vec3 l = lit(vec2(up, along.y), 2.0 + right);
    float strip = 0.0035 / (pow(vAt.y - (uRoom.y - 0.32), 2.0) + 0.008);
    vec3 tint = right > 0.5 ? vec3(1.0, 0.16, 0.62) : vec3(0.1, 0.75, 1.0);
    float bright = max(t.r, max(t.g, t.b));
    oColour = film(haze(t * (l * 7.0 + 0.35 + 1.5 * smoothstep(0.35, 0.95, bright)) + (0.03 + t) * tint * strip + l * 0.06, vAt), smoothstep(0.55, 1.0, bright) * 0.6);
  } else if (vKind < ${HALL.end}.5) {
    vec3 t = texture(uEnd, vUv).rgb; t *= t; float bright = max(t.r, max(t.g, t.b));
    oColour = film(haze(t * (0.75 + 1.5 * bright) + lit(vec2(up, across), 4.0) * 0.3, vAt), smoothstep(0.3, 0.95, bright) * 0.62);
  } else if (vKind < ${HALL.door}.5) {
    vec3 t = texture(uDoor, vUv).rgb; t *= t; float bright = max(t.r, max(t.g, t.b));
    oColour = film(t * 0.95 + lit(vec2(up, across), 5.0) * 0.3 + mirror(vAt, reflect(look, vOut), 0.03) * 0.12, smoothstep(0.4, 1.0, bright) * 0.4);
  } else {
    vec3 n = normalize(vOut); float edge = pow(1.0 - abs(dot(look, n)), 4.0);
    vec3 c = vColour.rgb * (onFloor(vAt.xz + n.xz * 0.4) * 9.0 + 0.06) + mirror(vAt, reflect(look, n), 0.08) * (0.05 + 0.4 * edge);
    c = mix(c, vColour.rgb * 1.8 + 0.12 * step(0.95, vColour.a), vColour.a);
    oColour = film(haze(c, vAt), vColour.a * 0.95);
  }
}`;

  const CABINET = `${HEAD}${INPUTS}
uniform sampler2D uArt, uScreen;
uniform vec3 uTrim, uSecond, uGlow; uniform float uPicked, uOn;
${SHARED}
void main() {
  vec3 look = normalize(vAt - uEye), n = normalize(vOut); if (dot(n, look) > 0.0) n = -n;
  vec3 r = reflect(look, n); float edge = pow(1.0 - max(0.0, -dot(look, n)), 5.0);
  if (vKind > ${CAB.trim}.5 && vKind < ${CAB.sign}.5) { // the lit sign: a tube behind painted glass
    vec3 t = texture(uArt, vUv).rgb; t *= t; float x = abs(vOwn.x) / 0.33;
    vec3 c = t * (1.25 + 0.5 * uPicked) * (1.12 - 0.3 * x * x) + mirror(vAt, r, 0.05) * (0.03 + 0.4 * edge);
    oColour = film(haze(c, vAt), 0.16 + 0.1 * uPicked); return;
  }
  if (vKind > ${CAB.sign}.5 && vKind < ${CAB.screen}.5) { // the picture tube: slightly bulged, with lines you see up close
    vec2 p = vUv * 2.0 - 1.0; vec2 b = p * (1.0 + 0.035 * p.yx * p.yx); vec2 uv = b * 0.5 + 0.5;
    vec2 in_ = smoothstep(vec2(1.0), vec2(0.975), abs(b)); vec3 t = texture(uScreen, uv).rgb; t *= t;
    float line = uv.y * 160.0, fade = clamp(1.0 - fwidth(line) * 1.6, 0.0, 1.0);
    t *= 1.0 - 0.32 * fade * (0.5 + 0.5 * cos(line * 6.2832));
    float dot_ = uv.x * 256.0, close = clamp(1.0 - fwidth(dot_) * 1.5, 0.0, 1.0);
    t *= mix(vec3(1.0), 0.86 + 0.28 * vec3(0.5 + 0.5 * cos(dot_ * 6.2832), 0.5 + 0.5 * cos(dot_ * 6.2832 - 2.09), 0.5 + 0.5 * cos(dot_ * 6.2832 + 2.09)), close);
    t *= in_.x * in_.y * (1.0 - 0.22 * dot(p, p) * 0.5);
    vec3 c = t * (1.5 + 0.3 * uPicked) + mirror(vAt, r, 0.05) * (0.035 + 0.5 * edge) * (1.0 - uOn);
    oColour = film(haze(c, vAt), 0.2 * (1.0 - uOn)); return;
  }
  vec3 paint = vColour.rgb; float glow = 0.0, shine = 0.10, soft = 0.09;
  if (vKind > ${CAB.plain}.5 && vKind < ${CAB.art}.5) { paint = texture(uArt, vUv).rgb; paint *= paint; shine = 0.07; soft = 0.06; }
  if (vKind > ${CAB.art}.5 && vKind < ${CAB.trim}.5) { glow = 0.62 + 0.25 * uPicked * (0.6 + 0.4 * sin(uRoom.w * 4.0)); paint = uTrim; }
  if (vKind > ${CAB.screen}.5 && vKind < ${CAB.button}.5) { paint = vColour.g > 0.5 ? uTrim : uSecond; glow = 0.5; }
  if (vKind > ${CAB.button}.5) { paint = uTrim * 0.75; shine = 0.22; soft = 0.03; }
  if (vKind < ${CAB.art}.5) glow = vColour.a;
  // Light from the room, from this cabinet's own screen, and from its sign.
  vec3 room = onFloor(vAt.xz + n.xz * 0.55) * (7.0 - 2.0 * n.y) + vec3(0.05, 0.035, 0.09);
  vec3 toScreen = vec3(0.0, 1.33, 0.06) - vOwn; float d2 = dot(toScreen, toScreen);
  vec3 own = uGlow * 0.16 / (d2 + 0.10) * smoothstep(-0.04, 0.10, vOwn.z - (0.10 - (vOwn.y - 1.04) * 0.27)) * smoothstep(0.80, 0.95, vOwn.y);
  float below = smoothstep(1.7, 1.5, vOwn.y) * smoothstep(-0.05, 0.12, vOwn.z);
  vec3 c = paint * (room + own * (1.2 + 0.6 * n.y) + 0.10 * below * uTrim);
  c *= 0.45 + 0.55 * smoothstep(0.0, 0.5, vOwn.y);
  c += mirror(vAt, r, soft) * (shine + 0.55 * edge);
  c = mix(c, paint * 1.7 + 0.02, glow);
  oColour = film(haze(c, vAt), glow * 0.75);
}`;

  const DUST = `${HEAD}
layout(location=0) in vec4 aSpeck; uniform mat4 uView; uniform vec4 uRoom; uniform float uScale; out float vA;
void main() { vec3 p = vec3((aSpeck.x * 2.0 - 1.0) * uRoom.x * 0.8 + 0.12 * sin(uRoom.w * 0.21 + aSpeck.w * 40.0), fract(aSpeck.y + uRoom.w * 0.006 * (0.4 + aSpeck.w)) * uRoom.y, -aSpeck.z * uRoom.z + 0.15 * sin(uRoom.w * 0.17 + aSpeck.w * 90.0));
  gl_Position = uView * vec4(p, 1.0); gl_PointSize = clamp(uScale * (0.006 + 0.006 * aSpeck.w) / gl_Position.w, 1.0, 9.0); vA = smoothstep(0.5, 1.6, gl_Position.w) * smoothstep(9.0, 3.0, gl_Position.w) * (0.4 + 0.6 * aSpeck.w); }`;
  const DUST_INK = `${HEAD}in float vA; out vec4 oColour; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; oColour = vec4(vec3(0.75, 0.62, 1.0) * vA * 0.22 * smoothstep(1.0, 0.0, d), 0.0); }`;

  const FULL = `${HEAD}out vec2 vUv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const GLOW = `${HEAD}in vec2 vUv; uniform sampler2D uFrom; out vec4 o; void main() { vec2 s = 0.75 / vec2(textureSize(uFrom, 0)); vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec4 t = texture(uFrom, vUv + s * vec2(i < 2 ? -1.0 : 1.0, (i & 1) == 0 ? -1.0 : 1.0)); c += t.rgb * t.rgb * t.a; } o = vec4(sqrt(c * 0.25), 1.0); }`;
  const DOWN = `${HEAD}in vec2 vUv; uniform sampler2D uFrom; out vec4 o; void main() { vec2 s = 1.0 / vec2(textureSize(uFrom, 0)); vec3 c = texture(uFrom, vUv).rgb * 4.0; c += texture(uFrom, vUv + s).rgb + texture(uFrom, vUv - s).rgb + texture(uFrom, vUv + vec2(s.x, -s.y)).rgb + texture(uFrom, vUv + vec2(-s.x, s.y)).rgb; o = vec4(c / 8.0, 1.0); }`;
  const UP = `${HEAD}in vec2 vUv; uniform sampler2D uFrom; uniform float uMuch; out vec4 o; void main() { vec2 s = 0.5 / vec2(textureSize(uFrom, 0)); vec3 c = vec3(0.0); c += texture(uFrom, vUv + vec2(-s.x * 2.0, 0.0)).rgb + texture(uFrom, vUv + vec2(s.x * 2.0, 0.0)).rgb + texture(uFrom, vUv + vec2(0.0, s.y * 2.0)).rgb + texture(uFrom, vUv - vec2(0.0, s.y * 2.0)).rgb; c += 2.0 * (texture(uFrom, vUv + s).rgb + texture(uFrom, vUv - s).rgb + texture(uFrom, vUv + vec2(s.x, -s.y)).rgb + texture(uFrom, vUv + vec2(-s.x, s.y)).rgb); o = vec4(c / 12.0 * uMuch, 1.0); }`;
  const LENS = `${HEAD}in vec2 vUv; uniform sampler2D uFrom, uGlow; uniform float uMuch, uFade, uTime; out vec4 o;
void main() { vec3 c = texture(uFrom, vUv).rgb, g = texture(uGlow, vUv).rgb; c = 1.0 - (1.0 - c) * (1.0 - min(g * uMuch, 1.0)); vec2 p = vUv - 0.5; c = mix(c, c * c * (3.0 - 2.0 * c), 0.3); c *= 1.0 - 0.55 * dot(p, p) * (1.0 - uFade * 0.8);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(0.06711056, 0.00583715)))); o = vec4(c + (grain - 0.5) / 180.0, 1.0); }`;

  return { VERTEX, ROOM, CABINET, DUST, DUST_INK, FULL, GLOW, DOWN, UP, LENS };
})();
