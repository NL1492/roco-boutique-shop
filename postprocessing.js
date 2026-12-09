import * as THREE from './lib/three.module.js';

// 三渲二 post stack:
//   1. Beauty pass (HDR, MSAA)
//   2. Normal + depth pass (layer 0 only) -> screen-space line art (depth + normal edge detection)
//   3. Selective soft bloom (only neon / LED / bulb exceed the threshold)
//   4. Tone map: Khronos PBR-Neutral (keeps flat albedo hues true, no ACES desaturation/hue twist)
//      or ACES (legacy) + coloured outline + light vignette
export class PostProcessing {
  constructor(renderer) {
    this.renderer = renderer;
    this.strength = 0.24;
    this.threshold = 1.32;
    this.exposure = 1.0;
    this.vignette = 0.18;
    this.toneMode = 1;          // 1 = Neutral (toon), 0 = ACES
    this.outline = 1.0;         // line-art strength
    this.lineColor = new THREE.Color(0x3b2418);
    this.lineTint = 0.55;       // how much lines take the local colour (coloured line art)

    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      samples: 2,
    });
    this.normalTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    this.normalTarget.depthTexture = new THREE.DepthTexture(1, 1);
    this.normalTarget.depthTexture.type = THREE.UnsignedIntType;
    this.normalMat = new THREE.MeshNormalMaterial();

    this.ping = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.pong = this.ping.clone();

    const vertexShader = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';

    this.filter = new THREE.ShaderMaterial({
      uniforms: {
        tInput: { value: null },
        uStep: { value: new THREE.Vector2() },
        uThreshold: { value: 1.32 },
        uSoftKnee: { value: 0.35 },
      },
      vertexShader,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tInput;
        uniform vec2 uStep;
        uniform float uThreshold;
        uniform float uSoftKnee;
        vec3 prefilter(vec3 c) {
          if (uThreshold <= 0.0001) return c;
          float br = max(c.r, max(c.g, c.b));
          float knee = uThreshold * uSoftKnee;
          float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
          soft = (soft * soft) / max(4.0 * knee, 0.0001);
          float contrib = max(soft, br - uThreshold) / max(br, 0.0001);
          return c * max(contrib, 0.0);
        }
        vec3 readAt(vec2 uv) { return prefilter(texture2D(tInput, uv).rgb); }
        void main() {
          vec3 c = readAt(vUv) * 0.227027;
          c += (readAt(vUv + uStep * 1.384615) + readAt(vUv - uStep * 1.384615)) * 0.316216;
          c += (readAt(vUv + uStep * 3.230769) + readAt(vUv - uStep * 3.230769)) * 0.070270;
          gl_FragColor = vec4(c, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.combine = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: this.target.texture },
        tBloom: { value: this.pong.texture },
        tNormal: { value: this.normalTarget.texture },
        tDepth: { value: this.normalTarget.depthTexture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uLineW: { value: 1.0 },
        uNear: { value: 0.05 },
        uFar: { value: 140.0 },
        uStrength: { value: this.strength },
        uExposure: { value: this.exposure },
        uVignette: { value: this.vignette },
        uToneMode: { value: this.toneMode },
        uOutline: { value: this.outline },
        uLineColor: { value: this.lineColor },
        uLineTint: { value: this.lineTint },
      },
      vertexShader,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tScene, tBloom, tNormal, tDepth;
        uniform vec2 uTexel;
        uniform float uLineW, uNear, uFar;
        uniform float uStrength, uExposure, uVignette, uToneMode, uOutline, uLineTint;
        uniform vec3 uLineColor;

        vec3 RRTAndODTFit(vec3 v) {
          vec3 a = v * (v + 0.0245786) - 0.000090537;
          vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
          return a / b;
        }
        vec3 ACESFilmic(vec3 color) {
          const mat3 I = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
          const mat3 O = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
          return clamp(O * RRTAndODTFit(I * color), 0.0, 1.0);
        }
        // Khronos PBR Neutral: hue/saturation-faithful, ideal for flat cel albedo.
        vec3 Neutral(vec3 color) {
          const float startC = 0.8 - 0.04;
          const float desat = 0.15;
          float x = min(color.r, min(color.g, color.b));
          float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
          color -= offset;
          float peak = max(color.r, max(color.g, color.b));
          if (peak < startC) return color;
          float d = 1.0 - startC;
          float newPeak = 1.0 - d * d / (peak + d - startC);
          color *= newPeak / peak;
          float g = 1.0 - 1.0 / (desat * (peak - newPeak) + 1.0);
          return mix(color, vec3(newPeak), g);
        }

        float linDepth(vec2 uv) {
          float z = texture2D(tDepth, uv).x;
          return (uNear * uFar) / (uFar - z * (uFar - uNear));
        }

        float edgeAt(vec2 uv) {
          vec2 o = uTexel * uLineW;
          float d0 = linDepth(uv);
          float dl = linDepth(uv - vec2(o.x, 0.0));
          float dr = linDepth(uv + vec2(o.x, 0.0));
          float du = linDepth(uv + vec2(0.0, o.y));
          float dd = linDepth(uv - vec2(0.0, o.y));
          // Second-derivative depth test -> silhouettes only, no false lines on grazing floors
          float lap = abs(dl + dr - 2.0 * d0) + abs(du + dd - 2.0 * d0);
          float eDepth = smoothstep(0.018, 0.045, lap / max(d0, 0.001));

          vec3 n0 = texture2D(tNormal, uv).xyz * 2.0 - 1.0;
          vec3 nl = texture2D(tNormal, uv - vec2(o.x, 0.0)).xyz * 2.0 - 1.0;
          vec3 nr = texture2D(tNormal, uv + vec2(o.x, 0.0)).xyz * 2.0 - 1.0;
          vec3 nu = texture2D(tNormal, uv + vec2(0.0, o.y)).xyz * 2.0 - 1.0;
          vec3 nd = texture2D(tNormal, uv - vec2(0.0, o.y)).xyz * 2.0 - 1.0;
          float nDiff = (1.0 - dot(n0, nl)) + (1.0 - dot(n0, nr)) + (1.0 - dot(n0, nu)) + (1.0 - dot(n0, nd));
          float eNormal = smoothstep(0.55, 0.95, nDiff);
          // fade crease lines with distance so far objects don't turn into scribbles
          eNormal *= 1.0 - smoothstep(6.0, 12.0, d0);
          return max(eDepth, eNormal);
        }

        void main() {
          vec3 source = texture2D(tScene, vUv).rgb;
          vec3 bloom = texture2D(tBloom, vUv).rgb * vec3(1.04, 1.0, 0.95) * uStrength;
          vec3 hdr = (source + bloom) * uExposure;
          vec3 col = uToneMode > 0.5 ? clamp(Neutral(hdr), 0.0, 1.0) : ACESFilmic(hdr);

          float e = edgeAt(vUv) * uOutline;
          vec3 lineCol = mix(uLineColor, col * vec3(0.42, 0.33, 0.30), uLineTint);
          col = mix(col, lineCol, clamp(e, 0.0, 1.0));

          vec2 d = (vUv - 0.5) * vec2(1.12, 1.0);
          col *= 1.0 - smoothstep(0.36, 0.92, dot(d, d)) * uVignette;
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.filter);
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.Camera();
  }

  resize(width, height) {
    this.target.setSize(width, height);
    this.normalTarget.setSize(width, height);
    this.ping.setSize(Math.max(1, Math.round(width / 4)), Math.max(1, Math.round(height / 4)));
    this.pong.setSize(this.ping.width, this.ping.height);
    this.combine.uniforms.uTexel.value.set(1 / width, 1 / height);
    // keep line weight visually consistent across DPR / resolutions
    this.combine.uniforms.uLineW.value = Math.max(1.0, height / 760);
  }

  render(scene, camera) {
    const r = this.renderer;
    camera.layers.enable(1);
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);

    // Normal/depth pass for line art: only layer 0 (sky dome, dust, glass live on layer 1)
    if (this.outline > 0.001) {
      camera.layers.disable(1);
      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      const prevFog = scene.fog;
      scene.overrideMaterial = this.normalMat;
      scene.background = null;
      scene.fog = null;
      const prevClear = r.getClearColor(this._tmpClear || (this._tmpClear = new THREE.Color()));
      const prevAlpha = r.getClearAlpha();
      r.setRenderTarget(this.normalTarget);
      r.setClearColor(0x8080ff, 1);
      r.clear();
      r.render(scene, camera);
      r.setClearColor(prevClear, prevAlpha);
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      scene.fog = prevFog;
      camera.layers.enable(1);
    }

    this.quad.material = this.filter;
    this.filter.uniforms.tInput.value = this.target.texture;
    this.filter.uniforms.uThreshold.value = this.threshold;
    this.filter.uniforms.uStep.value.set(1 / this.ping.width, 0);
    r.setRenderTarget(this.ping);
    r.render(this.scene, this.camera);

    this.filter.uniforms.tInput.value = this.ping.texture;
    this.filter.uniforms.uThreshold.value = 0;
    this.filter.uniforms.uStep.value.set(0, 1 / this.ping.height);
    r.setRenderTarget(this.pong);
    r.render(this.scene, this.camera);

    this.filter.uniforms.tInput.value = this.pong.texture;
    this.filter.uniforms.uStep.value.set(1.8 / this.ping.width, 0);
    r.setRenderTarget(this.ping);
    r.render(this.scene, this.camera);

    this.filter.uniforms.tInput.value = this.ping.texture;
    this.filter.uniforms.uStep.value.set(0, 1.8 / this.ping.height);
    r.setRenderTarget(this.pong);
    r.render(this.scene, this.camera);

    const u = this.combine.uniforms;
    this.quad.material = this.combine;
    u.uStrength.value = this.strength;
    u.uExposure.value = this.exposure;
    u.uVignette.value = this.vignette;
    u.uToneMode.value = this.toneMode;
    u.uOutline.value = this.outline;
    u.uLineTint.value = this.lineTint;
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }
}
