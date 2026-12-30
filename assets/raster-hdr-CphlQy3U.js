import{r as e,t}from"./math-BL37HGTG.js";var n=class{device;samples;pipeline;camera;output;constructor(e,t){this.device=e,this.samples=t;let n=e.createShaderModule({label:`Screen-space reflections`,code:`
struct Camera { clip: mat4x4f, inverseClip: mat4x4f }
@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var zBuffer: ${t>1?`texture_depth_multisampled_2d`:`texture_depth_2d`};
@group(0) @binding(2) var<uniform> camera: Camera;
@group(0) @binding(3) var surface: ${t>1?`texture_multisampled_2d<f32>`:`texture_2d<f32>`};

@vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(id & 1u), f32(id >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

struct DepthSample { value: f32, index: i32 }

fn depthAt(p: vec2i) -> DepthSample {
  var d = DepthSample(textureLoad(zBuffer, p, 0), 0);
  ${t>1?`for (var i = 1; i < ${t}; i++) {
    let candidate = textureLoad(zBuffer, p, i);
    if (candidate > d.value) { d = DepthSample(candidate, i); }
  }`:``}
  return d;
}

fn unproject(ndc: vec3f) -> vec3f {
  let h = camera.inverseClip * vec4f(ndc, 1.0);
  return h.xyz / h.w;
}

// Use the more continuous neighbour to avoid normals spanning silhouettes.
fn tangent(p: vec2i, axis: vec2i, ndc: vec3f, origin: vec3f, scale: vec2f) -> vec3f {
  let a = depthAt(p - axis).value;
  let b = depthAt(p + axis).value;
  let forward = a == 0.0 || (b > 0.0 && abs(b - ndc.z) <= abs(a - ndc.z));
  let d = select(a, b, forward);
  if (d == 0.0) { return vec3f(0.0); }
  let signAxis = select(-1.0, 1.0, forward);
  return signAxis * (unproject(vec3f(ndc.xy + signAxis * vec2f(axis) * scale, d)) - origin);
}

@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  let dims = vec2i(textureDimensions(scene));
  let base = textureLoad(scene, p, 0);
  // A point sample approximates a polished reflection only. Reject matte
  // surfaces before the ray march and fade toward the environment lobe.
  let nearest = depthAt(p);
  let roughness = textureLoad(surface, p, nearest.index).a;
  if (roughness >= 0.55) { return base; }
  let gloss = 1.0 - smoothstep(0.12, 0.55, roughness);
  let depth = nearest.value;
  if (depth == 0.0 || any(p < vec2i(1)) || any(p >= dims - 1)) { return base; }
  let scale = vec2f(2.0, -2.0) / vec2f(dims);
  let ndc = vec3f(pos.xy * scale + vec2f(-1.0, 1.0), depth);
  let origin = unproject(ndc);
  let dx = tangent(p, vec2i(1, 0), ndc, origin, scale);
  let dy = tangent(p, vec2i(0, 1), ndc, origin, scale);
  let n = cross(dx, dy);
  if (dot(n, n) < 1e-30) { return base; }
  let normal = normalize(n);
  // Two finite depths give the incident direction for perspective and ortho.
  let incident = normalize(unproject(vec3f(ndc.xy, 0.5)) - unproject(vec3f(ndc.xy, 1.0)));
  let ray = camera.clip * vec4f(reflect(incident, normal), 0.0);
  // A projected line is straight in NDC. Its depth varies linearly in pixels.
  let delta = ray.xyz - ndc * ray.w;
  let speed = length(delta.xy / scale);
  if (speed < 1e-7) { return base; }
  // Walk the pixel grid in boundary order. A resolution-scaled stride
  // skips thin foreground surfaces, even on the very first step.
  let direction = vec3f(delta.xy / scale, delta.z) / speed;
  let advance = vec2i(sign(direction.xy));
  let interval = 1.0 / max(abs(direction.xy), vec2f(1e-8));
  var next = 0.5 * interval;
  var q = p;
  var inFront = false;
  for (var i = 1; i <= 48; i++) {
    // At an exact corner only the diagonal cell has a nonzero ray span.
    let crossed = next <= next.yx;
    let enter = min(next.x, next.y);
    q += select(vec2i(0), advance, crossed);
    if (any(q < vec2i(0)) || any(q >= dims)) { break; }
    next += select(vec2f(0.0), interval, crossed);
    let midpoint = 0.5 * (enter + min(next.x, next.y));
    let samplePos = vec3f(pos.xy, depth) + midpoint * direction;
    if (samplePos.z <= 0.0 || samplePos.z > 1.0) { break; }
    let d = depthAt(q).value;
    if (d == 0.0 || samplePos.z > d) { inFront = true; continue; }
    // A foreground discontinuity blocks even the first step. Only a
    // thickness-sized self-hit may be skipped before the ray clears its origin.
    if (d - samplePos.z > abs(direction.z) * 1.5 + 0.002 * d) { break; }
    if (!inFront) { continue; }
    let uv = samplePos.xy / vec2f(dims);
    let border = min(uv, 1.0 - uv);
    let fade = smoothstep(0.0, 0.08, min(border.x, border.y)) *
               (1.0 - smoothstep(36.0, 48.0, f32(i)));
    let facing = clamp(abs(dot(incident, normal)), 0.0, 1.0);
    let fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
    return vec4f(mix(base.rgb, textureLoad(scene, q, 0).rgb, fade * fresnel * gloss), base.a);
  }
  return base;
}
`});this.pipeline=e.createRenderPipeline({label:`Screen-space reflections`,layout:`auto`,vertex:{module:n,entryPoint:`vertex`},fragment:{module:n,entryPoint:`fragment`,targets:[{format:`rgba16float`}]}}),this.camera=e.createBuffer({size:128,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}encode(e,n,r,i,a,o,s){let c=t.invert(n);if(!c||!c.m.every(Number.isFinite))return r;if(this.output?.texture.width!==a||this.output.texture.height!==o){let e=this.device.createTexture({label:`Raster reflections`,size:{width:a,height:o},format:`rgba16float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT});this.output?.texture.destroy(),this.output={texture:e,view:e.createView()}}let l=new Float32Array(32);l.set(n.m),l.set(c.m,16),this.device.queue.writeBuffer(this.camera,0,l);let u=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:r},{binding:1,resource:i},{binding:2,resource:{buffer:this.camera}},{binding:3,resource:s}]}),d=e.beginRenderPass({label:`Raster reflections`,colorAttachments:[{view:this.output.view,loadOp:`clear`,storeOp:`store`}]});return d.setPipeline(this.pipeline),d.setBindGroup(0,u),d.draw(3),d.end(),this.output.view}renderTargets(){return this.output?[this.output.texture]:[]}destroy(){this.output?.texture.destroy(),this.output=void 0,this.camera.destroy()}},r=[[-.25,-.125],[.25,.125],[-.375,.375],[.375,-.375],[-.125,-.25],[.125,.25],[-.375,-.375],[.375,.375]],i=r.length,a=class{previous=null;samples=0;reproject(e){let n=this.previous;if(!n||e.width!==n.width||e.height!==n.height||e.visibilityVersion!==n.visibilityVersion||e.geometryVersion!==n.geometryVersion||e.appearanceKey!==n.appearanceKey)return null;let r=t.invert(e.viewProjection);if(!r)return null;let i=new Float32Array(n.viewProjection.m),[a,o,s]=e.eye.map((e,t)=>e-n.eye[t]);for(let e=0;e<4;e++)i[12+e]+=i[e]*a+i[4+e]*o+i[8+e]*s;let c=t.multiply({m:i},r).m;return c.every(Number.isFinite)?c:null}submitted(e,t=!1){return this.samples=t?Math.min(this.samples+1,i):1,this.previous={...e,viewProjection:{m:new Float32Array(e.viewProjection.m)},eye:[...e.eye]},this.samples<i}reset(){this.previous=null,this.samples=0}},o=.01,s=.85,c=class{device;history=new a;pipeline;params;targets=null;writeIndex=0;reusedHistory=!1;constructor(e,t){this.device=e;let n=GPUShaderStage.FRAGMENT,r=e.createBindGroupLayout({entries:[{binding:0,visibility:n,texture:{sampleType:`unfilterable-float`}},{binding:1,visibility:n,texture:{sampleType:`depth`,multisampled:t>1}},{binding:2,visibility:n,texture:{sampleType:`unfilterable-float`}},{binding:3,visibility:n,texture:{sampleType:`unfilterable-float`}},{binding:4,visibility:n,buffer:{type:`uniform`}}]}),i=e.createShaderModule({code:`
struct History {
  previousClipFromCurrentClip: mat4x4f,
  valid: vec4u,
}
struct Output {
  @location(0) color: vec4f,
  @location(1) depth: f32,
}
@group(0) @binding(0) var currentColor: texture_2d<f32>;
@group(0) @binding(1) var currentDepth: ${t>1?`texture_depth_multisampled_2d`:`texture_depth_2d`};
@group(0) @binding(2) var previousColor: texture_2d<f32>;
@group(0) @binding(3) var previousDepth: texture_2d<f32>;
@group(0) @binding(4) var<uniform> history: History;

@vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32(id & 1u), f32(id >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
}

fn depthAt(pixel: vec2i) -> f32 {
  var depth = textureLoad(currentDepth, pixel, 0);
  ${t>1?`
  for (var i = 1; i < ${t}; i++) {
    depth = max(depth, textureLoad(currentDepth, pixel, i));
  }`:``}
  return depth;
}

@fragment fn fragment(@builtin(position) position: vec4f) -> Output {
  let pixel = vec2i(position.xy);
  let dims = vec2i(textureDimensions(currentColor));
  let color = textureLoad(currentColor, pixel, 0);
  let depth = depthAt(pixel);
  var out = Output(color, depth);
  if (history.valid.x == 0u || depth == 0.0) { return out; }

  let ndc = position.xy / vec2f(dims) * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let clip = history.previousClipFromCurrentClip * vec4f(ndc, depth, 1.0);
  if (clip.w <= 0.0) { return out; }
  let previous = clip.xyz / clip.w;
  let uv = previous.xy * vec2f(0.5, -0.5) + vec2f(0.5);
  if (any(uv < vec2f(0.0)) || any(uv >= vec2f(1.0)) || previous.z <= 0.0 || previous.z > 1.0) {
    return out;
  }
  let prevPixel = vec2i(uv * vec2f(dims));
  let storedDepth = textureLoad(previousDepth, prevPixel, 0).r;
  if (storedDepth == 0.0 || abs(storedDepth - previous.z) > max(0.00001, abs(previous.z) * ${o})) {
    return out;
  }

  var lo = color;
  var hi = color;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let tap = clamp(pixel + vec2i(x, y), vec2i(0), dims - 1);
      let c = textureLoad(currentColor, tap, 0);
      lo = min(lo, c);
      hi = max(hi, c);
    }
  }
  let clamped = clamp(textureLoad(previousColor, prevPixel, 0), lo, hi);
  out.color = vec4f(mix(color.rgb, clamped.rgb, ${s}), color.a);
  return out;
}
`,label:`Raster temporal AA`});this.pipeline=e.createRenderPipeline({label:`Raster temporal AA`,layout:e.createPipelineLayout({bindGroupLayouts:[r]}),vertex:{module:i,entryPoint:`vertex`},fragment:{module:i,entryPoint:`fragment`,targets:[{format:`rgba16float`},{format:`r32float`}]}}),this.params=e.createBuffer({label:`Raster temporal reprojection`,size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})}encode(e,t,n,r){var i;if(!this.targets||this.targets[0].color.width!==t.width||this.targets[0].color.height!==t.height){this.releaseTargets();let e=this.createTarget(t);try{this.targets=[e,this.createTarget(t)]}catch(t){throw e.color.destroy(),e.depth.destroy(),t}}let a=this.targets[1-this.writeIndex],o=this.targets[this.writeIndex],s=this.history.reproject(t);this.reusedHistory=s!==null,this.device.queue.writeBuffer(this.params,0,(i=new ArrayBuffer(80),s&&(new Float32Array(i,0,16).set(s),new Uint32Array(i,64,4)[0]=1),i));let c=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:n},{binding:1,resource:r},{binding:2,resource:a.colorView},{binding:3,resource:a.depthView},{binding:4,resource:{buffer:this.params}}]}),l=e.beginRenderPass({label:`Raster temporal AA`,colorAttachments:[o.colorView,o.depthView].map(e=>({view:e,loadOp:`clear`,storeOp:`store`}))});return l.setPipeline(this.pipeline),l.setBindGroup(0,c),l.draw(3),l.end(),o.colorView}submitted(e){return this.writeIndex=1-this.writeIndex,this.history.submitted(e,this.reusedHistory)}reset(){this.history.reset()}renderTargets(){return this.targets?.flatMap(({color:e,depth:t})=>[e,t])??[]}createTarget({width:e,height:t}){let n={width:e,height:t},r=GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,i=this.device.createTexture({label:`Raster temporal color`,size:n,format:`rgba16float`,usage:r}),a;try{return a=this.device.createTexture({label:`Raster temporal depth`,size:n,format:`r32float`,usage:r}),{color:i,depth:a,colorView:i.createView(),depthView:a.createView()}}catch(e){throw i.destroy(),a?.destroy(),e}}releaseTargets(){for(let e of this.renderTargets())e.destroy();this.targets=null,this.reset()}destroy(){this.releaseTargets(),this.params.destroy()}},l={none:0,aces:1,agx:2};function u(e){return e===void 0||!Number.isFinite(e)?0:Math.max(-8,Math.min(8,e))}function d(e={}){let t=l[e.toneMapping??`none`]??0,n=u(e.exposureEv);return new Float32Array([t,n===0?1:2**n,0,0])}var f=`
  ${e}
  struct ResolveParams {
    mode: f32,
    exposure: f32,
    _pad0: f32,
    _pad1: f32,
  };

  @vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
    return vec4f(vec2f(f32(index & 1u), f32(index >> 1u)) * 4.0 - 1.0, 0.0, 1.0);
  }

  @group(0) @binding(0) var scene: texture_2d<f32>;
  @group(0) @binding(1) var<uniform> params: ResolveParams;

  fn aces(c: vec3f) -> vec3f {
    let x = max(c, vec3f(0.0));
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
  }

  fn agxContrast(x: vec3f) -> vec3f {
    let x2 = x * x;
    let x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
  }

  fn agx(c: vec3f) -> vec3f {
    let x = max(c, vec3f(0.0));
    let inset = mat3x3f(
      vec3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051),
      vec3f(0.0784335999999992, 0.878468636469772, 0.0784336),
      vec3f(0.0792237451477643, 0.0791661274605434, 0.879142973793104),
    );
    let outset = mat3x3f(
      vec3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438),
      vec3f(-0.0980208811401368, 1.15190312990417, -0.0980434501171241),
      vec3f(-0.0990297440797205, -0.0989611768448433, 1.15107367264116),
    );
    let minEv = -12.47393;
    let maxEv = 4.026069;
    let val = clamp((log2(max(inset * x, vec3f(1e-10))) - minEv) / (maxEv - minEv), vec3f(0.0), vec3f(1.0));
    // The AgX contrast fit returns gamma-encoded values. Decode before sRGB output.
    return pow(clamp(outset * agxContrast(val), vec3f(0.0), vec3f(1.0)), vec3f(2.2));
  }

  @fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
    let texel = textureLoad(scene, vec2i(pixel.xy), 0);
    let exposed = texel.rgb * params.exposure;
    if (params.mode < 0.5) {
      return vec4f(linearToSrgb(clamp(neutralCompress(exposed), vec3f(0.0), vec3f(1.0))), texel.a);
    }
    if (params.mode < 1.5) {
      return vec4f(linearToSrgb(aces(exposed)), texel.a);
    }
    return vec4f(linearToSrgb(agx(exposed)), texel.a);
  }
`,p=new WeakMap,m=1,h=class{device;clearColor(e){return function(e){let t=e=>e<=.04045?e/12.92:((e+.055)/1.055)**2.4;return{r:t(e.r),g:t(e.g),b:t(e.b),a:e.a}}(e)}pipeline;uniformBuffer;target=null;options={toneMapping:`none`,exposureEv:0,temporalAA:!1,reflections:!1};reflections=null;temporal=null;temporalIndex=0;pendingTemporal=null;sourceBindings=new WeakMap;jitter(){return this.options.temporalAA?r[this.temporalIndex%r.length]:[0,0]}encodeTemporal(e,t,r,i,a,o,s,l,u,d){if(!this.target||!this.options.temporalAA&&!this.options.reflections)return;let{width:f,height:h}=this.target.texture,g=this.target.view;if(this.options.reflections&&(this.reflections?.samples!==i&&(this.reflections?.destroy(),this.reflections=new n(this.device,i)),g=this.reflections.encode(e,t.getViewProjection(),g,r,f,h,d)),!this.options.temporalAA)return g;this.temporal??=new c(this.device,i);let _={width:f,height:h,visibilityVersion:a,geometryVersion:o,viewProjection:t.getViewProjection(),eye:t.getCameraWorld(),appearanceKey:function(e,t,n){let r=t.environment?.specularMipmaps;r&&!p.has(r)&&p.set(r,m++);let i=t.environment?.daylightVolume;return i&&!p.has(i)&&p.set(i,m++),JSON.stringify([e,i&&p.get(i),r&&p.get(r),t.sectionPlane,t.extraSectionPlanes,t.clipBox,t.clearColor,n])}(s,l,u)},v=this.temporal.encode(e,_,g,r);return this.pendingTemporal=_,v}submitted(e=!0){if(!this.temporal||!this.pendingTemporal)return!1;let t=this.temporal.submitted(this.pendingTemporal);return this.pendingTemporal=null,this.temporalIndex++,e||this.temporal.reset(),e&&t}renderTargets(){return[...this.target?[this.target.texture]:[],...this.reflections?.renderTargets()??[],...this.temporal?.renderTargets()??[]]}constructor(e,t,n){this.device=e;let r=e.createShaderModule({code:f,label:`Raster resolve`});this.pipeline=e.createRenderPipeline({label:`Raster resolve`,layout:`auto`,vertex:{module:r,entryPoint:`vertex`},fragment:{module:r,entryPoint:`fragment`,targets:[{format:t}]}}),this.uniformBuffer=e.createBuffer({label:`Raster resolve params`,size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.setOptions(n??{})}get texture(){return this.target?.texture??null}getOptions(){return this.options}setOptions(e){let t=e.toneMapping??this.options.toneMapping,n=e.exposureEv===void 0?this.options.exposureEv:u(e.exposureEv),r=e.temporalAA??this.options.temporalAA,i=e.reflections??this.options.reflections;!i&&this.reflections&&(this.reflections.destroy(),this.reflections=null),(!r||i!==this.options.reflections)&&this.temporal&&(this.temporal.destroy(),this.temporal=null,this.pendingTemporal=null,this.temporalIndex=0),this.options={toneMapping:t,exposureEv:n,temporalAA:r,reflections:i};let a=d(this.options);this.device.queue.writeBuffer(this.uniformBuffer,0,a.buffer,a.byteOffset,a.byteLength)}sceneView(e,t){if(this.target&&this.target.texture.width===e&&this.target.texture.height===t)return this.target.view;let n=this.device.createTexture({label:`Raster HDR scene`,size:{width:e,height:t},format:`rgba16float`,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});try{let e=n.createView(),t=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:e},{binding:1,resource:{buffer:this.uniformBuffer}}]});return this.destroyTarget(),this.target={texture:n,view:e,binding:t},e}catch(e){throw n.destroy(),e}}encode(e,t,n,r){if(!this.target)return;let i=e.beginRenderPass({label:`Raster resolve`,timestampWrites:n,colorAttachments:[{view:t,loadOp:`clear`,storeOp:`store`}]});i.setPipeline(this.pipeline),i.setBindGroup(0,r?this.sourceBinding(r):this.target.binding),i.draw(3),i.end()}sourceBinding(e){let t=this.sourceBindings.get(e);return t||(t=this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:e},{binding:1,resource:{buffer:this.uniformBuffer}}]}),this.sourceBindings.set(e,t)),t}destroyTarget(){this.target?.texture.destroy(),this.target=null}destroy(){this.destroyTarget(),this.reflections?.destroy(),this.temporal?.destroy(),this.uniformBuffer.destroy()}},g=`
@group(1) @binding(10) var finishTable: texture_2d<u32>;
fn finishAt(i: u32) -> vec2u {
  return textureLoad(finishTable, vec2u(i % 256u, i / 256u), 0).xy;
}
fn finishFor(id: u32) -> u32 {
  var lo = 1u;
  var hi = finishAt(0u).x + 1u;
  while (lo < hi) {
    let mid = (lo + hi) / 2u;
    let entry = finishAt(mid);
    if (entry.x == id) { return entry.y; }
    if (entry.x < id) { lo = mid + 1u; } else { hi = mid; }
  }
  return 0u;
}
fn grain(p: vec2f) -> f32 {
  var v = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}
fn daylightFinish(pixelSize: f32, id: u32, p: vec3f, n: vec3f, base: vec3f) -> vec3f {
  let kind = finishFor(id);
  if (kind == 0u) { return base; }
  let horizontal = abs(n.y) > 0.98;
  var uv = select(p.zy, p.xy, abs(n.z) > abs(n.x));
  if (horizontal) { uv = p.xz; }
  let grit = grain(floor(uv * 70.0)) - 0.5;
  if (kind == 1u || kind == 4u) {
    let tile = kind == 1u;
    if (tile && n.y < 0.6) { return base; }
    if (tile && !horizontal) {
      let across = normalize(vec3f(n.z, 0.0, -n.x));
      uv = vec2f(dot(p, across), dot(p, cross(n, across)));
    }
    var cell = uv / select(vec2f(0.24, 0.084), vec2f(0.24, 0.34), tile);
    cell.x += select(fract(floor(cell.y) * 0.5), 0.0, tile);
    let f = fract(cell);
    let variation = 0.8 + 0.34 * grain(floor(cell));
    let joint = min(f, 1.0 - f);
    let aa = min(0.45, pixelSize * select(5.0, 1.8, tile));
    let face = smoothstep(0.035-aa, 0.055+aa, min(joint.x, joint.y));
    let relief = select(1.0, 0.86 + 0.14 * cos(6.283185 * f.x) + 0.16 * f.y, tile);
    let tiled = mix(select(vec3f(0.38), base * 0.38, tile), base * variation * relief, face);
    return mix(tiled, base * 0.87, smoothstep(0.03, 0.14, pixelSize));
  }
  if (kind == 2u && base.g > base.r && base.g > base.b) {
    let field = grain(floor(uv * 7.0)) + grain(floor(uv * 24.0)) + grit;
    return base * vec3f(0.67, 0.54, 0.36) * (0.76 + 0.24 * field);
  }
  if (kind == 3u) {
    return base * (0.9 + 0.18 * sin(uv.x * 490.0 + sin(uv.y * 5.0) * 3.0) + grit * 0.12);
  }
  return base * (1.0 + grit * 0.035 * (1.0 - smoothstep(0.01, 0.04, pixelSize)));
}
`;function _(e){return e.replace(`var baseColor = input.color.rgb;`,`
          var baseColor = input.color.rgb;
          let footprint = length(fwidth(input.eyePos));
          if (input.color.a >= 0.99 && textureDimensions(daylightGrid).x > 1u) {
            baseColor = daylightFinish(footprint, input.sectionEntityId, input.eyePos + daylightFrame.xyz, N, baseColor);
          }`).replace(`// HDR_DAYLIGHT`,`
          if (textureDimensions(daylightGrid).x > 1u) {
            let cell = (input.eyePos + daylightFrame.xyz) / daylightFrame.w;
            let uvw = (cell + N * 1.35) / 96.0;
            if (all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0))) {
              let light = textureSampleLevel(daylightGrid, specularSampler, uvw, 0.0);
              ambient *= min(vec3f(1.25), vec3f(0.20 + 1.22 * light.a) + light.rgb * 1.6);
            }
          }`).replace(`// HDR_SPECULAR_LOOKUP`,`
          if (textureNumLevels(specularMap) > 1u) {
            let lon = atan2(R.z, select(R.x, 1.0, R.x == 0.0 && R.z == 0.0));
            let uv = vec2f(0.5 + lon / (2.0 * PI), acos(clamp(R.y, -1.0, 1.0)) / PI);
            sky = textureSampleLevel(specularMap, specularSampler, uv, roughness * 6.0).rgb * env.ambientIntensity;
          }`).replace(`fn surfaceSpecular(`,`
        ${g}
        @group(1) @binding(8) var daylightGrid: texture_3d<f32>;
        @group(1) @binding(9) var<uniform> daylightFrame: vec4f;
        @group(1) @binding(6) var specularMap: texture_2d<f32>;
        @group(1) @binding(7) var specularSampler: sampler;
        fn surfaceSpecular(`)}function v(e,t){let n=(t?.length??0)/2,r=Math.ceil((n+1)/256),i=new Uint32Array(r*512);i[0]=n,t&&i.set(t,2);let a=e.createTexture({label:`Daylight finishes`,format:`rg32uint`,size:[256,r],usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});return t?.length&&e.queue.writeTexture({texture:a},i,{bytesPerRow:2048},[256,r]),a}function y(e,t){if(t?.finishes&&(t.finishes.length%2||t.finishes.length>8e4))throw RangeError(`Expected up to 40000 daylight finish pairs`);if(t&&(t.light.length!==96**3*4||t.origin.length!==3||!t.origin.every(Number.isFinite)||!(t.size>0&&Number.isFinite(t.size))))throw RangeError(`Invalid daylight volume extent or data`);let n=t?96:1,r=e.createTexture({label:`Daylight volume`,dimension:`3d`,format:`rgba8unorm`,size:[n,n,n],usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});return t&&e.queue.writeTexture({texture:r},t.light.buffer,{offset:t.light.byteOffset,bytesPerRow:n*4,rowsPerImage:n},[n,n,n]),r}function b(e,t){if(t&&(t.length!==7||t.some((e,t)=>e.length!==(256>>t)*(128>>t)*4)))throw RangeError(`Expected seven RGBA16F environment levels from 256×128 to 4×2`);let n=e.createTexture({label:`Specular environment`,format:`rgba16float`,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:t?[256,128]:[1,1],mipLevelCount:t?.length??1});return t?.forEach((t,r)=>{let i=256>>r;e.queue.writeTexture({texture:n,mipLevel:r},t.buffer,{offset:t.byteOffset,bytesPerRow:i*8},[i,128>>r])}),n}export{h as RasterResolve,_ as shadeHdrSurface,y as uploadDaylight,v as uploadFinishes,b as uploadProbe};