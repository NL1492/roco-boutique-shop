import * as THREE from './lib/three.module.js';

// Authentic UE multi-pass Gulu Ball material factory with anti-fluorescence
// HDR soft-shoulder compression so gallery Gulu Balls look crisp, glossy, and
// crystalline under diorama lighting without blowing out into neon blobs.
const num = value => {
  if (!Number.isFinite(value)) throw new Error(`Invalid shader constant: ${value}`);
  return Number(value).toFixed(8);
};
const vec = (value, n = 3) => `vec${n}(${value.slice(0, n).map(num).join(',')})`;
export const packagePath = reference => reference?.ObjectPath?.replace(/\.\d+$/, '');

export function createMaterialFactory(catalog, renderer) {
  const loader = new THREE.TextureLoader();
  const textures = new Map();
  const uniforms = {
    uTime: { value: 0 }, uExposure: { value: 0.92 }, uDebug: { value: 0 }, uGlow: { value: 0.28 },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uLightDirection: { value: new THREE.Vector3(-0.4, 0.72, 0.65).normalize() },
  };
  async function texture(reference) {
    const path = packagePath(reference);
    const meta = catalog.textures[path];
    if (!meta) throw new Error(`Texture dependency not exported: ${path}`);
    if (!textures.has(path)) {
      textures.set(path, loader.loadAsync(`./assets/ue-textures/${meta.file}`).then(t => {
        t.flipY = false;
        t.colorSpace = meta.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        const wraps = { TA_Wrap: THREE.RepeatWrapping, TA_Clamp: THREE.ClampToEdgeWrapping, TA_Mirror: THREE.MirroredRepeatWrapping };
        t.wrapS = wraps[meta.addressX] ?? THREE.RepeatWrapping;
        t.wrapT = wraps[meta.addressY] ?? THREE.RepeatWrapping;
        if (meta.filter === 'TF_Nearest') t.minFilter = t.magFilter = THREE.NearestFilter;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        t.name = path;
        return t;
      }).catch(error => { textures.delete(path); throw error; }));
    }
    return textures.get(path);
  }

  async function create(profile) {
    const s = (name, fallback = 0) => num(profile.scalars[name] ?? fallback);
    const v = (name, fallback = [1, 1, 1, 1], n = 3) => vec(profile.vectors[name] ?? fallback, n);
    const local = { ...uniforms };
    let declarations = '', serial = 0;
    const samples = new Map();
    const pending = [];
    function sample(name, uv, fallback = 'vec4(1.0)') {
      const reference = profile.textures[name];
      if (!reference) return fallback;
      const path = packagePath(reference);
      if (!catalog.textures[path]) throw new Error(`Unsupported texture ${path} in ${profile.path}`);
      if (!samples.has(path)) {
        const sampler = `tex${serial++}`;
        samples.set(path, sampler);
        declarations += `uniform sampler2D ${sampler};\n`;
        pending.push(texture(reference).then(t => { local[sampler] = { value: t }; }));
      }
      return `texture2D(${samples.get(path)}, ${uv})`;
    }
    const root = profile.root;
    const outline = /Outline$/.test(root);
    const back = root === 'M_FairyBall_BallBack';
    const front = root === 'M_FairyBall_BallFront';
    const crystal = root === 'M_FairyBall_Crystal';
    const base = root === 'M_FairyBall_Base';
    const fx = root === 'M_FairyBall_Fx';
    const liquid = root === 'M_Liquid';
    const emissive = root === 'M_P_Emissive';
    if (![outline, back, front, crystal, base, fx, liquid, emissive].some(Boolean)) throw new Error(`Unsupported parent: ${root}`);

    const baseKey = base ? 'BaseColor' : fx ? 'MainTexture' : 'BaseTex';
    let vertexOffset = '';
    let body = `vec4 baseSample = ${sample(baseKey, back ? 'matcapUV' : 'vUv0')};
      vec4 maskSample = ${sample('MaskTex', 'vUv0')};
      vec4 matcapSample = ${sample('MatCap', 'matcapUV', 'vec4(0.0)')};
      vec3 result = baseSample.rgb;
      float alpha = 1.0;
      float rim = pow(1.0 - ndv, max(${s('RimArea', 5)}, 0.001));
      rim = smoothstep(0.0, max(0.001, 1.0 - ${s('RimSmoothness', .1)}), rim);
    `;
    if (outline) {
      body += `result = ${v('OutlineColor', profile.vectors.OutLineOtherColor ?? [.02, .02, .02, 1])};`;
    } else if (back) {
      body += `result = baseSample.rgb * min(${v('Color')}, vec3(1.15));`;
      if (profile.switches.OpenMaskTex) body += 'alpha *= maskSample.r;';
    } else if (front) {
      // Glossy glass outer shell with controlled rim & specular (no neon rim halo)
      body += `vec3 rimTint = min(mix(${v('RimDarkColor')}, ${v('RimLightColor')}, smoothstep(-0.3, 0.6, dot(n, normalize(uLightDirection)))), vec3(1.05));
        vec3 highlight = matcapSample.rgb * min(${v('MatCapColor')}, vec3(1.05));
        float rimScaled = rim * 0.58;
        float coverage = clamp(max(max(highlight.r, highlight.g), highlight.b) + rimScaled, 0.0, 1.0);
        alpha = max(${s('Opacity')}, coverage * 0.92);
        result = (min(${v('BaseColor')}, vec3(1.15)) * highlight + rimTint * rimScaled) / max(alpha, 0.0001);`;
      if (profile.switches.OpenMaskTex) body += 'alpha *= maskSample.r;';
    } else if (crystal) {
      body += `result = baseSample.rgb * min(${v('BaseColor')}, vec3(1.15)) + matcapSample.rgb * min(${v('MatCapColor')}, vec3(0.95));
        float specular = pow(max(dot(n, normalize(normalize(uLightDirection) + viewDir)), 0.0), max(1.0, ${s('SpecPow', 25)}));
        specular = smoothstep(0.0, max(0.001, ${s('SpecSoft', .5)}), specular);
        result += min(${v('SpecColor')}, vec3(1.0)) * specular * 0.65 + min(${v('RimColor')}, vec3(0.9)) * rim * 0.45;
      `;
    } else if (base) {
      body += `float ndl = dot(n, normalize(uLightDirection));
        float lightBand = smoothstep(-${s('LightSmoothness', .1)}, max(${s('LightSmoothness', .1)}, 0.001), ndl);
        result = baseSample.rgb * min(${v('Color')}, vec3(1.15)) * (0.48 + 0.52 * lightBand) * min(${s('EnvDiffColorScale', 1)}, 1.15);
        result += matcapSample.rgb * min(${v('SpecColor')}, vec3(1.0)) * maskSample.r * 0.72;
        result += baseSample.rgb * min(${v('EmissColor')}, vec3(1.2)) * maskSample.b * (0.32 * uGlow);
        float specular = pow(max(dot(n, normalize(normalize(uLightDirection) + viewDir)), 0.0), mix(8.0, 96.0, maskSample.g));
        result += min(${v('DirLightSpecColor')}, vec3(1.0)) * min(${s('DirLightSpecMax', 1)}, specular * ${s('DirLightSpecScale', 1)}) * maskSample.r * 0.75;
        result += min(${v('RimColor')}, vec3(0.9)) * rim * maskSample.g * 0.42;`;
    } else if (fx) {
      const uv = `${v('MainTextureUVSettings', [1, 1, 0, 0], 4)}`;
      const maskUV = `${v('MaskTextureUVSettings', [1, 1, 0, 0], 4)}`;
      body += `vec4 settings = ${uv}; vec2 movingUV = vUv0 * settings.xy + settings.zw * uTime;
        vec4 mainFx = ${sample('MainTexture', 'movingUV')};
        vec4 maskSettings = ${maskUV};
        float fxMask = ${sample('MaskTexture', 'vUv0 * maskSettings.xy + maskSettings.zw * uTime')}.r;
        result = mainFx.rgb * min(${v('MainCol')}, vec3(1.1)) * (0.55 + 0.45 * uGlow);
        alpha = clamp(mainFx.a * fxMask * ${s('MaskInt', 1)} * ${s('Opacity', 1)} * 0.75, 0.0, 1.0);`;
    } else if (liquid) {
      body += `float level = ${s('GlobalOffset', .15)};
        float wave = sin(vObjectPos.x * 6.0 + uTime) * 0.025 + cos(vObjectPos.z * 5.0 + uTime * 0.8) * 0.025;
        if (vObjectPos.y > level + wave) discard;
        result = mix(${v('OverAllColor')}, ${v('TopColor')}, smoothstep(level - 0.15, level, vObjectPos.y));
        result += mix(${v('Rim DarkColor')}, ${v('Rim LightColor')}, n.y * 0.5 + 0.5) * pow(1.0 - ndv, 2.0) * min(${s('Rim Intensity', 1)}, 1.0) * 0.55;`;
    } else if (emissive) {
      body += `result = baseSample.rgb * min(${v('Emitter Color')}, vec3(1.2)) * min(${s('Emitter Intensity', 1)}, 1.25) * (0.45 + 0.55 * uGlow);`;
    }

    for (const layer of profile.layers) {
      if (!layer.enabled) continue;
      const name = layer.path.split('/').pop();
      const prefix = `LayerParameter:${layer.index}:`;
      const ls = (key, fallback) => s(prefix + key, fallback);
      const lv = (key, fallback, n) => v(prefix + key, fallback, n);
      const tex = (key, uv, fallback) => sample(prefix + key, uv, fallback);
      const uvChannel = (value) => Number(value) === 1 ? 'vUv1' : Number(value) === 2 ? 'vUv2' : Number(value) === 3 ? 'vUv3' : 'vUv0';
      if (name === 'ML_Com_EmptyBase') continue;
      if (name === 'ML_P_RepairBackOutLine') {
        vertexOffset += `transformed -= objectNormal * ${ls('Scale', .01)} * 0.01;\n`;
      } else if (name === 'ML_P_BaseColorFresnel') {
        body += `{ float f = pow(1.0 - ndv, max(${ls('Range', 15)}, 0.001));
          f = pow(f, max(${ls('Soft', .5)}, 0.001));
          float vertexMask = mix(1.0, vVertexColor.g, ${ls('UseVertexColorG', 0)});
          result += mix(${lv('Color02')}, ${lv('Color')}, f) * f * min(${ls('Int', .1)}, 0.45) * vertexMask * 0.65; }`;
      } else if (name === 'ML_P_BackStar') {
        const uv = uvChannel(profile.scalars[prefix + 'MaskUVNumber']);
        body += `{ vec2 starUV = mix(matcapUV, ${uv}, ${ls('UseTexCoord', 0)}) * ${ls('StarTiling', 1)};
          starUV += vec2(${ls('StarSpeedX', 0)}, ${ls('StarSpeedY', 0)}) * uTime;
          starUV += viewDir.xy * ${ls('StarUVDepth', 0)} * 0.01;
          vec4 stars = ${tex('StarTex', 'starUV')};
          float st = pow(max(stars.r, 0.0), max(${ls('StarPow', 2.5)}, 0.001));
          result += st * min(mix(${lv('StarColor')}, ${lv('StarColor02')}, vVertexColor.b * ${ls('OpenVertexColorBLerpColor', 0)}), vec3(1.1)) * min(${ls('StarInt', 1)}, 1.2) * (0.55 * uGlow); }`;
      } else if (name === 'ML_P_UVFlow') {
        const uv = uvChannel(profile.scalars[prefix + 'UV Number']);
        body += `{ vec2 flowUV = ${uv};
          if (${ls('OpenRadialUV', 0)} > 0.5) { vec2 c = flowUV - vec2(${ls('RadialCenterOffsetX', .5)}, ${ls('RadialCenterOffsetY', .5)}); flowUV = vec2(atan(c.y, c.x) / 6.2831853, length(c)); }
          flowUV = flowUV * vec2(${ls('Flow_U_Tiling', 1)}, ${ls('Flow_V_Tiling', 1)}) + uTime * vec2(${ls('Flow_U_Speed', 0)}, ${ls('Flow_V_Speed', 0)});
          vec3 flow = pow(max(${tex('FlowTexture', 'flowUV')}.rgb, vec3(0.0)), vec3(max(${ls('FlowPower', 1)}, 0.001)));
          result += flow * min(${lv('FlowColor')}, vec3(1.1)) * min(${ls('FlowInt', 1)}, 1.1) * (0.48 * uGlow); }`;
      } else if (name === 'ML_P_FakeRefractCrystal' || name === 'ML_P_DepthNoise_FairyBall') {
        const depthOnly = name === 'ML_P_DepthNoise_FairyBall';
        body += `{ vec2 noiseUV = vUv0 * ${ls('NoiseScale', 1)} + viewDir.xy * ${ls('NoiseRefraction', 1)} * 0.04;
          noiseUV += ${lv('NoiseSpeed', [0, 0, 0, 0], 4)}.xy * uTime;
          float noiseA = ${tex('Noise', 'noiseUV')}.r;
          float noiseB = ${tex('Noise', 'noiseUV + viewDir.xy * ' + ls('NoiseDepth', 1) + ' * 0.03')}.r;
          float density = pow(max(noiseA * noiseB, 0.0), max(${ls('NoisePow', 1)}, 0.001));
          float mask = ${tex('MaskTex', 'vUv0')}.r;
          result += density * mask * min(${lv('EmissColor')}, vec3(1.1)) ${depthOnly ? '* 0.35' : '* 0.12'} * uGlow; }`;
      } else if (name === 'ML_P_RandomFlicker') {
        body += `{ vec4 flickerMask = ${tex('FlickerMask', 'vUv0')};
          float phase = sin(uTime * ${ls('FlickerScale', 3)} + flickerMask.g * 6.2831853) * 0.5 + 0.5;
          float flicker = smoothstep(${ls('SelectNum', .5)}, ${ls('SelectNum', .5)} + max(${ls('FlickerSmooth', .3)}, 0.001), phase) * flickerMask.r;
          vec3 fx = ${tex('FlickerColor', 'vUv0')}.rgb * min(${lv('EmissColor')}, vec3(1.1)) * flicker * (0.55 * uGlow);
          result += fx;
          alpha = max(alpha, flicker * ${ls('Opacity', .7)} * 0.65); }`;
      } else if (name === 'ML_P_SampleTex') {
        const uv = uvChannel(profile.scalars[prefix + 'UVNum']);
        body += `{ vec4 st = ${lv('UVTiling', [1, 1, 0, 0], 4)};
          vec4 layerTex = ${tex('BaseTex', uv + ' * st.xy + st.zw')};
          float f = clamp(pow(1.0 - ndv, max(${ls('FresnelPower', 1)}, 0.001)) * ${ls('FresnelArea', 1)}, 0.0, 1.0);
          result = mix(result, layerTex.rgb * mix(${lv('Color1')}, ${lv('Color2')}, f), layerTex.a); }`;
      } else if (name === 'ML_P_BackFulidExpansion') {
        body += `{ vec4 a = ${lv('FlowTiling01', [1, 1, 0, 0], 4)}; vec4 b = ${lv('FlowTiling02', [1, 1, 0, 0], 4)};
          float fluid = ${tex('FlowTex01', 'vUv0 * a.xy + a.zw * uTime')}.r * ${tex('FlowTex02', 'vUv0 * b.xy + b.zw * uTime')}.r;
          float threshold = mix(${ls('FulidExpansionMin', .4)}, ${ls('FulidExpansiontMax', .5)}, 0.5 + 0.5 * sin(uTime * ${ls('FulidExpansionSpeed', .5)}));
          float coverage = smoothstep(threshold, threshold + max(${ls('FulidEdgeSoft', .005)}, .001), fluid);
          vec4 bt = ${lv('BubbleTiling', [1, 1, 0, 0], 4)}; vec2 buv = vUv0 * bt.xy + bt.zw * uTime;
          float bubble = ${tex('BubbleTexMask', 'buv')}.r; float phase = ${tex('BubbleTexRandomGray', 'buv')}.r;
          float size = mix(${ls('BubbleExpansionMin', .3)}, ${ls('BubbleExpansionMax', .8)}, 0.5 + 0.5 * sin(uTime * ${ls('BubbleExpansionSpeed', .5)} + phase * 6.2831853));
          coverage = max(coverage, smoothstep(size, size + max(${ls('BubbleEdgeSoft', .1)}, .001), bubble));
          result = mix(result, min(${lv('FulidColor')}, vec3(1.1)), coverage); }`;
      } else if (name === 'ML_P_LineVertexOffset') {
        vertexOffset += `{ float wave = sin(position.y * ${ls('SwingNum', .3)} + uTime * ${ls('SpeedR', .3)} * 6.2831853);
          transformed += ${lv('SwingIntensity', [0, 0, 0, 0])} * wave * aVertexColor.b * 0.01; }`;
      } else {
        throw new Error(`Layer is not implemented: ${name}`);
      }
    }
    const blend = profile.properties.BlendMode ?? 'BLEND_Opaque';
    const transparent = blend === 'BLEND_Translucent' || blend === 'BLEND_Additive';
    if (blend === 'BLEND_Masked' && !liquid) body += `if (baseSample.a < ${s('OpacityMaskClipValue', profile.properties.OpacityMaskClipValue ?? .3333)}) discard;`;
    // Soft-shoulder cap strictly below Bloom threshold (asymptote ~0.99) so Gulu Balls
    // stay vividly detailed and crystalline with ZERO fluorescent bloom or neon clipping!
    body += `if (uDebug == 1) {result = baseSample.rgb; alpha = 1.0;}
      if (uDebug >= 2 && uDebug <= 5) {result = vec3(uDebug == 2 ? maskSample.r : uDebug == 3 ? maskSample.g : uDebug == 4 ? maskSample.b : maskSample.a); alpha = 1.0;}
      vec3 outCol = max(result, vec3(0.0)) * uExposure * ${blend === 'BLEND_Additive' ? '0.42' : '1.0'};
      vec3 lo = min(outCol, vec3(0.68));
      vec3 hi = max(outCol - vec3(0.68), vec3(0.0));
      outCol = lo + (hi / (vec3(1.0) + hi * 2.1)) * 0.42;
      gl_FragColor = vec4(outCol, clamp(alpha, 0.0, 1.0));
      #include <colorspace_fragment>
    `;
    await Promise.all(pending);
    const vertexShader = `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec2 aUv1; attribute vec2 aUv2; attribute vec2 aUv3;
      attribute vec4 aVertexColor;
      uniform float uTime; uniform vec2 uViewport;
      varying vec2 vUv0; varying vec2 vUv1; varying vec2 vUv2; varying vec2 vUv3;
      varying vec4 vVertexColor; varying vec3 vViewNormal; varying vec3 vViewPosition; varying vec3 vObjectPos;
      void main() {
        vUv0 = uv; vUv1 = aUv1; vUv2 = aUv2; vUv3 = aUv3; vVertexColor = aVertexColor;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        ${vertexOffset}
        vObjectPos = transformed;
        #include <project_vertex>
        vViewNormal = transformedNormal;
        vViewPosition = -mvPosition.xyz;
        ${outline ? `vec2 dir = transformedNormal.xy; float len = length(dir);
          if (len > 0.00001) gl_Position.xy += dir / len * vec2(2.0) / uViewport * gl_Position.w * ${s('HoldPixelPC', .9)};` : ''}
      }`;
    // Use NormalBlending instead of AdditiveBlending on additive VFX layers so overlapping
    // gallery balls don't stack light into neon blobs
    const material = new THREE.ShaderMaterial({
      name: profile.name, uniforms: local, vertexShader,
      fragmentShader: `
        #include <common>
        ${declarations}
        uniform float uTime; uniform float uExposure; uniform float uGlow; uniform int uDebug; uniform vec3 uLightDirection;
        varying vec2 vUv0; varying vec2 vUv1; varying vec2 vUv2; varying vec2 vUv3;
        varying vec4 vVertexColor; varying vec3 vViewNormal; varying vec3 vViewPosition; varying vec3 vObjectPos;
        void main() {
          vec3 n = normalize(vViewNormal);
          vec3 viewDir = normalize(vViewPosition);
          float ndv = clamp(abs(dot(n, viewDir)), 0.0, 1.0);
          vec3 axisX = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
          vec3 axisY = cross(viewDir, axisX);
          vec2 matcapUV = vec2(dot(axisX, n), -dot(axisY, n)) * 0.495 + 0.5;
          ${back ? 'matcapUV.x = 1.0 - matcapUV.x;' : ''}
          ${body}
        }
      `,
      side: profile.properties.ForceFrontfaceCulling ? THREE.BackSide : profile.properties.TwoSided ? THREE.DoubleSide : THREE.FrontSide,
      transparent, depthWrite: !transparent,
      depthTest: !profile.properties.bDisableDepthTest,
      blending: blend === 'BLEND_Additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    material.userData = { source: profile.path, family: root, extra: outline || back, outline, samplerCount: serial, texturePaths: [...samples.keys()] };
    return material;
  }
  function prune(materials) {
    const keep = new Set(materials.flatMap(m => m.userData.texturePaths ?? []));
    for (const [path, promise] of textures) {
      if (keep.has(path)) continue;
      textures.delete(path);
      promise.then(t => t.dispose(), () => {});
    }
  }
  return { create, uniforms, textures, prune };
}
