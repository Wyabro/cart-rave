import { gsap } from "gsap";
import { Vector4 } from "three";
import { bindStageFace } from "../carts/cartFace.js";
import { faceAt } from "../ui/cupActing.js";
import { openingTimeline } from "../ui/cupOpeningShots.js";

const expressions={
  player:[[62,"sulk"],[62.3,"shock",.42],[63.3,"flat",.46],[65.55,"worry",.24],
    [66.23,"flat",.32],[66.91,"smug",.37],[70.42,"smile",.38]]
};

// A reflection on the two lens surfaces only. The frame keeps its selected
// finish. The picture drifts up and out of the glass as the cart looks down.
function reflectScreen(mesh,screen){
  const visor=mesh.getObjectByName("SunglassesVisor");
  const material=visor?.material?.[1];
  const reflection=new Vector4();
  if(!material)return reflection;
  if(!visor.geometry.boundingBox)visor.geometry.computeBoundingBox();
  const size=visor.geometry.boundingBox.max;
  reflection.z=1/size.z;
  reflection.w=1/size.y;
  material.onBeforeCompile=shader=>{
    shader.uniforms.offer={value:screen};
    shader.uniforms.reflection={value:reflection};
    shader.vertexShader="varying vec2 visorPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      `#include <begin_vertex>
      visorPoint=position.zy;`);
    shader.fragmentShader="uniform sampler2D offer; uniform vec4 reflection; varying vec2 visorPoint;\n"
      +shader.fragmentShader.replace("#include <opaque_fragment>",`
      if(reflection.x>0.0){
        vec2 p=visorPoint*reflection.zw;
        p.x-=sign(p.x)*.51;
        vec2 uv=vec2(.5,.49)+p*vec2(.69,.3);
        uv+=vec2(.02*sign(visorPoint.x),reflection.y)+p*dot(p,p)*.07;
        vec3 tv=texture2D(offer,uv).rgb;
        // Only the centre of the CRT image reflects. Roll the edges into
        // the original mirror colour instead of repeating the prize text.
        float glass=1.0-smoothstep(.17,.22,abs(uv.y-.49));
        glass*=1.0-smoothstep(.28,.52,abs(p.x));
        vec3 tint=outgoingLight/(1.0+.42*outgoingLight);
        outgoingLight=mix(outgoingLight,mix(tint,2.65*tv+.12*tint,reflection.x*glass),
          smoothstep(0.,.48,reflection.x));
      }
      #include <opaque_fragment>`);
  };
  return reflection;
}

export function createOpeningDecision(mesh,screen,reduced){
  mesh.updateMatrixWorld(true);
  const pose=bindStageFace(mesh);
  const reflection=reflectScreen(mesh,screen);
  const controls={tilt:0,glint:0,sweep:0};
  const timeline=gsap.timeline({paused:true,defaults:{ease:"sine.inOut"}});
  for(const beat of openingTimeline)timeline.addLabel(beat.id,beat.startSec);
  timeline.fromTo(controls,{tilt:0,glint:0},{tilt:.53,glint:.94,duration:.4},"choice-=.24")
    .fromTo(controls,{sweep:-.008},{sweep:.018,duration:1.65},"choice")
    .to(controls,{tilt:-.3,glint:0,sweep:-.42,duration:.52},"choice+=1.83")
    .to(controls,{tilt:.23,duration:.4},"choice+=3.74")
    .to(controls,{tilt:-.22,duration:.38},"choice+=4.83")
    .to(controls,{tilt:0,duration:.28},"register+=2.47");
  return {
    apply(s){
      timeline.totalTime(s.t,true);
      reflection.x=controls.glint;
      reflection.y=reduced?0:controls.sweep;
      if(s.t>=62)pose?.(faceAt(expressions,"player",s.t),controls.tilt);
      else pose?.(s.slump>.24?{fall:1}:{});
      return controls.glint;
    },
    dispose(){timeline.kill();}
  };
}
