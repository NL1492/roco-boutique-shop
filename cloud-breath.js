// Organic 6-second seamless-loop WebGL cloud breathing shader
// Inspired by daddyyankee.com's hero cumulus cloud: anchors the mountains/trees/wires
// cleanly via cloud_breath_mask.webp while upper cumulus lobes & internal puffs softly
// swell, curl, and shimmer on a seamless circular-phase 6.0s breathing cycle.
export function initCloudBreath(canvas, {
  cloudSrc = './assets/cloud_backdrop.webp?v=7',
  maskSrc = './assets/cloud_breath_mask.webp?v=7',
} = {}) {
  if (!canvas) return { start() {}, stop() {}, resize() {} };

  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: true });
  if (!gl) {
    // Graceful static fallback if WebGL context is unavailable
    canvas.style.background = `url("${cloudSrc}") center bottom / cover no-repeat`;
    return { start() {}, stop() {}, resize() {} };
  }

  const vsSrc = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main() {
      vUv = aPos * 0.5 + 0.5;
      vUv.y = 1.0 - vUv.y;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const fsSrc = `
    precision mediump float;
    varying vec2 vUv;
    uniform sampler2D uCloud;
    uniform sampler2D uMask;
    uniform float uTime;
    uniform vec2 uRes;
    uniform float uImgAspect;

    // Smooth 2D value noise for organic cumulus puff billowing
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      // Full-height bottom-anchored framing:
      // Keeps uv.y = 0 flush with the very top edge of the CRT screen so neither the
      // rounded cumulus cloud dome nor the top-left cables EVER suffer a horizontal cutoff!
      float canvasAspect = uRes.x / max(uRes.y, 1.0);
      vec2 uv = vUv;
      if (canvasAspect < uImgAspect) {
        // Narrow/square screen: preserve aspect ratio centered horizontally
        float scaleX = canvasAspect / uImgAspect;
        uv.x = 0.5 + (vUv.x - 0.5) * scaleX;
      }

      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.0);
        return;
      }

      // 6.0-second seamless circular breathing cycle (matches daddyyankee.com loop period)
      float phase = uTime * (6.2831853 / 6.0);
      float breathe = 0.5 - 0.5 * cos(phase); // 0 -> 1 -> 0 smoothly over 6s

      // Mask = 1.0 on billowing cumulus clouds & outer lobes, 0.0 on anchored green mountains/wires
      float m = texture2D(uMask, uv).r;

      // 2-octave circular-phase organic UV turbulence (zero seam on 6s loop!)
      vec2 c1 = vec2(cos(phase), sin(phase)) * 0.48;
      vec2 c2 = vec2(sin(phase + 1.3), cos(phase - 0.7)) * 0.82;

      float n1x = noise(uv * 3.8 + c1) - 0.5;
      float n1y = noise(uv * 3.8 + c1 + vec2(7.3, 2.9)) - 0.5;
      float n2x = noise(uv * 7.8 + c2 + vec2(3.1, 9.4)) - 0.5;
      float n2y = noise(uv * 7.8 + c2 + vec2(11.7, 5.2)) - 0.5;

      vec2 billow = vec2(n1x * 0.024 + n2x * 0.009, n1y * 0.028 + n2y * 0.011);

      // Noticeable organic cumulus expansion from cloud core (0.52, 0.74) during inhale
      vec2 fromCore = uv - vec2(0.52, 0.74);
      vec2 swell = -fromCore * (breathe * 0.045) + vec2(0.0, breathe * 0.022);

      vec2 warpedUv = clamp(uv + (billow + swell) * m, 0.001, 0.999);

      // Keep mountain pixels strictly unwarped even if neighbor mask bleeds
      float mWarp = texture2D(uMask, warpedUv).r;
      vec2 finalUv = mix(uv, warpedUv, min(m, mWarp + 0.35));

      vec4 col = texture2D(uCloud, finalUv);

      // Warm sunlit breathing luminescence pulsing softly through the cumulus puffs
      float lumBoost = 1.0 + (breathe * 0.068 + n1y * 0.045) * m;
      col.rgb = min(col.rgb * lumBoost, vec3(1.0));

      gl_FragColor = col;
    }
  `;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    return sh;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uCloud = gl.getUniformLocation(prog, 'uCloud');
  const uMask = gl.getUniformLocation(prog, 'uMask');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uImgAspect = gl.getUniformLocation(prog, 'uImgAspect');

  let imgAspect = 1024 / 747;
  let loadedCount = 0;
  let running = false;
  let rafId = 0;
  let startTime = performance.now();

  function loadTex(unit, src, onDims) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const img = new Image();
    img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (onDims && img.naturalWidth && img.naturalHeight) onDims(img.naturalWidth / img.naturalHeight);
      loadedCount++;
    };
    img.src = src;
    return tex;
  }

  loadTex(0, cloudSrc, a => { imgAspect = a; });
  loadTex(1, maskSrc);
  gl.uniform1i(uCloud, 0);
  gl.uniform1i(uMask, 1);

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function render(now) {
    if (!running) return;
    if (loadedCount >= 2) {
      resize();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, (now - startTime) * 0.001);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uImgAspect, imgAspect);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    rafId = requestAnimationFrame(render);
  }

  return {
    start() {
      if (running) return;
      running = true;
      startTime = performance.now();
      resize();
      rafId = requestAnimationFrame(render);
    },
    stop() {
      running = false;
      cancelAnimationFrame(rafId);
    },
    resize,
  };
}
