varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vPoint;
varying vec3 vNormal;
uniform float poseSide;
uniform vec3 bendStations, bendLeft, bendRight;
uniform vec2 footLift, ankleDepth;

// Return the displacement weight and its derivative with respect to height.
vec2 kneeProfile(float y) {
 if (y <= bendStations.x || y >= bendStations.z) return vec2(0.);
 float start = y < bendStations.y ? bendStations.x : bendStations.z;
 float interval = bendStations.y-start;
 float t = (y-start)/interval;
 return vec2(t*t*(3.-2.*t), 6.*t*(1.-t)/interval);
}

void main(){
 float poseBlend = step(0., poseSide==0. ? position.x : poseSide);
 vec3 offset=mix(bendLeft,bendRight,poseBlend);
 vec2 profile=kneeProfile(position.y);
 vec3 slope=offset*profile.y;
 vec2 shin=position.y<bendStations.y ? vec2(1.-profile.x,-profile.y) : vec2(0.);
 float lifting=mix(footLift.x,footLift.y,poseBlend);
 vec2 rises=footLift*(.121-.058*(position.z-ankleDepth));
 float heelRise=mix(rises.x,rises.y,poseBlend);
 // The heel lifts slightly higher than the ball; the small tilt dies away at the knee.
 float soleSlope=-.058*lifting*shin.x;
 slope.y+=heelRise*shin.y;
 vLocal=position;vUv=uv;
 vec4 local=vec4(position,1.);
 local.xyz+=offset*profile.x;
 local.y+=heelRise*shin.x;
 vec4 p=modelMatrix*local;
 vPoint=p.xyz;
 // Inverse transpose of the displacement Jacobian. The material coordinates
 // stay on the skin while the lighting follows its new slope.
 vec3 bentNormal=normal;
 bentNormal.y=(normal.y-dot(normal.xz,slope.xz))/(1.+slope.y-soleSlope*slope.z);
 bentNormal.z-=soleSlope*bentNormal.y;
 vNormal=mat3(modelMatrix)*bentNormal;
 gl_Position=projectionMatrix*viewMatrix*p;
}
