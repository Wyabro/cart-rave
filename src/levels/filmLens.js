// The camera for Scenes 2 to 9. The set renders once in linear light, then one
// composite adds shallow focus, a little glow, tone mapping and a soft vignette.
// Low and frames above 4K skip the target and keep the same tone mapping.
import * as T from "three";
import {FullScreenQuad} from "three/addons/postprocessing/Pass.js";
import {getQualityKnobs} from "../utils/qualityTiers.js";
import {focusMark} from "./cinematicLens.js";

const vertexShader="varying vec2 point;void main(){point=uv;gl_Position=vec4(position.xy,0.,1.);}";

// Half size gather. A blurred background never pulls in a sharp foreground.
const blurShader=`
  varying vec2 point;
  uniform sampler2D picture,depthMap;
  uniform vec2 clip,pixel;
  uniform vec3 mark;
  float distanceAt(vec2 p){
    float z=texture2D(depthMap,p).r;
    return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
  }
  float radiusAt(float d){
    return mark.z*smoothstep(0.,1.,1.4*max(0.,abs(d-mark.x)-mark.y)/max(d,.5));
  }
  void main(){
    float d=distanceAt(point),own=radiusAt(d);
    vec3 color=min(texture2D(picture,point).rgb,vec3(5.));
    float weight=1.,widest=own;
    for(int i=0;i<36;i++){
      float a=float(i)*2.39996323,r=sqrt((float(i)+.5)/36.)*mark.z;
      vec2 uv=point+vec2(cos(a),sin(a))*pixel*r;
      float far=distanceAt(uv),size=radiusAt(far);
      if(far>d)size=min(size,own*1.5);
      float w=smoothstep(r-.7,r+.7,size);
      color+=min(texture2D(picture,uv).rgb,vec3(5.))*w;
      weight+=w;
      if(far<d)widest=max(widest,size*w);
    }
    gl_FragColor=vec4(color/weight,widest);
  }`;

const glowShader=`
  varying vec2 point;
  uniform sampler2D picture;
  uniform vec2 stride;
  uniform float first;
  void main(){
    vec3 sum=vec3(0.);
    float total=0.;
    for(int i=-6;i<=6;i++){
      float x=float(i),w=exp(-x*x/14.);
      vec3 c=min(texture2D(picture,point+stride*x).rgb,vec3(6.));
      if(first>.5)c*=smoothstep(1.,2.1,max(c.r,max(c.g,c.b)));
      sum+=c*w;total+=w;
    }
    gl_FragColor=vec4(sum/total,1.);
  }`;

const printShader=`
  varying vec2 point;
  uniform sampler2D picture,soft,glow;
  uniform float focus,aspect;
  void main(){
    vec3 color=texture2D(picture,point).rgb;
    if(focus>.5){
      vec4 blur=texture2D(soft,point);
      color=mix(color,blur.rgb,smoothstep(.5,1.6,blur.a));
    }
    color+=texture2D(glow,point).rgb*.3;
    vec2 p=(point-.5)*vec2(min(aspect,1.9)/1.9,1.);
    color*=1.-.34*smoothstep(.13,.6,dot(p,p)*1.6);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // One step of noise hides banding in dark walls.
    gl_FragColor.rgb+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  }`;

/** @param {T.WebGLRenderer} renderer @param {string} scene */
export function createFilm(renderer,scene){
  // Neutral leaves brand paint and printed signs alone and rolls off only the highlights.
  renderer.toneMapping=T.NeutralToneMapping;
  let kit;
  function build(width,height){
    const target=(w,h,options={})=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false,...options});
    const pass=(fragmentShader,uniforms,toneMapped=false)=>new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,
      toneMapped,depthTest:false,depthWrite:false});
    const frame=target(width,height,{depthBuffer:true,samples:width*height>2304000?2:4,depthTexture:new T.DepthTexture(width,height)});
    const soft=target(1,1),bright=target(1,1),glow=target(1,1);
    return {frame,soft,bright,glow,
      blur:pass(blurShader,{picture:{value:frame.texture},depthMap:{value:frame.depthTexture},
        mark:{value:new T.Vector3()},clip:{value:new T.Vector2()},pixel:{value:new T.Vector2()}}),
      spread:pass(glowShader,{picture:{value:null},stride:{value:new T.Vector2()},first:{value:1}}),
      print:pass(printShader,{picture:{value:frame.texture},soft:{value:soft.texture},glow:{value:glow.texture},
        focus:{value:0},aspect:{value:1}},true),
      quad:new FullScreenQuad()};
  }
  function run(target,material){
    kit.quad.material=material;
    renderer.setRenderTarget(target);
    kit.quad.render(renderer);
  }
  function draw(world,camera,s){
    const {width,height}=renderer.domElement;
    // A menu preview loading behind the scene reads as Low for a moment. Pick the film up when it ends.
    const film=!!kit||getQualityKnobs().postFx;
    if(!film||width<=0||height<=0||width*height>3840*2160){
      renderer.render(world,camera);
      return;
    }
    kit??=build(width,height);
    const {frame,soft,bright,glow,blur,spread,print}=kit;
    const w=Math.ceil(width/4),h=Math.ceil(height/4);
    frame.setSize(width,height);
    soft.setSize(Math.ceil(width/2),Math.ceil(height/2));
    bright.setSize(w,h);glow.setSize(w,h);
    const mark=focusMark(scene,s);
    try{
      renderer.setRenderTarget(frame);
      renderer.render(world,camera);
      if(mark){
        blur.uniforms.clip.value.set(camera.near,camera.far);
        blur.uniforms.pixel.value.set(height/720/width,1/720);
        blur.uniforms.mark.value.fromArray(mark);
        run(soft,blur);
      }
      spread.uniforms.picture.value=frame.texture;
      spread.uniforms.stride.value.set(1/w,0);
      spread.uniforms.first.value=1;
      run(bright,spread);
      spread.uniforms.picture.value=bright.texture;
      spread.uniforms.stride.value.set(0,1/h);
      spread.uniforms.first.value=0;
      run(glow,spread);
    }finally{renderer.setRenderTarget(null);}
    print.uniforms.focus.value=Number(!!mark);
    print.uniforms.aspect.value=width/height;
    run(null,print);
  }
  return {draw,dispose(){
    if(!kit)return;
    kit.frame.depthTexture.dispose();
    for(const item of Object.values(kit))item.dispose();
  }};
}
