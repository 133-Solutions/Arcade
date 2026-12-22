// Evensong's shaders: the small programs the graphics chip runs to paint the sky, the water, the
// land, the birds and the light. draw.js feeds them numbers; nothing here knows the rules.
//
// Places are (x, y, ahead): across, up, and how far ahead of the eye. Colours are kept as amounts
// of light, which can be brighter than white, until the last step turns them into a picture.

const EvensongShaders = (() => {
  // Shared by every shader: one block of numbers, filled once a frame.
  const FRAME = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(std140) uniform Frame {
  mat4 uView;      // place to screen
  vec4 uEye;       // eye x, y, distance travelled, time
  vec4 uRight;     // the directions of the screen's right, up and middle; w: width of view, height of view
  vec4 uUp;
  vec4 uForward;   // w: 1, or -1 while painting the reflection
  vec4 uZenith;    // w: exposure
  vec4 uMid;       // w: fog
  vec4 uHorizon;   // w: cloud cover
  vec4 uSunLight;  // w: how big the sun is
  vec4 uSunAt;     // w: 1 for a moon
  vec4 uCloudLit;  // w: stars
  vec4 uCloudDark; // w: northern lights
  vec4 uLandLow;   // w: snow
  vec4 uLandHigh;  // w: how high the hills rise
  vec4 uWater;     // w: how rough it is
  vec4 uAmbient;   // w: how far the banks are
  vec4 uMore;      // bands of cloud, craggy hills, sea of cloud, lightning
  vec4 uScreen;    // width, height in dots, lamps, rain
  vec4 uCoat;      // the birds' feathers; w: how big a bird is drawn
  vec4 uSheen;     // w: speed
  vec4 uGlow;      // the light the flock carries; w: how hard it is raining light (the song)
  vec4 uFlock;     // the middle of the flock, w: how wide
};
uniform sampler2D uNoise;
#define T uEye.w
float sq(float x) { return x * x; }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

  // The colour of clear air in a direction, with the glow round the sun or moon.
  const AIR = `
vec3 air(vec3 d) {
  float h = max(d.y, 0.0);
  float s = clamp(dot(d, uSunAt.xyz), 0.0, 1.0); // never past 1, or the glow runs away
  float side = 0.55 + 0.45 * max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uSunAt.x, 0.0, uSunAt.z))), 0.0);
  vec3 c = mix(uHorizon.rgb * mix(side, 1.0, uSunAt.w * 0.6), uMid.rgb, smoothstep(0.0, 0.26, h));
  c = mix(c, uZenith.rgb, smoothstep(0.10, 0.72, h));
  c += uSunLight.rgb * (pow(s, 5.0) * 0.07 + pow(s, 30.0) * 0.13 + pow(s, 260.0) * 0.30) * mix(1.0, 0.45, uSunAt.w);
  return c;
}
vec3 fogged(vec3 c, vec3 d, float far) {
  float f = 1.0 - exp(-max(far - 26.0, 0.0) * uMid.w * (0.55 + far * 0.0045));
  return mix(c, air(normalize(vec3(d.x, max(d.y, 0.0) * 0.6 + 0.015, d.z))), clamp(f, 0.0, 1.0));
}
`;

  const SCREEN_VS = `#version 300 es
precision highp float;
out vec2 vAt;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vAt = p * 0.5 + 0.5;
  gl_Position = vec4(p, 1.0, 1.0);
}`;

  // ---- The sky, painted at half size, with everything soft in it: clouds, hills, northern lights.
  const SKY_FS = `${FRAME}${AIR}
in vec2 vAt; out vec4 colour;
float cloud(vec2 p) {
  return texture(uNoise, p * 0.045).r * 0.56 + texture(uNoise, p * 0.13 + 0.3).r * 0.28 + texture(uNoise, p * 0.41).g * 0.16;
}
vec3 aurora(vec3 d) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 14; i += 1) {
    float f = float(i) / 14.0;
    float h = (0.85 + f * 0.75 + hash(gl_FragCoord.xy) * 0.05) / (d.y + 0.16);
    vec2 p = d.xz * h + vec2(0.0, uEye.z * 0.0006);
    vec2 q = p + (texture(uNoise, p * 0.05 + T * 0.004).rg - 0.5) * 1.7;
    float fold = 1.0 - abs(texture(uNoise, q * vec2(0.085, 0.032) + vec2(T * 0.0045, 0.0)).r * 2.0 - 1.0) ;
    float rays = 0.6 + 0.8 * texture(uNoise, q * vec2(0.9, 0.05) + T * 0.01).g;
    float a = smoothstep(0.84, 1.0, fold) * rays * (1.0 - f) * (0.35 + f);
    sum += a * mix(vec3(0.10, 0.95, 0.52), vec3(0.60, 0.22, 0.95), smoothstep(0.1, 0.9, f));
  }
  return sum * 0.155 * smoothstep(0.05, 0.28, d.y);
}
void main() {
  vec2 n = vAt * 2.0 - 1.0;
  vec3 d = normalize(uForward.xyz + uRight.xyz * n.x * uRight.w + uUp.xyz * n.y * uUp.w);
  bool mirrored = uForward.w < 0.0;
  if (mirrored) d.y = -d.y;
  float y = max(d.y, 0.0);
  vec3 c = air(d);
  float s = max(dot(d, uSunAt.xyz), 0.0);

  if (uCloudDark.w > 0.01) c += aurora(d) * uCloudDark.w;

  // The high clouds: a flat layer overhead, lit from the side the sun is on.
  vec2 p = d.xz / (y + 0.13);
  p = p * 1.55 + vec2(T * 0.012, uEye.z * 0.0011);
  float k = cloud(p);
  vec2 toSun = normalize(uSunAt.xz / (abs(uSunAt.y) + 0.13) - d.xz / (y + 0.13) + 1e-3);
  float k2 = cloud(p + toSun * 0.42);
  float edge = 1.0 - uHorizon.w;
  float body = smoothstep(edge * 0.62 + 0.16, edge * 0.62 + 0.42, k);
  float lit = clamp(0.42 + (k - k2) * 3.4 + (0.5 - k) * 0.8, 0.0, 1.0);
  vec3 puff = mix(uCloudDark.rgb, uCloudLit.rgb * (0.45 + 0.55 * pow(s, 1.5)), lit * lit);
  puff += uSunLight.rgb * pow(s, 9.0) * (1.0 - body) * 0.5;           // the bright rim near the sun
  puff += vec3(0.75, 0.85, 1.0) * uMore.w * (0.25 + 1.6 * sq(texture(uNoise, p * 0.11 + 0.7).r));
  float reach = smoothstep(0.015, 0.16, y);
  c = mix(c, puff, body * reach * 0.94);

  // Long low bands across the sunset, lit from beneath.
  float az = atan(d.x, d.z);
  float band = texture(uNoise, vec2(az * 0.42 + T * 0.0008, y * 3.3 + 0.2)).r * 0.65 + texture(uNoise, vec2(az * 1.3, y * 9.0)).g * 0.35;
  float strip = smoothstep(0.50, 0.74, band) * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.16, 0.42, y)) * uMore.x;
  c = mix(c, mix(uCloudDark.rgb, uCloudLit.rgb * 1.15, 0.22 + 0.78 * pow(s, 2.5)), strip);

  // Far hills, four rows of them, each paler than the one before.
  float hills = uLandHigh.w * 0.0034;
  for (int i = 0; i < 4; i += 1) {
    float f = float(i);
    float near = f / 3.0;
    float u = az * (0.55 + f * 0.33) + f * 0.37 + uEye.x * 0.0006 * f;
    float r = texture(uNoise, vec2(u, 0.13 + f * 0.21)).r;
    float jag = 1.0 - abs(texture(uNoise, vec2(u * 2.3, 0.4 + f * 0.17)).g * 2.0 - 1.0);
    float top = (r - 0.24) * hills * (1.5 - near * 0.65) + jag * hills * 0.42 * uMore.y + 0.004;
    top *= 1.0 - uMore.z * 0.8;
    float in_ = (1.0 - smoothstep(top - 0.0022, top + 0.0022, d.y));
    vec3 land = mix(uLandHigh.rgb * uAmbient.rgb, uLandLow.rgb * uAmbient.rgb, near);
    float cap = smoothstep(0.35, 0.95, d.y / max(top, 0.001)) * uLandLow.w;
    land = mix(land, vec3(0.75, 0.85, 1.0) * (uAmbient.rgb * 0.8 + uSunLight.rgb * 0.10 * smoothstep(0.35, 0.75, jag + (r - 0.5))), cap);
    vec3 mist = air(normalize(vec3(d.x, 0.02, d.z)));
    c = mix(c, mix(mist, land, 0.12 + near * 0.30 - (1.0 - smoothstep(0.0, 0.5, d.y / max(top, 0.001))) * 0.12), in_);
  }
  if (d.y < 0.0) c = mix(c, air(normalize(vec3(d.x, 0.01, d.z))), 0.75);
  if (uMore.w > 0.0) c += vec3(0.5, 0.6, 0.8) * uMore.w * 0.22;
  colour = vec4(max(c, 0.0), 1.0);
}`;

  // The sky at full size: the soft picture, then the sharp things, which are stars and the sun's or moon's face.
  const FACE_FS = `${FRAME}
uniform sampler2D uSky;
in vec2 vAt; out vec4 colour;
void main() {
  vec3 c = texture(uSky, vAt).rgb;
  vec2 n = vAt * 2.0 - 1.0;
  vec3 d = normalize(uForward.xyz + uRight.xyz * n.x * uRight.w + uUp.xyz * n.y * uUp.w);
  float dark = clamp(1.0 - dot(c, vec3(1.6)), 0.0, 1.0);
  if (uCloudLit.w > 0.02 && d.y > 0.02) {
    vec2 g = vec2(atan(d.x, d.z), d.y) * 62.0;
    vec2 cell = floor(g), f = fract(g) - 0.5;
    float h = hash(cell);
    vec2 off = vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5;
    float r = length(f - off * 0.7);
    float size = h > 0.985 ? 0.085 : 0.045;
    float tw = 0.65 + 0.35 * sin(T * (1.5 + h * 3.0) + h * 40.0);
    c += step(0.74, h) * (1.0 - smoothstep(0.0, size, r)) * tw * (0.25 + 1.5 * pow(h, 18.0)) * mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.88, 1.0), off.x + 0.5) * dark * dark * uCloudLit.w * smoothstep(0.02, 0.2, d.y);
  }
  float size = uSunLight.w;
  if (size > 0.001) {
    float a = acos(clamp(dot(d, uSunAt.xyz), -1.0, 1.0));
    float disc = (1.0 - smoothstep(size * 0.93, size, a));
    vec3 face = uSunLight.rgb * 1.6;
    if (uSunAt.w > 0.5) {
      vec3 u = normalize(cross(vec3(0.0, 1.0, 0.0), uSunAt.xyz)), v = cross(uSunAt.xyz, u);
      vec2 q = vec2(dot(d, u), dot(d, v)) / size;
      float sea = texture(uNoise, q * 0.16 + 0.31).r * 0.7 + texture(uNoise, q * 0.5 + 0.1).g * 0.3;
      face = uSunLight.rgb * (0.62 + 0.6 * (1.0 - smoothstep(0.36, 0.62, sea))) * (0.72 + 0.28 * sqrt(max(1.0 - dot(q, q), 0.0)));
    }
    float veil = uSunAt.w > 0.5 ? 1.0 : 0.85;
    c = mix(c, max(c, face), disc * veil);
  }
  colour = vec4(c, 1.0);
}`;

  // ---- The land: banks and hills either side, or a sea of cloud.
  const LAND = `
float shoreAt(float s, float side) { return uAmbient.w + (texture(uNoise, vec2(s * 0.0031, 0.27 + side * 0.31)).r - 0.42) * 11.0; }
float landAt(float x, float s) {
  float side = x < 0.0 ? 0.0 : 1.0;
  float t = abs(x) - shoreAt(s, side);
  float n = texture(uNoise, vec2(x, s) * 0.0052).r;
  float m = 1.0 - abs(texture(uNoise, vec2(x, s) * 0.0098 + 0.37).g * 2.0 - 1.0);
  float r = texture(uNoise, vec2(x, s) * 0.034).g;
  float hill = smoothstep(2.0, 85.0, t) * uLandHigh.w * (0.35 + n * 1.5 + uMore.y * m * 1.1);
  float h = t < 0.0 ? max(t * 0.35, -3.0) : min(t * 0.17, 0.9) + hill + (r - 0.5) * (0.8 + uMore.y * 2.2) * smoothstep(0.0, 14.0, t);
  if (uMore.z > 0.001) {
    vec2 q = vec2(x, s);
    float b = texture(uNoise, q * 0.0078 + vec2(0.0, T * 0.0006)).r * 0.75 + texture(uNoise, q * 0.021 - T * 0.0008).r * 0.25;
    float billow = -4.2 + b * 8.6 + smoothstep(12.0, 90.0, abs(x)) * (4.0 + n * 9.0);
    h = mix(h, min(billow, 1.1 + smoothstep(9.0, 30.0, abs(x)) * 40.0), uMore.z);
  }
  return h;
}
`;
  const LAND_VS = `${FRAME}${LAND}
layout(location = 0) in vec2 aGrid; // across -1 to 1, and rows ahead
out vec3 vPlace; out vec3 vNormal; out float vS;
void main() {
  float a = abs(aGrid.x);
  float x = sign(aGrid.x) * (a * 34.0 + pow(a, 3.2) * 210.0);
  float gap = 4.0;
  float s = (floor(uEye.z / gap) + aGrid.y) * gap;
  float d = s - uEye.z;
  float h = landAt(x, s);
  float e = 1.6 + a * 6.0;
  vNormal = normalize(vec3(h - landAt(x + e, s), e, h - landAt(x, s + e)));
  vPlace = vec3(x, h, d);
  vS = s;
  gl_Position = uView * vec4(x, h * uForward.w, d, 1.0);
}`;
  const LAND_FS = `${FRAME}${AIR}
in vec3 vPlace; in vec3 vNormal; in float vS;
out vec4 colour;
void main() {
  if (uForward.w < 0.0 && vPlace.y < 0.0) discard;
  vec3 to = vPlace - vec3(uEye.xy, 0.0);
  float far = length(to);
  vec3 d = to / far;
  vec2 q = vec2(vPlace.x, vS);
  float n1 = texture(uNoise, q * 0.05).r, n2 = texture(uNoise, q * 0.21).g;
  vec3 n = normalize(vNormal + vec3(n2 - 0.5, 0.0, texture(uNoise, q * 0.21 + 0.5).g - 0.5) * 0.7 * (1.0 - uMore.z * 0.55));
  float sun = max(dot(n, uSunAt.xyz), 0.0);
  float up = n.y * 0.5 + 0.5;
  vec3 c = mix(uLandLow.rgb, uLandHigh.rgb, smoothstep(0.35, 0.65, n1 + vPlace.y * 0.012 - 0.1)) * (0.62 + 0.76 * n2);
  c = mix(c, vec3(0.16, 0.155, 0.17), (1.0 - smoothstep(0.62, 0.82, n.y)) * uMore.y * 0.9);
  c = mix(c, c * 0.45, (1.0 - smoothstep(0.0, 0.9, vPlace.y)) * (1.0 - uMore.z));                     // wet at the edge
  c = mix(c, vec3(0.74, 0.82, 0.95), uLandLow.w * smoothstep(0.58, 0.8, n.y + (n1 - 0.5) * 0.3));
  vec3 light = uAmbient.rgb * (0.35 + 0.9 * up) + uSunLight.rgb * sun * 0.34 + air(vec3(0.0, 0.29, 0.957)) * 0.16;
  light += vec3(0.7, 0.8, 1.0) * uMore.w * 0.9;
  light += vec3(0.12, 0.65, 0.42) * uCloudDark.w * 0.16 * up;
  vec3 col = c * light;
  if (uMore.z > 0.001) { // cloud lets light through
    float glow = pow(max(dot(d, uSunAt.xyz), 0.0), 4.0);
    vec3 fluff = mix(uCloudDark.rgb, uCloudLit.rgb, clamp(sun * 0.9 + (vPlace.y + 2.5) * 0.09 + (n1 - 0.5) * 0.9, 0.0, 1.0)) * (0.72 + 0.28 * up);
    fluff += uSunLight.rgb * glow * 0.10 * (0.4 + n1);
    col = mix(col, fluff, uMore.z);
  }
  colour = vec4(fogged(col, d, far), 1.0);
}`;

  // ---- The water. It bends the picture of the world above, which was painted upside down beforehand.
  const WATER_VS = `${FRAME}
out vec3 vPlace;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vPlace = vec3((p.x * 2.0 - 1.0) * 420.0, 0.0, -6.0 + p.y * 520.0);
  gl_Position = uView * vec4(vPlace, 1.0);
}`;
  const WATER_FS = `${FRAME}${AIR}
uniform sampler2D uMirror;
in vec3 vPlace; out vec4 colour;
void main() {
  vec3 to = vPlace - vec3(uEye.xy, 0.0);
  float far = length(to);
  vec3 d = to / far;
  vec2 q = vec2(vPlace.x, vPlace.z + uEye.z);
  float rough = uWater.w;
  vec2 a = texture(uNoise, q * vec2(0.055, 0.11) + vec2(T * 0.012, T * 0.021)).rg - 0.5;
  vec2 b = texture(uNoise, q * vec2(0.19, 0.33) - vec2(T * 0.026, T * 0.017)).rg - 0.5;
  vec2 e = texture(uNoise, q * vec2(0.021, 0.034) + vec2(0.0, T * 0.009)).rg - 0.5;
  float near = 1.0 / (1.0 + far * 0.016);
  vec2 w = (a * 0.9 + b * 0.55 * near + e * 1.2) * rough;
  // The flock's wings ruffle the water under it.
  float under = exp(-sq((vPlace.x - uFlock.x) / (uFlock.w + 1.0)) - sq((vPlace.z - uFlock.z) / (uFlock.w * 1.6 + 1.0))) * (1.0 - smoothstep(2.0, 9.0, uFlock.y));
  w += (texture(uNoise, q * 0.7 + T * 0.13).rg - 0.5) * under * 0.9;
  vec3 n = normalize(vec3(w.x * 0.55, 1.0, w.y * 0.55));
  if (uScreen.w > 0.01) { // rings where the rain lands
    vec2 g = q * 1.1; vec2 cell = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(cell); float t = fract(T * 1.3 + h * 7.0);
    float r = length(f - (vec2(h, fract(h * 17.0)) - 0.5) * 0.5);
    n.xz += normalize(f + 1e-3) * sin((r - t * 0.45) * 46.0) * (1.0 - smoothstep(0.0, 0.1, abs(r - t * 0.45))) * (1.0 - t) * 0.5 * uScreen.w * near;
  }
  vec2 uv = gl_FragCoord.xy / uScreen.xy;
  uv += vec2(n.x * 0.20, -abs(n.z) * 0.16 - n.z * 0.10) * (0.25 + 0.75 * near);
  vec3 mirror = texture(uMirror, clamp(uv, 0.002, 0.998)).rgb;
  float facing = max(dot(-d, n), 0.0);
  float shine = 0.06 + 0.94 * pow(1.0 - facing, 3.6);
  vec3 deep = uWater.rgb * (0.7 + 0.6 * uAmbient.rgb) + air(vec3(0.0, 0.5, 0.87)) * 0.035;
  vec3 c = mix(deep, mirror, clamp(shine * 0.93 + 0.05, 0.0, 1.0));
  vec3 bounce = reflect(d, normalize(vec3(n.x, 1.0, n.z)));
  bounce.y = abs(bounce.y);
  float glint = pow(max(dot(bounce, uSunAt.xyz), 0.0), 240.0) * mix(1.0, 0.28, uSunAt.w);
  float speck = smoothstep(0.52, 0.80, texture(uNoise, q * vec2(0.8, 0.5) + T * 0.05).g);
  c += uSunLight.rgb * glint * (0.35 + 2.2 * speck) * (uSunLight.w > 0.001 ? 1.0 : 0.25);
  // White caps in a blow.
  float cap = smoothstep(0.23, 0.36, a.x * 0.8 + e.y * 0.9) * smoothstep(0.6, 0.95, rough) * near;
  c = mix(c, uAmbient.rgb * 1.5 + 0.08, cap * 0.55 * texture(uNoise, q * 0.9).r);
  c += vec3(0.7, 0.8, 1.0) * uMore.w * 0.12;
  colour = vec4(fogged(c, d, far), 1.0 - uMore.z);
}`;

  // ---- Solid things: trees, towers, arches, houses, balloons, rings.
  const THING_VS = `${FRAME}${LAND}
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColour;  // w: material
layout(location = 3) in vec4 iPlace;   // x, y, ahead; w: turn about the upright
layout(location = 4) in vec4 iSize;    // x, y, z; w: 1 to stand on the land
layout(location = 5) in vec4 iTint;    // colour; w: a number of its own
out vec3 vPlace; out vec3 vNormal; out vec3 vColour; out vec3 vLocal; flat out float vKind; flat out float vOwn;
void main() {
  vec3 p = aPlace, n = aNormal;
  vKind = aColour.w;
  if (vKind == 5.0) { // a sail turns about its own middle
    float c = cos(iTint.w), s = sin(iTint.w);
    p.xy = mat2(c, s, -s, c) * p.xy; n.xy = mat2(c, s, -s, c) * n.xy;
  }
  vLocal = p;
  p *= iSize.xyz; n /= iSize.xyz;
  if (vKind == 3.0) { // leaves stir
    float sway = sin(T * 1.7 + iPlace.x * 0.7 + (iPlace.z + uEye.z) * 0.3 + p.y * 0.35) + 0.5 * sin(T * 3.1 + p.x + p.z);
    p.x += sway * 0.05 * max(p.y, 0.0) * (0.6 + uWater.w);
    p.z += sway * 0.02 * max(p.y, 0.0);
  }
  float c = cos(iPlace.w), s = sin(iPlace.w);
  p.xz = mat2(c, s, -s, c) * p.xz; n.xz = mat2(c, s, -s, c) * n.xz;
  p += iPlace.xyz;
  if (iSize.w > 0.5) p.y += landAt(iPlace.x, iPlace.z + uEye.z) - 0.12;
  vPlace = p; vNormal = n; vColour = aColour.rgb * iTint.rgb; vOwn = iTint.w;
  gl_Position = uView * vec4(p.x, p.y * uForward.w, p.z, 1.0);
}`;
  const THING_FS = `${FRAME}${AIR}
in vec3 vPlace; in vec3 vNormal; in vec3 vColour; in vec3 vLocal; flat in float vKind; flat in float vOwn;
out vec4 colour;
void main() {
  if (uForward.w < 0.0 && vPlace.y < 0.0) discard;
  // Whatever has passed the flock thins out, so it never hides it from the eye.
  if (vPlace.z < 26.0 && abs(vPlace.x) < 14.0) {
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (grain > smoothstep(12.0, 26.0, vPlace.z) * 0.9 + 0.08) discard;
  }
  vec3 to = vPlace - vec3(uEye.xy, 0.0);
  float far = length(to);
  vec3 d = to / far;
  vec3 n = normalize(vNormal);
  if (dot(n, d) > 0.0) n = -n;
  vec3 c = vColour;
  vec3 glow = vec3(0.0);
  float soft = 0.0;
  if (vKind == 1.0) {
    glow = c * (1.4 + 0.25 * sin(T * 3.0 + vOwn * 9.0)) * uScreen.z;
  } else if (vKind == 2.0 || vKind == 7.0) {
    // Blocks of stone, and on a house, rows of windows, some of them lit.
    vec2 q = abs(vNormal.x) > abs(vNormal.z) ? vPlace.zy + vec2(uEye.z, 0.0) : vPlace.xy;
    vec2 g = q * vec2(1.05, 1.9);
    g.x += 0.5 * mod(floor(g.y), 2.0);
    vec2 f = abs(fract(g) - 0.5);
    float line = (1.0 - smoothstep(0.43, 0.5, f.x)) * (1.0 - smoothstep(0.40, 0.5, f.y));
    c *= (0.62 + 0.38 * line) * (0.82 + 0.36 * hash(floor(g)));
    if (vKind == 2.0 && abs(n.y) < 0.5) {
      vec2 w = vec2(q.x * 0.72, q.y * 0.52), id = floor(w), p = fract(w) - vec2(0.5, 0.48);
      float pane = (1.0 - smoothstep(0.19, 0.21, abs(p.x))) * (1.0 - smoothstep(0.28, 0.30, abs(p.y)));
      float frame = smoothstep(0.018, 0.03, abs(p.x)) * smoothstep(0.018, 0.03, abs(p.y - 0.05));
      float on = step(0.42, hash(id + floor(vOwn * 91.0)));
      if (id.y >= 0.0) {
        c = mix(c, vec3(0.02, 0.025, 0.04), pane);
        glow = vec3(1.0, 0.52, 0.17) * pane * frame * on * (0.55 + 0.9 * hash(id + 3.3)) * 0.95 * uScreen.z;
      }
    }
  } else if (vKind == 3.0) {
    soft = 0.75;
    c *= 0.7 + 0.6 * texture(uNoise, vLocal.xy * 0.33 + vLocal.z * 0.21).g;
  } else if (vKind == 4.0) {
    soft = 0.45;
    float e = pow(1.0 - max(dot(n, -d), 0.0), 2.5);
    float vein = texture(uNoise, vec2((vPlace.x + vPlace.z + uEye.z) * 0.16, vPlace.y * 0.035)).g * 0.6 + texture(uNoise, vec2((vPlace.x - vPlace.z - uEye.z) * 0.05, vPlace.y * 0.09)).r * 0.6;
    c *= 0.25 + 1.15 * vein * vein;
    glow = air(reflect(d, n)) * (0.10 + 0.55 * e) + vec3(0.02, 0.11, 0.17) * (0.1 + 1.9 * smoothstep(0.55, 1.0, vein));
    c = mix(c, vec3(0.85, 0.93, 1.0), smoothstep(0.35, 0.8, n.y));
  } else if (vKind == 6.0) {
    c *= 0.65 + 0.7 * texture(uNoise, vec2(vPlace.x + vPlace.z + uEye.z, vPlace.y * 1.7) * 0.11).r;
    c = mix(c, vec3(0.72, 0.82, 0.95), uLandLow.w * smoothstep(0.25, 0.7, n.y + 0.25 * texture(uNoise, vPlace.xy * 0.13).r));
    c = mix(c, c * 0.35, (1.0 - smoothstep(0.0, 1.6, vPlace.y)) * (1.0 - uMore.z));
  } else if (vKind == 5.0) {
    soft = 0.55;
  } else if (vKind == 8.0) {
    // Silk in stripes, with the burner's light inside it.
    float a = atan(vLocal.x, vLocal.z) / 6.2832 * 12.0;
    vec3 stripe = mix(vColour, vec3(0.95, 0.86, 0.74), step(0.5, fract(a)));
    c = mix(stripe, vColour * 0.7, step(0.86, abs(fract(vLocal.y * 1.25 + 0.5) - 0.5) * 2.0));
    c *= 0.86 + 0.14 * cos((fract(a * 2.0) - 0.5) * 3.14);
    glow = c * vec3(1.0, 0.55, 0.22) * (1.0 - smoothstep(-1.2, 0.7, vLocal.y)) * 0.55;
    soft = 0.6;
  }
  float s = dot(n, uSunAt.xyz);
  float sun = mix(max(s, 0.0), max(s * 0.5 + 0.5, 0.0), soft);
  float through = pow(max(dot(d, uSunAt.xyz), 0.0), 3.0) * soft; // light coming through from behind
  float rim = pow(1.0 - max(dot(n, -d), 0.0), 4.0) * pow(max(dot(d, uSunAt.xyz), 0.0), 2.0);
  vec3 light = uAmbient.rgb * (0.55 + 0.55 * n.y) + uSunLight.rgb * (sun * 0.42 + through * 0.40) + air(vec3(0.0, 0.25, 0.97)) * 0.10;
  light += vec3(0.7, 0.8, 1.0) * uMore.w * 0.8;
  light += uGlow.rgb * 0.7 * exp(-dot(vPlace - uFlock.xyz, vPlace - uFlock.xyz) / (30.0 + uFlock.w * uFlock.w)) * uGlow.w;
  vec3 col = c * light + uSunLight.rgb * rim * 0.22 + glow;
  colour = vec4(fogged(col, d, far * (vKind == 1.0 ? 0.55 : 1.0)), 1.0);
}`;

  // ---- The birds. The wings are bent here, so thousands cost the phone almost nothing.
  const BIRD_VS = `${FRAME}${AIR}
layout(location = 0) in vec3 aPlace;
layout(location = 3) in vec4 iPlace;  // x, y, ahead; w: where the wings are in their beat
layout(location = 4) in vec4 iFly;    // velocity; w: light carried
layout(location = 5) in vec4 iSelf;   // lean, size, kind (0 bird, 1 falcon, 2 stray), own number
out vec3 vPlace; out vec3 vColour; out vec3 vNormal;
void main() {
  vec3 p = aPlace;
  float wing = max(abs(p.x) - 0.05, 0.0), side = sign(p.x);
  float rest = smoothstep(0.35, 0.9, sin(iPlace.w * 0.11 + iSelf.w * 40.0));        // now and then a glide
  float beat = iPlace.w;
  float a = mix(sin(beat) * 0.95 + 0.12, 0.16, rest);
  float b = mix(sin(beat - 1.0) * 1.15, -0.10, rest);
  if (iSelf.z == 1.0) { a = mix(a, -0.12, 0.55); b = mix(b, 0.1, 0.5); }
  float inner = min(wing, 0.43), outer = max(wing - 0.43, 0.0);
  float x = cos(a) * inner + cos(a * 0.6 + b) * outer, y = sin(a) * inner + sin(a * 0.6 + b) * outer;
  float bend = wing > 0.43 ? a * 0.6 + b : a;
  vec3 n = wing > 0.0 ? vec3(-sin(bend) * side, cos(bend), 0.0) : vec3(p.x * 4.0, p.y * 6.0 + 0.3, 0.0);
  p = vec3(side * (min(abs(p.x), 0.05) + x), p.y + y, p.z);

  vec3 forward = normalize(vec3(iFly.xy, iFly.z + uSheen.w));
  vec3 right = normalize(vec3(forward.z, 0.0, -forward.x));
  vec3 up = cross(forward, right);
  float c = cos(iSelf.x), s = sin(iSelf.x);
  vec3 r2 = right * c + up * s, u2 = up * c - right * s;
  float size = iSelf.y * uCoat.w;
  vPlace = iPlace.xyz + (r2 * p.x + u2 * p.y + forward * p.z) * size;
  n = normalize(r2 * n.x + u2 * n.y + forward * n.z);
  vNormal = n;

  vec3 d = normalize(vPlace - vec3(uEye.xy, 0.0));
  if (dot(n, d) > 0.0) n = -n;
  vec3 body = iSelf.z == 1.0 ? vec3(0.15, 0.085, 0.06) : iSelf.z == 2.0 ? mix(uCoat.rgb, vec3(0.30, 0.30, 0.36), 0.35) : uCoat.rgb;
  float sun = max(dot(n, uSunAt.xyz), 0.0);
  float edge = pow(1.0 - abs(dot(n, d)), 2.0);
  vec3 light = uAmbient.rgb * (0.7 + 0.5 * n.y) + uSunLight.rgb * sun * 0.7;
  vec3 col = body * light + uSheen.rgb * air(reflect(d, n)) * (0.05 + 0.28 * edge);
  col += body * uSunLight.rgb * pow(max(dot(d, uSunAt.xyz), 0.0), 3.0) * 0.25;
  if (iSelf.z == 1.0) col += vec3(0.7, 0.10, 0.03) * (0.16 + 0.5 * edge);
  float g = iFly.w;
  g *= 0.45 + 0.85 * fract(iSelf.w * 7.31) + 0.25 * n.y;                                 // no two carry it alike
  col += uGlow.rgb * (g * 0.75 + g * g * 0.65);
  col += vec3(0.7, 0.8, 1.0) * uMore.w * 0.25;
  vColour = col;
  gl_Position = uView * vec4(vPlace.x, vPlace.y * uForward.w, vPlace.z, 1.0);
}`;
  const BIRD_FS = `${FRAME}${AIR}
in vec3 vPlace; in vec3 vColour; in vec3 vNormal;
out vec4 colour;
void main() {
  if (uForward.w < 0.0 && vPlace.y < 0.0) discard;
  vec3 to = vPlace - vec3(uEye.xy, 0.0);
  float far = length(to);
  colour = vec4(fogged(vColour, to / far, far * 0.8), 1.0);
}`;

  // ---- Lights: motes, sparks, feathers' glints. Each is a small square that always faces the eye.
  const LIGHT_VS = `${FRAME}
layout(location = 3) in vec4 iPlace;  // x, y, ahead, size
layout(location = 4) in vec4 iColour; // w: kind (0 soft, 1 star, 2 a ring of light)
out vec2 vAt; flat out vec4 vColour; out float vFar;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vAt = p; vColour = iColour;
  vec3 at = iPlace.xyz + (uRight.xyz * p.x + uUp.xyz * p.y) * iPlace.w;
  vFar = iPlace.z;
  gl_Position = uView * vec4(at.x, at.y * uForward.w, at.z, 1.0);
}`;
  const LIGHT_FS = `${FRAME}
in vec2 vAt; flat in vec4 vColour; in float vFar; out vec4 colour;
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float a;
  if (vColour.w < 0.5) a = exp(-r * r * 5.5) - 0.004;
  else if (vColour.w < 1.5) {
    float cross_ = exp(-abs(vAt.x) * 26.0 - abs(vAt.y) * 3.6) + exp(-abs(vAt.y) * 26.0 - abs(vAt.x) * 3.6);
    a = exp(-r * r * 60.0) * 3.2 + exp(-r * r * 9.0) * 0.32 + cross_ * 0.7 * (1.0 - r);
  } else a = (1.0 - smoothstep(0.0, 0.10, abs(r - 0.86))) * 0.6;
  float fade = exp(-max(vFar, 0.0) * uMid.w * 0.8) * smoothstep(1.0, 7.0, vFar);
  colour = vec4(vColour.rgb * max(a, 0.0) * fade, 0.0);
}`;

  // Streaks: a falcon's stoop, lightning, the lighthouse beam. A strip from one place to another.
  const STREAK_VS = `${FRAME}
layout(location = 3) in vec4 iFrom;   // x, y, ahead, width there
layout(location = 4) in vec4 iTo;     // x, y, ahead, width there
layout(location = 5) in vec4 iColour; // w: how it fades along its length (0 even, 1 from nothing)
out vec2 vAt; flat out vec4 vColour; out float vFar; out float vWide;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 a = iFrom.xyz, b = iTo.xyz;
  vec3 mid = mix(a, b, p.y);
  vec3 across = normalize(cross(b - a, mid - vec3(uEye.xy, 0.0)) + 1e-5);
  vec3 at = mid + across * (p.x * 2.0 - 1.0) * mix(iFrom.w, iTo.w, p.y);
  // Its place across is carried with its width, so a strip that widens still fades evenly to both edges.
  vWide = mix(iFrom.w, iTo.w, p.y);
  vAt = vec2((p.x * 2.0 - 1.0) * vWide, p.y); vColour = iColour; vFar = at.z;
  gl_Position = uView * vec4(at.x, at.y * uForward.w, at.z, 1.0);
}`;
  const STREAK_FS = `${FRAME}
in vec2 vAt; flat in vec4 vColour; in float vFar; in float vWide; out vec4 colour;
void main() {
  float x = min(abs(vAt.x) / max(vWide, 1e-4), 1.0), y = clamp(vAt.y, 0.0, 1.0);
  float a = exp(-x * x * 5.0) * (1.0 - x) * mix(1.0, y * y, clamp(vColour.w, 0.0, 1.0)) * smoothstep(0.5, 5.0, vFar);
  if (vColour.w < 0.0) a = exp(-x * x * 5.0) * (1.0 - x) * (1.0 - x) * pow(1.0 - y, 1.6) * smoothstep(12.0, 46.0, vFar); // a beam in the rain
  colour = vec4(vColour.rgb * a, 0.0);
}`;

  // Rain, snow, and sparks adrift over the marsh. Each drop works out its own place from its number.
  const WEATHER_VS = `${FRAME}
uniform vec4 uWeather; // rain, snow, sparks, wind
out vec2 vAt; flat out vec4 vColour;
float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  float i = float(gl_InstanceID);
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 box = vec3(44.0, 30.0, 62.0);
  vec3 r = vec3(h1(i), h1(i + 71.3), h1(i + 157.9));
  float kind = uWeather.x > 0.01 ? 0.0 : uWeather.y > 0.01 ? 1.0 : 2.0;
  float fall = kind == 0.0 ? 34.0 : kind == 1.0 ? 2.6 + r.x : -0.35;
  vec3 at = r * box;
  at.y -= T * fall;
  at.x += T * uWeather.w * (kind == 0.0 ? 1.0 : 0.3) + (kind > 0.5 ? sin(T * (0.6 + r.y) + r.z * 40.0) * 1.3 : 0.0);
  at.z -= uEye.z;
  at.x -= uEye.x;
  at = mod(at, box);
  at += vec3(uEye.x - box.x * 0.5, 0.0, 2.0);
  vAt = p * 2.0 - 1.0;
  vec3 a;
  if (kind == 0.0) {
    vec3 along = normalize(vec3(uWeather.w * 0.05, -1.0, -uSheen.w * 0.030)) * 1.15;
    vec3 across = normalize(cross(along, at - vec3(uEye.xy, 0.0)));
    a = at + along * p.y + across * (p.x - 0.5) * 0.035;
    vColour = vec4(vec3(0.42, 0.52, 0.58) * 0.42 * uWeather.x * (1.0 + 3.0 * uMore.w), 0.0);
  } else {
    float size = kind == 1.0 ? 0.045 + 0.06 * r.z : 0.05 + 0.05 * r.x;
    a = at + (uRight.xyz * vAt.x + uUp.xyz * vAt.y) * size;
    float wink = kind == 1.0 ? 1.0 : smoothstep(0.2, 1.0, sin(T * (1.0 + r.y * 2.0) + r.z * 50.0));
    vColour = vec4((kind == 1.0 ? vec3(0.75, 0.85, 1.0) * 0.75 * uWeather.y : vec3(1.0, 0.72, 0.25) * 1.3 * uWeather.z * wink) * (1.0 - smoothstep(40.0, 64.0, at.z)), 1.0);
  }
  vColour.rgb *= smoothstep(2.0, 7.0, at.z);
  gl_Position = uView * vec4(a, 1.0);
}`;
  const WEATHER_FS = `#version 300 es
precision highp float;
in vec2 vAt; flat in vec4 vColour; out vec4 colour;
void main() {
  float a = vColour.w > 0.5 ? max(0.0, 1.0 - dot(vAt, vAt)) : max(0.0, 1.0 - abs(vAt.x)) * clamp(0.5 - 0.5 * vAt.y, 0.0, 1.0);
  colour = vec4(vColour.rgb * a, 0.0);
}`;

  // Mist lying on the water: a few wide sheets the flock passes through.
  const MIST_VS = `${FRAME}
out vec3 vPlace;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  float gap = 26.0;
  float s = (floor(uEye.z / gap) + float(5 - gl_InstanceID) + 0.6) * gap;
  vPlace = vec3((p.x * 2.0 - 1.0) * 90.0, -0.2 + p.y * 7.5, s - uEye.z);
  gl_Position = uView * vec4(vPlace, 1.0);
}`;
  const MIST_FS = `${FRAME}${AIR}
in vec3 vPlace; out vec4 colour;
void main() {
  float s = vPlace.z + uEye.z;
  vec2 q = vec2(vPlace.x * 0.022 + T * 0.006 + s * 0.13, vPlace.y * 0.075 + s * 0.07);
  float n = texture(uNoise, q).r * 0.7 + texture(uNoise, q * 2.7 + T * 0.01).g * 0.3;
  float a = smoothstep(0.42, 0.80, n) * (1.0 - smoothstep(1.5, 7.2, vPlace.y)) * smoothstep(-0.1, 1.8, vPlace.y) * smoothstep(4.0, 20.0, vPlace.z);
  vec3 d = normalize(vPlace - vec3(uEye.xy, 0.0));
  colour = vec4(air(normalize(vec3(d.x, 0.05, d.z))) * 0.95, a * 0.34);
}`;

  // ---- The finish: bright things bleed light, the sun throws shafts past the flock, and the
  // whole is turned from amounts of light into a picture.
  const BRIGHT_FS = `#version 300 es
precision highp float;
uniform sampler2D uFrom; uniform vec2 uDot; uniform float uOver;
in vec2 vAt; out vec4 colour;
void main() {
  vec3 c = vec3(0.0); float sum = 0.0;
  for (int i = 0; i < 4; i += 1) {
    vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0;
    vec3 s = min(texture(uFrom, vAt + o * uDot).rgb, 9.0);
    float w = 1.0 / (1.0 + dot(s, vec3(0.3)));
    c += s * w; sum += w;
  }
  c /= sum;
  float l = max(c.r, max(c.g, c.b));
  colour = vec4(c * smoothstep(uOver, uOver * 2.2, l), 1.0);
}`;
  const SOFTEN_FS = `#version 300 es
precision highp float;
uniform sampler2D uFrom; uniform vec2 uDot;
in vec2 vAt; out vec4 colour;
void main() {
  vec3 c = texture(uFrom, vAt).rgb * 4.0;
  for (int i = 0; i < 4; i += 1) { vec2 o = vec2(i & 1, i >> 1) * 2.0 - 1.0; c += texture(uFrom, vAt + o * uDot).rgb; }
  colour = vec4(c / 8.0, 1.0);
}`;
  const SPREAD_FS = `#version 300 es
precision highp float;
uniform sampler2D uFrom; uniform vec2 uDot; uniform float uGain;
in vec2 vAt; out vec4 colour;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uFrom, vAt + vec2(-2.0, 0.0) * uDot).rgb + texture(uFrom, vAt + vec2(2.0, 0.0) * uDot).rgb;
  c += texture(uFrom, vAt + vec2(0.0, -2.0) * uDot).rgb + texture(uFrom, vAt + vec2(0.0, 2.0) * uDot).rgb;
  c += (texture(uFrom, vAt + vec2(-1.0, 1.0) * uDot).rgb + texture(uFrom, vAt + vec2(1.0, 1.0) * uDot).rgb) * 2.0;
  c += (texture(uFrom, vAt + vec2(-1.0, -1.0) * uDot).rgb + texture(uFrom, vAt + vec2(1.0, -1.0) * uDot).rgb) * 2.0;
  colour = vec4(c / 12.0 * uGain, 0.0);
}`;
  const SHAFT_FS = `#version 300 es
precision highp float;
uniform sampler2D uFrom; uniform vec2 uSunSpot; uniform float uReach; uniform float uFirst;
in vec2 vAt; out vec4 colour;
void main() {
  vec2 step_ = (uSunSpot - vAt) * uReach / 10.0;
  vec3 c = vec3(0.0); float w = 1.0, sum = 0.0; vec2 p = vAt;
  for (int i = 0; i < 10; i += 1) {
    vec2 q = clamp(p, 0.0, 1.0);
    vec3 s = texture(uFrom, q).rgb;
    if (uFirst > 0.5) { vec2 far = (q - uSunSpot) * vec2(0.8, 1.0); s = max(s - 0.35, 0.0) * exp(-dot(far, far) * 9.0); }
    c += min(s, 4.0) * w; sum += w; w *= 0.94; p += step_;
  }
  colour = vec4(c / sum, 1.0);
}`;
  const FINISH_FS = `#version 300 es
precision highp float;
uniform sampler2D uFrom, uBloom, uShafts; uniform vec4 uLook; // exposure, bloom, shafts, time
uniform vec4 uMood; // darkness at the edges, a flash, colour drained, pulse
uniform vec2 uSize;
in vec2 vAt; out vec4 colour;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 off = vAt - 0.5;
  float split = 0.0011 * dot(off, off) * 4.0 * (1.0 + uMood.w * 5.0);
  vec3 c = vec3(texture(uFrom, vAt + off * split).r, texture(uFrom, vAt).g, texture(uFrom, vAt - off * split).b);
  vec3 bloom = texture(uBloom, vAt).rgb;
  c += bloom * uLook.y + texture(uShafts, vAt).rgb * uLook.z;
  c *= uLook.x;
  float v = dot(off * vec2(0.92, 0.80), off * vec2(0.92, 0.80));
  c *= 1.0 - smoothstep(0.10, 0.62, v) * (0.62 + uMood.x);
  c += uMood.y * vec3(0.10, 0.12, 0.15);
  float l = dot(c, vec3(0.25, 0.6, 0.15));
  c = mix(c, vec3(l) * vec3(0.92, 0.97, 1.08), uMood.z);
  c = film(c * 0.92);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);
  float grey = dot(c, vec3(0.3, 0.59, 0.11));
  c = max(mix(vec3(grey), c, 1.14), 0.0);
  c += (hash(vAt * uSize + fract(uLook.w) * 61.0) - 0.5) * 0.020;
  colour = vec4(c, 1.0);
}`;

  return {
    programs: {
      sky: [SCREEN_VS, SKY_FS], face: [SCREEN_VS, FACE_FS], land: [LAND_VS, LAND_FS], water: [WATER_VS, WATER_FS],
      thing: [THING_VS, THING_FS], bird: [BIRD_VS, BIRD_FS], light: [LIGHT_VS, LIGHT_FS], streak: [STREAK_VS, STREAK_FS],
      weather: [WEATHER_VS, WEATHER_FS], mist: [MIST_VS, MIST_FS], bright: [SCREEN_VS, BRIGHT_FS], soften: [SCREEN_VS, SOFTEN_FS],
      spread: [SCREEN_VS, SPREAD_FS], shaft: [SCREEN_VS, SHAFT_FS], finish: [SCREEN_VS, FINISH_FS],
    },
    FRAME_SIZE: 16 + 21 * 4,
  };
})();

if (typeof module !== 'undefined') module.exports = EvensongShaders;
