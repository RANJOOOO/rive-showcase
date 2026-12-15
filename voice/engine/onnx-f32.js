// Rewrites a half-precision ONNX file as single precision, in memory.
// Why: the published fp16 Kokoro gives NaN on WebGPU (measured on Intel Gen12 and NVIDIA Lovelace), while
// fp32 is right but is a 325 MB download. This downloads the 163 MB fp16 file and computes in fp32.
// Works on the protobuf directly: tensors, value types and Cast targets go from FLOAT16 (10) to FLOAT (1).

const F16 = 10, F32 = 1
const table = new Float32Array(65536), bits = new Uint32Array(table.buffer)
for (let h = 0; h < 65536; h++) {
  const s = (h & 0x8000) << 16, e = (h >> 10) & 31, m = h & 1023
  if (e === 31) bits[h] = s | 0x7f800000 | (m << 13)
  else if (e) bits[h] = s | ((e + 112) << 23) | (m << 13)
  else if (!m) bits[h] = s
  else { table[h] = (s ? -1 : 1) * m * 2 ** -24 }
}


// message schemas: field number -> nested schema; only the paths that can hold a type or a tensor
const Tensor = { tensor: true }, TypeTensor = { typeTensor: true }, Type = {}, ValueInfo = { 2: Type }, Attr = { attr: true, 5: Tensor, 10: Tensor }, Graph = { 5: Tensor, 11: ValueInfo, 12: ValueInfo, 13: ValueInfo }, Node = { 5: Attr }
Type[1] = TypeTensor; Graph[1] = Node; Attr[6] = Graph; const Model = { 7: Graph }

export function toFloat32(src) {
  const out = []; let size = 0
  const raw = u8 => { out.push(u8); size += u8.length }
  const varint = v => { const b = []; while (v >= 128) { b.push((v % 128) | 128); v = Math.floor(v / 128) } b.push(v); return Uint8Array.from(b) }
  let p = 0
  const rd = () => { let v = 0, m = 1, b; do { b = src[p++]; v += (b & 127) * m; m *= 128 } while (b & 128); return v }
  // returns a list of chunks for one message
  function msg(end, schema) {
    const parts = []; let len = 0
    const put = u => { parts.push(u); len += u.length }
    let half = false
    if (schema.tensor) { const keep = p; while (p < end) { const k = rd(), f = Math.floor(k / 8), w = k & 7; if (w === 0) { const v = rd(); if (f === 2) half = v === F16 } else if (w === 2) { const n = rd(); p += n } else p += w === 5 ? 4 : 8 } p = keep }
    let isCastTo = false
    while (p < end) {
      const s0 = p, k = rd(), f = Math.floor(k / 8), w = k & 7
      if (w === 2) {
        const n = rd(), d0 = p
        if (schema.attr && f === 1) isCastTo = n === 2 && src[d0] === 116 && src[d0 + 1] === 111 // "to"
        if (half && f === 9) { // raw_data
          const cnt = n / 2, f32 = new Float32Array(cnt)
          for (let i = 0; i < cnt; i++) f32[i] = table[src[d0 + 2 * i] | (src[d0 + 2 * i + 1] << 8)]
          p = d0 + n; put(varint(k)); put(varint(n * 2)); put(new Uint8Array(f32.buffer)); continue
        }
        if (half && f === 5) { // int32_data (packed varints) -> float_data (field 4, packed)
          const v = []; while (p < d0 + n) v.push(table[rd() & 65535])
          put(varint(4 * 8 + 2)); put(varint(v.length * 4)); put(new Uint8Array(Float32Array.from(v).buffer)); continue
        }
        const sub = schema[f]
        if (sub) { const r = msg(d0 + n, sub); put(varint(k)); put(varint(r.len)); for (const c of r.parts) parts.push(c); len += r.len; p = d0 + n } else { p = d0 + n; put(src.subarray(s0, p)) }
      } else if (w === 0) {
        let v = rd()
        if ((schema.tensor && f === 2 && v === F16) || (schema.typeTensor && f === 1 && v === F16) || (schema.attr && f === 3 && isCastTo && v === F16)) { put(varint(k)); put(varint(F32)) } else put(src.subarray(s0, p))
      } else { p += w === 5 ? 4 : 8; put(src.subarray(s0, p)) }
    }
    return { parts, len }
  }
  const r = msg(src.length, Model); r.parts.forEach(raw)
  const res = new Uint8Array(size); let o = 0; for (const c of out) { res.set(c, o); o += c.length }
  return res
}
