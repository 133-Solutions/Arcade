// The backdrop: a slow, glowing cloud of colour behind the whole page, which lights up around
// the ball and sends a ring out from each broken brick. It holds no rules.
//
// It is drawn by a shader, a small program the phone's graphics chip runs for every dot on the
// screen, so it costs the game almost nothing. A browser with no 3D graphics gets the same
// picture worked out in ordinary JavaScript on a much smaller grid and stretched to fit.
// Both follow the same recipe (`shade` below and FRAGMENT further down), so they look alike.

const BlockBreakBackdrop = (() => {
  // Three colours for each level: the dark base, the cloud, and the bright accent.
  const PALETTES = [
    [[0.07, 0.05, 0.22], [0.05, 0.33, 0.45], [0.78, 0.25, 0.62]], // Warm-up: indigo, teal, magenta
    [[0.13, 0.05, 0.20], [0.45, 0.15, 0.34], [1.00, 0.55, 0.30]], // Pyramid: dusk
    [[0.14, 0.04, 0.05], [0.46, 0.13, 0.08], [1.00, 0.68, 0.22]], // Bombs away: embers
    [[0.04, 0.09, 0.16], [0.11, 0.29, 0.42], [0.50, 0.88, 1.00]], // Steel posts: ice
    [[0.05, 0.13, 0.09], [0.10, 0.40, 0.29], [0.78, 1.00, 0.42]], // Fortress: moss
    [[0.08, 0.04, 0.20], [0.28, 0.12, 0.64], [0.22, 0.94, 0.78]], // Invader: arcade
  ];
  const RIPPLE_SECONDS = 1.2;

  // ---- The recipe, in JavaScript ----

  const fract = (x) => x - Math.floor(x);
  const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * ux;
    const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * ux;
    return top + (bottom - top) * uy;
  }
  function fbm(x, y) {
    let sum = 0;
    let size = 0.5;
    for (let i = 0; i < 4; i += 1) {
      sum += size * noise(x, y);
      x = x * 2.03 + 17.0;
      y = y * 2.03 + 9.2;
      size *= 0.5;
    }
    return sum;
  }
  const smooth = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };

  // The colour of one point. u and v run 0 to 1 across and down the screen; aspect is the
  // screen's width over its height; scene = { time, palette, ball: {x, y}, glow, ripple: {x, y, age} }.
  function shade(u, v, aspect, scene, out) {
    const { time, palette } = scene;
    const px = u * aspect * 2.4;
    const py = v * 2.4;
    const qx = fbm(px + time * 0.05, py);
    const qy = fbm(px + 5.2, py + 1.3 - time * 0.04);
    const n = fbm(px + 2 * qx, py + 2 * qy + time * 0.03);
    const cloud = smooth(0.38, 0.72, n);
    const accent = smooth(0.5, 0.72, qx) * smooth(0.42, 0.7, n) * 0.55;
    const dim = 0.38 + 1.0 * cloud;
    // Thin bright threads where the cloud folds over itself.
    const fold = 1 - Math.abs(2 * fbm(px * 1.4 + 3 * qy, py * 1.4 + 3 * qx) - 1);
    const threads = fold * fold * fold * fold * fold * fold * 0.22 * cloud;

    const bx = (u - scene.ball.x) * aspect;
    const by = v - scene.ball.y;
    const light = Math.exp(-(bx * bx + by * by) * 16) * scene.glow;

    let ring = 0;
    if (scene.ripple.age < RIPPLE_SECONDS) {
      const rx = (u - scene.ripple.x) * aspect;
      const ry = v - scene.ripple.y;
      const gap = Math.sqrt(rx * rx + ry * ry) - scene.ripple.age * 0.55;
      ring = Math.exp(-gap * gap * 260) * (1 - scene.ripple.age / RIPPLE_SECONDS) * 0.4;
    }

    const cx = u - 0.5;
    const cy = v - 0.5;
    const edge = 1 - 0.9 * (cx * cx + cy * cy);
    for (let i = 0; i < 3; i += 1) {
      let c = palette[0][i] * 0.6 + (palette[1][i] - palette[0][i] * 0.6) * cloud;
      c += (palette[2][i] - c) * accent;
      c = c * dim + palette[2][i] * (light + ring + threads);
      out[i] = c * edge;
    }
    return out;
  }

  // ---- The same recipe, for the graphics chip ----

  const VERTEX = `
    attribute vec2 corner;
    void main() { gl_Position = vec4(corner, 0.0, 1.0); }
  `;
  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 size;
    uniform float time;
    uniform vec3 base;
    uniform vec3 cloudColour;
    uniform vec3 accentColour;
    uniform vec2 ball;
    uniform float glow;
    uniform vec3 ripple; // x, y, age

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float sum = 0.0;
      float amount = 0.5;
      for (int i = 0; i < 4; i++) {
        sum += amount * noise(p);
        p = p * 2.03 + vec2(17.0, 9.2);
        amount *= 0.5;
      }
      return sum;
    }
    void main() {
      vec2 uv = vec2(gl_FragCoord.x / size.x, 1.0 - gl_FragCoord.y / size.y);
      float aspect = size.x / size.y;
      vec2 p = vec2(uv.x * aspect, uv.y) * 2.4;
      vec2 q = vec2(fbm(p + vec2(time * 0.05, 0.0)), fbm(p + vec2(5.2, 1.3 - time * 0.04)));
      float n = fbm(p + 2.0 * q + vec2(0.0, time * 0.03));
      float cloud = smoothstep(0.38, 0.72, n);
      float accent = smoothstep(0.5, 0.72, q.x) * smoothstep(0.42, 0.7, n) * 0.55;
      float dim = 0.38 + 1.0 * cloud;
      float fold = 1.0 - abs(2.0 * fbm(p * 1.4 + 3.0 * q.yx) - 1.0);
      float threads = fold * fold * fold * fold * fold * fold * 0.22 * cloud;

      vec2 toBall = vec2((uv.x - ball.x) * aspect, uv.y - ball.y);
      float light = exp(-dot(toBall, toBall) * 16.0) * glow;

      float ring = 0.0;
      if (ripple.z < ${RIPPLE_SECONDS.toFixed(1)}) {
        vec2 toRipple = vec2((uv.x - ripple.x) * aspect, uv.y - ripple.y);
        float gap = length(toRipple) - ripple.z * 0.55;
        ring = exp(-gap * gap * 260.0) * (1.0 - ripple.z / ${RIPPLE_SECONDS.toFixed(1)}) * 0.4;
      }

      vec3 colour = mix(base * 0.6, cloudColour, cloud);
      colour = mix(colour, accentColour, accent);
      colour = colour * dim + accentColour * (light + ring + threads);
      vec2 c = uv - 0.5;
      colour *= 1.0 - 0.9 * dot(c, c);
      gl_FragColor = vec4(colour, 1.0);
    }
  `;

  // Sets the shader up on the canvas, or returns null if this browser can't run it.
  function startShader(canvas) {
    let gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    } catch (error) {
      gl = null;
    }
    if (!gl) return null;
    try {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const part = gl.createShader(type);
        gl.shaderSource(part, source);
        gl.compileShader(part);
        if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) return null;
        gl.attachShader(program, part);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
      gl.useProgram(program);

      // One big triangle that covers the screen.
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, 'corner');
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

      const at = {};
      for (const name of ['size', 'time', 'base', 'cloudColour', 'accentColour', 'ball', 'glow', 'ripple']) {
        at[name] = gl.getUniformLocation(program, name);
      }
      return {
        // Half the page's sharpness: the clouds are soft, so nobody can tell, and it is a quarter of the work.
        resize(width, height) {
          canvas.width = Math.max(2, Math.round(width / 2));
          canvas.height = Math.max(2, Math.round(height / 2));
          gl.viewport(0, 0, canvas.width, canvas.height);
        },
        draw(scene) {
          gl.uniform2f(at.size, canvas.width, canvas.height);
          gl.uniform1f(at.time, scene.time % 3600);
          gl.uniform3fv(at.base, scene.palette[0]);
          gl.uniform3fv(at.cloudColour, scene.palette[1]);
          gl.uniform3fv(at.accentColour, scene.palette[2]);
          gl.uniform2f(at.ball, scene.ball.x, scene.ball.y);
          gl.uniform1f(at.glow, scene.glow);
          gl.uniform3f(at.ripple, scene.ripple.x, scene.ripple.y, scene.ripple.age);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        },
      };
    } catch (error) {
      return null;
    }
  }

  // The same picture without the graphics chip: a small grid, stretched, redrawn a few times a second.
  function startPainted(canvas) {
    const context = canvas.getContext('2d');
    if (!context) return null;
    const ACROSS = 36;
    let image = null;
    let aspect = 1;
    let since = Infinity;
    const colour = [0, 0, 0];
    return {
      resize(width, height) {
        aspect = width / height;
        canvas.width = ACROSS;
        canvas.height = Math.max(2, Math.round(ACROSS / aspect));
        image = context.createImageData(canvas.width, canvas.height);
        since = Infinity;
      },
      draw(scene, seconds) {
        since += seconds;
        if (since < 0.066 || !image) return; // about 15 pictures a second is plenty for slow clouds
        since = 0;
        const { width, height, data } = image;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            shade((x + 0.5) / width, (y + 0.5) / height, aspect, scene, colour);
            const i = (y * width + x) * 4;
            data[i] = colour[0] * 255;
            data[i + 1] = colour[1] * 255;
            data[i + 2] = colour[2] * 255;
            data[i + 3] = 255;
          }
        }
        context.putImageData(image, 0, 0);
      },
    };
  }

  // Makes the backdrop on `canvas`, which the page stretches over the whole screen.
  // Returns { fit(), draw(scene, seconds) }; scene is { time, level, ball: {x, y}, glow, ripple: {x, y, age} },
  // with positions as shares of the screen, 0 to 1 across and down.
  function create(canvas) {
    let painter = startShader(canvas);
    if (!painter) {
      // A canvas that was asked for 3D can't then be drawn on the ordinary way, so it is swapped for a fresh one.
      const fresh = canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas = fresh;
      painter = startPainted(canvas);
    } else {
      // If the phone takes the graphics chip away (it can, when memory runs short), carry on with the plain painter.
      canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        const fresh = canvas.cloneNode(false);
        canvas.replaceWith(fresh);
        canvas = fresh;
        painter = startPainted(canvas);
        fit();
      });
    }

    function fit() {
      if (painter) painter.resize(window.innerWidth, window.innerHeight);
    }

    function draw(scene, seconds) {
      if (!painter) return;
      const palette = PALETTES[(Math.max(1, scene.level) - 1) % PALETTES.length];
      painter.draw({ ...scene, palette }, seconds);
    }

    fit();
    return { fit, draw };
  }

  return { create, shade, PALETTES, RIPPLE_SECONDS };
})();

if (typeof module !== 'undefined') {
  module.exports = BlockBreakBackdrop;
}
