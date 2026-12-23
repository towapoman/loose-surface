// ---------- lighting shared by everything in the world ----------
const SUN_AZ = 0.6118, SUN_EL = 25 * Math.PI / 180;
const sunDir = (() => { const a = (SUN_AZ - 0.5) * TAU, c = Math.cos(SUN_EL); return new THREE.Vector3(c * Math.sin(a), Math.sin(SUN_EL), c * Math.cos(a)); })();
const SH = {               // uniforms referenced (not copied) by all materials
  uSun: { value: sunDir }, uSunCol: { value: new THREE.Color(5.4, 3.95, 2.55) }, uSky: { value: new THREE.Color(0.50, 0.66, 0.96) }, uGnd: { value: new THREE.Color(0.20, 0.17, 0.11) },
  uFogCol: { value: new THREE.Color(0.40, 0.47, 0.55) }, uFogSun: { value: new THREE.Color(1.75, 1.22, 0.74) }, uFog: { value: 0.0024 },
  uShT: { value: null }, uShTM: { value: new THREE.Matrix4() }, uShC: { value: null }, uShCM: { value: new THREE.Matrix4() },
  uShade: { value: null }, uShadeXf: { value: new THREE.Vector4() }, uCarInv: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uGD: { value: null }, uGN: { value: null }, uSkyT: { value: null }, uMist: { value: 0 },
};
const LIGHT = `
precision highp sampler2DShadow; precision highp sampler2DArray;
uniform vec3 uSun,uSunCol,uSky,uGnd,uFogCol,uFogSun; uniform float uFog,uTime,uMist;
uniform sampler2DShadow uShT,uShC; uniform mat4 uShTM,uShCM,uCarInv; uniform sampler2D uShade; uniform vec4 uShadeXf;
vec2 shadeAt(vec3 p){ return texture(uShade,(p.xz-uShadeXf.xy)*uShadeXf.zw).rg; }
float treeShadow(vec3 p,float far){
  vec3 c=(uShTM*vec4(p,1.)).xyz; float e=max(abs(c.x-.5),abs(c.y-.5)); if(e>.495) return far;
  float s=0.; const float r=1.15/2048.;
  s+=texture(uShT,c+vec3(-r,-r*.4,0.)); s+=texture(uShT,c+vec3(r*.4,-r,0.)); s+=texture(uShT,c+vec3(r,r*.4,0.)); s+=texture(uShT,c+vec3(-r*.4,r,0.));
  return mix(s*.25,far,smoothstep(.40,.49,e));
}
float carShadow(vec3 p){
  vec3 k=(uShCM*vec4(p,1.)).xyz; if(any(lessThan(k,vec3(0.)))||any(greaterThan(k,vec3(1.)))) return 1.; const float r=1./512.;
  return .25*(texture(uShC,k+vec3(-r,-r,0.))+texture(uShC,k+vec3(r,-r,0.))+texture(uShC,k+vec3(-r,r,0.))+texture(uShC,k+vec3(r,r,0.)));
}
vec3 fogged(vec3 c,vec3 p){          // haze plus low mist; the mist glows where the sun gets through the trees
  vec3 d=p-cameraPosition; float l=length(d); d/=l; float lo=exp(-max(p.y-uMist,0.)*.22), lit=shadeAt(mix(cameraPosition,p,.72)).r;
  float f=1.-exp(-pow(l*uFog,1.35)-min(l,160.)*.0021*lo); float g=max(dot(d,uSun),0.); return mix(c,mix(uFogCol*mix(.72,1.05,lit),uFogSun*mix(.35,1.15,lit),pow(g,6.)*.8+.10*lit),f);
}
uniform sampler2D uSkyT;
vec3 skyRefl(vec3 d){ vec3 x=pow(textureLod(uSkyT,vec2(atan(d.x,d.z)/6.2831853+.5,clamp(asin(clamp(d.y,0.,1.))/1.5707963,.02,.99)),0.).rgb,vec3(2.2)); x=x/(1.02-x); return mix(vec3(.030,.040,.022),x,smoothstep(.22,.55,d.y)); }
`;
const mat = o => new THREE.ShaderMaterial(Object.assign({}, o, { uniforms: Object.assign({}, SH, o.uniforms || {}), fragmentShader: LIGHT + o.fragmentShader }));

// Lets three's own PBR materials (car, props) receive the forest and car shadows and the fog.
// `tag` is written to alpha: 0 marks pixels that move with the camera so motion blur skips them.
function patchPBR(m, tag, extra) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, SH, extra ? extra.uniforms : {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;varying vec3 vLP;' + (extra && extra.vpars || ''))
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wpp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwpp=instanceMatrix*wpp;\n#endif\n' + (extra && extra.vmap || 'vLP=position;') + ' vWP=(modelMatrix*wpp).xyz;');
    const L = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=sunV;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LIGHT + '\nvarying vec3 vWP;varying vec3 vLP;' + (extra && extra.pars || ''))
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (extra && extra.map || ''))
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (extra && extra.mr || '')).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (extra && extra.em || ''))
      .replace('#include <lights_fragment_begin>', `vec2 shd=shadeAt(vWP); vec3 gN=inverseTransformDirection(normal,viewMatrix); float sunV=treeShadow(vWP+vec3(0.,.05,0.),shd.r)*${tag === 0 ? 'mix(carShadow(vWP+uSun*.03+gN*.055),1.,.08)' : 'carShadow(vWP)'};\n` + L)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (extra && extra.cc || ''))
      .replace('#include <opaque_fragment>', `outgoingLight*=mix(.72,1.,shd.g);${extra && extra.amb ? `{ vec3 wn=inverseTransformDirection(normal,viewMatrix); outgoingLight+=diffuseColor.rgb*(mix(uGnd,uSky,clamp(wn.y*.5+.5,0.,1.))+uSunCol*.05)*${extra.amb.toFixed(2)}*mix(.45,1.,shd.g); }` : ''}\n#include <opaque_fragment>\n gl_FragColor.rgb=fogged(gl_FragColor.rgb,vWP); gl_FragColor.a=${tag === 0 ? '0.' : '1.'};`);
  };
  m.customProgramCacheKey = () => 'p' + tag + (extra ? extra.key : ''); return m;
}

const GROUND_VS = `attribute float aLat,aRut; varying vec3 vW,vN; varying float vLat,vRut; void main(){ vW=position; vN=normal; vLat=aLat; vRut=aRut; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const GROUND_FS = `
uniform sampler2DArray uGD,uGN; varying vec3 vW,vN; varying float vLat,vRut;
const float SC[5]=float[5](.42,.46,.34,.40,.30);
void main(){
  vec2 p=vW.xz; vec3 vn=normalize(vN); vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
  float m1=texture(uGN,vec3(p*.047,1.)).b, m2=texture(uGN,vec3(p*.011+.37,2.)).b, m3=texture(uGN,vec3(p*.0043+.1,0.)).b;
  float al=abs(vLat)+(m1-.45)*1.6; float a,b,t;
  if(al<4.25){ a=1.; b=0.; t=smoothstep(.15,.75,vRut+(m1-.5)*.7+(m2-.5)*.5); }
  else if(al<5.3){ a=1.; b=3.; t=(al-4.25)/1.05; }
  else if(al<10.){ a=3.; b=2.; t=smoothstep(6.2,9.5,al+(m2-.5)*3.); }
  else { a=2.; b=3.; t=smoothstep(.52,.70,m2*.7+m1*.3)*smoothstep(10.,14.,al); }
  float rock=smoothstep(.80,.66,vn.y+(m1-.5)*.12); if(rock>0.){ if(t>.5) a=b; b=4.; t=rock; }
  vec2 ua=p*SC[int(a)], ub=p*SC[int(b)];
  vec3 na=texture(uGN,vec3(ua,a)).rgb, nb=texture(uGN,vec3(ub,b)).rgb;
  t=smoothstep(.22,.78,t+(nb.b-na.b)*.55*(1.-abs(t*2.-1.)));
  vec3 col=mix(texture(uGD,vec3(ua,a)).rgb,texture(uGD,vec3(ub,b)).rgb,t), nt=mix(na,nb,t);
  float road=1.-smoothstep(3.6,5.,al), pk=road*(b==0.?t:0.);
  col*=mix(.80,1.22,m2)*mix(.86,1.14,m3);
  col*=mix(vec3(1.),vec3(.84,.86,.90),pk*.7);                 // the driven line is damper and darker
  float gy=dot(col,vec3(.33)); col=mix(mix(vec3(gy),col,.74)*vec3(.88,.90,.84),mix(vec3(gy),col,.62)*vec3(1.02,1.,.97),road);                 // cooler, stonier gravel
  float wn=smoothstep(.50,.66,m2*.55+m3*.55), wet=pk*wn, pud=smoothstep(.60,.78,wet+(.5-nt.b)*.55)*smoothstep(.35,.8,vRut);
  col*=mix(1.,.50,wet); col*=mix(1.,.55,pud);
  vec2 pdx=dFdx(p)*1.55,pdy=dFdy(p)*1.55; if(dist<16.){ vec3 dn=textureGrad(uGN,vec3(p*1.55,road>.5?1.:2.),pdx,pdy).rgb; float k=1.-smoothstep(5.,16.,dist); nt.rg=mix(nt.rg,nt.rg+(dn.rg-.5)*.85,k); col*=mix(1.,.62+.76*dn.b,k*.75); }
  float nk=mix(1.35,.75,pk)*(1.-pud*.97)*mix(1.,.45,smoothstep(12.,70.,dist)); vec2 nx=(nt.rg*2.-1.)*nk;
  vec3 N=normalize(vn+vec3(nx.x,0.,nx.y));
  vec2 sh=shadeAt(vW); float sun=treeShadow(vW+vn*.04,sh.r)*carShadow(vW);
  vec3 cl=(uCarInv*vec4(vW,1.)).xyz; float cd=length(max(abs(cl.xz-vec2(0.,.03))-vec2(.62,1.65),0.));
  float cao=mix(1.,mix(.30,1.,smoothstep(0.,.75,cd)),1.-smoothstep(.1,.9,-cl.y-.45));
  float ndl=max(dot(N,uSun),0.); vec3 H=normalize(V+uSun); float nh=max(dot(N,H),0.), fr=pow(1.-max(dot(vn,V),0.),4.);
  vec3 amb=mix(uGnd,uSky,N.y*.5+.5)*mix(.42,1.,sh.g)*cao*mix(.50,1.15,nt.b);
  vec3 c=col*(amb+uSunCol*ndl*sun)+uSunCol*sun*(pow(nh,18.)*.045+pow(nh,70.)*(.10*pk+.5*wet))*(.35+2.*fr)+uSky*fr*.10*sh.g*road;
  if(wet>.02){ vec3 rN=normalize(mix(N,vn,.35+.65*pud)); float F=.03+.97*pow(1.-max(dot(rN,V),0.),5.); vec3 rf=skyRefl(reflect(-V,rN)); c=mix(c,rf*mix(.45,1.,sh.g),F*mix(.28*wet,1.,pud)*cao); c+=uSunCol*sun*pow(max(dot(rN,H),0.),420.)*7.*pud; }
  gl_FragColor=vec4(fogged(c,vW),1.);
}`;

// --- trees far away: pre-rendered views of the scanned trees, turned to face the camera ---
const IMP_VS = `
attribute vec4 iA,iB; uniform vec3 uCam; uniform float uNear,uShadowPass; uniform vec2 uDim[4]; uniform float uTime2;
varying vec2 vU0,vU1,vL; varying float vMix,vH,vTint,vVar,vFade; varying vec3 vW,vN0;
void main(){
  vec3 b=iA.xyz; float s=iA.w; int k=int(iB.y+.5); vec2 dm=uDim[k]*s;
  vec2 d=uShadowPass>.5?vec2(${sunDir.x.toFixed(5)},${sunDir.z.toFixed(5)}):uCam.xz-b.xz; float len=length(d); vec2 f=d/max(len,.01);
  vFade=1.; if(uShadowPass<.5&&iB.w>=0.){ if(len<uNear-3.){ gl_Position=vec4(2.,2.,2.,1.); return; } vFade=smoothstep(uNear-3.,uNear,len); }
  vec3 r=vec3(f.y,0.,-f.x); vec2 q=position.xy; vL=q; vec3 w=b+r*q.x*dm.x+vec3(0.,q.y*dm.y-.12,0.); w.xz+=sin(uTime2*.9+iB.w*40.)*.012*q.y*q.y*dm.y*.35;
  float a=mod(-(atan(f.x,f.y)-iB.x)/0.78539816,8.); float i0=floor(a); vMix=a-i0; i0=mod(i0,8.); float i1=mod(i0+1.,8.); float v=1.-(iB.y+1.)/4.;
  vec2 uv=vec2(q.x*.5+.5,q.y)*vec2(.992,.992)+vec2(.004,.004);
  vU0=vec2((i0+uv.x)/8.,v+uv.y/4.); vU1=vec2((i1+uv.x)/8.,v+uv.y/4.); vH=q.y; vTint=iB.z; vVar=iB.y; vW=w; vN0=vec3(f.x,0.,f.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
}`;
const TREE_LIGHT = `
vec3 treeLit(vec3 col,vec3 N,vec3 W,float h,float tint,float var,vec3 base){
  col*=var>2.5?vec3(1.12,1.38,1.02):vec3(1.05,1.10,.98); col*=mix(vec3(.74,.86,.90),vec3(1.20,1.10,.80),tint);
  vec2 sh=shadeAt(base); float vis=mix(sh.r*.85,1.,smoothstep(.30,.92,h+(sh.r-.5)*.3)); vec3 V=normalize(cameraPosition-W);
  float ndl=dot(N,uSun), d=clamp(ndl*.62+.38,0.,1.), back=pow(max(dot(-V,uSun),0.),5.)*(.55+.45*h);
  vec3 amb=mix(uGnd*1.4,uSky,N.y*.4+.6)*mix(.58,1.12,h*.75+sh.g*.25);
  return col*(amb*1.05+uSunCol*vis*(d*d*1.05+back*1.35*vec3(1.05,1.,.50)));
}
float dth(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); }`;
const IMP_FS = `uniform sampler2D uTree; varying vec2 vU0,vU1,vL; varying float vMix,vH,vTint,vVar,vFade; varying vec3 vW,vN0;` + TREE_LIGHT + `
void main(){ vec4 a=texture(uTree,vU0),b=texture(uTree,vU1); vec4 c=mix(a,b,smoothstep(.25,.75,vMix)); if(c.a<.36||(vFade<1.&&dth()>vFade)) discard;
  vec3 r=vec3(vN0.z,0.,-vN0.x); float x=clamp(vL.x*1.5,-1.,1.); vec3 N=normalize(r*x+vN0*sqrt(1.-x*x*.8)+vec3(0.,.55-.2*vH+(c.g-.12)*3.,0.));
  gl_FragColor=vec4(fogged(treeLit(c.rgb,N,vW,vH,vTint,vVar,vW),vW),1.); }`;
const IMP_SH = `uniform sampler2D uTree; varying vec2 vU0,vU1; varying float vMix; void main(){ if(mix(texture2D(uTree,vU0).a,texture2D(uTree,vU1).a,vMix)<.33) discard; gl_FragColor=vec4(1.); }`;

// --- trees close by: real geometry built from scanned branches ---
const NEAR_VS = `attribute vec4 iA,iB; attribute float aBark; uniform float uTime2,uH; varying vec2 vU; varying vec3 vW,vN,vB; varying float vH,vBark,vTint,vVar,vD;
void main(){ float c=cos(iB.x),s=sin(iB.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 q=position; float h=q.y/uH; vec3 w=R*q*iA.w; float sw=sin(uTime2*1.3+iB.w*40.+q.y);
  w.xz+=sw*.012*h*h*uH*iA.w*.35; w.y+=(1.-aBark)*sin(uTime2*2.1+q.x*3.+q.z*2.+iB.w*20.)*.02*length(q.xz);
  vB=iA.xyz; w+=iA.xyz; w.y-=.12; vW=w; vN=R*normal; vU=uv; vH=h; vBark=aBark; vTint=iB.z; vVar=iB.y; vD=length(cameraPosition.xz-iA.xz); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const NEAR_FS = `uniform sampler2D uBr,uBark; uniform float uNear; varying vec2 vU; varying vec3 vW,vN,vB; varying float vH,vBark,vTint,vVar,vD;` + TREE_LIGHT + `
void main(){ float f=smoothstep(uNear-3.,uNear,vD); if(f>0.&&dth()<f) discard; vec3 N=normalize(vN),c;
  if(vBark>.5){ vec3 k=texture(uBark,vU).rgb; if(vVar>2.5) k*=mix(vec3(1.),vec3(1.9,1.15,.72),smoothstep(.25,.6,vH)); vec2 sh=shadeAt(vW); float sun=treeShadow(vW+uSun*.6,sh.r);
    c=k*(mix(uGnd,uSky,N.y*.5+.5)*mix(.45,.95,sh.g)+uSunCol*max(dot(N,uSun),0.)*sun); }
  else { vec4 k=texture(uBr,vU); if(k.a<.38) discard; c=.86*treeLit(k.rgb*(.62+.5*smoothstep(0.,2.6,length(vW.xz-vB.xz))),N,vW,vH,vTint,vVar,vW); }
  gl_FragColor=vec4(fogged(c,vW),1.); }`;

// --- grass and ferns ---
const GRASS_VS = `attribute vec4 iA,iB; uniform vec3 uCam; uniform float uTime2,uGrassR; uniform vec4 uCarP; varying vec2 vU; varying vec3 vW; varying float vH,vT;
void main(){ float d=length(uCam.xz-iA.xz); float k=iA.w*(1.-smoothstep(uGrassR*.72,uGrassR,d+iB.w*8.)); if(k<.02){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float c=cos(iB.x),s=sin(iB.x); vec2 q=position.xy; vec3 w=iA.xyz+vec3(c*q.x*k*.62,q.y*k*.62-.03,s*q.x*k*.62); float g=q.y*q.y;
  w.xz+=vec2(sin(uTime2*2.2+iA.x*.7+iA.z*.4),cos(uTime2*1.7+iA.z*.6))*.035*g*k;
  vec2 cd=w.xz-uCarP.xz; float cl=length(cd); w.xz+=cd/max(cl,.1)*g*uCarP.w*(1.-smoothstep(1.,3.4,cl))*.5;           // air pushed aside by the car
  float ty=iB.y; vU=vec2((mod(ty,2.)+q.x*.5+.5)*.5,1.-(floor(ty*.5)+1.-q.y*.99)*.25); vH=q.y; vT=iB.z; vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const GRASS_FS = `uniform sampler2D uPl; varying vec2 vU; varying vec3 vW; varying float vH,vT;
void main(){ vec4 k=texture(uPl,vU); if(k.a<.34) discard; vec2 sh=shadeAt(vW); float sun=treeShadow(vW,sh.r); vec3 V=normalize(cameraPosition-vW); float back=pow(max(dot(-V,uSun),0.),4.);
  vec3 c=k.rgb*mix(vec3(.98,1.10,.88),vec3(1.70,1.36,.84),vT)*1.15; c*=mix(.62,1.12,vH); c=c*(uSky*mix(.5,1.,sh.g)+uSunCol*sun*(.52+back*1.9*vH)); gl_FragColor=vec4(fogged(c,vW),1.); }`;

const SKY_FS = `varying vec3 vD; void main(){ vec3 d=normalize(vD); float el=asin(clamp(d.y,-1.,1.)); vec2 uv=vec2(atan(d.x,d.z)/6.2831853+.5,clamp(el/1.5707963,.004,.998));
  vec3 x=pow(textureLod(uSkyT,uv,0.).rgb,vec3(2.2)); x=x/(1.02-x); float g=max(dot(d,uSun),0.); vec3 c=x*vec3(1.06,1.,.95)+uSunCol*(pow(g,900.)*6.+pow(g,90.)*.35+pow(g,9.)*.10);
  c=mix(c,mix(uFogCol,uFogSun,pow(g,5.)*.75),(1.-smoothstep(-.02,.20,d.y))*.72); gl_FragColor=vec4(c,1.); }`;
