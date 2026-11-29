uniform float ivory, yarnSheen;
#ifdef GATHERED_CUFF
varying float ply;
#endif
varying vec3 yarnAxis;
uniform vec3 yarnDye;
// Elongated studio reflections follow the knit direction, around the foot as well as the leg.
float stripReflection(vec3 L,vec3 V,vec3 N,vec3 wale,vec3 course,float width,float lengthwise){
 vec3 H=normalize(L+V);
 vec2 slope=vec2(dot(H,course)/width,dot(H,wale)/lengthwise);
 return exp(-dot(slope,slope))*smoothstep(-.15,.30,dot(N,L))*smoothstep(.16,.70,dot(N,H));
}
vec4 knitDetail(vec2 uv){
 vec2 yarn=uv*vec2(242.,660.);
 float knit=band(yarn.y+.24*cos(tau*yarn.x))*.55+band(2.*yarn.x+abs(fract(yarn.y)-.5))*.45;
 vec2 footprint=fwidth(yarn);
 float resolved=1.-smoothstep(.19,.58,max(footprint.x,footprint.y));
 float course=fract(yarn.y),needle=abs(fract(yarn.x+.5)-.5);
 float yarnPath=.09+.27*sin(3.14159*course);
 float filament=exp(-pow((needle-yarnPath)/.090,2.));
 float slub=(noise(vec2(uv.x*47.,uv.y*1160.))-.5)*exp(-fwidth(uv.y)*410.);
 return vec4(knit,resolved*(filament-.30),slub,band(uv.x*157.+.10*sin(tau*uv.y*12.)));
}
void main(){
 vec3 N=normalize(vNormal),V=sightLine();
 float facing=abs(dot(N,V));
 vec4 detail=knitDetail(vUv);
 if(riseChart.z>0.)detail=mix(detail,knitDetail(riseChart.xy),riseChart.z);
 float knit=detail.x,loops=detail.y,slub=detail.z,wale=detail.w;
 float base=clamp(.246+.0060*denier,.12,.96);
 float density=1.-pow(1.-base,1./max(.20,pow(facing,.71)));
 density+=.039*knit+.083*slub+.115*loops;
 vec3 Nlight=faceforward(N,-V,N);
 vec3 dpdx=dFdx(vPoint),dpdy=dFdy(vPoint);
 vec2 du=dFdx(vUv),dv=dFdy(vUv);
 vec3 tangent=du.x*dpdy-dv.x*dpdx;
 tangent*=sign(du.x*dv.y-du.y*dv.x);
 tangent-=Nlight*dot(tangent,Nlight);
 vec3 W=tangent/max(length(tangent),1.e-12);
 vec3 restAxis=yarnAxis-Nlight*dot(yarnAxis,Nlight);
 float relaxed=smoothstep(2.85,3.12,vLocal.y);
 if(length(restAxis)>.1)W=normalize(mix(W,normalize(restAxis)*(dot(restAxis,W)<0.?-1.:1.),relaxed));
 vec3 T=cross(W,Nlight);
 vec3 softbox=normalize(mix(vec3(-.57,.44,.96),keyLight(),inspectionLight));
 vec3 rimBox=normalize(vec3(.92,.24,-.58));
 float soft=stripReflection(softbox,V,Nlight,W,T,.48,.86);
 float silk=stripReflection(softbox,V,Nlight,W,T,.215,.72);
 float rim=stripReflection(rimBox,V,Nlight,W,T,.24,.76);
 float grazing=pow(1.-facing,2.3);
 vec3 C=yarnDye*(.75+.25*max(dot(Nlight,keyLight()),0.));
 C+=mix(vec3(.105,.10,.115),vec3(.074,.07,.068),ivory)*grazing;
 C+=vec3(.053,.086,.106)*pow(max(dot(Nlight,edgeLight()),0.),3.6);
 C+=.059*loops+knit*.045+slub*.063;
 C+=vec3(.023,.023,.026)*pow(1.-facing,3.6);
 if(patterned>.5){
  float yarnCover=openCoverage(vUv);
  // The centimetre-scale repeat has a sub-millimetre thread relief. Screen derivatives
  // of its filtered coverage keep that relief stable when the fabric recedes.
  vec3 across=cross(dFdy(vPoint),Nlight),along=cross(Nlight,dFdx(vPoint));
  float area=dot(dFdx(vPoint),across);
  vec3 slope=(across*dFdx(yarnCover)+along*dFdy(yarnCover))*sign(area)/max(abs(area),1.e-10);
  slope*=.0014/max(1.,length(slope)*.0035);
  vec3 fiberN=normalize(Nlight-slope);
  float fill=mix(.013,.034,ivory)+.008*denier/60.;
  density=mix(fill,.97,yarnCover);
  C=yarnDye*(.65+.34*max(dot(fiberN,keyLight()),0.));
  C+=.032*grazing+.032*loops+.025*knit;
 }
 float glints=clamp(1.+.40*knit+.85*loops+.34*slub,.52,1.55);
 float gloss=mix(1.,.48,ivory)*(1.-.26*patterned);
 C+=gloss*((1.-.48*smoothstep(2.77,3.26,vLocal.y)*smoothstep(.18,.80,N.z))*(vec3(.213,.201,.207)*soft+vec3(.154,.147,.148)*silk)*glints+vec3(.10,.26,.29)*rim);
 C+=yarnSheen*vec3(.56,.41,.23)*silk*silk*glints;
 C*=hemLight(vLocal)*seatContact(vLocal,N);
 #ifdef GATHERED_CUFF
 // Multiple plies overlap in the roll, closing even open lace and fine net.
 float stacked=1.-pow(1.-clamp(density,0.,.98),1.+7.*ply);
 density=max(stacked,.72*ply);
 float pile=clamp(ply,0.,1.);
 // Fluttering filaments on a compressed fold diffuse the narrow silk glint.
 // The interrupted high-frequency wale still catches the grazing studio light.
 vec3 nap=yarnDye*(.72+.28*max(dot(Nlight,keyLight()),0.));
 C=mix(C,nap+vec3(.018,.019,.020)*soft+vec3(.015,.025,.027)*rim
       +.055*slub+.031*knit+.07*loops,.82*pile);
 #endif
 gl_FragColor=vec4(C,clamp(density,0.,.98));
}
