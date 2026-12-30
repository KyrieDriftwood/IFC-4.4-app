var e;{let t=e||={};t[t.Rectangle=0]=`Rectangle`,t[t.RectangleHollow=1]=`RectangleHollow`,t[t.RoundedRectangle=2]=`RoundedRectangle`,t[t.Circle=3]=`Circle`,t[t.CircleHollow=4]=`CircleHollow`,t[t.Ellipse=5]=`Ellipse`,t[t.IShape=6]=`IShape`,t[t.AsymmetricIShape=7]=`AsymmetricIShape`,t[t.LShape=8]=`LShape`,t[t.UShape=9]=`UShape`,t[t.TShape=10]=`TShape`,t[t.CShape=11]=`CShape`,t[t.ZShape=12]=`ZShape`,t[t.Trapezium=13]=`Trapezium`}var t=`
fn readExtrusionVertex(v: u32, lane: u32) -> vec3<f32> {
  let o = v * VERTEX_WORDS + lane;
  return vec3<f32>(bitcast<f32>(outVerts[o]), bitcast<f32>(outVerts[o + 1u]), bitcast<f32>(outVerts[o + 2u]));
}

// Read the cap positions verbatim. Evaluating the same transform again
// in a side-wall loop can round differently after compiler contraction.
fn writeExtrusionSideFromCaps(
  v: u32, bot: u32, top: u32, a: u32, b: u32, n0: vec3<f32>, n1: vec3<f32>, entityId: u32,
) {
  writeVertex(v + 0u, readExtrusionVertex(bot + a, 0u), n0, entityId);
  writeVertex(v + 1u, readExtrusionVertex(bot + b, 0u), n1, entityId);
  writeVertex(v + 2u, readExtrusionVertex(top + b, 0u), n1, entityId);
  writeVertex(v + 3u, readExtrusionVertex(top + a, 0u), n0, entityId);
}

fn extrusionTriangleFacesForward(a: u32, b: u32, c: u32, flip: bool) -> bool {
  let p = readExtrusionVertex(a, 0u);
  let ab = readExtrusionVertex(b, 0u) - p;
  let ac = readExtrusionVertex(c, 0u) - p;
  let alignedArea = dot(cross(ab, ac), readExtrusionVertex(a, 3u)) * select(1.0, -1.0, flip);
  // Check the positions actually stored in the vertex buffer. Large world
  // coordinates can collapse or invert a triangle that was valid in 2D.
  return alignedArea > 0.0 && alignedArea < 3.402823e38;
}


fn extrusionTrianglesFaceForward(first: u32, end: u32) -> bool {
  for (var i = first; i + 2u < end; i += 3u) {
    if (!extrusionTriangleFacesForward(outIndices[i], outIndices[i + 1u], outIndices[i + 2u], false)) {
      return false;
    }
  }
  return true;
}
`,n=`
const PI: f32 = 3.14159265358979323846;
const TAU: f32 = 6.28318530717958647692;
const HALF_PI: f32 = 1.57079632679489661923;
const VERTEX_WORDS: u32 = 7u;

struct Affine3x4 { r0: vec4<f32>, r1: vec4<f32>, r2: vec4<f32>, tLo: vec3<f32>, }

fn loadAffine(off: u32) -> Affine3x4 {
  return Affine3x4(
    vec4<f32>(bitcast<f32>(descs[off + 0u]), bitcast<f32>(descs[off + 1u]), bitcast<f32>(descs[off + 2u]), bitcast<f32>(descs[off + 3u])),
    vec4<f32>(bitcast<f32>(descs[off + 4u]), bitcast<f32>(descs[off + 5u]), bitcast<f32>(descs[off + 6u]), bitcast<f32>(descs[off + 7u])),
    vec4<f32>(bitcast<f32>(descs[off + 8u]), bitcast<f32>(descs[off + 9u]), bitcast<f32>(descs[off + 10u]), bitcast<f32>(descs[off + 11u])),
    vec3<f32>(bitcast<f32>(descs[off + 12u]), bitcast<f32>(descs[off + 13u]), bitcast<f32>(descs[off + 14u])),
  );
}

fn transformPos(m: Affine3x4, p: vec3<f32>) -> vec3<f32> {
  return vec3<f32>(
    (dot(m.r0.xyz, p) + m.tLo.x) + m.r0.w,
    (dot(m.r1.xyz, p) + m.tLo.y) + m.r1.w,
    (dot(m.r2.xyz, p) + m.tLo.z) + m.r2.w,
  );
}

fn affineDet(m: Affine3x4) -> f32 {
  let c0 = vec3<f32>(m.r0.x, m.r1.x, m.r2.x);
  let c1 = vec3<f32>(m.r0.y, m.r1.y, m.r2.y);
  let c2 = vec3<f32>(m.r0.z, m.r1.z, m.r2.z);
  return dot(c0, cross(c1, c2));
}

// Signed cofactor normal transform: normalize(sign(det) * cof(M) * n) == normalize(M^-T * n).
fn transformNorm(m: Affine3x4, n: vec3<f32>) -> vec3<f32> {
  let c0 = vec3<f32>(m.r0.x, m.r1.x, m.r2.x);
  let c1 = vec3<f32>(m.r0.y, m.r1.y, m.r2.y);
  let c2 = vec3<f32>(m.r0.z, m.r1.z, m.r2.z);
  let cof0 = cross(c1, c2); let cof1 = cross(c2, c0); let cof2 = cross(c0, c1);
  let det = dot(c0, cof0);
  if (abs(det) < 1e-24) { return vec3<f32>(0.0); }
  let t = (cof0 * n.x + cof1 * n.y + cof2 * n.z) * select(1.0, -1.0, det < 0.0);
  let len = length(t);
  return select(vec3<f32>(0.0), t / len, len > 1e-20);
}

fn writeVertex(vIdx: u32, p: vec3<f32>, n: vec3<f32>, entityId: u32) {
  let o = vIdx * VERTEX_WORDS;
  outVerts[o + 0u] = bitcast<u32>(p.x); outVerts[o + 1u] = bitcast<u32>(p.y); outVerts[o + 2u] = bitcast<u32>(p.z);
  outVerts[o + 3u] = bitcast<u32>(n.x); outVerts[o + 4u] = bitcast<u32>(n.y); outVerts[o + 5u] = bitcast<u32>(n.z);
  outVerts[o + 6u] = entityId & 0x00FFFFFFu;
}

fn writeTri(iOff: u32, a: u32, b: u32, c: u32, flip: bool) {
  outIndices[iOff + 0u] = a;
  outIndices[iOff + 1u] = select(b, c, flip);
  outIndices[iOff + 2u] = select(c, b, flip);
}

fn cross2d(a: vec2<f32>, b: vec2<f32>, c: vec2<f32>) -> f32 {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

fn pointInTri2d(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>, c: vec2<f32>, eps: f32) -> bool {
  return cross2d(a, b, p) >= -eps && cross2d(b, c, p) >= -eps && cross2d(c, a, p) >= -eps;
}

fn pointStrictlyInTri2d(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>, c: vec2<f32>, eps: f32) -> bool {
  return cross2d(a, b, p) > eps && cross2d(b, c, p) > eps && cross2d(c, a, p) > eps;
}
`;function r(e,n=!1){let r=n?`ptBase: u32,`:`pts: ptr<function, array<vec2<f32>, ${e}>>,`,i=e=>n?`contourPts[ptBase + ${e}]`:`(*pts)[${e}]`;return`
${t}

fn emitCapPair(i: u32, bot: u32, top: u32, a: u32, b: u32, c: u32, flip: bool) -> bool {
  if (!extrusionTriangleFacesForward(bot + a, bot + c, bot + b, flip)
      || !extrusionTriangleFacesForward(top + a, top + b, top + c, flip)) { return false; }
  writeTri(i, bot + a, bot + c, bot + b, flip);
  writeTri(i + 3u, top + a, top + b, top + c, flip);
  return true;
}

fn earClipEmitCaps(
  ${r}
  ring: ptr<function, array<u32, ${e}>>,
  countIn: u32,
  vBot: u32,
  vTop: u32,
  flip: bool,
  iCur: ptr<function, u32>,
) -> u32 {
  var rem = countIn;
  if (rem < 3u) { return 0u; }
  var minP = ${i(`(*ring)[0u]`)};
  var maxP = minP;
  for (var i: u32 = 1u; i < rem; i = i + 1u) {
    let q = ${i(`(*ring)[i]`)};
    minP = min(minP, q);
    maxP = max(maxP, q);
  }
  let span = max(maxP.x - minP.x, maxP.y - minP.y);
  let eps = max(1e-12, span * span * 1e-10);

  var convex = true;
  var turns = vec2<u32>(0u);
  var firstDirection = vec2<f32>(0.0);
  var prevDirection = firstDirection;
  for (var i: u32 = 0u; i < rem; i = i + 1u) {
    let a = ${i(`(*ring)[i]`)};
    let b = ${i(`(*ring)[(i + 1u) % rem]`)};
    let c = ${i(`(*ring)[(i + 2u) % rem]`)};
    if (cross2d(a, b, c) <= eps) {
      convex = false;
      break;
    }
    let direction = sign(b - a);
    let hasDirection = direction != vec2<f32>(0.0);
    firstDirection = select(firstDirection, direction, firstDirection == vec2<f32>(0.0));
    turns += select(vec2<u32>(0u), vec2<u32>(1u), hasDirection & (prevDirection == -direction));
    prevDirection = select(prevDirection, direction, hasDirection);
  }
  // A star can turn left at every corner. A convex ring can change
  // direction at most twice around each coordinate axis.
  turns += select(vec2<u32>(0u), vec2<u32>(1u), firstDirection != prevDirection);
  if (convex && any(turns > vec2<u32>(2u))) { return 0u; }
  if (convex && rem != 4u) {
    let v0 = (*ring)[0u];
    let p0 = ${i(`v0`)};
    for (var i: u32 = 1u; i + 1u < rem; i = i + 1u) {
      let v1 = (*ring)[i]; let v2 = (*ring)[i + 1u];
      if (cross2d(p0, ${i(`v1`)}, ${i(`v2`)}) <= eps
          || !emitCapPair(*iCur, vBot, vTop, v0, v1, v2, flip)) { return 0u; }
      *iCur = *iCur + 6u;
    }
    return rem - 2u;
  }

  var triOut: u32 = 0u;
  var cursor: u32 = 0u;
  var guard: u32 = 0u;
  let maxGuard = rem * 2u + 16u;
  while (rem > 4u && guard < maxGuard) {
    guard = guard + 1u;
    var found: u32 = 0xffffffffu;
    for (var step: u32 = 0u; step < rem; step = step + 1u) {
      let i = (cursor + step) % rem;
      let ip = select(i - 1u, rem - 1u, i == 0u);
      let inx = select(i + 1u, 0u, i + 1u == rem);
      let va = (*ring)[ip]; let vb = (*ring)[i]; let vc = (*ring)[inx];
      let a = ${i(`va`)}; let b = ${i(`vb`)}; let c = ${i(`vc`)};
      if (cross2d(a, b, c) <= eps) { continue; }
      let triMin = min(a, min(b, c)) - vec2<f32>(span * 1e-6);
      let triMax = max(a, max(b, c)) + vec2<f32>(span * 1e-6);
      var blocked = false;
      for (var r: u32 = 0u; r < rem; r = r + 1u) {
        let vk = (*ring)[r];
        // The bridge revisits the same endpoint indices. Any other point on
        // the triangle, including on its diagonal, blocks this ear.
        if (vk == va || vk == vb || vk == vc) { continue; }
        let pk = ${i(`vk`)};
        if (pk.x < triMin.x || pk.x > triMax.x || pk.y < triMin.y || pk.y > triMax.y) { continue; }
        if (pointInTri2d(pk, a, b, c, eps)) { blocked = true; break; }
      }
      if (!blocked) { found = i; break; }
    }
    if (found == 0xffffffffu) { break; }
    let ip = select(found - 1u, rem - 1u, found == 0u);
    let inx = select(found + 1u, 0u, found + 1u == rem);
    let va = (*ring)[ip]; let vb = (*ring)[found]; let vc = (*ring)[inx];
    if (!emitCapPair(*iCur, vBot, vTop, va, vb, vc, flip)) { return 0u; }
    *iCur = *iCur + 6u;
    triOut = triOut + 1u;
    for (var j: u32 = found; j + 1u < rem; j = j + 1u) { (*ring)[j] = (*ring)[j + 1u]; }
    rem = rem - 1u;
    cursor = found % rem;
  }
  if (rem == 4u) {
    let v0 = (*ring)[0u]; let v1 = (*ring)[1u]; let v2 = (*ring)[2u]; let v3 = (*ring)[3u];
    let p0 = ${i(`v0`)}; let p1 = ${i(`v1`)}; let p2 = ${i(`v2`)}; let p3 = ${i(`v3`)};
    let m02 = min(cross2d(p0, p1, p2), cross2d(p0, p2, p3));
    let m13 = min(cross2d(p1, p2, p3), cross2d(p1, p3, p0));
    if (max(m02, m13) <= eps) { return 0u; }
    if (m02 >= m13) {
      if (!emitCapPair(*iCur, vBot, vTop, v0, v1, v2, flip)
          || !emitCapPair(*iCur + 6u, vBot, vTop, v0, v2, v3, flip)) { return 0u; }
    } else {
      if (!emitCapPair(*iCur, vBot, vTop, v1, v2, v3, flip)
          || !emitCapPair(*iCur + 6u, vBot, vTop, v1, v3, v0, flip)) { return 0u; }
    }
    *iCur = *iCur + 12u;
    triOut = triOut + 2u;
  } else if (rem == 3u) {
    let va = (*ring)[0u]; let vb = (*ring)[1u]; let vc = (*ring)[2u];
    let pa = ${i(`va`)}; let pb = ${i(`vb`)}; let pc = ${i(`vc`)};
    if (cross2d(pa, pb, pc) <= eps) { return 0u; }
    if (!emitCapPair(*iCur, vBot, vTop, va, vb, vc, flip)) { return 0u; }
    *iCur = *iCur + 6u;
    triOut = triOut + 1u;
  }
  return triOut;
}
`}function i(e){return`
fn earClipCcw(
  pts: ptr<function, array<vec2<f32>, ${e}>>,
  ring: ptr<function, array<u32, ${e}>>,
  countIn: u32,
  outTris: ptr<function, array<u32, ${e*3}>>,
) -> u32 {
  var rem = countIn;
  if (rem < 3u) { return 0u; }
  var minP = (*pts)[(*ring)[0u]];
  var maxP = minP;
  for (var i: u32 = 1u; i < rem; i = i + 1u) {
    let q = (*pts)[(*ring)[i]];
    minP = min(minP, q);
    maxP = max(maxP, q);
  }
  let span = max(maxP.x - minP.x, maxP.y - minP.y);
  let eps = max(1e-12, span * span * 1e-10);
  let ptEpsSq = max(1e-12, span * span * 1e-11);
  let dEps = max(1e-12, span * 1e-6);

  var reflex: array<u32, ${e}>;
  var rCnt: u32 = 0u;
  var xTurns: u32 = 0u;
  var yTurns: u32 = 0u;
  var firstDx: f32 = 0.0;
  var firstDy: f32 = 0.0;
  var prevDx: f32 = 0.0;
  var prevDy: f32 = 0.0;
  for (var i: u32 = 0u; i < rem; i = i + 1u) {
    let ip = select(i - 1u, rem - 1u, i == 0u);
    let inx = select(i + 1u, 0u, i + 1u == rem);
    let vb = (*ring)[i];
    let pa = (*pts)[(*ring)[ip]]; let pb = (*pts)[vb]; let pc = (*pts)[(*ring)[inx]];
    if (cross2d(pa, pb, pc) < -eps) { reflex[rCnt] = vb; rCnt = rCnt + 1u; }
    let dx = pc.x - pb.x;
    let dy = pc.y - pb.y;
    if (abs(dx) > dEps) {
      if (firstDx == 0.0) { firstDx = dx; } else if ((dx > 0.0) != (prevDx > 0.0)) { xTurns = xTurns + 1u; }
      prevDx = dx;
    }
    if (abs(dy) > dEps) {
      if (firstDy == 0.0) { firstDy = dy; } else if ((dy > 0.0) != (prevDy > 0.0)) { yTurns = yTurns + 1u; }
      prevDy = dy;
    }
  }
  if (firstDx != 0.0 && (firstDx > 0.0) != (prevDx > 0.0)) { xTurns = xTurns + 1u; }
  if (firstDy != 0.0 && (firstDy > 0.0) != (prevDy > 0.0)) { yTurns = yTurns + 1u; }
  if (rCnt == 0u) {
    if (xTurns > 2u || yTurns > 2u) { return 0u; }
    if (rem != 4u) {
      let v0 = (*ring)[0u];
      for (var i: u32 = 1u; i + 1u < rem; i = i + 1u) {
        let t = i - 1u;
        (*outTris)[t * 3u + 0u] = v0; (*outTris)[t * 3u + 1u] = (*ring)[i]; (*outTris)[t * 3u + 2u] = (*ring)[i + 1u];
      }
      return rem - 2u;
    }
  }

  var triOut: u32 = 0u;
  var cursor: u32 = 0u;
  var guard: u32 = 0u;
  let maxGuard = rem * 2u + 16u;
  while (rem > 4u && guard < maxGuard) {
    guard = guard + 1u;
    var found: u32 = 0xffffffffu;
    for (var step: u32 = 0u; step < rem; step = step + 1u) {
      let i = (cursor + step) % rem;
      let ip = select(i - 1u, rem - 1u, i == 0u);
      let inx = select(i + 1u, 0u, i + 1u == rem);
      let va = (*ring)[ip]; let vb = (*ring)[i]; let vc = (*ring)[inx];
      let a = (*pts)[va]; let b = (*pts)[vb]; let c = (*pts)[vc];
      let maxEdgeSq = max(dot(b - a, b - a), max(dot(c - b, c - b), dot(a - c, a - c)));
      if (cross2d(a, b, c) <= max(eps, maxEdgeSq * 1e-5)) { continue; }
      var blocked = false;
      for (var r: u32 = 0u; r < rCnt; r = r + 1u) {
        let vk = reflex[r];
        if (vk == va || vk == vb || vk == vc) { continue; }
        let pk = (*pts)[vk];
        if (dot(pk - a, pk - a) < ptEpsSq || dot(pk - b, pk - b) < ptEpsSq || dot(pk - c, pk - c) < ptEpsSq) { continue; }
        if (pointInTri2d(pk, a, b, c, eps)) { blocked = true; break; }
      }
      if (!blocked) { found = i; break; }
    }
    if (found == 0xffffffffu) {
      for (var i: u32 = 0u; i < rem; i = i + 1u) {
        let ip = select(i - 1u, rem - 1u, i == 0u);
        let inx = select(i + 1u, 0u, i + 1u == rem);
        let va = (*ring)[ip]; let vb = (*ring)[i]; let vc = (*ring)[inx];
        let a = (*pts)[va]; let b = (*pts)[vb]; let c = (*pts)[vc];
        if (cross2d(a, b, c) > eps) {
          var blocked = false;
          for (var r: u32 = 0u; r < rCnt; r = r + 1u) {
            let vk = reflex[r];
            if (vk == va || vk == vb || vk == vc) { continue; }
            let pk = (*pts)[vk];
            if (dot(pk - a, pk - a) < ptEpsSq || dot(pk - b, pk - b) < ptEpsSq || dot(pk - c, pk - c) < ptEpsSq) { continue; }
            if (pointStrictlyInTri2d(pk, a, b, c, eps)) { blocked = true; break; }
          }
          if (!blocked) { found = i; break; }
        }
      }
    }
    if (found == 0xffffffffu) { break; }
    let ip = select(found - 1u, rem - 1u, found == 0u);
    let inx = select(found + 1u, 0u, found + 1u == rem);
    (*outTris)[triOut * 3u + 0u] = (*ring)[ip]; (*outTris)[triOut * 3u + 1u] = (*ring)[found]; (*outTris)[triOut * 3u + 2u] = (*ring)[inx];
    triOut = triOut + 1u;
    for (var j: u32 = found; j + 1u < rem; j = j + 1u) { (*ring)[j] = (*ring)[j + 1u]; }
    rem = rem - 1u;
    cursor = found % rem;
  }
  if (rem == 4u) {
    let v0 = (*ring)[0u]; let v1 = (*ring)[1u]; let v2 = (*ring)[2u]; let v3 = (*ring)[3u];
    let p0 = (*pts)[v0]; let p1 = (*pts)[v1]; let p2 = (*pts)[v2]; let p3 = (*pts)[v3];
    let m02 = min(cross2d(p0, p1, p2), cross2d(p0, p2, p3));
    let m13 = min(cross2d(p1, p2, p3), cross2d(p1, p3, p0));
    if (max(m02, m13) < -eps) { return 0u; }
    if (m02 >= m13) {
      (*outTris)[triOut * 3u + 0u] = v0; (*outTris)[triOut * 3u + 1u] = v1; (*outTris)[triOut * 3u + 2u] = v2;
      (*outTris)[(triOut + 1u) * 3u + 0u] = v0; (*outTris)[(triOut + 1u) * 3u + 1u] = v2; (*outTris)[(triOut + 1u) * 3u + 2u] = v3;
    } else {
      (*outTris)[triOut * 3u + 0u] = v1; (*outTris)[triOut * 3u + 1u] = v2; (*outTris)[triOut * 3u + 2u] = v3;
      (*outTris)[(triOut + 1u) * 3u + 0u] = v1; (*outTris)[(triOut + 1u) * 3u + 1u] = v3; (*outTris)[(triOut + 1u) * 3u + 2u] = v0;
    }
    triOut = triOut + 2u;
  } else if (rem == 3u) {
    let v0 = (*ring)[0u]; let v1 = (*ring)[1u]; let v2 = (*ring)[2u];
    if (cross2d((*pts)[v0], (*pts)[v1], (*pts)[v2]) < -eps) { return 0u; }
    (*outTris)[triOut * 3u + 0u] = v0; (*outTris)[triOut * 3u + 1u] = v1; (*outTris)[triOut * 3u + 2u] = v2;
    triOut = triOut + 1u;
  }
  return triOut;
}
`}function a(e,t,n){let r=n?`ptBase: u32,`:`pts: ptr<function, array<vec2<f32>, ${e}>>,`,i=n?`ptBase`:`pts`,a=e=>n?`contourPts[ptBase + ${e}]`:`(*pts)[${e}]`;return`
fn inCone(prev: vec2<f32>, curr: vec2<f32>, next: vec2<f32>, tgt: vec2<f32>) -> bool {
  let turn = cross2d(prev, curr, next);
  if (turn >= 0.0) {
    return cross2d(prev, curr, tgt) >= -1e-7 && cross2d(curr, next, tgt) >= -1e-7;
  }
  return !(cross2d(curr, next, tgt) <= 1e-7 && cross2d(prev, curr, tgt) <= 1e-7);
}

fn findBridgeIndex(
  ${r}
  ring: ptr<function, array<u32, ${e}>>,
  ringLen: u32,
  mPt: vec2<f32>,
) -> u32 {
  var bestX: f32 = 1e30;
  var bestEdgeIdx: u32 = 0u;
  var hitVertexIdx: u32 = 0xffffffffu;

  for (var i: u32 = 0u; i < ringLen; i = i + 1u) {
    let ip = select(i - 1u, ringLen - 1u, i == 0u);
    let j = select(i + 1u, 0u, i + 1u == ringLen);
    let a = ${a(`(*ring)[i]`)};
    let b = ${a(`(*ring)[j]`)};
    let pPrev = ${a(`(*ring)[ip]`)};
    if (abs(a.y - mPt.y) <= 1e-6 && a.x >= mPt.x - 1e-6 && a.x < bestX) {
      if (inCone(pPrev, a, b, mPt)) { bestX = a.x; bestEdgeIdx = i; hitVertexIdx = i; }
    }
    if (a.y <= mPt.y && b.y > mPt.y) {
      let t = (mPt.y - a.y) / (b.y - a.y);
      let ix = a.x + t * (b.x - a.x);
      if (ix >= mPt.x - 1e-6 && ix < bestX) { bestX = ix; bestEdgeIdx = i; hitVertexIdx = 0xffffffffu; }
    }
  }
  if (hitVertexIdx != 0xffffffffu) { return hitVertexIdx; }
  if (bestX >= 1e29) { return 0xffffffffu; }

  let eNext = select(bestEdgeIdx + 1u, 0u, bestEdgeIdx + 1u == ringLen);
  let pa = ${a(`(*ring)[bestEdgeIdx]`)};
  let pb = ${a(`(*ring)[eNext]`)};
  let pIdx = select(eNext, bestEdgeIdx, pa.x >= pb.x);
  let pPt = ${a(`(*ring)[pIdx]`)};
  let iPt = vec2<f32>(bestX, mPt.y);

  var tA = mPt; var tB = iPt; var tC = pPt;
  if (cross2d(tA, tB, tC) < 0.0) { tB = pPt; tC = iPt; }

  var bestAngle: f32 = 1e30;
  var bestDistSq: f32 = 1e30;
  var chosen = pIdx;
  for (var k: u32 = 0u; k < ringLen; k = k + 1u) {
    if (k == pIdx) { continue; }
    let kp = select(k - 1u, ringLen - 1u, k == 0u);
    let kn = select(k + 1u, 0u, k + 1u == ringLen);
    let rPt = ${a(`(*ring)[k]`)};
    let rPrev = ${a(`(*ring)[kp]`)};
    let rNext = ${a(`(*ring)[kn]`)};
    if (cross2d(rPrev, rPt, rNext) >= 0.0) { continue; }
    if (rPt.x < mPt.x - 1e-6) { continue; }
    if (!inCone(rPrev, rPt, rNext, mPt)) { continue; }
    if (pointInTri2d(rPt, tA, tB, tC, 1e-6)) {
      let dx = max(rPt.x - mPt.x, 1e-9);
      let dy = abs(rPt.y - mPt.y);
      let ang = dy / dx;
      let d2 = dx * dx + dy * dy;
      if (ang < bestAngle - 1e-6 || (abs(ang - bestAngle) <= 1e-6 && d2 < bestDistSq)) {
        bestAngle = ang; bestDistSq = d2; chosen = k;
      }
    }
  }
  return chosen;
}

fn bridgeHolesIntoRing(
  ${r}
  ring: ptr<function, array<u32, ${e}>>,
  ringLenPtr: ptr<function, u32>,
  hStarts: ptr<function, array<u32, ${t}>>,
  hCounts: ptr<function, array<u32, ${t}>>,
  hc: u32,
) -> bool {
  if (hc == 0u) { return true; }
  var hMaxX: array<f32, ${t}>;
  var hMaxV: array<u32, ${t}>;
  var hOrder: array<u32, ${t}>;
  for (var h: u32 = 0u; h < hc; h = h + 1u) {
    let hs = (*hStarts)[h]; let cnt = (*hCounts)[h];
    var mx: f32 = -1e30; var mv: u32 = 0u;
    for (var i: u32 = 0u; i < cnt; i = i + 1u) {
      let px = ${a(`hs + i`)}.x;
      if (px > mx) { mx = px; mv = i; }
    }
    hMaxX[h] = mx; hMaxV[h] = mv; hOrder[h] = h;
  }
  for (var i: u32 = 1u; i < hc; i = i + 1u) {
    let key = hOrder[i]; let kx = hMaxX[key];
    var j: u32 = i;
    while (j > 0u && hMaxX[hOrder[j - 1u]] < kx) { hOrder[j] = hOrder[j - 1u]; j = j - 1u; }
    hOrder[j] = key;
  }
  var ringLen = *ringLenPtr;
  for (var hi: u32 = 0u; hi < hc; hi = hi + 1u) {
    let h = hOrder[hi];
    let hStart = (*hStarts)[h]; let hCnt = (*hCounts)[h]; let mv = hMaxV[h];
    let mPt = ${a(`hStart + mv`)};
    if (ringLen + hCnt + 2u > ${e}u) { return false; }
    let bIdx = findBridgeIndex(${i}, ring, ringLen, mPt);
    if (bIdx == 0xffffffffu) { return false; }
    let shift = hCnt + 2u;
    for (var s: u32 = ringLen; s > bIdx; s = s - 1u) { (*ring)[s - 1u + shift] = (*ring)[s - 1u]; }
    var w = bIdx + 1u;
    for (var k: u32 = 0u; k < hCnt; k = k + 1u) { (*ring)[w] = hStart + ((mv + k) % hCnt); w = w + 1u; }
    (*ring)[w] = hStart + mv; w = w + 1u;
    (*ring)[w] = (*ring)[bIdx];
    ringLen = ringLen + shift;
  }
  *ringLenPtr = ringLen;
  return true;
}
`}function o(e,t){let i=t?a(e,32,!0):``,o=t?`
  var hStarts: array<u32, 32>;
  var hCounts: array<u32, 32>;
  let hc = select(0u, holeCount, !invalid);
  for (var h: u32 = 0u; h < hc; h = h + 1u) {
    let hm = holeMeta[holeMetaOffset + h];
    if (hm.y < 3u || hm.x < ptOffset) { invalid = true; break; }
    hStarts[h] = hm.x - ptOffset;
    hCounts[h] = hm.y;
    totalPts = totalPts + hm.y;
  }
`:``,s=t?`
    if (!bridgeHolesIntoRing(ptOffset, &ring, &ringLen, &hStarts, &hCounts, hc)) {
      failed = true;
    } else {
      let triCnt = earClipEmitCaps(ptOffset, &ring, ringLen, botBase, topBase, flip, &iCur);
      if (triCnt + 2u != ringLen) { failed = true; }
    }
`:`
    let triCnt = earClipEmitCaps(ptOffset, &ring, ringLen, botBase, topBase, flip, &iCur);
    if (triCnt + 2u != ringLen) { failed = true; }
`,c=t?`
    for (var h: u32 = 0u; h < hc; h = h + 1u) {
      let off = hStarts[h];
      failed = !emitSideLoop(ptOffset + off, hCounts[h], botBase + off, topBase + off, depth, m, flip, entityId,
        smoothRadial, true, skipCaps, &vCur, &iCur);
      if (failed) { break; }
    }
`:``;return`
${n}

struct DispatchUniform {
  count: u32,
  wx: u32,
  baseIdx: u32,
  _p1: u32,
}

${t?`
@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read> contourPts: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read> holeMeta: array<vec2<u32>>;
@group(0) @binding(4) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(5) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(6) var<storage, read_write> fallbackFlags: array<u32>;`:`
@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read> contourPts: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(4) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(5) var<storage, read_write> fallbackFlags: array<u32>;`}

const STRIDE: u32 = 28u;

${r(e,!0)}
${i}

fn emitSideLoop(
  loopOff: u32, cnt: u32, bot: u32, top: u32, depth: f32, m: Affine3x4, flip: bool, entityId: u32,
  smoothRadial: bool, isHole: bool, skipCaps: bool,
  vCur: ptr<function, u32>, iCur: ptr<function, u32>,
) -> bool {
  var cx: f32 = 0.0; var cy: f32 = 0.0;
  if (smoothRadial && cnt > 0u) {
    for (var i: u32 = 0u; i < cnt; i = i + 1u) {
      let p = contourPts[loopOff + i];
      cx = cx + p.x; cy = cy + p.y;
    }
    cx = cx / f32(cnt); cy = cy / f32(cnt);
  }
  let radialSign = select(1.0, -1.0, isHole);
  for (var i: u32 = 0u; i < cnt; i = i + 1u) {
    let j = select(i + 1u, 0u, i + 1u == cnt);
    let p0 = contourPts[loopOff + i]; let p1 = contourPts[loopOff + j];
    let e = p1 - p0; let elen = length(e);
    var n0Loc = vec3<f32>(0.0, 0.0, 1.0); var n1Loc = n0Loc;
    if (smoothRadial) {
      let r0 = vec2<f32>(p0.x - cx, p0.y - cy); let r1 = vec2<f32>(p1.x - cx, p1.y - cy);
      let l0 = length(r0); let l1 = length(r1);
      n0Loc = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(r0.x / l0 * radialSign, r0.y / l0 * radialSign, 0.0), l0 > 1e-12);
      n1Loc = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(r1.x / l1 * radialSign, r1.y / l1 * radialSign, 0.0), l1 > 1e-12);
    } else if (elen > 1e-10) {
      n0Loc = vec3<f32>(e.y / elen, -e.x / elen, 0.0); n1Loc = n0Loc;
    }
    let n0 = transformNorm(m, n0Loc); let n1 = transformNorm(m, n1Loc);
    let vBase = *vCur;
    if (skipCaps) {
      writeVertex(vBase + 0u, transformPos(m, vec3<f32>(p0.x, p0.y, 0.0)), n0, entityId);
      writeVertex(vBase + 1u, transformPos(m, vec3<f32>(p1.x, p1.y, 0.0)), n1, entityId);
      writeVertex(vBase + 2u, transformPos(m, vec3<f32>(p1.x, p1.y, depth)), n1, entityId);
      writeVertex(vBase + 3u, transformPos(m, vec3<f32>(p0.x, p0.y, depth)), n0, entityId);
    } else {
      writeExtrusionSideFromCaps(vBase, bot, top, i, j, n0, n1, entityId);
    }
    *vCur = vBase + 4u;
    let iBase = *iCur;
    if (elen <= 1e-10
        || !extrusionTriangleFacesForward(vBase, vBase + 1u, vBase + 2u, flip)
        || !extrusionTriangleFacesForward(vBase, vBase + 2u, vBase + 3u, flip)) { return false; }
    writeTri(iBase + 0u, vBase + 0u, vBase + 1u, vBase + 2u, flip);
    writeTri(iBase + 3u, vBase + 0u, vBase + 2u, vBase + 3u, flip);
    *iCur = iBase + 6u;
  }
  return true;
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let localIdx = (wg.y * U.wx + wg.x) * 64u + li;
  if (localIdx >= U.count) { return; }
  let idx = U.baseIdx + localIdx;

  let b = idx * STRIDE;
  let entityId = descs[b + 0u];
  let ptOffset = descs[b + 1u];
  let outerCount = descs[b + 2u];
  let holeMetaOffset = descs[b + 3u];
  let holeCount = descs[b + 4u];
  let vStart = descs[b + 5u];
  let iStart = descs[b + 6u];
  let vBudget = descs[b + 7u];
  let iBudget = descs[b + 8u];
  let flags = descs[b + 9u];
  let depth = bitcast<f32>(descs[b + 10u]);
  let skipCaps = (flags & 1u) != 0u;
  let smoothRadial = (flags & 2u) != 0u;

  let m = loadAffine(b + 12u);
  let flip = affineDet(m) < 0.0;
  let nBot = transformNorm(m, vec3<f32>(0.0, 0.0, -1.0));
  let nTop = transformNorm(m, vec3<f32>(0.0, 0.0, 1.0));

  var invalid = outerCount < 3u || outerCount > ${e}u || ${t?`holeCount > 32u`:`holeCount != 0u`};
  var totalPts = outerCount;
  ${o}
  let bridgedPts = totalPts + 2u * ${t?`hc`:`0u`};
  let needV = select(2u * totalPts, 0u, skipCaps) + 4u * totalPts;
  let needI = (select(2u * (bridgedPts - 2u), 0u, skipCaps) + 2u * totalPts) * 3u;
  if ((!skipCaps && bridgedPts > ${e}u) || needV > vBudget || needI > iBudget) { invalid = true; }

  var vCur = vStart;
  var iCur = iStart;

  if (invalid) {
    fallbackFlags[idx] = 1u;
  } else {
    var failed = false;
    let botBase = vStart;
    let topBase = botBase + totalPts;
    if (!skipCaps) {
      for (var i: u32 = 0u; i < totalPts; i = i + 1u) {
        let p = contourPts[ptOffset + i];
        writeVertex(vCur, transformPos(m, vec3<f32>(p.x, p.y, 0.0)), nBot, entityId);
        vCur = vCur + 1u;
      }
      for (var i: u32 = 0u; i < totalPts; i = i + 1u) {
        let p = contourPts[ptOffset + i];
        writeVertex(vCur, transformPos(m, vec3<f32>(p.x, p.y, depth)), nTop, entityId);
        vCur = vCur + 1u;
      }
      var ring: array<u32, ${e}>;
      var ringLen = outerCount;
      for (var i: u32 = 0u; i < outerCount; i = i + 1u) { ring[i] = i; }
      ${s}
    }

    if (!failed) {
      failed = !emitSideLoop(ptOffset, outerCount, botBase, topBase, depth, m, flip, entityId,
        smoothRadial, false, skipCaps, &vCur, &iCur);
    }
    if (!failed) { ${c} }
    if (failed) {
      fallbackFlags[idx] = 1u;
      iCur = iStart;
    }
  }

  let iEnd = iStart + iBudget;
  while (iCur + 3u <= iEnd) { writeTri(iCur, vStart, vStart, vStart, false); iCur = iCur + 3u; }
  let vEnd = vStart + vBudget;
  let zeroP = transformPos(m, vec3<f32>(0.0));
  while (vCur < vEnd) { writeVertex(vCur, zeroP, nTop, entityId); vCur = vCur + 1u; }
}
`}var s=o(16,!1),c=o(32,!1),l=o(64,!0),u=o(192,!0),d=`
${n}

struct DispatchUniform { count: u32, wx: u32, baseIdx: u32, _p1: u32, }

@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(3) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(4) var<storage, read_write> fallbackFlags: array<u32>;

const STRIDE: u32 = 32u;

${t}

fn emitQuadSide(
  bot: u32, top: u32, a: u32, b: u32, n0: vec3<f32>, n1: vec3<f32>,
  flip: bool, entityId: u32, vCur: ptr<function, u32>, iCur: ptr<function, u32>,
) {
  let vb = *vCur;
  writeExtrusionSideFromCaps(vb, bot, top, a, b, n0, n1, entityId);
  *vCur = vb + 4u;
  let ib = *iCur;
  writeTri(ib + 0u, vb + 0u, vb + 1u, vb + 2u, flip);
  writeTri(ib + 3u, vb + 0u, vb + 2u, vb + 3u, flip);
  *iCur = ib + 6u;
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let localIdx = (wg.y * U.wx + wg.x) * 64u + li;
  if (localIdx >= U.count) { return; }
  let idx = U.baseIdx + localIdx;
  let b = idx * STRIDE;
  let kind = descs[b + 0u]; let entityId = descs[b + 1u];
  let vStart = descs[b + 2u]; let iStart = descs[b + 3u];
  let vBudget = descs[b + 4u]; let iBudget = descs[b + 5u];
  let depth = bitcast<f32>(descs[b + 6u]);
  let p0 = bitcast<f32>(descs[b + 8u]); let p1 = bitcast<f32>(descs[b + 9u]);
  let p2 = bitcast<f32>(descs[b + 10u]); let p3 = bitcast<f32>(descs[b + 11u]);

  let m = loadAffine(b + 16u);
  let flip = affineDet(m) < 0.0;
  let nBot = transformNorm(m, vec3<f32>(0.0, 0.0, -1.0));
  let nTop = transformNorm(m, vec3<f32>(0.0, 0.0, 1.0));
  var vCur = vStart; var iCur = iStart;

  if (kind == 0u || kind == 13u) {
    var c0: vec2<f32>; var c1: vec2<f32>; var c2: vec2<f32>; var c3: vec2<f32>;
    if (kind == 0u) {
      let hx = p0 * 0.5; let hy = p1 * 0.5;
      c0 = vec2<f32>(-hx, -hy); c1 = vec2<f32>(hx, -hy); c2 = vec2<f32>(hx, hy); c3 = vec2<f32>(-hx, hy);
    } else {
      let hy = p2 * 0.5; let cx = (min(0.0, p3) + max(p0, p3 + p1)) * 0.5;
      c0 = vec2<f32>(-cx, -hy); c1 = vec2<f32>(p0 - cx, -hy); c2 = vec2<f32>(p3 + p1 - cx, hy); c3 = vec2<f32>(p3 - cx, hy);
    }
    let botB = vCur; let topB = botB + 4u;
    writeVertex(botB + 0u, transformPos(m, vec3<f32>(c0.x, c0.y, 0.0)), nBot, entityId);
    writeVertex(botB + 1u, transformPos(m, vec3<f32>(c1.x, c1.y, 0.0)), nBot, entityId);
    writeVertex(botB + 2u, transformPos(m, vec3<f32>(c2.x, c2.y, 0.0)), nBot, entityId);
    writeVertex(botB + 3u, transformPos(m, vec3<f32>(c3.x, c3.y, 0.0)), nBot, entityId);
    writeVertex(topB + 0u, transformPos(m, vec3<f32>(c0.x, c0.y, depth)), nTop, entityId);
    writeVertex(topB + 1u, transformPos(m, vec3<f32>(c1.x, c1.y, depth)), nTop, entityId);
    writeVertex(topB + 2u, transformPos(m, vec3<f32>(c2.x, c2.y, depth)), nTop, entityId);
    writeVertex(topB + 3u, transformPos(m, vec3<f32>(c3.x, c3.y, depth)), nTop, entityId);
    vCur = topB + 4u;
    writeTri(iCur + 0u, botB, botB + 2u, botB + 1u, flip); writeTri(iCur + 3u, botB, botB + 3u, botB + 2u, flip);
    writeTri(iCur + 6u, topB, topB + 1u, topB + 2u, flip); writeTri(iCur + 9u, topB, topB + 2u, topB + 3u, flip);
    iCur = iCur + 12u;
    let e0 = c1 - c0; let e1 = c2 - c1; let e2 = c3 - c2; let e3 = c0 - c3;
    let l0 = max(length(e0), 1e-12); let l1 = max(length(e1), 1e-12);
    let l2 = max(length(e2), 1e-12); let l3 = max(length(e3), 1e-12);
    let n0 = transformNorm(m, vec3<f32>(e0.y / l0, -e0.x / l0, 0.0));
    let n1 = transformNorm(m, vec3<f32>(e1.y / l1, -e1.x / l1, 0.0));
    let n2 = transformNorm(m, vec3<f32>(e2.y / l2, -e2.x / l2, 0.0));
    let n3 = transformNorm(m, vec3<f32>(e3.y / l3, -e3.x / l3, 0.0));
    emitQuadSide(botB, topB, 0u, 1u, n0, n0, flip, entityId, &vCur, &iCur);
    emitQuadSide(botB, topB, 1u, 2u, n1, n1, flip, entityId, &vCur, &iCur);
    emitQuadSide(botB, topB, 2u, 3u, n2, n2, flip, entityId, &vCur, &iCur);
    emitQuadSide(botB, topB, 3u, 0u, n3, n3, flip, entityId, &vCur, &iCur);
  } else if (kind == 3u || kind == 5u) {
    let isEllipse = (kind == 5u);
    let rx = p0; let ry = select(p0, p1, isEllipse);
    let rawN = select(p1, p2, isEllipse);
    let maxN = vBudget / 6u;
    let n = select(36u, u32(min(max(floor(rawN + 0.5), 3.0), 65535.0)), rawN >= 1.0);
    if (n < 3u || n > maxN || iBudget < (2u * (n - 2u) + 2u * n) * 3u) { fallbackFlags[idx] = 1u; } else {
    let botB = vCur; let topB = vCur + n;
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let a = TAU * f32(i) / f32(n); let px = rx * cos(a); let py = ry * sin(a);
      writeVertex(botB + i, transformPos(m, vec3<f32>(px, py, 0.0)), nBot, entityId);
      writeVertex(topB + i, transformPos(m, vec3<f32>(px, py, depth)), nTop, entityId);
    }
    vCur = topB + n;
    for (var i: u32 = 1u; i + 1u < n; i = i + 1u) {
      writeTri(iCur + 0u, botB, botB + i + 1u, botB + i, flip);
      writeTri(iCur + 3u, topB, topB + i, topB + i + 1u, flip);
      iCur = iCur + 6u;
    }
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let j = select(i + 1u, 0u, i + 1u == n);
      let a0 = TAU * f32(i) / f32(n); let a1 = TAU * f32(j) / f32(n);
      let q0 = vec2<f32>(rx * cos(a0), ry * sin(a0)); let q1 = vec2<f32>(rx * cos(a1), ry * sin(a1));
      var n0: vec3<f32>; var n1: vec3<f32>;
      if (!isEllipse) {
        n0 = transformNorm(m, vec3<f32>(cos(a0), sin(a0), 0.0));
        n1 = transformNorm(m, vec3<f32>(cos(a1), sin(a1), 0.0));
      } else {
        let e = q1 - q0; let el = max(length(e), 1e-12);
        n0 = transformNorm(m, vec3<f32>(e.y / el, -e.x / el, 0.0)); n1 = n0;
      }
      emitQuadSide(botB, topB, i, j, n0, n1, flip, entityId, &vCur, &iCur);
    }
    }
  } else if (kind == 4u) {
    let rOut = p0; let rIn = p0 - p1;
    let maxN = vBudget / 12u;
    let n = select(36u, u32(min(max(floor(p2 + 0.5), 3.0), 65535.0)), p2 >= 1.0);
    if (n < 3u || n > maxN || rIn <= 0.0 || iBudget < 24u * n) { fallbackFlags[idx] = 1u; } else {
    let botOutB = vCur; let botInB = vCur + n; let topOutB = vCur + 2u * n; let topInB = vCur + 3u * n;
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let a = TAU * f32(i) / f32(n); let ca = cos(a); let sa = sin(a);
      writeVertex(botOutB + i, transformPos(m, vec3<f32>(rOut * ca, rOut * sa, 0.0)), nBot, entityId);
      writeVertex(botInB + i, transformPos(m, vec3<f32>(rIn * ca, rIn * sa, 0.0)), nBot, entityId);
      writeVertex(topOutB + i, transformPos(m, vec3<f32>(rOut * ca, rOut * sa, depth)), nTop, entityId);
      writeVertex(topInB + i, transformPos(m, vec3<f32>(rIn * ca, rIn * sa, depth)), nTop, entityId);
    }
    vCur = topInB + n;
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let j = select(i + 1u, 0u, i + 1u == n);
      writeTri(iCur + 0u, botOutB + i, botInB + i, botOutB + j, flip);
      writeTri(iCur + 3u, botOutB + j, botInB + i, botInB + j, flip);
      writeTri(iCur + 6u, topOutB + i, topOutB + j, topInB + i, flip);
      writeTri(iCur + 9u, topOutB + j, topInB + j, topInB + i, flip);
      iCur = iCur + 12u;
    }
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let j = select(i + 1u, 0u, i + 1u == n);
      let a0 = TAU * f32(i) / f32(n); let a1 = TAU * f32(j) / f32(n);
      let c0 = cos(a0); let s0 = sin(a0); let c1 = cos(a1); let s1 = sin(a1);
      emitQuadSide(botOutB, topOutB, i, j, transformNorm(m, vec3<f32>(c0, s0, 0.0)), transformNorm(m, vec3<f32>(c1, s1, 0.0)), flip, entityId, &vCur, &iCur);
      emitQuadSide(botInB, topInB, i, j, transformNorm(m, vec3<f32>(-c0, -s0, 0.0)), transformNorm(m, vec3<f32>(-c1, -s1, 0.0)), !flip, entityId, &vCur, &iCur);
    }
    }
  } else {
    fallbackFlags[idx] = 1u;
  }

  if (!extrusionTrianglesFaceForward(iStart, iCur)) {
    fallbackFlags[idx] = 1u;
    iCur = iStart;
  }
  let iEnd = iStart + iBudget;
  while (iCur + 3u <= iEnd) { writeTri(iCur, vStart, vStart, vStart, false); iCur = iCur + 3u; }
  let vEnd = vStart + vBudget;
  let zeroP = transformPos(m, vec3<f32>(0.0));
  while (vCur < vEnd) { writeVertex(vCur, zeroP, nTop, entityId); vCur = vCur + 1u; }
}
`,f=`
${n}

struct DispatchUniform {
  count: u32,
  wx: u32,
  baseIdx: u32,
  _p1: u32,
}

@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(3) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(4) var<storage, read_write> fallbackFlags: array<u32>;

const STRIDE: u32 = 32u;

${r(64)}

const SEAM_TOL: f32 = 1e-6;
const MAX_PARAM_POLY: u32 = 64u;

fn pushDedup(pts: ptr<function, array<vec2<f32>, 64>>, n: ptr<function, u32>, pt: vec2<f32>, overflow: ptr<function, bool>) {
  let cnt = *n;
  if (cnt > 0u) {
    let prev = (*pts)[cnt - 1u];
    if (abs(prev.x - pt.x) <= SEAM_TOL && abs(prev.y - pt.y) <= SEAM_TOL) { return; }
  }
  if (cnt >= MAX_PARAM_POLY) { *overflow = true; return; }
  (*pts)[cnt] = pt;
  *n = cnt + 1u;
}

fn pushArc(pts: ptr<function, array<vec2<f32>, 64>>, n: ptr<function, u32>,
           cx: f32, cy: f32, r: f32, a0: f32, a1: f32, segs: u32, overflow: ptr<function, bool>) {
  let s = max(segs, 1u);
  for (var i: u32 = 0u; i <= s; i = i + 1u) {
    let t = f32(i) / f32(s);
    let a = a0 + (a1 - a0) * t;
    pushDedup(pts, n, vec2<f32>(cx + r * cos(a), cy + r * sin(a)), overflow);
  }
}

// Metal can return zero for atan2(±radius, 0) on a fillet tangent.
// Use the exact angle on the vertical axis so the arc follows the intended quadrant.
fn atan2Axis(y: f32, x: f32) -> f32 {
  if (x == 0.0 && y != 0.0) { return select(-HALF_PI, HALF_PI, y >= 0.0); }
  return atan2(y, x);
}

fn roundCorner(pts: ptr<function, array<vec2<f32>, 64>>, n: ptr<function, u32>,
               prev: vec2<f32>, corner: vec2<f32>, next: vec2<f32>, r: f32, segs: u32, overflow: ptr<function, bool>) {
  if (r <= 1e-9) { pushDedup(pts, n, corner, overflow); return; }
  let ein = corner - prev;
  let eout = next - corner;
  let einN = length(ein);
  let eoutN = length(eout);
  if (einN <= 1e-12 || eoutN <= 1e-12 || einN < r || eoutN < r || abs(ein.x * eout.y - ein.y * eout.x) <= 1e-12 * einN * eoutN) {
    pushDedup(pts, n, corner, overflow); return;
  }
  let uin = ein / einN;
  let uout = eout / eoutN;
  let tIn = corner - uin * r;
  let tOut = corner + uout * r;
  let ctr = corner - uin * r + uout * r;
  let a0 = atan2Axis(tIn.y - ctr.y, tIn.x - ctr.x);
  var a1 = atan2Axis(tOut.y - ctr.y, tOut.x - ctr.x);
  if (a1 - a0 > PI) { a1 = a1 - TAU; }
  if (a0 - a1 > PI) { a1 = a1 + TAU; }
  pushArc(pts, n, ctr.x, ctr.y, r, a0, a1, segs, overflow);
}

fn buildRoundedRect(pts: ptr<function, array<vec2<f32>, 64>>,
                    hx: f32, hy: f32, radius: f32, segs: u32, overflow: ptr<function, bool>) -> u32 {
  var n: u32 = 0u;
  if (radius <= 1e-9) {
    (*pts)[0u] = vec2<f32>(-hx, -hy);
    (*pts)[1u] = vec2<f32>(hx, -hy);
    (*pts)[2u] = vec2<f32>(hx, hy);
    (*pts)[3u] = vec2<f32>(-hx, hy);
    return 4u;
  }
  let r = min(radius, min(hx, hy));
  pushArc(pts, &n, hx - r, -hy + r, r, -HALF_PI, 0.0, segs, overflow);
  pushArc(pts, &n, hx - r, hy - r, r, 0.0, HALF_PI, segs, overflow);
  pushArc(pts, &n, -hx + r, hy - r, r, HALF_PI, PI, segs, overflow);
  pushArc(pts, &n, -hx + r, -hy + r, r, PI, PI + HALF_PI, segs, overflow);
  if (n >= 2u && abs((*pts)[0u].x - (*pts)[n - 1u].x) <= SEAM_TOL && abs((*pts)[0u].y - (*pts)[n - 1u].y) <= SEAM_TOL) {
    n = n - 1u;
  }
  return n;
}

fn centerAndEnsureCcw(pts: ptr<function, array<vec2<f32>, 64>>, n: u32) -> f32 {
  if (n < 3u) { return 0.0; }
  var mn = (*pts)[0u];
  var mx = mn;
  for (var i: u32 = 1u; i < n; i = i + 1u) {
    mn = min(mn, (*pts)[i]);
    mx = max(mx, (*pts)[i]);
  }
  let ctr = (mn + mx) * 0.5;
  for (var i: u32 = 0u; i < n; i = i + 1u) {
    (*pts)[i] = (*pts)[i] - ctr;
  }
  var area2: f32 = 0.0;
  for (var i: u32 = 0u; i < n; i = i + 1u) {
    let j = select(i + 1u, 0u, i + 1u == n);
    area2 = area2 + ((*pts)[i].x * (*pts)[j].y - (*pts)[j].x * (*pts)[i].y);
  }
  if (area2 < 0.0) {
    for (var i: u32 = 0u; i < n / 2u; i = i + 1u) {
      let tmp = (*pts)[i];
      (*pts)[i] = (*pts)[n - 1u - i];
      (*pts)[n - 1u - i] = tmp;
    }
    area2 = -area2;
  }
  return area2;
}

fn emitSideRing(pts: ptr<function, array<vec2<f32>, 64>>, n: u32,
                bot: u32, top: u32, m: Affine3x4, flip: bool, entityId: u32,
                smoothRadial: bool, isHole: bool,
                vCur: ptr<function, u32>, iCur: ptr<function, u32>) {
  let signOut = select(1.0, -1.0, isHole);
  var cx: f32 = 0.0;
  var cy: f32 = 0.0;
  if (smoothRadial && n > 0u) {
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      cx = cx + (*pts)[i].x;
      cy = cy + (*pts)[i].y;
    }
    cx = cx / f32(n);
    cy = cy / f32(n);
  }
  for (var i: u32 = 0u; i < n; i = i + 1u) {
    let j = select(i + 1u, 0u, i + 1u == n);
    let p0 = (*pts)[i];
    let p1 = (*pts)[j];
    let e = p1 - p0;
    let elen = length(e);
    var n0Loc = vec3<f32>(0.0, 0.0, 1.0);
    var n1Loc = n0Loc;
    if (smoothRadial) {
      let r0 = vec2<f32>(p0.x - cx, p0.y - cy);
      let r1 = vec2<f32>(p1.x - cx, p1.y - cy);
      let l0 = length(r0);
      let l1 = length(r1);
      n0Loc = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(r0.x / l0 * signOut, r0.y / l0 * signOut, 0.0), l0 > 1e-12);
      n1Loc = select(vec3<f32>(1.0, 0.0, 0.0), vec3<f32>(r1.x / l1 * signOut, r1.y / l1 * signOut, 0.0), l1 > 1e-12);
    } else if (elen > 1e-10) {
      n0Loc = vec3<f32>(e.y / elen * signOut, -e.x / elen * signOut, 0.0);
      n1Loc = n0Loc;
    }
    let n0 = transformNorm(m, n0Loc);
    let n1 = transformNorm(m, n1Loc);
    let vBase = *vCur;
    writeExtrusionSideFromCaps(vBase, bot, top, i, j, n0, n1, entityId);
    *vCur = vBase + 4u;
    let wFlip = flip != isHole;
    let iBase = *iCur;
    if (elen > 1e-10) {
      writeTri(iBase + 0u, vBase + 0u, vBase + 1u, vBase + 2u, wFlip);
      writeTri(iBase + 3u, vBase + 0u, vBase + 2u, vBase + 3u, wFlip);
    } else {
      writeTri(iBase + 0u, vBase, vBase, vBase, false);
      writeTri(iBase + 3u, vBase, vBase, vBase, false);
    }
    *iCur = iBase + 6u;
  }
}


fn roundSegs(raw: f32) -> u32 {
  let r = select(6.0, raw, raw >= 0.5);
  return u32(min(max(floor(r + 0.5), 1.0), f32(MAX_PARAM_POLY)));
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let localIdx = (wg.y * U.wx + wg.x) * 64u + li;
  if (localIdx >= U.count) { return; }
  let idx = U.baseIdx + localIdx;

  let b = idx * STRIDE;
  let kind = descs[b + 0u];
  let entityId = descs[b + 1u];
  let vStart = descs[b + 2u];
  let iStart = descs[b + 3u];
  let vBudget = descs[b + 4u];
  let iBudget = descs[b + 5u];
  let depth = bitcast<f32>(descs[b + 6u]);
  let flags = descs[b + 7u];
  let p0 = bitcast<f32>(descs[b + 8u]);
  let p1 = bitcast<f32>(descs[b + 9u]);
  let p2 = bitcast<f32>(descs[b + 10u]);
  let p3 = bitcast<f32>(descs[b + 11u]);
  let p4 = bitcast<f32>(descs[b + 12u]);
  let p5 = bitcast<f32>(descs[b + 13u]);
  let p6 = bitcast<f32>(descs[b + 14u]);
  let p7 = bitcast<f32>(descs[b + 15u]);

  let m = loadAffine(b + 16u);
  let flip = affineDet(m) < 0.0;
  let nBot = transformNorm(m, vec3<f32>(0.0, 0.0, -1.0));
  let nTop = transformNorm(m, vec3<f32>(0.0, 0.0, 1.0));

  var vCur = vStart;
  var iCur = iStart;
  var pts: array<vec2<f32>, 64>;
  var innerPts: array<vec2<f32>, 64>;
  var n: u32 = 0u;
  var nInner: u32 = 0u;
  var isConvex = false;
  var overflow = false;
  let smoothRadial = (flags & 1u) != 0u;

  if (kind == 1u) {
    let hx = p0 * 0.5; let hy = p1 * 0.5;
    let ihx = hx - p2; let ihy = hy - p2;
    let segs = roundSegs(p5);
    let rOut = min(max(p4, 0.0), min(hx, hy));
    let rIn = min(max(p3, 0.0), min(ihx, ihy));
    if (ihx <= 1e-12 || ihy <= 1e-12) {
      overflow = true;
    } else if (rOut <= 1e-9 && rIn <= 1e-9) {
      pts[0u] = vec2<f32>(-hx, -hy); pts[1u] = vec2<f32>(hx, -hy);
      pts[2u] = vec2<f32>(hx, hy);   pts[3u] = vec2<f32>(-hx, hy);
      innerPts[0u] = vec2<f32>(-ihx, -ihy); innerPts[1u] = vec2<f32>(ihx, -ihy);
      innerPts[2u] = vec2<f32>(ihx, ihy);   innerPts[3u] = vec2<f32>(-ihx, ihy);
      n = 4u; nInner = 4u;
    } else if (4u * (segs + 1u) > MAX_PARAM_POLY) {
      overflow = true;
    } else {
      var k: u32 = 0u;
      for (var c: u32 = 0u; c < 4u; c = c + 1u) {
        let a0 = -HALF_PI + f32(c) * HALF_PI;
        let sx = select(-1.0, 1.0, c == 0u || c == 1u);
        let sy = select(-1.0, 1.0, c == 1u || c == 2u);
        let ocx = sx * (hx - rOut); let ocy = sy * (hy - rOut);
        let icx = sx * (ihx - rIn); let icy = sy * (ihy - rIn);
        for (var s: u32 = 0u; s <= segs; s = s + 1u) {
          let a = a0 + HALF_PI * (f32(s) / f32(segs));
          pts[k] = vec2<f32>(ocx + rOut * cos(a), ocy + rOut * sin(a));
          innerPts[k] = vec2<f32>(icx + rIn * cos(a), icy + rIn * sin(a));
          k = k + 1u;
        }
      }
      n = k; nInner = k;
    }
  } else if (kind == 2u) {
    n = buildRoundedRect(&pts, p0 * 0.5, p1 * 0.5, p2, roundSegs(p3), &overflow);
    isConvex = true;
  } else if (kind == 6u) {
    let hw = p0 * 0.5; let hd = p1 * 0.5; let hweb = p2 * 0.5;
    let fb = -hd + p3; let ft = hd - p3;
    var sharp: array<vec2<f32>, 12> = array<vec2<f32>, 12>(
      vec2<f32>(-hw, -hd), vec2<f32>(hw, -hd), vec2<f32>(hw, fb), vec2<f32>(hweb, fb),
      vec2<f32>(hweb, ft), vec2<f32>(hw, ft),  vec2<f32>(hw, hd), vec2<f32>(-hw, hd),
      vec2<f32>(-hw, ft),  vec2<f32>(-hweb, ft), vec2<f32>(-hweb, fb), vec2<f32>(-hw, fb),
    );
    let segs = roundSegs(p5);
    for (var i: u32 = 0u; i < 12u; i = i + 1u) {
      let r = select(0.0, p4, i == 3u || i == 4u || i == 9u || i == 10u);
      roundCorner(&pts, &n, sharp[(i + 11u) % 12u], sharp[i], sharp[(i + 1u) % 12u], r, segs, &overflow);
    }
    if (n > 1u && abs(pts[0u].x - pts[n - 1u].x) <= SEAM_TOL && abs(pts[0u].y - pts[n - 1u].y) <= SEAM_TOL) { n = n - 1u; }
  } else if (kind == 7u) {
    let hb = p0 * 0.5; let hd = p1 * 0.5; let hweb = p2 * 0.5; let ht = p4 * 0.5;
    let fb = -hd + p3; let ft = hd - p5;
    pts[0u] = vec2<f32>(-hb, -hd); pts[1u] = vec2<f32>(hb, -hd); pts[2u] = vec2<f32>(hb, fb);
    pts[3u] = vec2<f32>(hweb, fb); pts[4u] = vec2<f32>(hweb, ft); pts[5u] = vec2<f32>(ht, ft);
    pts[6u] = vec2<f32>(ht, hd);   pts[7u] = vec2<f32>(-ht, hd); pts[8u] = vec2<f32>(-ht, ft);
    pts[9u] = vec2<f32>(-hweb, ft); pts[10u] = vec2<f32>(-hweb, fb); pts[11u] = vec2<f32>(-hb, fb);
    n = 12u;
  } else if (kind == 8u) {
    let d = p0; let w = p1; let t = p2; let rf = p3; let re = p4; let segs = roundSegs(p5);
    pushDedup(&pts, &n, vec2<f32>(0.0, 0.0), &overflow);
    pushDedup(&pts, &n, vec2<f32>(w, 0.0), &overflow);
    if (re > 1e-9) { pushArc(&pts, &n, w - re, t - re, re, 0.0, HALF_PI, segs, &overflow); } else { pushDedup(&pts, &n, vec2<f32>(w, t), &overflow); }
    if (rf > 1e-9) { pushArc(&pts, &n, t + rf, t + rf, rf, 1.5 * PI, PI, segs, &overflow); } else { pushDedup(&pts, &n, vec2<f32>(t, t), &overflow); }
    if (re > 1e-9) { pushArc(&pts, &n, t - re, d - re, re, 0.0, HALF_PI, segs, &overflow); } else { pushDedup(&pts, &n, vec2<f32>(t, d), &overflow); }
    pushDedup(&pts, &n, vec2<f32>(0.0, d), &overflow);
    if (centerAndEnsureCcw(&pts, n) <= 1e-12) { overflow = true; }
  } else if (kind == 9u) {
    let hd = p0 * 0.5; let fw = p1; let wt = p2; let ft = p3; let rf = p4; let re = p5; let segs = roundSegs(p6);
    var sharp: array<vec2<f32>, 8> = array<vec2<f32>, 8>(
      vec2<f32>(0.0, -hd), vec2<f32>(fw, -hd), vec2<f32>(fw, -hd + ft), vec2<f32>(wt, -hd + ft),
      vec2<f32>(wt, hd - ft), vec2<f32>(fw, hd - ft), vec2<f32>(fw, hd), vec2<f32>(0.0, hd),
    );
    for (var i: u32 = 0u; i < 8u; i = i + 1u) {
      let r = select(select(0.0, rf, i == 3u || i == 4u), re, i == 2u || i == 5u);
      roundCorner(&pts, &n, sharp[(i + 7u) % 8u], sharp[i], sharp[(i + 1u) % 8u], r, segs, &overflow);
    }
    if (n > 1u && abs(pts[0u].x - pts[n - 1u].x) <= SEAM_TOL && abs(pts[0u].y - pts[n - 1u].y) <= SEAM_TOL) { n = n - 1u; }
    if (centerAndEnsureCcw(&pts, n) <= 1e-12) { overflow = true; }
  } else if (kind == 10u) {
    let d = p0; let hf = p1 * 0.5; let hw = p2 * 0.5; let ftf = d - p3; let segs = roundSegs(p7);
    var sharp: array<vec2<f32>, 8> = array<vec2<f32>, 8>(
      vec2<f32>(-hw, 0.0), vec2<f32>(-hw, ftf), vec2<f32>(-hf, ftf), vec2<f32>(-hf, d),
      vec2<f32>(hf, d),    vec2<f32>(hf, ftf),  vec2<f32>(hw, ftf),  vec2<f32>(hw, 0.0),
    );
    for (var i: u32 = 0u; i < 8u; i = i + 1u) {
      var r = 0.0;
      if (i == 0u || i == 7u) { r = p6; }
      else if (i == 1u || i == 6u) { r = p4; }
      else if (i == 2u || i == 5u) { r = p5; }
      roundCorner(&pts, &n, sharp[(i + 7u) % 8u], sharp[i], sharp[(i + 1u) % 8u], r, segs, &overflow);
    }
    if (n > 1u && abs(pts[0u].x - pts[n - 1u].x) <= SEAM_TOL && abs(pts[0u].y - pts[n - 1u].y) <= SEAM_TOL) { n = n - 1u; }
    if (centerAndEnsureCcw(&pts, n) <= 1e-12) { overflow = true; }
  } else if (kind == 11u) {
    let hd = p0 * 0.5; let w = p1; let t = p2; let g = p3;
    pts[0u] = vec2<f32>(0.0, -hd);       pts[1u] = vec2<f32>(w, -hd);         pts[2u] = vec2<f32>(w, -hd + g);
    pts[3u] = vec2<f32>(w - t, -hd + g); pts[4u] = vec2<f32>(w - t, -hd + t); pts[5u] = vec2<f32>(t, -hd + t);
    pts[6u] = vec2<f32>(t, hd - t);      pts[7u] = vec2<f32>(w - t, hd - t);  pts[8u] = vec2<f32>(w - t, hd - g);
    pts[9u] = vec2<f32>(w, hd - g);      pts[10u] = vec2<f32>(w, hd);         pts[11u] = vec2<f32>(0.0, hd);
    n = 12u;
    if (centerAndEnsureCcw(&pts, n) <= 1e-12) { overflow = true; }
  } else if (kind == 12u) {
    let hd = p0 * 0.5; let fw = p1; let hw = p2 * 0.5; let ft = p3;
    pts[0u] = vec2<f32>(-hw - fw, -hd);      pts[1u] = vec2<f32>(hw, -hd);
    pts[2u] = vec2<f32>(hw, hd - ft);        pts[3u] = vec2<f32>(hw + fw, hd - ft);
    pts[4u] = vec2<f32>(hw + fw, hd);        pts[5u] = vec2<f32>(-hw, hd);
    pts[6u] = vec2<f32>(-hw, -hd + ft);      pts[7u] = vec2<f32>(-hw - fw, -hd + ft);
    n = 8u;
    if (centerAndEnsureCcw(&pts, n) <= 1e-12) { overflow = true; }
  } else {
    overflow = true;
  }

  let budgetOk = select(
    n >= 3u && 6u * n <= vBudget && (2u * (n - 2u) + 2u * n) * 3u <= iBudget,
    n >= 3u && nInner == n && 12u * n <= vBudget && 24u * n <= iBudget,
    nInner > 0u,
  );

  if (overflow || !budgetOk) {
    fallbackFlags[idx] = 1u;
  } else if (nInner > 0u) {
    let botOutBase = vCur;
    for (var i: u32 = 0u; i < n; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(pts[i].x, pts[i].y, 0.0)), nBot, entityId); vCur = vCur + 1u; }
    let botInBase = vCur;
    for (var i: u32 = 0u; i < nInner; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(innerPts[i].x, innerPts[i].y, 0.0)), nBot, entityId); vCur = vCur + 1u; }
    let topOutBase = vCur;
    for (var i: u32 = 0u; i < n; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(pts[i].x, pts[i].y, depth)), nTop, entityId); vCur = vCur + 1u; }
    let topInBase = vCur;
    for (var i: u32 = 0u; i < nInner; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(innerPts[i].x, innerPts[i].y, depth)), nTop, entityId); vCur = vCur + 1u; }
    for (var i: u32 = 0u; i < n; i = i + 1u) {
      let j = select(i + 1u, 0u, i + 1u == n);
      writeTri(iCur, botOutBase + i, botInBase + i, botOutBase + j, flip); iCur = iCur + 3u;
      writeTri(iCur, botOutBase + j, botInBase + i, botInBase + j, flip);  iCur = iCur + 3u;
      writeTri(iCur, topOutBase + i, topOutBase + j, topInBase + i, flip); iCur = iCur + 3u;
      writeTri(iCur, topOutBase + j, topInBase + j, topInBase + i, flip);  iCur = iCur + 3u;
    }
    emitSideRing(&pts, n, botOutBase, topOutBase, m, flip, entityId, smoothRadial, false, &vCur, &iCur);
    emitSideRing(&innerPts, nInner, botInBase, topInBase, m, flip, entityId, smoothRadial, true, &vCur, &iCur);
  } else {
    let botBase = vCur;
    for (var i: u32 = 0u; i < n; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(pts[i].x, pts[i].y, 0.0)), nBot, entityId); vCur = vCur + 1u; }
    let topBase = vCur;
    for (var i: u32 = 0u; i < n; i = i + 1u) { writeVertex(vCur, transformPos(m, vec3<f32>(pts[i].x, pts[i].y, depth)), nTop, entityId); vCur = vCur + 1u; }
    var capOk = true;
    if (isConvex) {
      for (var i: u32 = 1u; i + 1u < n; i = i + 1u) {
        writeTri(iCur, botBase, botBase + i + 1u, botBase + i, flip); iCur = iCur + 3u;
        writeTri(iCur, topBase, topBase + i, topBase + i + 1u, flip); iCur = iCur + 3u;
      }
    } else {
      var ring: array<u32, 64>;
      for (var i: u32 = 0u; i < n; i = i + 1u) { ring[i] = i; }
      let triCnt = earClipEmitCaps(&pts, &ring, n, botBase, topBase, flip, &iCur);
      if (triCnt + 2u != n) { capOk = false; fallbackFlags[idx] = 1u; iCur = iStart; }
    }
    if (capOk) {
      emitSideRing(&pts, n, botBase, topBase, m, flip, entityId, smoothRadial, false, &vCur, &iCur);
    }
  }

  if (!extrusionTrianglesFaceForward(iStart, iCur)) {
    fallbackFlags[idx] = 1u;
    iCur = iStart;
  }
  let iEnd = iStart + iBudget;
  while (iCur + 3u <= iEnd) { writeTri(iCur, vStart, vStart, vStart, false); iCur = iCur + 3u; }
  let vEnd = vStart + vBudget;
  let zeroP = transformPos(m, vec3<f32>(0.0));
  while (vCur < vEnd) { writeVertex(vCur, zeroP, nTop, entityId); vCur = vCur + 1u; }
}
`;function p(e){let t=Math.ceil(Math.max(e,1)/64),n=Math.min(t,65535);return[n,Math.ceil(t/n)]}function m(e,t){if(!t||!e.features?.has(`timestamp-query`))return null;let n=e.createQuerySet({type:`timestamp`,count:2}),r;try{r=e.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});let t=e.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});return{querySet:n,resolveBuf:r,readBuf:t}}catch(e){throw r?.destroy(),n.destroy(),e}}function h(e){e&&(e.querySet.destroy(),e.resolveBuf.destroy(),e.readBuf.destroy())}async function g(e){if(!e)return null;try{await e.readBuf.mapAsync(GPUMapMode.READ);let t=new BigUint64Array(e.readBuf.getMappedRange().slice(0));return e.readBuf.unmap(),t[1]>=t[0]?Number(t[1]-t[0])/1e6:0}catch{return null}finally{h(e)}}function _(e,t,n){let r=e.limits?.maxStorageBufferBindingSize;if(typeof r==`number`&&r>0&&t>r)throw RangeError(`${n} (${t} B) exceeds device maxStorageBufferBindingSize (${r} B)`)}function v(e,t,n){let r=typeof e.pushErrorScope==`function`&&typeof e.popErrorScope==`function`;r&&(e.pushErrorScope(`out-of-memory`),e.pushErrorScope(`internal`),e.pushErrorScope(`validation`));let i;try{i=t()}catch(t){if(r){let t=e=>null;e.popErrorScope().catch(t),e.popErrorScope().catch(t),e.popErrorScope().catch(t)}throw t}if(!r)return{value:i,ready:Promise.resolve(null)};let a=e=>({message:e instanceof Error?e.message:String(e)}),o=e.popErrorScope().catch(a),s=e.popErrorScope().catch(a),c=e.popErrorScope().catch(a),l=Promise.all([c,s,o]).then(([e,t,r])=>{let a=e??t??r??null;return a&&n?.(i),a});return{value:i,ready:l}}var y=`
${n}

struct DispatchUniform {
  count: u32,
  wx: u32,
  baseIdx: u32,
  _p1: u32,
}

@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read> contourPts: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read> holeMeta: array<vec2<u32>>;
@group(0) @binding(4) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(5) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(6) var<storage, read_write> fallbackFlags: array<u32>;

const STRIDE: u32 = 36u;
const MAX_REV_POLY: u32 = 64u;
const MAX_HOLES: u32 = 16u;

${a(64,16,!1)}
${i(64)}

fn sinPrecise(t: f32) -> f32 {
  if (abs(t) > TAU) { return sin(t); }
  // The WGSL sin accuracy allowance can move a revolved extremum past
  // the mesh bounds tolerance (observed on SwiftShader, #12952).
  // Fold a turn to [-pi/2, pi/2] before evaluating the degree-11 sine.
  let a = t - TAU * round(t / TAU);
  let x = select(a, sign(a) * (0.5 * TAU - abs(a)), abs(a) > 0.25 * TAU);
  let x2 = x * x;
  return x * (1.0 + x2 * (-0.1666666667 + x2 * (0.0083333333 + x2 *
    (-0.0001984127 + x2 * (0.0000027557 - x2 * 0.0000000251)))));
}

fn revolvePt(p2: vec2<f32>, axisLoc: vec3<f32>, k: vec3<f32>, sinT: f32, oneMinusCosT: f32) -> vec3<f32> {
  let p = vec3<f32>(p2.x, p2.y, 0.0);
  let v = p - axisLoc;
  let dv = cross(k, v) * sinT + (k * dot(k, v) - v) * oneMinusCosT;
  return p + dv;
}

fn emitFlatTri(
  p0: vec3<f32>, p1: vec3<f32>, p2: vec3<f32>,
  m: Affine3x4, flip: bool, entityId: u32,
  vCur: ptr<function, u32>, iCur: ptr<function, u32>,
) {
  let w0 = transformPos(m, p0);
  let w1 = transformPos(m, p1);
  let w2 = transformPos(m, p2);
  let a = w0;
  let b = select(w1, w2, flip);
  let c = select(w2, w1, flip);
  let cr = cross(b - a, c - a);
  let l = length(cr);
  let n = select(vec3<f32>(0.0, 0.0, 1.0), cr / l, l > 1e-18);
  let vb = *vCur;
  writeVertex(vb + 0u, a, n, entityId);
  writeVertex(vb + 1u, b, n, entityId);
  writeVertex(vb + 2u, c, n, entityId);
  *vCur = vb + 3u;
  let ib = *iCur;
  outIndices[ib + 0u] = vb + 0u;
  outIndices[ib + 1u] = vb + 1u;
  outIndices[ib + 2u] = vb + 2u;
  *iCur = ib + 3u;
}

fn signedArea2(pts: ptr<function, array<vec2<f32>, 64>>, start: u32, cnt: u32) -> f32 {
  var a: f32 = 0.0;
  for (var i: u32 = 0u; i < cnt; i = i + 1u) {
    let j = select(i + 1u, 0u, i + 1u == cnt);
    let p0 = (*pts)[start + i];
    let p1 = (*pts)[start + j];
    a = a + (p0.x * p1.y - p1.x * p0.y);
  }
  return a;
}

fn reverseRange(pts: ptr<function, array<vec2<f32>, 64>>, start: u32, cnt: u32) {
  for (var i: u32 = 0u; i < cnt / 2u; i = i + 1u) {
    let tmp = (*pts)[start + i];
    (*pts)[start + i] = (*pts)[start + cnt - 1u - i];
    (*pts)[start + cnt - 1u - i] = tmp;
  }
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let localIdx = (wg.y * U.wx + wg.x) * 64u + li;
  if (localIdx >= U.count) { return; }
  let idx = U.baseIdx + localIdx;

  let b = idx * STRIDE;
  let entityId = descs[b + 0u];
  let ptOffset = descs[b + 1u];
  let outerCount = descs[b + 2u];
  let holeMetaOffset = descs[b + 3u];
  let holeCount = descs[b + 4u];
  let segments = descs[b + 5u];
  let flags = descs[b + 6u]; // bit 0: fullCircle
  let vStart = descs[b + 7u];
  let iStart = descs[b + 8u];
  let vBudget = descs[b + 9u];
  let iBudget = descs[b + 10u];
  let angle = bitcast<f32>(descs[b + 11u]);

  let axisLoc = vec3<f32>(bitcast<f32>(descs[b + 12u]), bitcast<f32>(descs[b + 13u]), bitcast<f32>(descs[b + 14u]));
  let k = vec3<f32>(bitcast<f32>(descs[b + 16u]), bitcast<f32>(descs[b + 17u]), bitcast<f32>(descs[b + 18u]));
  let m = loadAffine(b + 20u);
  let flip = affineDet(m) < 0.0;
  let fullCircle = (flags & 1u) != 0u;

  var invalid = outerCount < 3u || outerCount > MAX_REV_POLY || holeCount > MAX_HOLES || segments < 3u;
  var pts: array<vec2<f32>, 64>;
  var totalPts: u32 = 0u;
  if (!invalid) {
    for (var i: u32 = 0u; i < outerCount; i = i + 1u) {
      pts[totalPts] = contourPts[ptOffset + i];
      totalPts = totalPts + 1u;
    }
    if (signedArea2(&pts, 0u, outerCount) < 0.0) { reverseRange(&pts, 0u, outerCount); }
  }

  var hStarts: array<u32, 16>;
  var hCounts: array<u32, 16>;
  let hc = select(0u, holeCount, !invalid);
  for (var h: u32 = 0u; h < hc; h = h + 1u) {
    let hm = holeMeta[holeMetaOffset + h];
    if (hm.y < 3u || totalPts + hm.y > MAX_REV_POLY) { invalid = true; break; }
    hStarts[h] = totalPts;
    hCounts[h] = hm.y;
    for (var i: u32 = 0u; i < hm.y; i = i + 1u) {
      pts[totalPts] = contourPts[hm.x + i];
      totalPts = totalPts + 1u;
    }
    if (signedArea2(&pts, hStarts[h], hm.y) > 0.0) { reverseRange(&pts, hStarts[h], hm.y); }
  }

  let bridgedPts = totalPts + select(2u * hc, 0u, fullCircle);
  if (!invalid && !fullCircle && bridgedPts > MAX_REV_POLY) { invalid = true; }
  let capTriPair = select(0u, 2u * (bridgedPts - 2u), !fullCircle && bridgedPts >= 3u);
  let needTris = segments * totalPts * 2u + capTriPair;
  if (invalid || needTris * 3u > vBudget || needTris * 3u > iBudget) { invalid = true; }

  var vCur = vStart;
  var iCur = iStart;

  if (invalid) {
    fallbackFlags[idx] = 1u;
  } else {
    let turn = select(select(-1.0, 1.0, angle >= 0.0), 1.0, fullCircle);
    var senseSum: f32 = 0.0;
    for (var i: u32 = 0u; i < outerCount; i = i + 1u) {
      let vx = pts[i].x - axisLoc.x;
      let vy = pts[i].y - axisLoc.y;
      senseSum = senseSum + (k.x * vy - k.y * vx);
    }
    let alongZ = (turn * senseSum) >= 0.0;
    let totalRings = 1u + hc;

    for (var step: u32 = 0u; step < segments; step = step + 1u) {
      let t0 = select(angle * f32(step) / f32(segments), TAU * f32(step) / f32(segments), fullCircle);
      let nextStep = select(step + 1u, (step + 1u) % segments, fullCircle);
      let t1 = select(angle * f32(nextStep) / f32(segments), TAU * f32(nextStep) / f32(segments), fullCircle);
      let s0 = sinPrecise(t0); let sh0 = sinPrecise(t0 * 0.5); let omc0 = 2.0 * sh0 * sh0;
      let s1 = sinPrecise(t1); let sh1 = sinPrecise(t1 * 0.5); let omc1 = 2.0 * sh1 * sh1;

      for (var rIdx: u32 = 0u; rIdx < totalRings; rIdx = rIdx + 1u) {
        var rStart: u32 = 0u;
        var rCnt: u32 = outerCount;
        if (rIdx > 0u) {
          rStart = hStarts[rIdx - 1u];
          rCnt = hCounts[rIdx - 1u];
        }
        let wFlip = flip != (!alongZ);
        for (var j: u32 = 0u; j < rCnt; j = j + 1u) {
          let jn = select(j + 1u, 0u, j + 1u == rCnt);
          let q0 = pts[rStart + j];
          let q1 = pts[rStart + jn];
          if (dot(q1 - q0, q1 - q0) <= 1e-18) { continue; }
          let p00 = revolvePt(q0, axisLoc, k, s0, omc0);
          let p10 = revolvePt(q1, axisLoc, k, s0, omc0);
          let p11 = revolvePt(q1, axisLoc, k, s1, omc1);
          let p01 = revolvePt(q0, axisLoc, k, s1, omc1);
          emitFlatTri(p00, p10, p11, m, wFlip, entityId, &vCur, &iCur);
          emitFlatTri(p00, p11, p01, m, wFlip, entityId, &vCur, &iCur);
        }
      }
    }

    if (!fullCircle) {
      var ring: array<u32, 64>;
      for (var i: u32 = 0u; i < outerCount; i = i + 1u) { ring[i] = i; }
      var ringLen = outerCount;
      var capTris: array<u32, 192>;
      var capOk = bridgeHolesIntoRing(&pts, &ring, &ringLen, &hStarts, &hCounts, hc);
      var triCnt: u32 = 0u;
      if (capOk) {
        triCnt = earClipCcw(&pts, &ring, ringLen, &capTris);
        capOk = (triCnt + 2u == ringLen);
      }
      if (!capOk) {
        fallbackFlags[idx] = 1u;
        vCur = vStart;
        iCur = iStart;
      } else {
        let sEnd = sinPrecise(angle); let shEnd = sinPrecise(angle * 0.5); let omcEnd = 2.0 * shEnd * shEnd;
        for (var t: u32 = 0u; t < triCnt; t = t + 1u) {
          let a = pts[capTris[t * 3u + 0u]];
          let c1 = pts[capTris[t * 3u + 1u]];
          let c2 = pts[capTris[t * 3u + 2u]];
          let sA = vec3<f32>(a.x, a.y, 0.0);
          let sB = vec3<f32>(c1.x, c1.y, 0.0);
          let sC = vec3<f32>(c2.x, c2.y, 0.0);
          let eA = revolvePt(a, axisLoc, k, sEnd, omcEnd);
          let eB = revolvePt(c1, axisLoc, k, sEnd, omcEnd);
          let eC = revolvePt(c2, axisLoc, k, sEnd, omcEnd);
          emitFlatTri(sA, sC, sB, m, flip != (!alongZ), entityId, &vCur, &iCur);
          emitFlatTri(eA, eB, eC, m, flip != (!alongZ), entityId, &vCur, &iCur);
        }
      }
    }
  }

  let iEnd = iStart + iBudget;
  while (iCur + 3u <= iEnd) {
    writeTri(iCur, vStart, vStart, vStart, false);
    iCur = iCur + 3u;
  }
  let vEnd = vStart + vBudget;
  let zeroP = transformPos(m, vec3<f32>(0.0));
  while (vCur < vEnd) {
    writeVertex(vCur, zeroP, vec3<f32>(0.0, 0.0, 1.0), entityId);
    vCur = vCur + 1u;
  }
}
`,b=`
${n}

struct DispatchUniform {
  count: u32,
  wx: u32,
  baseIdx: u32,
  _p1: u32,
}

struct SweepFrame3D {
  pos: vec4<f32>,
  perp1: vec4<f32>,
  perp2: vec4<f32>,
}

@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read> contourPts: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read> holeMeta: array<vec2<u32>>;
@group(0) @binding(4) var<storage, read> frames: array<SweepFrame3D>;
@group(0) @binding(5) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(6) var<storage, read_write> outIndices: array<u32>;
@group(0) @binding(7) var<storage, read_write> fallbackFlags: array<u32>;

const STRIDE: u32 = 32u;
const MAX_SWEEP_POLY: u32 = 64u;
const MAX_HOLES: u32 = 16u;

${a(64,16,!1)}
${i(64)}

fn evalStation(frameOff: u32, st: u32, p2: vec2<f32>) -> vec3<f32> {
  let f = frames[frameOff + st];
  return f.pos.xyz + f.perp1.xyz * p2.x + f.perp2.xyz * p2.y;
}

fn emitFlatTri(
  p0: vec3<f32>, p1: vec3<f32>, p2: vec3<f32>,
  m: Affine3x4, flip: bool, entityId: u32,
  vCur: ptr<function, u32>, iCur: ptr<function, u32>,
) {
  let w0 = transformPos(m, p0);
  let w1 = transformPos(m, p1);
  let w2 = transformPos(m, p2);
  let a = w0;
  let b = select(w1, w2, flip);
  let c = select(w2, w1, flip);
  let cr = cross(b - a, c - a);
  let l = length(cr);
  let n = select(vec3<f32>(0.0, 0.0, 1.0), cr / l, l > 1e-18);
  let vb = *vCur;
  writeVertex(vb + 0u, a, n, entityId);
  writeVertex(vb + 1u, b, n, entityId);
  writeVertex(vb + 2u, c, n, entityId);
  *vCur = vb + 3u;
  let ib = *iCur;
  outIndices[ib + 0u] = vb + 0u;
  outIndices[ib + 1u] = vb + 1u;
  outIndices[ib + 2u] = vb + 2u;
  *iCur = ib + 3u;
}

fn signedArea2(pts: ptr<function, array<vec2<f32>, 64>>, start: u32, cnt: u32) -> f32 {
  var a: f32 = 0.0;
  for (var i: u32 = 0u; i < cnt; i = i + 1u) {
    let j = select(i + 1u, 0u, i + 1u == cnt);
    let p0 = (*pts)[start + i];
    let p1 = (*pts)[start + j];
    a = a + (p0.x * p1.y - p1.x * p0.y);
  }
  return a;
}

fn reverseRange(pts: ptr<function, array<vec2<f32>, 64>>, start: u32, cnt: u32) {
  for (var i: u32 = 0u; i < cnt / 2u; i = i + 1u) {
    let tmp = (*pts)[start + i];
    (*pts)[start + i] = (*pts)[start + cnt - 1u - i];
    (*pts)[start + cnt - 1u - i] = tmp;
  }
}

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let localIdx = (wg.y * U.wx + wg.x) * 64u + li;
  if (localIdx >= U.count) { return; }
  let idx = U.baseIdx + localIdx;

  let b = idx * STRIDE;
  let entityId = descs[b + 0u];
  let ptOffset = descs[b + 1u];
  let outerCount = descs[b + 2u];
  let holeMetaOffset = descs[b + 3u];
  let holeCount = descs[b + 4u];
  let frameOffset = descs[b + 5u];
  let frameCount = descs[b + 6u];
  let vStart = descs[b + 7u];
  let iStart = descs[b + 8u];
  let vBudget = descs[b + 9u];
  let iBudget = descs[b + 10u];
  let flags = descs[b + 11u]; // bit 0: closed directrix
  let closed = (flags & 1u) != 0u;

  let m = loadAffine(b + 16u);
  let flip = affineDet(m) < 0.0;

  var invalid = outerCount < 3u || outerCount > MAX_SWEEP_POLY || holeCount > MAX_HOLES || frameCount < 2u || (closed && frameCount < 3u);
  var pts: array<vec2<f32>, 64>;
  var totalPts: u32 = 0u;
  if (!invalid) {
    for (var i: u32 = 0u; i < outerCount; i = i + 1u) {
      pts[totalPts] = contourPts[ptOffset + i];
      totalPts = totalPts + 1u;
    }
    if (signedArea2(&pts, 0u, outerCount) < 0.0) { reverseRange(&pts, 0u, outerCount); }
  }

  var hStarts: array<u32, 16>;
  var hCounts: array<u32, 16>;
  let hc = select(0u, holeCount, !invalid);
  for (var h: u32 = 0u; h < hc; h = h + 1u) {
    let hm = holeMeta[holeMetaOffset + h];
    if (hm.y < 3u || totalPts + hm.y > MAX_SWEEP_POLY) { invalid = true; break; }
    hStarts[h] = totalPts;
    hCounts[h] = hm.y;
    for (var i: u32 = 0u; i < hm.y; i = i + 1u) {
      pts[totalPts] = contourPts[hm.x + i];
      totalPts = totalPts + 1u;
    }
    if (signedArea2(&pts, hStarts[h], hm.y) > 0.0) { reverseRange(&pts, hStarts[h], hm.y); }
  }

  let strips = select(frameCount - 1u, frameCount, closed);
  let bridgedPts = totalPts + select(2u * hc, 0u, closed);
  if (!invalid && !closed && bridgedPts > MAX_SWEEP_POLY) { invalid = true; }
  let capTriPair = select(0u, 2u * (bridgedPts - 2u), !closed && bridgedPts >= 3u);
  let needTris = strips * totalPts * 2u + capTriPair;
  if (invalid || needTris * 3u > vBudget || needTris * 3u > iBudget) { invalid = true; }

  var vCur = vStart;
  var iCur = iStart;

  if (invalid) {
    fallbackFlags[idx] = 1u;
  } else {
    let totalRings = 1u + hc;
    for (var st: u32 = 0u; st < strips; st = st + 1u) {
      let stNext = (st + 1u) % frameCount;
      for (var rIdx: u32 = 0u; rIdx < totalRings; rIdx = rIdx + 1u) {
        var rStart: u32 = 0u;
        var rCnt: u32 = outerCount;
        if (rIdx > 0u) {
          rStart = hStarts[rIdx - 1u];
          rCnt = hCounts[rIdx - 1u];
        }
        for (var j: u32 = 0u; j < rCnt; j = j + 1u) {
          let jn = select(j + 1u, 0u, j + 1u == rCnt);
          let q0 = pts[rStart + j];
          let q1 = pts[rStart + jn];
          if (dot(q1 - q0, q1 - q0) <= 1e-18) { continue; }
          let p00 = evalStation(frameOffset, st, q0);
          let p10 = evalStation(frameOffset, st, q1);
          let p11 = evalStation(frameOffset, stNext, q1);
          let p01 = evalStation(frameOffset, stNext, q0);
          emitFlatTri(p00, p10, p11, m, flip, entityId, &vCur, &iCur);
          emitFlatTri(p00, p11, p01, m, flip, entityId, &vCur, &iCur);
        }
      }
    }

    if (!closed) {
      var ring: array<u32, 64>;
      for (var i: u32 = 0u; i < outerCount; i = i + 1u) { ring[i] = i; }
      var ringLen = outerCount;
      var capTris: array<u32, 192>;
      var capOk = bridgeHolesIntoRing(&pts, &ring, &ringLen, &hStarts, &hCounts, hc);
      var triCnt: u32 = 0u;
      if (capOk) {
        triCnt = earClipCcw(&pts, &ring, ringLen, &capTris);
        capOk = (triCnt + 2u == ringLen);
      }
      if (!capOk) {
        fallbackFlags[idx] = 1u;
        vCur = vStart;
        iCur = iStart;
      } else {
        for (var t: u32 = 0u; t < triCnt; t = t + 1u) {
          let a = pts[capTris[t * 3u + 0u]];
          let c1 = pts[capTris[t * 3u + 1u]];
          let c2 = pts[capTris[t * 3u + 2u]];
          let s0 = evalStation(frameOffset, 0u, a);
          let s1 = evalStation(frameOffset, 0u, c1);
          let s2 = evalStation(frameOffset, 0u, c2);
          let e0 = evalStation(frameOffset, frameCount - 1u, a);
          let e1 = evalStation(frameOffset, frameCount - 1u, c1);
          let e2 = evalStation(frameOffset, frameCount - 1u, c2);
          emitFlatTri(s0, s2, s1, m, flip, entityId, &vCur, &iCur);
          emitFlatTri(e0, e1, e2, m, flip, entityId, &vCur, &iCur);
        }
      }
    }
  }

  let iEnd = iStart + iBudget;
  while (iCur + 3u <= iEnd) {
    writeTri(iCur, vStart, vStart, vStart, false);
    iCur = iCur + 3u;
  }
  let vEnd = vStart + vBudget;
  let zeroP = transformPos(m, vec3<f32>(0.0));
  while (vCur < vEnd) {
    writeVertex(vCur, zeroP, vec3<f32>(0.0, 0.0, 1.0), entityId);
    vCur = vCur + 1u;
  }
}
`;async function x(e,t,n){let r=t.spans.filter(e=>!n.has(e.entityId));if(r.length===0)return null;if(r.length===t.spans.length)return t;let i=0,a=r.map(e=>{let t=i;return i+=e.indexCount,{...e,indexOffset:t}}),{value:o,ready:s}=v(e,()=>{let n=e.createBuffer({label:`gpu-tess-surviving-indices`,size:Math.max(16,i*4),usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});try{let i=e.createCommandEncoder();for(let e=0;e<a.length;e++)i.copyBufferToBuffer(t.indexBuffer,r[e].indexOffset*4,n,a[e].indexOffset*4,a[e].indexCount*4);return e.queue.submit([i.finish()]),n}catch(e){throw n.destroy(),e}}),c=await s;if(c)throw o.destroy(),Error(c.message);return t.indexBuffer.destroy(),{...t,indexBuffer:o,indexCount:i,spans:a,destroy:()=>{o.destroy(),t.destroy()}}}var S=`
${n}

struct DispatchUniform {
  sweepCount: u32,
  totalRingWork: u32,
  wxFrames: u32,
  wxRing: u32,
}

// 48 bytes per station: pos (vec4), uAxis (vec4), vAxis (vec4).
struct StationFrame {
  pos: vec4<f32>,
  u: vec4<f32>,
  v: vec4<f32>,
}

@group(0) @binding(0) var<uniform> U: DispatchUniform;
@group(0) @binding(1) var<storage, read> descs: array<u32>;
@group(0) @binding(2) var<storage, read_write> stations: array<StationFrame>;
@group(0) @binding(3) var<storage, read_write> outVerts: array<u32>;
@group(0) @binding(4) var<storage, read_write> outIndices: array<u32>;

const STRIDE: u32 = 28u;

fn safeNorm(v: vec3<f32>, fallback: vec3<f32>) -> vec3<f32> {
  let l = length(v);
  return select(fallback, v / l, l > 1e-12);
}

// Pass 1: compute Bishop RMF frames in-place for sweeps without precomputed miter axes.
@compute @workgroup_size(64)
fn buildFrames(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let sIdx = (wg.y * U.wxFrames + wg.x) * 64u + li;
  if (sIdx >= U.sweepCount) { return; }
  let b = sIdx * STRIDE;
  let flags = descs[b + 8u];
  if ((flags & 2u) != 0u) { return; }

  let closed = (flags & 1u) != 0u;
  let stOff = descs[b + 1u];
  let n = descs[b + 2u];
  if (n < 2u || (closed && n < 3u)) { return; }

  let tOut0 = safeNorm(stations[stOff + 1u].pos.xyz - stations[stOff].pos.xyz, vec3<f32>(0.0, 0.0, 1.0));
  var prevT = tOut0;
  if (closed) {
    let tIn0 = safeNorm(stations[stOff].pos.xyz - stations[stOff + n - 1u].pos.xyz, tOut0);
    prevT = safeNorm(tIn0 + tOut0, tOut0);
  }
  let refV = select(vec3<f32>(0.0, 0.0, 1.0), vec3<f32>(1.0, 0.0, 0.0), abs(prevT.z) >= 0.9);
  var curU = safeNorm(cross(prevT, refV), vec3<f32>(1.0, 0.0, 0.0));
  var curV = cross(prevT, curU);
  stations[stOff].u = vec4<f32>(curU, 0.0);
  stations[stOff].v = vec4<f32>(curV, 0.0);

  for (var i: u32 = 1u; i < n; i = i + 1u) {
    var t: vec3<f32>;
    if (i + 1u < n || closed) {
      let iNext = select(i + 1u, 0u, i + 1u == n);
      let t0 = safeNorm(stations[stOff + i].pos.xyz - stations[stOff + i - 1u].pos.xyz, prevT);
      let t1 = safeNorm(stations[stOff + iNext].pos.xyz - stations[stOff + i].pos.xyz, prevT);
      t = safeNorm(t0 + t1, t0);
    } else {
      t = safeNorm(stations[stOff + i].pos.xyz - stations[stOff + i - 1u].pos.xyz, prevT);
    }
    let axis = cross(prevT, t);
    let axLen = length(axis);
    if (axLen > 1e-6) {
      let k = axis / axLen;
      let cosA = clamp(dot(prevT, t), -1.0, 1.0);
      let sinA = sqrt(max(0.0, 1.0 - cosA * cosA));
      curU = curU * cosA + cross(k, curU) * sinA + k * dot(k, curU) * (1.0 - cosA);
    }
    curU = safeNorm(curU - t * dot(curU, t), curU);
    curV = cross(t, curU);
    stations[stOff + i].u = vec4<f32>(curU, 0.0);
    stations[stOff + i].v = vec4<f32>(curV, 0.0);
    prevT = t;
  }
}

fn ringPoint(stOff: u32, stIdx: u32, seg: u32, j: u32, r: f32) -> vec3<f32> {
  let sf = stations[stOff + stIdx];
  let a = TAU * f32(j) / f32(seg);
  return sf.pos.xyz + sf.u.xyz * (r * cos(a)) + sf.v.xyz * (r * sin(a));
}

fn findSweepForWork(workIdx: u32) -> u32 {
  var lo: u32 = 0u;
  var hi: u32 = U.sweepCount;
  while (lo + 1u < hi) {
    let mid = (lo + hi) >> 1u;
    let midOff = descs[mid * STRIDE + 9u];
    if (midOff <= workIdx) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

// Pass 2: 1 thread per (station, segment) vertex across all sweeps.
@compute @workgroup_size(64)
fn tessellateTube(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_index) li: u32) {
  let gid = (wg.y * U.wxRing + wg.x) * 64u + li;
  if (gid >= U.totalRingWork || U.sweepCount == 0u) { return; }

  let sIdx = findSweepForWork(gid);
  let b = sIdx * STRIDE;
  let entityId = descs[b + 0u];
  let stOff = descs[b + 1u];
  let n = descs[b + 2u];
  let seg = descs[b + 3u];
  let vStart = descs[b + 4u];
  let iStart = descs[b + 5u];
  let radius = bitcast<f32>(descs[b + 6u]);
  let innerRadius = bitcast<f32>(descs[b + 7u]);
  let flags = descs[b + 8u];
  let workOff = descs[b + 9u];
  let closed = (flags & 1u) != 0u;
  let hollow = (flags & 4u) != 0u;
  let walls = select(1u, 2u, hollow);
  if (n < 2u || (closed && n < 3u) || seg < 3u || gid < workOff || (hollow && innerRadius <= 0.0)) { return; }

  let local = gid - workOff;
  let wallVerts = n * seg;
  let wallIdx = local / wallVerts;
  let rem = local - wallIdx * wallVerts;
  let st = rem / seg;
  let j = rem - st * seg;
  if (wallIdx >= walls || st >= n || j >= seg) { return; }

  let m = loadAffine(b + 12u);
  let flip = affineDet(m) < 0.0;
  let r = select(radius, innerRadius, wallIdx == 1u);
  let outward = (wallIdx == 0u);
  let jPrev = select(j - 1u, seg - 1u, j == 0u);
  let jNext = select(j + 1u, 0u, j + 1u == seg);

  let pC = ringPoint(stOff, st, seg, j, r);
  let pL = ringPoint(stOff, st, seg, jPrev, r);
  let pR = ringPoint(stOff, st, seg, jNext, r);

  var nAccum = vec3<f32>(0.0);
  let hasPrev = closed || (st > 0u);
  let hasNext = closed || (st + 1u < n);
  let stPrev = select(st - 1u, n - 1u, st == 0u);
  let stNext = select(st + 1u, 0u, st + 1u == n);

  if (hasPrev) {
    let pP = ringPoint(stOff, stPrev, seg, j, r);
    let pPL = ringPoint(stOff, stPrev, seg, jPrev, r);
    let t1 = cross(pC - pPL, pL - pPL);
    let t2 = cross(pP - pPL, pC - pPL);
    let t3 = cross(pR - pP, pC - pP);
    let sgn = select(-1.0, 1.0, outward);
    nAccum = nAccum + (t1 + t2 + t3) * sgn;
  }
  if (hasNext) {
    let pN = ringPoint(stOff, stNext, seg, j, r);
    let pNR = ringPoint(stOff, stNext, seg, jNext, r);
    let t4 = cross(pC - pL, pN - pL);
    let t5 = cross(pNR - pC, pN - pC);
    let t6 = cross(pR - pC, pNR - pC);
    let sgn = select(-1.0, 1.0, outward);
    nAccum = nAccum + (t4 + t5 + t6) * sgn;
  }

  if (!closed && (st == 0u || st + 1u == n)) {
    let atStart = (st == 0u);
    if (!hollow) {
      let ctr = stations[stOff + st].pos.xyz;
      if (atStart) {
        nAccum = nAccum + cross(pR - ctr, pC - ctr) + cross(pC - ctr, pL - ctr);
      } else {
        nAccum = nAccum + cross(pC - ctr, pR - ctr) + cross(pL - ctr, pC - ctr);
      }
    } else {
      let rOther = select(innerRadius, radius, wallIdx == 1u);
      let qC = ringPoint(stOff, st, seg, j, rOther);
      let qL = ringPoint(stOff, st, seg, jPrev, rOther);
      let qR = ringPoint(stOff, st, seg, jNext, rOther);
      let capSgn = select(-1.0, 1.0, atStart);
      if (outward) {
        let capN = cross(qC - pC, qR - pC) + cross(qR - pC, pR - pC) + cross(qC - pL, pC - pL);
        nAccum = nAccum + capN * capSgn;
      } else {
        let capN = cross(pC - qC, pR - qC) + cross(pL - qL, pC - qL) + cross(pC - qL, qC - qL);
        nAccum = nAccum + capN * capSgn;
      }
    }
  }

  let nLocal = safeNorm(nAccum, vec3<f32>(0.0, 0.0, 1.0));
  let vIdx = vStart + wallIdx * wallVerts + st * seg + j;
  writeVertex(vIdx, transformPos(m, pC), transformNorm(m, nLocal), entityId);

  let strips = select(n - 1u, n, closed);
  let stripTrisPerWall = strips * seg * 6u;
  if (st < strips) {
    let a = vStart + wallIdx * wallVerts + st * seg;
    let bRing = vStart + wallIdx * wallVerts + ((st + 1u) % n) * seg;
    let iOff = iStart + wallIdx * stripTrisPerWall + (st * seg + j) * 6u;
    let wFlip = flip != (!outward);
    writeTri(iOff + 0u, a + j, bRing + jNext, bRing + j, wFlip);
    writeTri(iOff + 3u, a + j, a + jNext, bRing + jNext, wFlip);
  }

  if (!closed && wallIdx == 0u) {
    let capBaseI = iStart + walls * stripTrisPerWall;
    if (!hollow) {
      let c0 = vStart + n * seg;
      let c1 = c0 + 1u;
      if (st == 0u) {
        if (j == 0u) {
          let p0 = stations[stOff].pos.xyz;
          let p1 = stations[stOff + 1u].pos.xyz;
          let nCap = safeNorm(p0 - p1, vec3<f32>(0.0, 0.0, -1.0));
          writeVertex(c0, transformPos(m, p0), transformNorm(m, nCap), entityId);
        }
        writeTri(capBaseI + j * 3u, c0, vStart + jNext, vStart + j, flip);
      } else if (st + 1u == n) {
        if (j == 0u) {
          let p0 = stations[stOff + n - 2u].pos.xyz;
          let p1 = stations[stOff + n - 1u].pos.xyz;
          let nCap = safeNorm(p1 - p0, vec3<f32>(0.0, 0.0, 1.0));
          writeVertex(c1, transformPos(m, p1), transformNorm(m, nCap), entityId);
        }
        let o1 = vStart + (n - 1u) * seg;
        writeTri(capBaseI + seg * 3u + j * 3u, c1, o1 + j, o1 + jNext, flip);
      }
    } else {
      if (st == 0u) {
        let o0 = vStart;
        let b0 = vStart + wallVerts;
        let iOff = capBaseI + j * 6u;
        writeTri(iOff + 0u, o0 + j, b0 + j, b0 + jNext, flip);
        writeTri(iOff + 3u, o0 + j, b0 + jNext, o0 + jNext, flip);
      } else if (st + 1u == n) {
        let o1 = vStart + (n - 1u) * seg;
        let b1 = vStart + wallVerts + (n - 1u) * seg;
        let iOff = capBaseI + seg * 6u + j * 6u;
        writeTri(iOff + 0u, o1 + j, b1 + jNext, b1 + j, flip);
        writeTri(iOff + 3u, o1 + j, o1 + jNext, b1 + jNext, flip);
      }
    }
  }
}
`;async function C(e,t){try{return await e.mapAsync(GPUMapMode.READ),new Uint32Array(e.getMappedRange().slice(0,t))}catch{return null}finally{e.destroy()}}var w={fast:{label:`gpu-tess-param-fast`,code:d,entryPoint:`main`},complex:{label:`gpu-tess-param-complex`,code:f,entryPoint:`main`},arbTiny:{label:`gpu-tess-arb-tiny`,code:s,entryPoint:`main`},arbSmall:{label:`gpu-tess-arb-small`,code:c,entryPoint:`main`},arbMed:{label:`gpu-tess-arb-med`,code:l,entryPoint:`main`},arbGeneral:{label:`gpu-tess-arb-general`,code:u,entryPoint:`main`},diskFrames:{label:`gpu-tess-disk-frames`,code:S,entryPoint:`buildFrames`},diskTube:{label:`gpu-tess-disk-tube`,code:S,entryPoint:`tessellateTube`},revolved:{label:`gpu-tess-revolved`,code:y,entryPoint:`main`},surfaceSweep:{label:`gpu-tess-surface-sweep`,code:b,entryPoint:`main`}},T=class{device;pipes=new Map;constructor(e){this.device=e}getPipe(e,t){let n=this.pipes.get(e);if(!n){let{label:r,code:i,entryPoint:a}=w[e],o=this.device.createShaderModule({label:r,code:i});n=this.device.createComputePipeline({label:r,layout:`auto`,compute:{module:o,entryPoint:a}}),this.pipes.set(e,n),t.push(e)}return n}allocOutputs(e,t,n){let r,i;try{r=this.device.createBuffer({label:`gpu-tess-vertices`,size:e,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_SRC}),i=this.device.createBuffer({label:`gpu-tess-indices`,size:t,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDEX|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});let a=this.device.createBuffer({label:`gpu-tess-fallback`,size:n,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});return{vOut:r,iOut:i,fOut:a}}catch(e){throw i?.destroy(),r?.destroy(),e}}runDispatch(e,t,n,r,i){let a=Math.max(28,t.totalVertices*28),o=Math.max(16,t.totalIndices*4),s=Math.max(16,Math.max(t.count,1)*4);_(this.device,a,`gpu-tess-vertices`),_(this.device,o,`gpu-tess-indices`);for(let[e,t]of r)_(this.device,Math.max(16,e),t);let c=[],{value:l,ready:u}=v(this.device,()=>{let t=[],r=(e,n,r)=>{let i=function(e,t,n,r){let i=Math.max(16,Math.ceil(t.byteLength/4)*4),a=e.createBuffer({label:r,size:i,usage:n|GPUBufferUsage.COPY_DST});try{if(t.byteLength>0){let n=t instanceof ArrayBuffer?new Uint8Array(t):new Uint8Array(t.buffer,t.byteOffset,t.byteLength);if(n.byteLength%4==0)e.queue.writeBuffer(a,0,n);else{let t=new Uint8Array(Math.ceil(n.byteLength/4)*4);t.set(n),e.queue.writeBuffer(a,0,t)}}return a}catch(e){throw a.destroy(),e}}(this.device,e,n,r);return t.push(i),i},l,u=null,d;try{l=this.allocOutputs(a,o,s),u=m(this.device,n?.measureGpuTime);let t=this.device.createCommandEncoder({label:e}),f=t.beginComputePass(u?{timestampWrites:{querySet:u.querySet,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1}}:void 0);return i({pass:f,outs:l,tempBuf:r,pipe:e=>this.getPipe(e,c)}),f.end(),u&&(t.resolveQuerySet(u.querySet,0,2,u.resolveBuf,0),t.copyBufferToBuffer(u.resolveBuf,0,u.readBuf,0,16)),n?.readFallbackFlags&&(d=this.device.createBuffer({label:`gpu-tess-fallback-read`,size:s,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),t.copyBufferToBuffer(l.fOut,0,d,0,s)),this.device.queue.submit([t.finish()]),{...l,ts:u,flagStage:d}}catch(e){d?.destroy(),h(u),l?.fOut.destroy(),l?.iOut.destroy(),l?.vOut.destroy();for(let e of c)this.pipes.delete(e);throw e}finally{for(let e of t)e.destroy()}},({vOut:e,iOut:t,fOut:n})=>{e.destroy(),t.destroy(),n.destroy();for(let e of c)this.pipes.delete(e)}),{vOut:d,iOut:f,fOut:p,ts:y,flagStage:b}=l,x={vertexBuffer:d,indexBuffer:f,vertexCount:t.totalVertices,indexCount:t.totalIndices,spans:t.spans,fallbackIndices:[...t.fallbackIndices],gpuTimeMs:null,destroy:()=>{d.destroy(),f.destroy(),p.destroy()}},S=g(y).then(e=>(x.gpuTimeMs=e,e));return{result:x,fallbackBuffer:p,fallbackFlags:b?C(b,t.spans.length*4):void 0,gpuTimePromise:S,ready:u}}dispatchParametricExtrusions(e,t){return this.runDispatch(`gpu-tess-param`,e,t,[[e.descriptors.byteLength,`gpu-tess-param-in`]],({pass:t,outs:n,tempBuf:r,pipe:i})=>{let a=r(e.descriptors,GPUBufferUsage.STORAGE,`gpu-tess-param-in`),o=(e,o,s)=>{if(s<=0)return;let[c,l]=p(s),u=r(new Uint32Array([s,c,o,0]),GPUBufferUsage.UNIFORM,`gpu-tess-${e}-u`),d=i(e),f=this.device.createBindGroup({layout:d.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:n.vOut}},{binding:3,resource:{buffer:n.iOut}},{binding:4,resource:{buffer:n.fOut}}]});t.setPipeline(d),t.setBindGroup(0,f),t.dispatchWorkgroups(c,l)},s=Math.min(Math.max(e.fastCount,0),e.count);o(`fast`,0,s),o(`complex`,s,e.count-s)})}dispatchArbitraryExtrusions(e,t){return this.runDispatch(`gpu-tess-arb`,e,t,[[e.descriptors.byteLength,`gpu-tess-arb-in`],[e.points.byteLength,`gpu-tess-arb-pts`],[e.holeMeta.byteLength,`gpu-tess-arb-holes`]],({pass:t,outs:n,tempBuf:r,pipe:i})=>{let a=r(e.descriptors,GPUBufferUsage.STORAGE,`gpu-tess-arb-in`),o=r(e.points,GPUBufferUsage.STORAGE,`gpu-tess-arb-pts`),s=r(e.holeMeta,GPUBufferUsage.STORAGE,`gpu-tess-arb-holes`),c=(e,c,l,u)=>{if(l<=0)return;let[d,f]=p(l),m=r(new Uint32Array([l,d,c,0]),GPUBufferUsage.UNIFORM,`gpu-tess-${e}-u`),h=i(e),g=u?[{binding:0,resource:{buffer:m}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}},{binding:3,resource:{buffer:s}},{binding:4,resource:{buffer:n.vOut}},{binding:5,resource:{buffer:n.iOut}},{binding:6,resource:{buffer:n.fOut}}]:[{binding:0,resource:{buffer:m}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}},{binding:3,resource:{buffer:n.vOut}},{binding:4,resource:{buffer:n.iOut}},{binding:5,resource:{buffer:n.fOut}}];t.setPipeline(h),t.setBindGroup(0,this.device.createBindGroup({layout:h.getBindGroupLayout(0),entries:g})),t.dispatchWorkgroups(d,f)},l=Math.min(Math.max(e.tinyCount,0),e.count),u=Math.min(Math.max(e.smallCount,l),e.count),d=Math.min(Math.max(e.medCount,u),e.count);c(`arbTiny`,0,l,!1),c(`arbSmall`,l,u-l,!1),c(`arbMed`,u,d-u,!0),c(`arbGeneral`,d,e.count-d,!0)})}dispatchSweptDisks(e,t){return this.runDispatch(`gpu-tess-disk`,e,t,[[e.descriptors.byteLength,`gpu-tess-disk-in`],[e.stations.byteLength,`gpu-tess-disk-stations`]],({pass:t,outs:n,tempBuf:r,pipe:i})=>{if(e.count<=0||e.totalRingWork<=0)return;let a=r(e.descriptors,GPUBufferUsage.STORAGE,`gpu-tess-disk-in`),o=r(e.stations,GPUBufferUsage.STORAGE,`gpu-tess-disk-stations`),[s,c]=p(e.count),[l,u]=p(e.totalRingWork),d=r(new Uint32Array([e.count,e.totalRingWork,s,l]),GPUBufferUsage.UNIFORM,`gpu-tess-disk-u`),f=i(`diskFrames`),m=this.device.createBindGroup({layout:f.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:d}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}}]});t.setPipeline(f),t.setBindGroup(0,m),t.dispatchWorkgroups(s,c);let h=i(`diskTube`),g=this.device.createBindGroup({layout:h.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:d}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}},{binding:3,resource:{buffer:n.vOut}},{binding:4,resource:{buffer:n.iOut}}]});t.setPipeline(h),t.setBindGroup(0,g),t.dispatchWorkgroups(l,u)})}dispatchRevolvedSolids(e,t){return this.runDispatch(`gpu-tess-revolved`,e,t,[[e.descriptors.byteLength,`gpu-tess-rev-in`],[e.points.byteLength,`gpu-tess-rev-pts`],[e.holeMeta.byteLength,`gpu-tess-rev-holes`]],({pass:t,outs:n,tempBuf:r,pipe:i})=>{if(e.count<=0)return;let a=r(e.descriptors,GPUBufferUsage.STORAGE,`gpu-tess-rev-in`),o=r(e.points,GPUBufferUsage.STORAGE,`gpu-tess-rev-pts`),s=r(e.holeMeta,GPUBufferUsage.STORAGE,`gpu-tess-rev-holes`),[c,l]=p(e.count),u=r(new Uint32Array([e.count,c,0,0]),GPUBufferUsage.UNIFORM,`gpu-tess-rev-u`),d=i(`revolved`),f=this.device.createBindGroup({layout:d.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:u}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}},{binding:3,resource:{buffer:s}},{binding:4,resource:{buffer:n.vOut}},{binding:5,resource:{buffer:n.iOut}},{binding:6,resource:{buffer:n.fOut}}]});t.setPipeline(d),t.setBindGroup(0,f),t.dispatchWorkgroups(c,l)})}dispatchSurfaceCurveSweeps(e,t){return this.runDispatch(`gpu-tess-surface-sweep`,e,t,[[e.descriptors.byteLength,`gpu-tess-surf-in`],[e.points2d.byteLength,`gpu-tess-surf-pts`],[e.holeMeta.byteLength,`gpu-tess-surf-holes`],[e.frames3d.byteLength,`gpu-tess-surf-frames`]],({pass:t,outs:n,tempBuf:r,pipe:i})=>{if(e.count<=0)return;let a=r(e.descriptors,GPUBufferUsage.STORAGE,`gpu-tess-surf-in`),o=r(e.points2d,GPUBufferUsage.STORAGE,`gpu-tess-surf-pts`),s=r(e.holeMeta,GPUBufferUsage.STORAGE,`gpu-tess-surf-holes`),c=r(e.frames3d,GPUBufferUsage.STORAGE,`gpu-tess-surf-frames`),[l,u]=p(e.count),d=r(new Uint32Array([e.count,l,0,0]),GPUBufferUsage.UNIFORM,`gpu-tess-surf-u`),f=i(`surfaceSweep`),m=this.device.createBindGroup({layout:f.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:d}},{binding:1,resource:{buffer:a}},{binding:2,resource:{buffer:o}},{binding:3,resource:{buffer:s}},{binding:4,resource:{buffer:c}},{binding:5,resource:{buffer:n.vOut}},{binding:6,resource:{buffer:n.iOut}},{binding:7,resource:{buffer:n.fOut}}]});t.setPipeline(f),t.setBindGroup(0,m),t.dispatchWorkgroups(l,u)})}retainSpans(e,t){return x(this.device,e,t)}async readback(e,t,n){let r=Math.max(28,e.vertexCount*28),i=Math.max(16,e.indexCount*4),a=Math.max(16,Math.max(e.spans.length,1)*4),o,s,c;try{o=this.device.createBuffer({size:r,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),s=this.device.createBuffer({size:i,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),t&&(c=this.device.createBuffer({size:a,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));let l=this.device.createCommandEncoder({label:`gpu-tess-readback`});l.copyBufferToBuffer(e.vertexBuffer,0,o,0,r),l.copyBufferToBuffer(e.indexBuffer,0,s,0,i),t&&c&&l.copyBufferToBuffer(t,0,c,0,a),this.device.queue.submit([l.finish()]),await Promise.all([o.mapAsync(GPUMapMode.READ),s.mapAsync(GPUMapMode.READ),...c?[c.mapAsync(GPUMapMode.READ)]:[]]);let u=o.getMappedRange().slice(0,e.vertexCount*28),d=new Uint32Array(s.getMappedRange().slice(0,e.indexCount*4)),f=new Uint32Array(c?c.getMappedRange().slice(0,e.spans.length*4):e.spans.length);return o.unmap(),s.unmap(),c?.unmap(),{vertexBytes:u,indices:d,fallbackFlags:f,gpuTimeMs:n?await n:e.gpuTimeMs}}finally{o?.destroy(),s?.destroy(),c?.destroy()}}};export{T as GpuTessellator};