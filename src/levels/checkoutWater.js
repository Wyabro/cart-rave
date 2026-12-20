import * as T from "three";

// Keep one wave field for both renderers. WGSL infers local types with let.
// GLSL needs explicit types and calls its two-argument arctangent atan.
function checkoutWaterShader(gpu, basin) {
  const f = gpu ? "let" : "float", v2 = gpu ? "let" : "vec2", v3 = gpu ? "let" : "vec3";
  const scalar = gpu ? "var" : "float";
  const loop = gpu ? "var" : "int";
  const cast = gpu ? "f32" : "float";
  const angle = gpu ? "atan2" : "atan";
  // Each quadrant has a fountain on the diagonal at radius 42. Its jets
  // land 4.32 units to either side, along the tangent to the canal.
  const center = (42 / Math.SQRT2).toFixed(5);
  const x = ((42 + 4.32) / Math.SQRT2).toFixed(5);
  const z = ((42 - 4.32) / Math.SQRT2).toFixed(5);
  const waves = `
    ${f} a = dot(p, vec2(1.52, .86)) - t * 1.93;
    ${f} b = dot(p, vec2(-.91, 2.24)) - t * 2.41;
    ${f} c = dot(p, vec2(3.25, -1.43)) + t * 2.87;
    ${f} swell = .115*sin(a) + .067*sin(b) + .033*sin(c);
    ${v2} slope = .115*cos(a)*vec2(1.52,.86) + .067*cos(b)*vec2(-.91,2.24)
      + .033*cos(c)*vec2(3.25,-1.43);
  `;
  // The canal is a horizontal ring. Local +Z points up after its quarter turn.
  const vertex = basin ? `
    return vec3(pos.xy, .018*sin(length(pos.xy)*13.0-t*5.0));
  ` : `
    ${v2} p = vec2(pos.x,-pos.y);
    ${waves}
    ${v2} quadrant = abs(p);
    ${v2} hit = vec2(max(quadrant.x,quadrant.y),min(quadrant.x,quadrant.y))-vec2(${x},${z});
    ${f} r = length(hit);
    return vec3(pos.xy, swell + .075*sin(8.0*r-6.0*t)*exp(-.82*r));
  `;

  const fragment = `
    ${v2} p = wp.xz ${basin ? "* 2.5" : ""};
    ${waves}
    ${v3} eye = normalize(cam - wp);
    ${v2} quadrant = abs(wp.xz);
    ${v2} fountain = quadrant - vec2(${center});
    ${v2} hit = quadrant - mix(vec2(${z},${x}),vec2(${x},${z}),step(quadrant.y,quadrant.x));
    ${f} r = length(hit);
    ${f} pulse = r*8.0 - t*6.0 + .28*sin(a+b);
    ${v2} rings = ${basin ? "vec2(0.0)" : "sign(wp.xz)*hit/max(r,.01)*.55*cos(pulse)*exp(-.82*r)"};
    ${v2} fine = vec2(cos(7.8*p.x+3.2*p.y+sin(b)-t*3.1),
                    sin(5.2*p.y-4.6*p.x+cos(a)+t*3.6));
    ${v2} tilt = slope + .092*fine + rings;
    ${v3} n = normalize(vec3(-tilt.x,1.0,-tilt.y));
    ${v3} ray = reflect(-eye,n);
    ${f} fresnel = pow(1.0-clamp(dot(n,eye),0.0,1.0),3.0);

    // Refract the view into a second plane below the moving surface.
    // Bend each moving cell before measuring the gap between its two
    // nearest light paths. Screen derivatives keep distant seams soft.
    ${f} depth = ${basin ? ".36" : "1.16 + swell + .28*sin(a*.34+b*.21)"};
    ${v2} q = p - depth*(.52*eye.xz+.31*tilt);
    ${v2} warp = q*.68 + .105*vec2(sin(q.y*2.37+t*.63)+cos(q.x*1.7-t*.54),
                                    cos(q.x*2.1+t*.43)+sin(q.y*1.43-t*.52));
    ${v2} cell = floor(warp);
    ${v2} uv = fract(warp);
    ${scalar} nearest = 8.0;
    ${scalar} second = 8.0;
    for (${loop} j=-1; j<=1; j++) {
      for (${loop} i=-1; i<=1; i++) {
        ${v2} grid = vec2(${cast}(i),${cast}(j));
        ${v2} id = grid+cell;
        ${v2} seed = fract(sin(vec2(dot(id,vec2(25.31,13.43)),dot(id,vec2(19.43,31.27))))*437.21);
        ${v2} delta = grid+vec2(.5)+.36*sin(6.283*seed+vec2(.78,-.64)*t)-uv;
        ${f} d = dot(delta,delta);
        second = min(second,max(nearest,d));
        nearest = min(nearest,d);
      }
    }
    ${f} fold = second-nearest;
    ${f} width = max(.032, fwidth(fold)*.72);
    ${f} lace = (.032/width)*exp(-fold/width)+.3*exp(-fold*7.0);
    ${f} bright = smoothstep(-.62,1.4,sin(q.x*1.5+t)+cos(q.y*1.73-t*.41));
    ${v3} pool = mix(vec3(.006,.145,.25),vec3(.02,.58,.57),
      clamp(.53+1.36*swell+.17*sin(q.x+q.y*.65+t*.31),0.0,1.0))
      + vec3(.28,.95,.74)*lace*(.11+.58*bright);

    // Follow the reflected sight line to the pier ring. The reflection
    // changes direction with the eye and breaks apart along the wave crests.
    ${v3} sky = mix(vec3(.95,1.31,1.23),vec3(.11,.58,.92),smoothstep(0.0,.86,ray.y));
    ${f} sun = max(0.0,dot(ray,normalize(vec3(-.5,.77,.39))));
    ${v3} glint = vec3(1.0,.92,.68)*(pow(sun,280.0)*2.25+pow(sun,54.0)*.15);
    ${basin ? `
    ${f} bowlRadius = length(fountain);
    ${f} ripple = sin(13.0*bowlRadius - 5.0*t + .28*sin(a+b));
    return pool*.78+sky*(.08+.43*fresnel)+glint*.46
      +vec3(.19,.48,.46)*smoothstep(.88,1.0,ripple);
    ` : `
    ${f} radius = length(p);
    ${f} pier = length(vec2(radius-48.0,6.0*sin(16.0*${angle}(p.y,p.x))));
    ${f} distanceToWall = min(min(radius-38.2,51.8-radius)-.46,pier-1.53);
    ${f} radial = dot(p,ray.xz);
    ${f} disc = radial*radial+(2304.0-dot(p,p))*dot(ray.xz,ray.xz);
    ${f} travel = (sqrt(max(0.0,disc))-radial)/max(.01,dot(ray.xz,ray.xz));
    ${v2} pierPoint = p+ray.xz*travel;
    ${f} pillar = abs(sin(16.0*${angle}(pierPoint.y,pierPoint.x)));
    ${f} h = travel*ray.y;
    ${f} cover = step(0.0,disc)*step(0.0,travel)*(1.0-smoothstep(7.1,8.5,h));
    ${v3} stone = mix(vec3(.01,.085,.095),vec3(.96,.66,.31),smoothstep(.82,1.3,h));
    ${v3} reflected = mix(sky,stone,cover*(1.0-smoothstep(.30,.43,pillar)));
    ${f} foot = length(fountain)-1.12;
    ${f} contact = min(distanceToWall,foot);
    ${f} shade = (.46+.54*smoothstep(.0,1.7,contact))*(.77+.23*smoothstep(.3,1.4,foot));
    ${f} rim = 1.0-smoothstep(.02,.19,contact+.06*sin(b*4.0+c));
    ${f} splash = (1.0-smoothstep(.02,.19,abs(sin(pulse*.5))))*exp(-.84*r)
      + 1.0-smoothstep(.14,.45,r+.11*sin(a*7.0+b*3.0));
    return mix(pool*shade,reflected,.09+.62*fresnel)+glint
      +vec3(.62,1.0,.94)*(.55*rim+.86*splash);
    `}
  `;
  return { vertex, fragment };
}

export function checkoutWaterMaterial(tsl, basin) {
  const { vertex, fragment } = checkoutWaterShader(!!tsl, basin);
  if (tsl) return tsl.createCheckoutWaterTsl(vertex, fragment, basin);
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { t: time },
    vertexShader: `
      uniform float t;
      varying vec3 wp;
      vec3 wavePosition(vec3 pos) { ${vertex} }
      void main() {
        vec4 world = vec4(wavePosition(position),1.0);
        #ifdef USE_INSTANCING
          world = instanceMatrix * world;
        #endif
        world = modelMatrix * world;
        wp = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float t;
      varying vec3 wp;
      vec3 shadeWater(vec3 cam) { ${fragment} }
      void main() {
        gl_FragColor = vec4(shadeWater(cameraPosition),1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { material, time };
}

// The stream UVs follow flight time (x) and angle around the jet (y).
// Use the same travelling crests for its silhouette, glints and breakup.
export function checkoutJetMaterial(tsl) {
  const f = tsl ? "let" : "float", v = tsl ? "let" : "vec3";
  const flow = `
    ${f} along = coord.x;
    ${f} theta = coord.y * 6.2831853;
    ${f} phase = 27.0*along - 24.0*t;
    ${f} crest = sin(phase + .64*sin(phase*.71 + theta));
    ${f} thread = sin(theta*3.0 + 2.4*along + .72*crest);
    ${f} tail = smoothstep(.44,1.0,along);
    ${f} neck = tail*smoothstep(.26,.96,sin(phase*1.86+.7*thread));
  `;
  const vertex = `
    if (coord.x < 0.0) { return 0.0; }
    ${flow}
    return max(-.044, (.014+.023*tail)*crest + .019*thread - .048*neck);
  `;
  const fragment = `
    ${v} n = normalize(outward);
    ${v} eye = normalize(toEye);
    ${f} edge = pow(1.0-clamp(abs(dot(eye,n)),0.0,1.0),1.6);
    if (coord.x < 0.0) {
      ${f} flash = pow(max(0.0,dot(reflect(-eye,n),normalize(vec3(-.4,.85,.3)))),8.0);
      return vec4(vec3(.34,.82,.95)+vec3(.97,1.0,1.0)*(edge+1.7*flash),.49+.48*edge);
    }
    ${flow}
    ${f} gleam = .52*thread+.31*crest+.17*sin(theta*7.0-5.0*along+crest);
    ${f} glint = smoothstep(.58,.88,gleam);
    ${f} foam = smoothstep(.68,1.0,along)*smoothstep(-.25,.88,crest+thread*.45);
    ${f} sheen = smoothstep(-.24,.84,reflect(-eye,n).y + .32*crest);
    ${v} water = mix(vec3(.012,.34,.47),vec3(.31,.91,1.06),sheen);
    ${v} light = water + vec3(.88,1.02,1.05)*(1.48*glint+.72*edge+.68*foam);
    ${f} opacity = (.26+.56*edge+.52*glint+.34*foam+.10*sheen)*(1.0-.87*neck);
    return vec4(light,clamp(opacity,.035,.94));
  `;
  if (tsl) return tsl.createCheckoutJetTsl(vertex, fragment);
  const time = { value: 0 };
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: time },
    vertexShader: `
      uniform float t;
      varying vec2 flowUV;
      varying vec3 viewNormal, toCamera;
      float jetOffset(vec2 coord) { ${vertex} }
      void main() {
        flowUV = uv;
        vec4 pos = vec4(position + normal*jetOffset(uv), 1.0);
        vec3 axis = normal;
        #ifdef USE_INSTANCING
          pos = instanceMatrix * pos;
          axis = mat3(instanceMatrix) * axis;
        #endif
        vec4 wp = modelMatrix * pos;
        viewNormal = mat3(modelMatrix) * axis;
        toCamera = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float t;
      varying vec2 flowUV;
      varying vec3 viewNormal, toCamera;
      vec4 jetColor(vec2 coord, vec3 outward, vec3 toEye) { ${fragment} }
      void main() {
        gl_FragColor = jetColor(flowUV,viewNormal,toCamera);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return { time, material };
}
