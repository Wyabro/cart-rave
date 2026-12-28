import {getQualityKnobs} from "../utils/qualityTiers.js";
import * as T from "three";
import {FullScreenQuad} from "three/addons/postprocessing/Pass.js";

// Focus distance, half-width of the sharp band, maximum radius at 720p.
// Hard cuts change marks immediately. Keep diagrams and two-carts-in-focus shots legible.
export function focusMark(scene,s){
  const t=s.t;
  if(scene==="late"||scene==="manager"||scene==="zeroTolerance"||scene==="nightShift")return s.focus;
  if(scene==="dennis"){
    if(t<1.3)return null;
    if(t<4.82)return [1.96,.64,4];
    if(t<5.48)return [1.52,.47,4];
    if(t<8.31)return [2,.59,5];
    if(t<9)return null;
    if(t<10.35)return [1.76,.24,5];
    if(t<13)return [1.66,.46,4];
    if(t<14.12)return [1.47,.49,4];
    if(t<15.62)return null;
    if(t<18)return [1.73,.53,4];
    if(t<18.78)return [2.3,.56,4];
    if(t<19.51)return [1.53,.41,4];
    if(t<21.36)return [1.57,.37,5];
    return t<22.45?null:[1.84-.24*s.hero,.73,4];
  }
  if(scene==="refreshments"){
    if(t<6.8)return null;
    if(t<8)return [1.27,.23,6];
    if(t<8.78)return [1.99,.56,4];
    if(t<10.55)return [1.76-(s.steady ? .4 : .58)*(1-s.focus),.23,6];
    return [Math.hypot(4.5-s.drift,1.51-s.drift*.26)-.96,.67,4];
  }
  if(scene==="lift"){
    if(s.roof||t<2.8||t>=16.2&&t<18)return null;
    if(t<5)return [2.08,.63,4];
    if(t<5.68)return [1.49,.39,5];
    if(t<8.4)return [1.98,.77,4];
    if(t<14.1)return [4.75,1.16,5];
    if(t<16.2)return [1.96,.68,5];
    if(t<22.6)return null;
    return [1.79,.67,5];
  }
  if(scene==="road"){
    if(t<1.32||t>=11.23||t>=4&&t<5)return null;
    if(t<2.54)return [2.44,.91,4];
    if(t<4)return [2.6+.44*s.enter,1.25,4];
    if(t<5.87)return [.89,.34,5];
    if(t<7.01)return [Math.hypot(s.camera[0]-s.canX,s.camera[2]),.4,5];
    if(t<8.8)return [1.76,.43,4.2];
    return [2.14,.98,4];
  }
  if(scene==="opening"){
    const distance=Math.hypot(...s.eye.map((v,i)=>v-s.target[i]));
    if(s.paperCut||t>=5&&t<8.5)return [distance,.55,3.2];
    if(s.reaction||t>=45.9&&t<50.67||t>=53.6&&t<55)return [distance,1.2,4];
    if(t>=13.5&&t<15||t>=68.92&&t<72)return [distance,1.1,3.6];
    return null;
  }
  if(scene==="expression"){
    if(t<3)return [3.07-.45*s.form,.32,5.2];
    if(t<18&&!s.dolly)return null;
    if(t<18)return [5.1-1.12*s.dolly,1.33,5.5*s.dolly];
    return [2.2,.78,5];
  }
  if(scene==="principle"){
    if(t>=7.38&&t<9)return [1.61,.78,4];
    if(t>=9&&t<14.52)return [.77,.54,4.6];
    if(t>=15&&t<17||t>=17.55&&t<18.32)return [1.56,.34,4];
    return t>=18.32?[1.35,.79,4.2]:null;
  }
  if(scene!=="award")return null;
  if(t<2.12)return [3.5,1.08,4];
  if(t<4)return [2.4,.82,4.6];
  if(t<5.19)return [1.56+.55*s.focus,.27,7];
  if(t<6.04)return [1.46,.63,4.5];
  if(t<7.57)return [1.35,.31,6];
  if(t<8.56)return [1.78,.79,4.8];
  return null;
}

// Reuse resolved depth from the color draw. No second scene traversal or depth prepass.
export function createLens(renderer,scene,threat=false){
  // The opening meters its own sets and recorded insert in createFinish.
  if(scene!=="opening"){
    renderer.toneMapping=T.AgXToneMapping;
    renderer.toneMappingExposure=threat ? .62 : scene==="nightShift"?.84:scene==="zeroTolerance"?.88:scene==="late"?1.16:1;
  }
  let target,quad,material;
  function draw(world,camera,s,height=renderer.domElement.height){
    const mark=focusMark(scene,s)??[0,0,0];
    const width=renderer.domElement.width;
    if((!target&&!getQualityKnobs().postFx)||width<=0||height<=0||width*height>3840*2160){
      renderer.render(world,camera);
      return;
    }
    if(!target){
      target=new T.WebGLRenderTarget(width,height,{
        internalFormat:"RGBA8",colorSpace:renderer.outputColorSpace,samples:width*height>2304000?2:4,
        depthTexture:new T.DepthTexture(width,height),
      });
      // Three's display-target path applies per-material tone mapping and sRGB
      // before blending, as the canvas does. Keep those bytes in RGBA8.
      target.isXRRenderTarget=true;
      material=new T.ShaderMaterial({
        defines:threat ? { NIGHT_THREAT: 1 } : {},
        toneMapped:false,
        depthWrite:false,depthTest:false,
        uniforms:{
          picture:{value:target.texture},depthMap:{value:target.depthTexture},
          mark:{value:new T.Vector3()},clip:{value:new T.Vector2()},
          pixel:{value:new T.Vector2()},
          uTime:{value:0},uFlare:{value:.18},uGrain:{value:.016},uVignette:{value:.42},
        },
        vertexShader:`varying vec2 point;
          void main(){point=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader:`
          varying vec2 point;
          uniform sampler2D picture,depthMap;
          uniform vec2 clip,pixel;
          uniform vec3 mark;
          #ifdef NIGHT_THREAT
          uniform float uTime,uFlare,uGrain,uVignette;
          const vec3 LUMA_WEIGHTS=vec3(.2126,.7152,.0722);
          float filmGrainHash(vec2 fragCoord, float frameSeed) {
            vec3 p3 = fract(
              vec3(fragCoord.xyx) * 0.1031
              + vec3(frameSeed * 0.0713, frameSeed * 0.1137, frameSeed * 0.0591)
            );
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z) - 0.5;
          }

          vec3 sampleAnamorphicFlare(vec2 uv) {
            vec3 accum = vec3(0.0);
            float totalWeight = 0.0;
            // 8-tap (4 left + 4 right) wide horizontal Gaussian streak on high-luminance practical peaks.
            for (int i = 0; i < 4; i++) {
              float fi = float(i);
              float distPx = 4.5 + fi * (8.0 + fi * 2.6);
              float w = exp(-0.22 * fi * fi);
              vec2 stepUv = vec2(pixel.x * distPx, 0.0);

              vec3 tapL = texture2D(picture, clamp(uv - stepUv, vec2(0.001), vec2(0.999))).rgb;
              vec3 tapR = texture2D(picture, clamp(uv + stepUv, vec2(0.001), vec2(0.999))).rgb;

              float lumaL = mix(dot(tapL, LUMA_WEIGHTS), max(tapL.r, max(tapL.g, tapL.b)), 0.35);
              float lumaR = mix(dot(tapR, LUMA_WEIGHTS), max(tapR.r, max(tapR.g, tapR.b)), 0.35);

              float peakL = smoothstep(0.78, 0.98, lumaL);
              float peakR = smoothstep(0.78, 0.98, lumaR);

              // Softly preserve the highlight's own hue with subtle anamorphic glass coating tint.
              vec3 streakL = mix(tapL, tapL * vec3(0.88, 0.95, 1.08), 0.22) * peakL;
              vec3 streakR = mix(tapR, tapR * vec3(0.88, 0.95, 1.08), 0.22) * peakR;

              accum += (streakL + streakR) * w;
              totalWeight += 2.0 * w;
            }
            return accum / max(1e-4, totalWeight);
          }

          #endif
          float distanceAt(vec2 p){
            float z=texture2D(depthMap,p).r;
            return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
          }
          void main(){
            float d=distanceAt(point);
            float defocus=max(0.,abs(d-mark.x)-mark.y);
            float radius=mark.z*smoothstep(0.,1.,1.75*defocus/max(d,.5));
            vec3 color=texture2D(picture,point).rgb;
            if(radius>.35){
              float weight=1.;
              vec2 dir=vec2(1.,0.);
              for(int i=0;i<16;i++){
                dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
                vec2 uv=point+dir*sqrt((float(i)+.5)/16.)*pixel*radius;
                // Reject sharp foreground samples across a background silhouette.
                float w=smoothstep(.72,.94,distanceAt(uv)/d);
                color+=texture2D(picture,uv).rgb*w;
                weight+=w;
              }
              color/=weight;
            }
            #ifdef NIGHT_THREAT
            // 2. Zero-black-lift S-curve micro-contrast + cool shadow / warm highlight split above luma 0.04.
            vec3 clamped = clamp(color, 0.0, 1.0);
            vec3 sCurve = clamped * clamped * (3.0 - 2.0 * clamped);
            color = mix(clamped, sCurve, 0.14);

            float luma = dot(color, LUMA_WEIGHTS);
            float splitGate = smoothstep(0.04, 0.14, luma);
            float shadowBand = (1.0 - smoothstep(0.08, 0.48, luma)) * splitGate;
            float highlightBand = smoothstep(0.45, 0.90, luma) * splitGate;
            color += vec3(-0.013, -0.003, 0.020) * shadowBand;
            color += vec3(0.015, 0.005, -0.011) * highlightBand;
            color = max(color, vec3(0.0));

            // 3. Restrained horizontal anamorphic specular flare & soft halation on >0.78 practical peaks.
            if (uFlare > 0.0005) {
              color += sampleAnamorphicFlare(point) * uFlare;
            }

            // 4. Subtle 35mm organic film grain in midtones only (disabled in still / reducedMotion).
            if (uGrain > 0.0001) {
              float grainLuma = dot(color, LUMA_WEIGHTS);
              float midtoneMask = smoothstep(0.04, 0.22, grainLuma) * (1.0 - smoothstep(0.68, 0.96, grainLuma));
              float frameSeed = mod(floor(uTime * 24.0), 4096.0);
              float grain = filmGrainHash(gl_FragCoord.xy, frameSeed) * 2.0 * uGrain * midtoneMask;
              color = max(color + vec3(grain), vec3(0.0));
            }

            // Optical lens vignette preserving pure 0.0 blacks.
            vec2 centered = point - 0.5;
            float edge = dot(centered, centered);
            color *= max(0.0, 1.0 - edge * uVignette);
            color = clamp(color, 0.0, 1.0);

            #else
            {
              vec3 halo=vec3(0.);
              vec2 axis=vec2(1.,0.);
              for(int j=0;j<10;j++){
                axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
                vec3 tap=texture2D(picture,point+axis*vec2(2.6,.36)*pixel*(2.+float(j)*1.17)).rgb;
                halo+=tap*smoothstep(.82,.99,dot(tap,vec3(.25,.65,.10)));
              }
              float edge=dot(point-.5,point-.5);
              // Cool the lower midtones without adding light to black pixels.
              float luma=dot(color,vec3(.2126,.7152,.0722));
              color=mix(vec3(luma),color,.91);
              color*=mix(vec3(.91,.98,1.055),vec3(1.025,1.,.974),smoothstep(.12,.8,luma));
              color+=halo*vec3(.009,.011,.014);
              color*=1.-edge*.46;
            }
            #endif
            gl_FragColor=vec4(color,1.);
          }`,
      });
      quad=new FullScreenQuad(material);
    }
    target.setSize(width,height);
    if(threat){
      material.uniforms.uTime.value=s.t;
      material.uniforms.uGrain.value=s.still||s.reducedMotion ? 0 : .016;
      material.uniforms.uFlare.value=s.calm ? 0 : .18;
    }
    material.uniforms.clip.value.set(camera.near,camera.far);
    material.uniforms.pixel.value.set(height/720/width,1/720);
    material.uniforms.mark.value.fromArray(mark);
    renderer.setRenderTarget(target);
    try{renderer.render(world,camera);}finally{renderer.setRenderTarget(null);}
    quad.render(renderer);
  }
  return {draw,dispose(){
    target?.depthTexture?.dispose();
    target?.dispose();
    material?.dispose();
    quad?.dispose();
  }};
}
