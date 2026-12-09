// Port of rocom-pets 44ddc5a: MaterialFamilies.cs, 60-families/95-effect.wgsl.
// Each family has its own texture meanings, alpha and depth policy.
export function readOutline(dump, name, height) {
  const ol = [...dump.mats.keys()].find(n => n.toLowerCase() === (name + "_Ol").toLowerCase());
  if (!ol) return { width: 0, ramp: null, id: null };
  // The exporter rejects stale instance overrides absent from the root material.
  const root = dump.roots[dump.rootOf(ol)] || {};
  const s = (k, d) => Object.hasOwn(root.scalars || {}, k) ? (dump.instScalar(ol,k) ?? root.scalars[k]) : d;
  const pc=s("OutlineWidthPC",.13), min=s("MinWidthScale",20), max=s("MaxWidthScale",300);
  const intensity=s("Outline Intensity",1);
  const colors=["OutLineOtherColor","OutLineOtherColor2","OutLineOtherColor3","OutLineOtherColor4","OutLineOtherColor5"].map(k=>Object.hasOwn(root.vectors || {}, k) ? (dump.instVector(ol,k) ?? root.vectors[k]) : null);
  return {
    width: Math.max(0,max>min ? .0196*pc*height : .0001*pc*max),
    ramp: colors.every(Boolean) ? colors.map(c=>c.slice(0,3).map(v=>v*intensity)) : null,
    id: dump.texture(ol,"MatID"),
  };
}

export function analyzeFamily(dump,name) {
  const names=[name,...dump.parentNames(name),dump.rootOf(name)||""].map(n=>n.toLowerCase());
  const has=n=>names.includes(n.toLowerCase());
  const s=(k,d=0)=>dump.scalar(name,k,d);
  const v=(k,d=[1,1,1,1])=>{const a=dump.vector(name,k,d);return [a[0],a[1],a[2],a[3]??0];};
  const t=(...keys)=>dump.texture(name,...keys);
  const srgb=(stem)=>Object.values(dump.form?.textures || {}).find(x=>x.file?.split('/').pop() === stem+'.png')?.srgb ? 1 : 0;
  const params=Array.from({length:12},()=>[0,0,0,0]);
  const out=(kind,textures,transparent=false,side="front")=>({kind,params,textures:[...textures,null,null,null].slice(0,3),transparent,side});
  if(has("M_FairyBall_BallFront")) {
    params[0]=v("BaseColor",[1,1,1,0]);params[1]=v("MatCapColor",[1,1,1,.1]);
    params[2]=v("RimDarkColor");params[3]=v("RimLightColor");
    params[4]=[...v("MainColor").slice(0,3),s("MainBright",1)];
    params[11]=[s("RimArea",2),s("RimSmoothness",.05),s("Opacity",1),1];
    return out(1,[t("MatCap")],true);
  }
  if(has("M_Gra_Yutu_Ear_Lighting")) {
    params[0]=v("Bubble Color",[0,.508735,1,1]);params[1]=v("FlowColor");params[2]=v("FresnelCol");
    params[3]=v("InColor");params[4]=v("OverAllColor");params[5]=v("RampColor");params[6]=v("TopColor2",[0,0,0,0]);
    params[7]=[s("Bubble Speed 1",.05),s("Bubble Speed 2",.05),s("Bubbles Scale",5),s("FlowDistort",.2)];
    params[8]=[s("U_Speed1",.1),s("V_Speed1",-.5),s("U_Tiling1",1),s("V_Tiling1",.8)];
    params[9]=[s("Flow Int",.3),s("Fres ExponentIn",1),s("Fres Int",1),s("InColor Size")];
    return out(2,[t("Bubble Texture"),t("DistortTex"),t("FlowTex")]);
  }
  if(has("M_P_MatCap_Masked")) {
    params[0]=v("BaseColor");params[1]=v("LightRampColor");params[2]=v("Flat_EmissiveColor");
    params[3]=v("MainColor");params[4]=v("SelectionColor",[0,0,0,0]);
    params[5]=[s("Rim Power",.4),s("Rim Soft Edge",.3),s("Rim Intensity"),s("FresnelPow",3)];
    params[6]=[s("Flat_EmissiveIntensity",1),s("Flat_EmissiveRatio"),s("MainBright",1),Math.max(s("Xray"),s("Common_Xray"))];
    return out(3,[t("MatCapTex","MatCap")]);
  }
  if(names.some(n=>n.includes("fakefulid"))) {
    ["EdgeColor","FresnelColor","FulidPlaneColor","GradientColor01","GradientColor02"].forEach((k,i)=>params[i]=v(k));
    params[5]=v("HeightNoiseTiling",[1,1,0,0]);params[6]=v("PlaneAxis",[0,0,1,1]);params[7]=v("PlaneCenter",[0,0,0,0]);
    params[8]=[s("BodyEdgeArea",5),s("BodyEdgeOffset",.8),s("BodyEdgeSmooth",.1),s("HeightNoiseIntensity",5)];
    params[9]=[s("GradientOffset",.5),s("GradientSmooth",.01),s("FresnelOffset",.3),s("FresnelSmooth",.2)];
    params[10]=[s("TopEdgeOffset",.3),s("TopEdgeSmooth",.05),s("RippleOpacity",1),s("FadeDistance",30)];
    params[11]=v("MatCapColor");
    return out(4,[t("FuildMask"),t("MatCap","MatCapTex")],true);
  }
  if(has("M_P_BackRenderEmissive")) {
    params[0]=[s("RGB强度(Dark)"),s("RGB强度(Light)",1),Math.max(0,Math.min(1,s("UVNumber"))),s("UseBackFace")];
    params[1]=[...v("饱和度变化",[0,0,0,0]).slice(0,3),s("FlowPower",1)];
    params[2]=[...v("UVFlowColor").slice(0,3),s("FlowInt",1)];
    params[3]=[s("Flow_U_Speed"),s("Flow_V_Speed"),s("Flow_U_Tiling",1),s("Flow_V_Tiling",1)];
    const base=t("BaseMap","Base Color","BaseTex"), flow=t("FlowTexture");
    params[4]=[s("RadialCenterOffsetX",.5),s("RadialCenterOffsetY",.5),s("OpenRadialUV"),srgb(flow)];
    params[5]=[...v("MainColor").slice(0,3).map(x=>x*s("MainBright",1)),srgb(base)];
    return out(5,[base,flow],false,"both");
  }
  if(has("M_ShuiMu_ByIn")) {
    params[0]=v("GlassyFlowColor01");params[1]=v("GlassyFlowColor02");params[2]=v("GlassyFresnelColor");
    params[3]=[s("GlassyNoiseSpeed",-.1),s("GlassyNoiseUVScale",1),s("GlassyNoiseRefract",.2),s("GlassyNoiseDepth",30)];
    params[4]=[s("GlassyNoiseFresnelMaskPow",1),s("GlassyNoiseFresnelMaskOffset",.7),s("GlassyNoiseFresnelMaskSmooth",.1),s("GlassyNoiseTriPlannarBlendInt")];
    return out(6,[t("GlassyNoiseTex")]);
  }
  if(has("MI_P_Object_XiaoYou")) {
    ["BaseColor1","BaseColor2","FlowNoiseColor1","FlowNoiseColor2","StarColor"].forEach((k,i)=>params[i]=v(k,[0,0,0,1]));
    params[5]=[s("USpeedTex01"),s("VSpeedTex01"),s("USpeedTex02"),s("VSpeedTex02")];
    params[6]=[s("FlowNoseInt1",1),s("FlowNoiseInt2",1),s("Star_RG_Int",1),s("Star_RG_TwinkleSpeed")];
    params[7]=v("Star_RG_UV_Control",[1,0,1,0]);params[8]=v("Star_BA_UV_Control",[1,0,1,0]);
    params[9]=[s("Star_RG_DarkTime"),s("Star_BA_DarkTime"),s("Star_BA_Int",1),s("Star_BA_TwinkleSpeed")];
    return out(7,[t("MainTex"),t("NoiseTex"),t("StarTex")]);
  }
  return null;
}

export const NATIVE_DECL = `
uniform vec4 uNative[12];
uniform sampler2D uNative0;
uniform sampler2D uNative1;
uniform sampler2D uNative2;
uniform vec4 uObjectBounds;
uniform sampler2D uSceneDepth;
uniform float uDepthRange;
uniform vec2 uViewport;
`;

export const NATIVE_FRAG = `
vec3 nativeEncode(vec3 c) { return sqrt(clamp(c,0.0,100.0)*EXPOSURE); }
vec2 nativeMatcap(vec3 n) { vec3 nv=normalize((viewMatrix*vec4(n,0.0)).xyz);return vec2(nv.x,-nv.y)*0.5+0.5; }
float nativeLight(vec3 n) { return mix(0.5,1.5,smoothstep(SHADE_TERM_LO,SHADE_TERM_HI,dot(n,LIGHT_DIR)))+AMBIENT; }
vec4 nativeShade() {
  vec3 n=normalize(vNormalW);
  float ndv=max(dot(n,viewDir()),0.0);
  #if NATIVE_FAMILY == 1
    float rb=pow(max(1.0-ndv,1e-6),uNative[11].x);
    if(ndv>=1.0) rb=0.0;
    float rim=smoothc(sat((rb-(0.5-uNative[11].y))/max(2.0*uNative[11].y,1e-4)));
    vec4 rc=mix(uNative[2],uNative[3],sat(dot(n,LIGHT_DIR)));
    float ra=sat(rim*rc.w);
    vec4 mc=texture2D(uNative0,nativeMatcap(n));vec3 rgb=srgbToLinear(mc.rgb);
    vec3 c=uNative[1].rgb*rgb+uNative[0].rgb;
    c=mix(c,rim*rc.rgb*rc.w,ra);
    c=max(c,vec3(0.0))*uNative[4].rgb*uNative[4].w;
    float a=sat(dot(rgb,vec3(.3,.59,.11))*mc.a*uNative[1].w+uNative[0].w+uNative[11].z+ra);
    return vec4(nativeEncode(c)*a,a);
  #elif NATIVE_FAMILY == 2
    vec2 a=-vLocalPos.xy*uNative[7].z+vec2(0.0,uTime*uNative[7].x);
    vec2 b=-vLocalPos.zy*uNative[7].z+vec2(0.0,uTime*uNative[7].y);
    float bubble=(srgbToLinear(texture2D(uNative0,a).rgb).g+srgbToLinear(texture2D(uNative0,b).rgb).g)*.5;
    vec2 planar=-vLocalPos.xy;
    vec2 dist=texture2D(uNative1,planar).rg;
    vec3 flow=texture2D(uNative2,planar*uNative[8].zw+uTime*uNative[8].xy+dist*(.5*uNative[7].w)).rgb*uNative[1].rgb*uNative[9].x;
    float fres=pow(max(1.0-ndv,1e-4),max(uNative[9].y,1e-4))*uNative[9].z;
    vec3 inner=mix(uNative[3].rgb*uNative[5].rgb,uNative[6].rgb,step(.5,vColor.r));
    vec3 c=inner*uNative[4].rgb*nativeLight(n)+(uNative[0].rgb*bubble+flow)*uNative[4].rgb+uNative[2].rgb*fres;
    return vec4(nativeEncode(max(c,vec3(0.0))),1.0);
  #elif NATIVE_FAMILY == 3
    vec3 mc=srgbToLinear(texture2D(uNative0,nativeMatcap(n)).rgb);
    float fres=pow(max(1.0-ndv,1e-4),max(uNative[5].w,1e-4));
    if(max(dot(mc,vec3(.3,.59,.11)),fres)<.3333) discard;
    vec3 lr=mix(uNative[1].rgb,vec3(1.0),sat(((dot(n,LIGHT_DIR)+1.0)*.5-.3)*10.0));
    vec3 c=uNative[0].rgb*lr+mc;
    float gate=1.0-sat((ndv-.05)/max((1.0-abs(viewDir().y))*.4,1e-4));
    float rim=sat((pow(max((1.0-ndv)*gate,1e-6),max(uNative[5].x,1e-4))-.5)/max(uNative[5].y,1e-4))*uNative[5].z;
    c=mix(c,vec3(1.0),sat(rim));c=mix(c,uNative[2].rgb*uNative[6].x,sat(uNative[6].y));
    c*=uNative[3].rgb*uNative[6].z;c=mix(c,uNative[4].rgb,sat(uNative[4].a));
    return vec4(nativeEncode(max(c,vec3(0.0))),1.0);
  #elif NATIVE_FAMILY == 4
    vec3 axis=normalize(uNative[6].xzy);
    vec3 center=uObjectBounds.xyz+uNative[7].xzy*.01;
    vec2 uv=(vWorldPos.xz-center.xz)/max(uObjectBounds.w,1e-5);
    vec3 mask=srgbToLinear(texture2D(uNative0,uv*uNative[5].xy+uTime*uNative[5].zw).rgb);
    float height=dot(vWorldPos-center,axis)-(mask.r*2.0-1.0)*uNative[8].w*.01;
    float soft=max(uNative[10].y*.01,1e-4);
    float below=1.0-smoothstep(-soft,soft,height);
    float sceneZ=texture2D(uSceneDepth,gl_FragCoord.xy/uViewport).r;
    float coverage=sat(max(sceneZ-gl_FragCoord.z,0.0)*uDepthRange/max(uNative[10].w*.01,1e-5));
    float fluid=below*coverage;
    float depth=sat(-height/max(uNative[9].x,1e-4));
    float gt=sat((depth-(uNative[9].x-uNative[9].y))/max(2.0*uNative[9].y,1e-4));
    vec3 c=mix(uNative[3].rgb,uNative[4].rgb,gt);
    float top=coverage*(1.0-smoothstep(uNative[10].x*.01,uNative[10].x*.01+soft,abs(height)));
    float prox=1.0-sat(max(-height,0.0)/max(uNative[8].x*.01,1e-5));
    float edge=smoothstep(uNative[8].y,uNative[8].y+max(uNative[8].z,1e-4),below*prox);
    c=mix(c,uNative[2].rgb,sat(top));c=mix(c,uNative[0].rgb,edge);
    vec3 mc=srgbToLinear(texture2D(uNative1,nativeMatcap(n)).rgb)*uNative[11].rgb;
    float fres=sat((uNative[9].z+uNative[9].w-ndv)/max(2.0*uNative[9].w,1e-4));
    float alpha=sat(dot(mc,vec3(.3,.59,.11))+fres+fluid)*vColor.g;
    return vec4(nativeEncode(max(mc+uNative[1].rgb*fres+c*fluid,vec3(0.0)))*alpha,alpha);
  #elif NATIVE_FAMILY == 5
    if(gl_FrontFacing != (uNative[0].w<.5)) discard;
    vec3 tex=texture2D(uNative0,vUv).rgb;
    if(uNative[5].w>.5)tex=srgbToLinear(tex);
    vec3 base=mix(vec3(uNative[0].x),vec3(uNative[0].y),tex);
    base+=uNative[1].rgb*(vec3(dot(base,vec3(.3,.59,.11)))-base);
    vec2 uv=mix(vUv,vUv2,sat(uNative[0].z));vec2 d=uv-uNative[4].xy;
    if(uNative[4].z>0.0)uv=mix(uv,vec2(fract(atan(d.y,d.x)*.15915494),length(d)),uNative[4].z);
    vec3 flow=texture2D(uNative1,uv*uNative[3].zw+fract(uTime*uNative[3].xy)).rgb;
    if(uNative[4].w>.5)flow=srgbToLinear(flow);
    flow=pow(max(flow,vec3(1e-6)),vec3(uNative[1].w))*step(vec3(1e-8),flow);
    return vec4(nativeEncode(mix(base,uNative[2].rgb*uNative[2].w,flow*vColor.b)*uNative[5].rgb),1.0);
  #elif NATIVE_FAMILY == 6
    vec3 ln=normalize(vNormalO.xzy);vec3 incident=normalize(vViewO.xzy);
    vec3 refr=refract(incident,ln,1.0/(1.0+uNative[3].z));
    float halfExtent=.5*length(uBoundsSize.xyz);
    vec3 p=(vLocalPos.xzy+refr*(halfExtent*.01*uNative[3].w))*(uNative[3].y/max(halfExtent,1e-4))+vec3(fract(uTime*uNative[3].x));
    vec2 xz=texture2D(uNative0,p.xz).ra, yz=texture2D(uNative0,p.yz).ra, xy=texture2D(uNative0,p.xy).ra;
    vec3 w=sat3(abs(ln)*(1.0+2.0*uNative[4].w)-uNative[4].w);
    vec2 ra=mix(mix(xz,yz,w.x),xy,w.z);
    vec3 flow=mix(uNative[1].rgb,uNative[0].rgb,sat(ra.x*ra.y));
    float fres=.96*pow(max(abs(1.0-ndv),1e-4),uNative[4].x)+.04;
    float ft=smoothc(sat((fres-uNative[4].y)/max(uNative[4].z,1e-6)));
    return vec4(nativeEncode(mix(flow,uNative[2].rgb,ft)),1.0);
  #elif NATIVE_FAMILY == 7
    vec3 main=tonemapInv(texture2D(uNative0,vUv).rgb);
    vec2 wob=vec2(0.0,sin(fract(uTime*.1)*6.28318548)*.02);
    float na=srgbToLinear(texture2D(uNative1,vUv+fract(uTime*uNative[5].xy)+wob).rgb).g;
    float nb=srgbToLinear(texture2D(uNative1,vUv+fract(uTime*uNative[5].zw)+wob).rgb).b;
    vec3 flow=mix(uNative[2].rgb*uNative[6].x,uNative[3].rgb*uNative[6].y,na*nb);
    float time=uTime*.01;
    vec4 a=texture2D(uNative2,vUv*uNative[7].xz+fract(time*uNative[7].yw));
    vec4 b=texture2D(uNative2,vUv*uNative[8].xz+fract(time*uNative[8].yw));
    float wa=sin(fract(time*uNative[6].w+a.r)*6.28318548)*.5+.5;
    float wb=sin(fract(time*uNative[9].w+b.b)*6.28318548);
    float stars=sat(wa-uNative[9].x)*uNative[6].z*a.g+b.a*sat(abs(wb)-uNative[9].y)*uNative[9].z;
    float mask=sat((na+nb+stars)*vColor.r*vColor.g*(1.0-vColor.a));
    vec3 base=mix(main,mix(uNative[0].rgb,uNative[1].rgb,sat(1.0-vColor.g)),sat(1.0-vColor.a));
    return vec4(nativeEncode(max(base*(1.0-mask)*nativeLight(n)+(flow+uNative[4].rgb*stars)*mask,vec3(0.0))),1.0);
  #else
    return vec4(0.0);
  #endif
}
`;
