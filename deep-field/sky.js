// The sky under the table: drifting nebula clouds and stars. Where the browser has WebGL the
// sky is drawn by a shader (a small program for the graphics chip), so it can move every frame,
// twinkle, glow round the ball and pulse when a pulsar fires. Where it has none, the same
// clouds are painted once with ordinary canvas calls and stay still. The game plays either way.

const DeepFieldSky = (() => {
  const VERTEX = `
    attribute vec2 corner;
    varying vec2 at;
    void main() {
      at = corner * 0.5 + 0.5;
      gl_Position = vec4(corner, 0.0, 1.0);
    }
  `;

  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 at;
    uniform float time;
    uniform vec3 ball;     // x, y in table halves (0..1, 0..2), and how brightly it glows
    uniform vec3 pulse;    // how bright each of the three pulsars is
    uniform vec2 pulsarA;
    uniform vec2 pulsarB;
    uniform vec2 pulsarC;
    uniform float cheer;   // 0..1, a wash of light for a finished mission

    float hash(vec2 p) {
      p = fract(p * vec2(0.1031, 0.1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.x);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float clouds(vec2 p) {
      float sum = 0.0;
      float size = 0.5;
      for (int i = 0; i < 5; i++) {
        sum += size * noise(p);
        p = p * 2.03 + vec2(1.7, 9.2);
        size *= 0.5;
      }
      return sum;
    }
    float stars(vec2 p, float scale, float seed) {
      vec2 cell = floor(p * scale);
      vec2 inside = fract(p * scale) - 0.5;
      float pick = hash(cell + seed);
      vec2 offset = vec2(hash(cell + seed + 4.1), hash(cell + seed + 8.3)) - 0.5;
      float d = length(inside - offset * 0.7);
      float twinkle = 0.65 + 0.35 * sin(time * (1.0 + pick * 3.0) + pick * 40.0);
      return step(0.86, pick) * smoothstep(0.09, 0.0, d) * twinkle;
    }

    void main() {
      // The table is twice as tall as it is wide.
      vec2 p = vec2(at.x, (1.0 - at.y) * 2.0);
      vec2 drift = vec2(time * 0.006, -time * 0.004);
      vec2 warp = vec2(clouds(p * 1.6 + drift), clouds(p * 1.6 - drift + 5.2));
      float cloud = clouds(p * 2.2 + warp * 1.3 + drift * 2.0);
      float veil = clouds(p * 4.5 - warp * 0.8 + 11.0);

      vec3 deep = vec3(0.016, 0.027, 0.075);
      vec3 teal = vec3(0.05, 0.42, 0.50);
      vec3 violet = vec3(0.34, 0.18, 0.62);
      vec3 rose = vec3(0.78, 0.22, 0.50);
      vec3 gold = vec3(0.95, 0.62, 0.25);

      vec3 colour = deep;
      colour += teal * smoothstep(0.38, 0.80, cloud) * 0.55;
      colour += violet * smoothstep(0.42, 0.85, warp.x) * 0.50;
      colour += rose * smoothstep(0.55, 0.95, cloud * warp.y * 2.0) * 0.45;
      colour += gold * smoothstep(0.62, 0.95, veil * cloud * 1.9) * 0.30;
      colour *= 0.55 + 0.45 * smoothstep(0.2, 0.7, veil);

      float sparkle = stars(p, 34.0, 1.0) + stars(p, 61.0, 7.0) * 0.6 + stars(p, 17.0, 3.0) * 1.3;
      colour += vec3(0.85, 0.92, 1.0) * sparkle;

      // Light from the ball and the pulsars.
      float near = length(p - ball.xy);
      colour += vec3(0.35, 0.62, 0.80) * ball.z * 0.20 / (1.0 + near * near * 110.0);
      float a = length(p - pulsarA);
      float b = length(p - pulsarB);
      float c = length(p - pulsarC);
      colour += vec3(1.0, 0.45, 0.85) * (pulse.x / (1.0 + a * a * 60.0) + pulse.y / (1.0 + b * b * 60.0) + pulse.z / (1.0 + c * c * 60.0)) * 0.7;
      colour += vec3(0.9, 0.75, 0.4) * cheer * 0.25 * (0.5 + 0.5 * cloud);

      // Darker toward the edges, so the middle of the table reads best.
      vec2 middle = at - 0.5;
      colour *= 1.0 - dot(middle, middle) * 0.9;
      gl_FragColor = vec4(colour, 1.0);
    }
  `;

  // The same clouds in plain JavaScript, for the still picture.
  function hash(x, y) {
    let px = (x * 0.1031) % 1;
    let py = (y * 0.103) % 1;
    if (px < 0) px += 1;
    if (py < 0) py += 1;
    const d = px * (py + 33.33) + py * (px + 33.33);
    px += d;
    py += d;
    const v = (px + py) * px;
    return v - Math.floor(v);
  }
  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
    const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  }
  function clouds(x, y) {
    let sum = 0;
    let size = 0.5;
    for (let i = 0; i < 5; i += 1) {
      sum += size * noise(x, y);
      x = x * 2.03 + 1.7;
      y = y * 2.03 + 9.2;
      size *= 0.5;
    }
    return sum;
  }
  const smooth = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  function paintStill(canvas) {
    const context = canvas.getContext('2d');
    if (!context) return;
    const columns = 100;
    const rows = 200;
    const small = document.createElement('canvas');
    small.width = columns;
    small.height = rows;
    const smallContext = small.getContext('2d');
    const image = smallContext.createImageData(columns, rows);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = (column + 0.5) / columns;
        const y = ((row + 0.5) / rows) * 2;
        const warpX = clouds(x * 1.6, y * 1.6);
        const warpY = clouds(x * 1.6 + 5.2, y * 1.6 + 5.2);
        const cloud = clouds(x * 2.2 + warpX * 1.3, y * 2.2 + warpY * 1.3);
        const veil = clouds(x * 4.5 - warpX * 0.8 + 11, y * 4.5 - warpY * 0.8 + 11);
        let r = 0.016;
        let g = 0.027;
        let b = 0.075;
        const teal = smooth(0.38, 0.8, cloud) * 0.55;
        const violet = smooth(0.42, 0.85, warpX) * 0.5;
        const rose = smooth(0.55, 0.95, cloud * warpY * 2) * 0.45;
        const gold = smooth(0.62, 0.95, veil * cloud * 1.9) * 0.3;
        r += 0.05 * teal + 0.34 * violet + 0.78 * rose + 0.95 * gold;
        g += 0.42 * teal + 0.18 * violet + 0.22 * rose + 0.62 * gold;
        b += 0.5 * teal + 0.62 * violet + 0.5 * rose + 0.25 * gold;
        const shade = (0.55 + 0.45 * smooth(0.2, 0.7, veil)) * (1 - ((x - 0.5) ** 2 + (y / 2 - 0.5) ** 2) * 0.9);
        const i = (row * columns + column) * 4;
        image.data[i] = Math.min(255, r * shade * 255);
        image.data[i + 1] = Math.min(255, g * shade * 255);
        image.data[i + 2] = Math.min(255, b * shade * 255);
        image.data[i + 3] = 255;
      }
    }
    smallContext.putImageData(image, 0, 0);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(small, 0, 0, canvas.width, canvas.height);

    // Stars, sharp at full size.
    const count = 260;
    for (let i = 0; i < count; i += 1) {
      const x = hash(i * 7.3, 1.7) * canvas.width;
      const y = hash(3.1, i * 5.9) * canvas.height;
      const size = (0.4 + hash(i, i * 2.2) ** 3 * 1.6) * (canvas.width / 400);
      context.globalAlpha = 0.35 + hash(i * 1.3, 9.9) * 0.65;
      context.fillStyle = hash(i, 4.4) > 0.8 ? '#ffe6b8' : '#e6f0ff';
      context.beginPath();
      context.arc(x, y, size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function create(canvas, table) {
    let gl = null;
    let uniforms = null;
    let still = false;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
      return shader;
    }

    function start() {
      try {
        gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
        if (!gl) return false;
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('link');
        gl.useProgram(program);
        const buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const corner = gl.getAttribLocation(program, 'corner');
        gl.enableVertexAttribArray(corner);
        gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
        uniforms = {};
        for (const name of ['time', 'ball', 'pulse', 'pulsarA', 'pulsarB', 'pulsarC', 'cheer']) {
          uniforms[name] = gl.getUniformLocation(program, name);
        }
        const place = (bumper) => [bumper.x / table.width, bumper.y / table.width];
        gl.uniform2fv(uniforms.pulsarA, place(table.bumpers[0]));
        gl.uniform2fv(uniforms.pulsarB, place(table.bumpers[1]));
        gl.uniform2fv(uniforms.pulsarC, place(table.bumpers[2]));
        canvas.addEventListener('webglcontextlost', (lost) => {
          lost.preventDefault();
          gl = null; // the graphics chip was taken away: fall back to the still picture
          still = false;
        });
        return true;
      } catch (error) {
        gl = null;
        return false;
      }
    }

    const moving = start();

    // The sky is drawn at a fraction of the screen's sharpness: clouds are soft anyway, and
    // this keeps a phone cool.
    function resize(width, height) {
      const scale = moving && gl ? 0.5 : 1;
      canvas.width = Math.max(2, Math.round(width * scale));
      canvas.height = Math.max(2, Math.round(height * scale));
      still = false;
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    }

    // `light` is { time, ball: {x, y, glow}, pulse: [a, b, c], cheer }.
    function draw(light) {
      if (gl) {
        gl.uniform1f(uniforms.time, light.time % 3600);
        gl.uniform3f(uniforms.ball, light.ball.x / table.width, light.ball.y / table.width, light.ball.glow);
        gl.uniform3f(uniforms.pulse, light.pulse[0], light.pulse[1], light.pulse[2]);
        gl.uniform1f(uniforms.cheer, light.cheer);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }
      if (still) return;
      if (moving) {
        // The shader was lost after the canvas had been given to WebGL, and a canvas can't
        // change its kind: leave the last picture there.
        still = true;
        return;
      }
      paintStill(canvas);
      still = true;
    }

    return { resize, draw, moving: () => Boolean(gl) };
  }

  return { create, clouds };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldSky;
}
