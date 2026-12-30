function e(e){let t=Math.ceil(e/64),n=Math.min(65535,t);return{wx:n,wy:Math.ceil(t/65535),strideX:n*64}}function t(e,t,n){let r=Math.abs(e)+Math.abs(t)+Math.abs(n);if(r<1e-12)return 0xffffffff;let i=e/r,a=t/r;if(n<0){let e=(1-Math.abs(a))*(i>=0?1:-1),t=(1-Math.abs(i))*(a>=0?1:-1);i=e,a=t}let o=i*.5+.5,s=a*.5+.5,c=Math.max(0,Math.min(255,Math.round(o*255))),l=Math.max(0,Math.min(255,Math.round(s*255))),u=Math.max(Math.max(0,c*257-128),Math.min(Math.min(65535,c*257+128),Math.round(o*65535))),d=Math.max(Math.max(0,l*257-128),Math.min(Math.min(65535,l*257+128),Math.round(s*65535)));return u===65535&&d===65535&&(u=65534),(u<<16|d)>>>0}var n=`
struct Params {
  totalIndices: u32,
  descCount: u32,
  strideX: u32,
  _pad: u32,
}
// Descriptor: x = srcWordOff (bit 31 selects u8), y = dstEnd, z = dstOff, w = baseVertex
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> descs: array<vec4<u32>>;
@group(0) @binding(2) var<storage, read> indexPool: array<u32>;
@group(0) @binding(3) var<storage, read_write> dst: array<u32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.totalIndices) { return; }
  var lo: u32 = 0u;
  var hi: u32 = params.descCount - 1u;
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (i < descs[mid].y) { hi = mid; } else { lo = mid + 1u; }
  }
  let d = descs[lo];
  let local = i - d.z;
  let byteIndices = d.x >> 31u;
  let bits = 16u >> byteIndices;
  let word = indexPool[(d.x & 0x7fffffffu) + (local >> (1u + byteIndices))];
  dst[i] = extractBits(word, (local * bits) & 31u, bits) + d.w;
}
`,r=`
struct Params {
  totalVerts: u32,
  descCount: u32,
  strideX: u32,
  patchWordOff: u32,
}
struct Desc {
  srcVertOff: u32,
  dstEnd: u32,
  dstOff: u32,
  entityLane: u32,
  offX: f32,
  offY: f32,
  offZ: f32,
  modeAndDelta: u32, // low 2 bits = mode (0 dict, 1 raw, 2 i5x3 ULP, 3 i10x3 ULP); high 30 bits = deltaWordOff
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> descs: array<Desc>;
@group(0) @binding(2) var<storage, read> dictVerts: array<u32>;
@group(0) @binding(3) var<storage, read> rawVerts: array<u32>;
@group(0) @binding(4) var<storage, read_write> dst: array<u32>;

fn findDesc(i: u32) -> Desc {
  var lo: u32 = 0u;
  var hi: u32 = params.descCount - 1u;
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (i < descs[mid].dstEnd) { hi = mid; } else { lo = mid + 1u; }
  }
  return descs[lo];
}

fn unpackOct16ToVec3(packed: u32) -> vec3<f32> {
  if (packed == 0xffffffffu) { return vec3<f32>(0.0, 0.0, 0.0); }
  let ox = (f32(packed >> 16u) / 65535.0) * 2.0 - 1.0;
  let oy = (f32(packed & 65535u) / 65535.0) * 2.0 - 1.0;
  var n = vec3<f32>(ox, oy, 1.0 - abs(ox) - abs(oy));
  if (n.z < 0.0) {
    let tx = (1.0 - abs(oy)) * select(-1.0, 1.0, ox >= 0.0);
    let ty = (1.0 - abs(ox)) * select(-1.0, 1.0, oy >= 0.0);
    n = vec3<f32>(tx, ty, n.z);
  }
  return normalize(n);
}

fn oct16ToOct8(packed: u32) -> u32 {
  if (packed == 0xffffffffu) { return (128u << 8u) | 128u; }
  let ux = f32(packed >> 16u) / 65535.0;
  let uy = f32(packed & 65535u) / 65535.0;
  let bx = u32(clamp(floor(ux * 255.0 + 0.5), 0.0, 255.0));
  let by = u32(clamp(floor(uy * 255.0 + 0.5), 0.0, 255.0));
  return (bx << 8u) | by;
}

fn floatToOrd(f: f32) -> u32 {
  let u = bitcast<u32>(f);
  return select(u | 0x80000000u, ~u, (u & 0x80000000u) != 0u);
}

fn ordToFloatBits(o: u32) -> u32 {
  return select(~o, o & 0x7fffffffu, (o & 0x80000000u) != 0u);
}

fn applyUlp(f: f32, delta: i32) -> u32 {
  return ordToFloatBits(floatToOrd(f) + bitcast<u32>(delta));
}

@compute @workgroup_size(64)
fn expand_quantized(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.totalVerts) { return; }
  let d = findDesc(i);
  let local = i - d.dstOff;
  let outBase = i * 3u;
  if ((d.modeAndDelta & 3u) == 1u) {
    let r = (d.srcVertOff + local) * 2u;
    dst[outBase] = rawVerts[r];
    dst[outBase + 1u] = rawVerts[r + 1u];
    dst[outBase + 2u] = d.entityLane;
    return;
  }
  let s = (d.srcVertOff + local) * 4u;
  let px = bitcast<f32>(dictVerts[s]) + d.offX;
  let py = bitcast<f32>(dictVerts[s + 1u]) + d.offY;
  let pz = bitcast<f32>(dictVerts[s + 2u]) + d.offZ;
  let qx = u32(clamp(floor(px * 1024.0 + 0.5), 0.0, 65535.0));
  let qy = u32(clamp(floor(py * 1024.0 + 0.5), 0.0, 65535.0));
  let qz = u32(clamp(floor(pz * 1024.0 + 0.5), 0.0, 65535.0));
  let oct8 = oct16ToOct8(dictVerts[s + 3u]);
  dst[outBase] = (qy << 16u) | qx;
  dst[outBase + 1u] = (oct8 << 16u) | qz;
  dst[outBase + 2u] = d.entityLane;
}

@compute @workgroup_size(64)
fn expand_f32(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.totalVerts) { return; }
  let d = findDesc(i);
  let local = i - d.dstOff;
  let outBase = i * 7u;
  let mode = d.modeAndDelta & 3u;
  if (mode == 1u) {
    let r = (d.srcVertOff + local) * 4u;
    let n = unpackOct16ToVec3(rawVerts[r + 3u]);
    dst[outBase] = rawVerts[r];
    dst[outBase + 1u] = rawVerts[r + 1u];
    dst[outBase + 2u] = rawVerts[r + 2u];
    dst[outBase + 3u] = bitcast<u32>(n.x);
    dst[outBase + 4u] = bitcast<u32>(n.y);
    dst[outBase + 5u] = bitcast<u32>(n.z);
    dst[outBase + 6u] = d.entityLane;
    return;
  }
  let s = (d.srcVertOff + local) * 4u;
  let px = bitcast<f32>(dictVerts[s]) + d.offX;
  let py = bitcast<f32>(dictVerts[s + 1u]) + d.offY;
  let pz = bitcast<f32>(dictVerts[s + 2u]) + d.offZ;
  let n = unpackOct16ToVec3(dictVerts[s + 3u]);
  if (mode == 2u) {
    let dw = rawVerts[(d.modeAndDelta >> 2u) + (local >> 1u)];
    let p = select(dw & 0xffffu, dw >> 16u, (local & 1u) != 0u);
    dst[outBase] = applyUlp(px, i32(p & 31u) - 15);
    dst[outBase + 1u] = applyUlp(py, i32((p >> 5u) & 31u) - 15);
    dst[outBase + 2u] = applyUlp(pz, i32((p >> 10u) & 31u) - 15);
  } else if (mode == 3u) {
    let p = rawVerts[(d.modeAndDelta >> 2u) + local];
    dst[outBase] = applyUlp(px, i32(p & 1023u) - 511);
    dst[outBase + 1u] = applyUlp(py, i32((p >> 10u) & 1023u) - 511);
    dst[outBase + 2u] = applyUlp(pz, i32((p >> 20u) & 1023u) - 511);
  } else {
    dst[outBase] = bitcast<u32>(px);
    dst[outBase + 1u] = bitcast<u32>(py);
    dst[outBase + 2u] = bitcast<u32>(pz);
  }
  dst[outBase + 3u] = bitcast<u32>(n.x);
  dst[outBase + 4u] = bitcast<u32>(n.y);
  dst[outBase + 5u] = bitcast<u32>(n.z);
  dst[outBase + 6u] = d.entityLane;
}

@compute @workgroup_size(64)
fn patch_words(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.totalVerts) { return; }
  let base = params.patchWordOff + i * 2u;
  dst[rawVerts[base]] = rawVerts[base + 1u];
}
`,i=`
struct Params {
  count: u32,
  dstOffset: u32,
  strideX: u32,
  _pad: u32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;

fn unpackOct16ToVec3(packed: u32) -> vec3<f32> {
  if (packed == 0xffffffffu) { return vec3<f32>(0.0, 0.0, 0.0); }
  let ox = (f32(packed >> 16u) / 65535.0) * 2.0 - 1.0;
  let oy = (f32(packed & 65535u) / 65535.0) * 2.0 - 1.0;
  var n = vec3<f32>(ox, oy, 1.0 - abs(ox) - abs(oy));
  if (n.z < 0.0) {
    let tx = (1.0 - abs(oy)) * select(-1.0, 1.0, ox >= 0.0);
    let ty = (1.0 - abs(ox)) * select(-1.0, 1.0, oy >= 0.0);
    n = vec3<f32>(tx, ty, n.z);
  }
  return normalize(n);
}

@compute @workgroup_size(64)
fn expand_tpl_verts(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.count) { return; }
  let s = i * 4u;
  let o = i * 7u;
  let n = unpackOct16ToVec3(src[s + 3u]);
  dst[o] = src[s]; dst[o + 1u] = src[s + 1u]; dst[o + 2u] = src[s + 2u];
  dst[o + 3u] = bitcast<u32>(n.x); dst[o + 4u] = bitcast<u32>(n.y); dst[o + 5u] = bitcast<u32>(n.z);
  dst[o + 6u] = 0u;
}

fn writeAxisCol(o: u32, code: u32) {
  let row = code & 3u;
  let val = select(0x3f800000u, 0xbf800000u, (code & 4u) != 0u);
  dst[o] = select(0u, val, row == 0u);
  dst[o + 1u] = select(0u, val, row == 1u);
  dst[o + 2u] = select(0u, val, row == 2u);
  dst[o + 3u] = 0u;
}

@compute @workgroup_size(64)
fn expand_inst_perm(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.count) { return; }
  let s = i * 10u;
  let o = (params.dstOffset + i) * 22u;
  let perm = src[s];
  writeAxisCol(o, perm & 7u);
  writeAxisCol(o + 4u, (perm >> 3u) & 7u);
  writeAxisCol(o + 8u, (perm >> 6u) & 7u);
  dst[o + 12u] = src[s + 1u]; dst[o + 13u] = src[s + 2u]; dst[o + 14u] = src[s + 3u]; dst[o + 15u] = 0x3f800000u;
  dst[o + 16u] = src[s + 4u];
  dst[o + 17u] = src[s + 5u]; dst[o + 18u] = src[s + 6u]; dst[o + 19u] = src[s + 7u]; dst[o + 20u] = src[s + 8u];
  dst[o + 21u] = src[s + 9u];
}

@compute @workgroup_size(64)
fn expand_inst_affine(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i >= params.count) { return; }
  let s = i * 18u;
  let o = (params.dstOffset + i) * 22u;
  dst[o] = src[s]; dst[o + 1u] = src[s + 1u]; dst[o + 2u] = src[s + 2u]; dst[o + 3u] = 0u;
  dst[o + 4u] = src[s + 3u]; dst[o + 5u] = src[s + 4u]; dst[o + 6u] = src[s + 5u]; dst[o + 7u] = 0u;
  dst[o + 8u] = src[s + 6u]; dst[o + 9u] = src[s + 7u]; dst[o + 10u] = src[s + 8u]; dst[o + 11u] = 0u;
  dst[o + 12u] = src[s + 9u]; dst[o + 13u] = src[s + 10u]; dst[o + 14u] = src[s + 11u]; dst[o + 15u] = 0x3f800000u;
  dst[o + 16u] = src[s + 12u];
  dst[o + 17u] = src[s + 13u]; dst[o + 18u] = src[s + 14u]; dst[o + 19u] = src[s + 15u]; dst[o + 20u] = src[s + 16u];
  dst[o + 21u] = src[s + 17u];
}
`,a=null;function o(e){a=e}var s=e=>a?.(e)===!0,c=64,l=65535,u=`
struct Params {
  dstOffset: u32,
  count: u32,
  baseVertex: u32,
  strideX: u32,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.y * params.strideX + gid.x;
  if (i < params.count) {
    dst[params.dstOffset + i] = src[i] + params.baseVertex;
  }
}
`,d=new WeakMap;function f(e,t,n,r){if(t.length===0||n===0)return!1;let i=e.limits?.maxStorageBufferBindingSize??0x8000000,a=0;for(let e of t){if(e.indexCount===0)continue;let t=e.buffer.usage;if(typeof t!=`number`)return!1;if(e.baseVertex===0){if((t&GPUBufferUsage.COPY_SRC)===0)return!1}else if(a++,(t&GPUBufferUsage.STORAGE)===0||e.buffer.size>i)return!1}if(a>0){if(!s(e)||n>i)return!1;let t=Math.max(16,e.limits?.minUniformBufferOffsetAlignment??256),o=e.limits?.maxBufferSize??268435456;if(a*t>o||!r?.allowSmallRuns&&a*t>=n)return!1}return!0}function p(e,t,n,r,i){let a=[];for(let e of n)e.indexCount!==0&&(e.baseVertex===0?t.copyBufferToBuffer(e.buffer,0,r,e.dstOffset*4,e.indexCount*4):a.push(e));if(a.length===0)return;let{layout:o,pipeline:s}=function(e){let t=d.get(e);if(t)return t;let n=e.createBindGroupLayout({label:`index-rebase-bgl`,entries:[{binding:0,visibility:GPUShaderStage.COMPUTE,buffer:{type:`uniform`,hasDynamicOffset:!0,minBindingSize:16}},{binding:1,visibility:GPUShaderStage.COMPUTE,buffer:{type:`read-only-storage`}},{binding:2,visibility:GPUShaderStage.COMPUTE,buffer:{type:`storage`}}]});return t={layout:n,pipeline:e.createComputePipeline({label:`index-rebase-pipeline`,layout:e.createPipelineLayout({bindGroupLayouts:[n]}),compute:{module:e.createShaderModule({label:`index-rebase-wgsl`,code:u}),entryPoint:`main`}})},d.set(e,t),t}(e),f=Math.max(16,e.limits?.minUniformBufferOffsetAlignment??256),p=e.createBuffer({label:`index-rebase-params`,size:a.length*f,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});i.push(p);let m=new Uint32Array(a.length*f/4),h=[];for(let e=0;e<a.length;e++){let t=a[e],n=Math.ceil(t.indexCount/c),r=Math.min(l,n),i=Math.ceil(n/l),o=e*f,s=o/4;m[s]=t.dstOffset,m[s+1]=t.indexCount,m[s+2]=t.baseVertex,m[s+3]=r*c,h.push({wx:r,wy:i,offset:o,run:t})}e.queue.writeBuffer(p,0,m);let g=t.beginComputePass({label:`index-rebase-pass`});g.setPipeline(s);for(let t of h){let n=e.createBindGroup({layout:o,entries:[{binding:0,resource:{buffer:p,offset:0,size:16}},{binding:1,resource:{buffer:t.run.buffer}},{binding:2,resource:{buffer:r}}]});g.setBindGroup(0,n,[t.offset]),g.dispatchWorkgroups(t.wx,t.wy,1)}g.end()}export{r as a,t as c,n as i,o as l,p as n,e as o,i as r,s,f as t};