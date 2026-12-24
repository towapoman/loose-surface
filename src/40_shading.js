// ---------- lighting shared by everything in the world ----------
const SUN_AZ = 0.6118, SUN_EL = 25 * Math.PI / 180;
const sunDir = (() => { const a = (SUN_AZ - 0.5) * TAU, c = Math.cos(SUN_EL); return new THREE.Vector3(c * Math.sin(a), Math.sin(SUN_EL), c * Math.cos(a)); })();
const SH = {               // uniforms referenced (not copied) by all materials
  uSun: { value: sunDir }, uSunCol: { value: new THREE.Color(6.3, 4.55, 2.85) }, uSky: { value: new THREE.Color(0.50, 0.68, 1.00) }, uGnd: { value: new THREE.Color(0.17, 0.145, 0.095) }, uBounce: { value: new THREE.Color(0.62, 0.41, 0.21) },
  uFogCol: { value: new THREE.Color(0.44, 0.53, 0.64) }, uFogSun: { value: new THREE.Color(2.1, 1.42, 0.82) }, uFog: { value: 0.0024 },
  uShT: { value: null }, uShTM: { value: new THREE.Matrix4() }, uShC: { value: null }, uShCM: { value: new THREE.Matrix4() },
  uShade: { value: null }, uShadeXf: { value: new THREE.Vector4() }, uCarInv: { value: new THREE.Matrix4() }, uTime: { value: 0 }, uGD: { value: null }, uGN: { value: null }, uSkyT: { value: null }, uMist: { value: 0 },
  uBias: { value: 0 }, uShTx: { value: 1 / 2048 }, uRelief: { value: 5 },          // texture sharpness for the current drawing size, shadow texel size, relief steps
};
const LIGHT = `
precision highp sampler2DShadow; precision highp sampler2DArray;
uniform vec3 uSun,uSunCol,uSky,uGnd,uBounce,uFogCol,uFogSun; uniform float uFog,uTime,uMist,uBias,uShTx;
uniform sampler2DShadow uShT,uShC; uniform mat4 uShTM,uShCM,uCarInv; uniform sampler2D uShade; uniform vec4 uShadeXf;
vec3 shadeAt(vec3 p){ return textureLod(uShade,(p.xz-uShadeXf.xy)*uShadeXf.zw,0.).rgb; }        // how much sun, how much open sky, how much sunlight lands on the ground around here
vec3 ambient(vec3 n,vec3 sh){         // light that is not straight from the sun: open sky, plus sunlight thrown back up by the lit ground nearby
  float s=dot(n.xz,uSun.xz); return mix(uGnd,uSky,n.y*.5+.5)*mix(.40,1.,sh.g)+vec3(.30,.27,.24)*max(.35+.65*s,0.)*mix(.15,1.,sh.g)*.55+uBounce*sh.b*(.62-.38*n.y); }
float treeShadow(vec3 p,float far){
  vec3 c=(uShTM*vec4(p,1.)).xyz; float e=max(abs(c.x-.5),abs(c.y-.5)); if(e>.495) return far;
  float s=0.; float r=1.35*uShTx;
  s+=texture(uShT,c+vec3(-r,-r*.4,0.)); s+=texture(uShT,c+vec3(r*.4,-r,0.)); s+=texture(uShT,c+vec3(r,r*.4,0.)); s+=texture(uShT,c+vec3(-r*.4,r,0.));
  return mix(s*.25,far,smoothstep(.40,.49,e));
}
float treeShadow1(vec3 p,float far){ vec3 c=(uShTM*vec4(p,1.)).xyz; float e=max(abs(c.x-.5),abs(c.y-.5)); return e>.49?far:mix(texture(uShT,c),far,smoothstep(.42,.485,e)); }
float carShadow(vec3 p){
  vec3 k=(uShCM*vec4(p,1.)).xyz; if(any(lessThan(k,vec3(0.)))||any(greaterThan(k,vec3(1.)))) return 1.; const float r=1.1/1024.;
  return .25*(texture(uShC,k+vec3(-r,-r*.4,0.))+texture(uShC,k+vec3(r*.4,-r,0.))+texture(uShC,k+vec3(r,r*.4,0.))+texture(uShC,k+vec3(-r*.4,r,0.)));
}
vec3 fogged(vec3 c,vec3 p){          // far haze; the mist and the sunbeams close by are added later, see mAir
  vec3 d=p-cameraPosition; float l=length(d); d/=l; float lit=shadeAt(mix(cameraPosition,p,.72)).r;
  float f=1.-exp(-pow(l*uFog,1.4)); float g=max(dot(d,uSun),0.); return mix(c,mix(uFogCol*mix(.70,1.05,lit),uFogSun*mix(.40,1.15,lit),pow(g,5.)*.8+.12*lit),f);
}
uniform sampler2D uSkyT;
vec3 skyAt(vec3 d,float lod){ vec3 x=pow(textureLod(uSkyT,vec2(atan(d.x,d.z)/6.2831853+.5,clamp(asin(clamp(d.y,0.,1.))/1.5707963,.02,.99)),lod).rgb,vec3(2.2)); return x/(1.02-x); }
// What a shiny surface at p sees along d: the sky, the real tree line either side of the road, and the sunlit patches on the ground.
vec3 envRefl(vec3 p,vec3 d,float rough){
  float hl=max(length(d.xz),.02), el=d.y/hl, soft=.10+rough; vec2 h=d.xz/hl; vec3 acc=vec3(0.); float a=0., t=4.5;
  if(d.y>-.05) for(int i=0;i<5;i++){ vec2 q=p.xz+h*t; vec3 s=shadeAt(vec3(q.x,0.,q.y)); float n=sin(q.x*1.9)*sin(q.y*1.7), dens=smoothstep(.80,.34,s.g), top=(4.+15.*dens+n*2.6), y=el*t+.6;
    float k=smoothstep(.06,.5,dens)*(1.-smoothstep(top*(1.-soft*1.6),top*(1.+soft),y)); vec3 c=vec3(.034,.046,.018)*(uSky*mix(.35,1.,s.g)*(.35+.65*clamp(y/top,0.,1.))+uSunCol*(.10+.9*s.r)*smoothstep(.1,.9,y/top)*(.42-.30*dot(h,normalize(uSun.xz)))); acc+=(1.-a)*k*c; a+=(1.-a)*k; t*=1.72; }
  vec3 c=acc+(1.-a)*skyAt(d,rough*7.);
  if(d.y<.04){ vec3 q=p+d*(.75/max(-d.y,.03)); vec3 s=shadeAt(q); vec3 g=vec3(.27,.225,.175)*(uSky*.62*mix(.4,1.,s.g)+uBounce*s.b*.4+uSunCol*.42*treeShadow1(q,s.r)); c=mix(c,g,1.-smoothstep(-.03-.25*rough,.04,d.y)); }
  return c; }
float ggx(float nh,float r){ float a=r*r,d=nh*nh*(a*a-1.)+1.; return a*a/(3.14159*d*d); }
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
      .replace('#include <lights_fragment_begin>', `vec3 shd=shadeAt(vWP); vec3 gN=inverseTransformDirection(normal,viewMatrix); float sunV=treeShadow(vWP+vec3(0.,.05,0.),shd.r)*${tag === 0 ? 'mix(carShadow(vWP+uSun*.03+gN*.055),1.,.08)' : 'carShadow(vWP)'};\n` + L)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (extra && extra.cc || ''))
      .replace('#include <opaque_fragment>', `outgoingLight*=mix(.80,1.,shd.g); outgoingLight+=diffuseColor.rgb*(1.-metalnessFactor)*uBounce*shd.b*(.55-.45*gN.y);${extra && extra.amb ? `{ vec3 wn=inverseTransformDirection(normal,viewMatrix); outgoingLight+=diffuseColor.rgb*(mix(uGnd,uSky,clamp(wn.y*.5+.5,0.,1.))+uSunCol*.05)*${extra.amb.toFixed(2)}*mix(.45,1.,shd.g); }` : ''}\n#include <opaque_fragment>\n${extra && extra.pre || ''} gl_FragColor.rgb=fogged(gl_FragColor.rgb,vWP); gl_FragColor.a=${extra && extra.tag || (tag === 0 ? '0.' : '1.')};${extra && extra.end || ''}`);
  };
  m.customProgramCacheKey = () => 'p' + tag + (extra ? extra.key : ''); return m;
}

const GROUND_VS = `attribute float aLat,aRut; varying vec3 vW,vN; varying float vLat,vRut; void main(){ vW=position; vN=normal; vLat=aLat; vRut=aRut; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const GROUND_FS = `
uniform sampler2DArray uGD,uGN; uniform float uRelief; varying vec3 vW,vN; varying float vLat,vRut;
const float SC[5]=float[5](.42,.46,.34,.40,.30);
void main(){
  vec2 p=vW.xz; vec3 vn=normalize(vN); vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; float gs=exp2(uBias);
  float m1=texture(uGN,vec3(p*.047,1.)).b, m2=texture(uGN,vec3(p*.011+.37,2.)).b, m3=texture(uGN,vec3(p*.0043+.1,0.)).b;
  float al=abs(vLat)+(m1-.45)*1.6; float a,b,t;
  if(al<4.25){ a=1.; b=0.; t=smoothstep(.15,.75,vRut+(m1-.5)*.7+(m2-.5)*.5); }
  else if(al<5.3){ a=1.; b=3.; t=(al-4.25)/1.05; }
  else if(al<10.){ a=3.; b=2.; t=smoothstep(6.2,9.5,al+(m2-.5)*3.); }
  else { a=2.; b=3.; t=smoothstep(.52,.70,m2*.7+m1*.3)*smoothstep(10.,14.,al); }
  float rock=smoothstep(.80,.66,vn.y+(m1-.5)*.12); if(rock>0.){ if(t>.5) a=b; b=4.; t=rock; }
  float sa=SC[int(a)], sb=SC[int(b)]; vec2 dx=dFdx(p)*gs, dy=dFdy(p)*gs, q=p; float road=1.-smoothstep(3.6,5.,al);
  // stones stand up out of the surface: step along the view ray through the height map
  float pom=road*(1.-smoothstep(7.,13.,dist)); if(pom>.01&&uRelief>.5){ float dep=.060*pom/sa*.42; vec2 st=-V.xz/max(V.y,.22)*dep; float n=floor(uRelief+.5), k=1./n, ht=1., h0=1., hp=1.; vec2 u=p; 
    for(int i=0;i<16;i++){ if(float(i)>=n) break; hp=h0; h0=textureGrad(uGN,vec3(u*sa,a),dx*sa*2.,dy*sa*2.).b; if(h0>=ht) break; ht-=k; u+=st*k; } float c0=h0-ht, c1=ht+k-hp; q=u-st*k*clamp(c0/max(c0+c1,1e-3),0.,1.)*step(ht,.999); }
  vec2 ua=q*sa, ub=q*sb;
  vec3 na=textureGrad(uGN,vec3(ua,a),dx*sa,dy*sa).rgb, nb=textureGrad(uGN,vec3(ub,b),dx*sb,dy*sb).rgb;
  t=smoothstep(.22,.78,t+(nb.b-na.b)*.55*(1.-abs(t*2.-1.)));
  vec3 col=mix(textureGrad(uGD,vec3(ua,a),dx*sa,dy*sa).rgb,textureGrad(uGD,vec3(ub,b),dx*sb,dy*sb).rgb,t), nt=mix(na,nb,t);
  float pk=road*(b==0.?t:0.);
  col*=mix(.74,1.26,m2)*mix(.84,1.16,m3);
  col*=mix(vec3(1.),vec3(.80,.82,.86),pk*.7);                 // the driven line is damper and darker
  float gy=dot(col,vec3(.33)); col=mix(mix(vec3(gy),col,.92)*vec3(.80,.93,.70),mix(vec3(gy),col,.66)*vec3(1.02,1.,.97),road);
  if(road<.99){ float lit=smoothstep(.35,.75,m1*.6+m2*.5); col=mix(col,mix(col*vec3(.62,.60,.50),vec3(.115,.068,.030)*(.5+nt.b),.55),(1.-road)*lit*.62); }         // needles and old leaves under the trees
  if(road<.99) col*=mix(1.,mix(.34,1.30,smoothstep(.12,.80,nt.b))*.80,1.-road);          // moss and litter have deep, dark gaps
  if(dist>30.) col=mix(col,col*mix(vec3(.62,.60,.52),vec3(1.05,.96,.80),smoothstep(.35,.65,m1))*.82,(1.-road)*smoothstep(30.,70.,dist));          // heath and scrub in open ground further off
  // standing water in the ruts, darker damp gravel around it
  float wn=smoothstep(.44,.60,m2*.55+m3*.55), wet=road*wn*smoothstep(.02,.5,vRut+.10*pk+(m1-.5)*.3), pud=smoothstep(.50,.66,wet*.92+(.5-nt.b)*.60)*smoothstep(.25,.7,vRut);
  float damp=clamp(wet*1.2+road*wn*.35,0.,1.); col*=mix(1.,.44,damp); col*=mix(1.,.50,pud);
  float nk=mix(1.45,.85,pk)*(1.-pud*.985)*mix(1.,.5,smoothstep(14.,70.,dist));
  if(dist<16.){ vec3 dn=textureGrad(uGN,vec3(q*1.55,road>.5?1.:2.),dx*1.55,dy*1.55).rgb; float k=1.-smoothstep(5.,16.,dist); nt.rg=mix(nt.rg,nt.rg+(dn.rg-.5)*.85,k); col*=mix(1.,.62+.76*dn.b,k*.75); }
  vec2 nx=(nt.rg*2.-1.)*nk; vec3 N=normalize(vn+vec3(nx.x,0.,nx.y));
  vec3 sh=shadeAt(vW); float sun=treeShadow(vW+vn*.04,sh.r)*carShadow(vW);
  if(dist<26.&&sun>.02){ float k=(1.-smoothstep(12.,26.,dist))*(1.-pud), h0=nt.b, o=max(textureGrad(uGN,vec3(ua+uSun.xz*.020,a),dx*sa,dy*sa).b-h0-.05,textureGrad(uGN,vec3(ua+uSun.xz*.045,a),dx*sa,dy*sa).b-h0-.11); sun*=1.-k*clamp(o*5.5,0.,.85); }      // every stone throws its own small shadow
  vec3 cl=(uCarInv*vec4(vW,1.)).xyz; float cd=length(max(abs(cl.xz-vec2(0.,.03))-vec2(.62,1.65),0.));
  float cao=mix(1.,mix(.22,1.,smoothstep(0.,.85,cd)),1.-smoothstep(.1,.9,-cl.y-.45));
  float ndl=max(dot(N,uSun),0.), nv=max(dot(vn,V),.02); vec3 H=normalize(V+uSun); float nh=max(dot(N,H),0.), fr=pow(1.-nv,5.), vh=max(dot(V,H),0.);
  vec3 amb=ambient(N,sh)*cao*mix(.42,1.18,nt.b); float rg=mix(mix(.74,.60,pk),.34,damp), F=.04+.96*pow(1.-vh,5.);
  vec3 c=col*(amb+uSunCol*ndl*sun)+uSunCol*sun*ndl*min(ggx(nh,rg)*F*.25/max(nv*.5+ndl*.5,.12),6.)*mix(.55,1.6,damp)*(1.-pud)+uSky*fr*.16*sh.g*road;
  float A=1.;
  if(damp>.03&&dist<130.){ vec2 rp=(texture(uGN,vec3(p*.55+uTime*.012,0.)).rg-.5)*.05; vec3 rN=normalize(mix(N,vn+vec3(rp.x,0.,rp.y),.45+.55*pud)); float f=.025+.975*pow(1.-max(dot(rN,V),0.),5.), m=mix(.42*damp,1.,pud); vec3 rd=reflect(-V,rN); rd.y=abs(rd.y)+.01; vec3 rf=envRefl(vW,rd,mix(.42,.0,pud)); f=min(f*m*(1.+.6*pud),1.); c=mix(c,rf*mix(.6,1.,cao),f); c+=uSunCol*sun*min(ggx(max(dot(rN,H),0.),.10)*.05,9.)*pud; A=1.-.45*clamp(f*pud*1.15,0.,1.); }
  gl_FragColor=vec4(fogged(c,vW),A);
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
// Cut-out leaves keep their coverage in the distance: the smaller the copy of the texture, the more its alpha is lifted.
float cut(sampler2D t,vec2 uv,float a){ vec2 s=vec2(textureSize(t,0)),x=dFdx(uv)*s,y=dFdy(uv)*s; float l=max(0.,.5*log2(max(dot(x,x),dot(y,y)))+uBias); return a*(1.+l*.22); }
vec3 treeLit(vec3 col,vec3 N,vec3 W,float h,float tint,float var,vec3 base,float sm){
  col*=var>2.5?vec3(1.12,1.38,1.02):vec3(1.05,1.10,.98); col*=mix(vec3(.74,.86,.90),vec3(1.20,1.10,.80),tint);
  vec3 sh=shadeAt(base); float vis=mix(sh.r*.85,1.,smoothstep(.30,.92,h+(sh.r-.5)*.3)); vec3 V=normalize(cameraPosition-W);
  float ndl=dot(N,uSun), d=clamp(ndl*.62+.38,0.,1.), back=pow(max(dot(-V,uSun),0.),5.)*(.55+.45*h);
  vec3 amb=ambient(N,vec3(0.,h*.8+sh.g*.3,sh.b*(1.-h)))*mix(.62,1.08,h);
  return col*(amb*1.12+uSunCol*vis*sm*(d*d*1.12+back*1.5*vec3(1.10,1.,.42)));
}
float dth(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); }`;
const IMP_FS = `uniform sampler2D uTree; varying vec2 vU0,vU1,vL; varying float vMix,vH,vTint,vVar,vFade; varying vec3 vW,vN0;` + TREE_LIGHT + `
void main(){ vec4 a=texture(uTree,vU0,uBias),b=texture(uTree,vU1,uBias); vec4 c=mix(a,b,smoothstep(.25,.75,vMix)); if(cut(uTree,vU0,c.a)<.42||(vFade<1.&&dth()>vFade)) discard;
  vec3 r=vec3(vN0.z,0.,-vN0.x); float x=clamp(vL.x*1.5,-1.,1.); vec3 N=normalize(r*x+vN0*sqrt(1.-x*x*.8)+vec3(0.,.55-.2*vH+(c.g-.12)*3.,0.));
  float sm=mix(1.,treeShadow1(vW+vN0*.5+N*.9,1.),.8); c.rgb*=mix(.62,1.12,clamp(abs(vL.x)*2.2+vH*.35,0.,1.)); gl_FragColor=vec4(fogged(treeLit(c.rgb,N,vW,vH,vTint,vVar,vW,sm),vW),1.); }`;
const IMP_SH = `uniform sampler2D uTree; varying vec2 vU0,vU1; varying float vMix; void main(){ if(mix(texture2D(uTree,vU0).a,texture2D(uTree,vU1).a,vMix)<.33) discard; gl_FragColor=vec4(1.); }`;

// --- trees close by: real geometry built from scanned branches ---
const NEAR_VS = `attribute vec4 iA,iB; attribute float aBark; uniform float uTime2,uH; varying vec2 vU; varying vec3 vW,vN,vB; varying float vH,vBark,vTint,vVar,vD;
void main(){ float c=cos(iB.x),s=sin(iB.x); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 q=position; float h=q.y/uH; vec3 w=R*q*iA.w; float sw=sin(uTime2*1.3+iB.w*40.+q.y);
  w.xz+=sw*.012*h*h*uH*iA.w*.35; w.y+=(1.-aBark)*sin(uTime2*2.1+q.x*3.+q.z*2.+iB.w*20.)*.02*length(q.xz);
  vB=iA.xyz; w+=iA.xyz; w.y-=.12; vW=w; vN=R*normal; vU=uv; vH=h; vBark=aBark; vTint=iB.z; vVar=iB.y; vD=length(cameraPosition.xz-iA.xz); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const NEAR_FS = `uniform sampler2D uBr,uBark; uniform float uNear; varying vec2 vU; varying vec3 vW,vN,vB; varying float vH,vBark,vTint,vVar,vD;` + TREE_LIGHT + `
void main(){ float f=smoothstep(uNear-3.,uNear,vD); if(f>0.&&dth()<f) discard; vec3 N=normalize(vN),c;
  if(vBark>.5){ vec3 k=texture(uBark,vU,uBias).rgb; if(vVar>2.5) k*=mix(vec3(1.),vec3(1.9,1.15,.72),smoothstep(.25,.6,vH)); vec3 sh=shadeAt(vW); float sun=treeShadow(vW+uSun*.6,sh.r);
    float bh=k.g; N=normalize(N+vec3(dFdx(bh),0.,dFdy(bh))*0.); c=k*1.25*(ambient(N,sh)*mix(.6,1.,smoothstep(0.,.12,vH))+uSunCol*max(dot(N,uSun),0.)*sun); }
  else { vec4 k=texture(uBr,vU,uBias); vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))); if(cut(uBr,vU,k.a)*smoothstep(.04,.34,abs(dot(gn,normalize(cameraPosition-vW))))<.42) discard; float o=length(vW.xz-vB.xz), sm=treeShadow1(vW+uSun*.35,1.); c=treeLit(k.rgb*(.50+.62*smoothstep(0.,2.4,o)),N,vW,vH,vTint,vVar,vW,sm); }
  gl_FragColor=vec4(fogged(c,vW),1.); }`;

const SKY_FS = `varying vec3 vD; void main(){ vec3 d=normalize(vD); float el=asin(clamp(d.y,-1.,1.)); vec2 uv=vec2(atan(d.x,d.z)/6.2831853+.5,clamp(el/1.5707963,.004,.998));
  vec3 x=pow(textureLod(uSkyT,uv,0.).rgb,vec3(2.2)); x=x/(1.02-x); float g=max(dot(d,uSun),0.); float l=dot(x,vec3(.3,.6,.1)); x=mix(vec3(l),x,1.18); vec3 c=x*vec3(1.05,1.,.97)*1.08+uSunCol*(pow(g,2400.)*22.+pow(g,220.)*.55+pow(g,24.)*.16+pow(g,6.)*.06);
  c=mix(c,mix(uFogCol*1.05,uFogSun,pow(g,5.)*.75),(1.-smoothstep(-.02,.17,d.y))*.66); gl_FragColor=vec4(c,1.); }`;
