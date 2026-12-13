in vec3 position;
#ifdef SCENERY_INSTANCES
in vec4 iAxisX, iAxisY, iAxisZ;
#endif
in vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
out vec2 vUv;
void main() {
  vUv = uv;
#ifdef SKINNED
  vec3 pos = (skinMatrix() * vec4(position, 1.0)).xyz;
#elif defined(SCENERY_INSTANCES)
  vec3 pos = mat3(iAxisX.xyz, iAxisY.xyz, iAxisZ.xyz) * position + vec3(iAxisX.w, iAxisY.w, iAxisZ.w);
#else
  vec3 pos = position;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
