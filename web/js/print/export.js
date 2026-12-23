// 匯出：全彩 3MF（3MF 核心規格＋Materials 擴充的 colorgroup，每個三角面一個顏色）與二進位 STL。單位 mm、Z 軸朝上。
const enc = new TextEncoder();
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function deflate(b) {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; } // 太舊的瀏覽器就不壓縮
}
export async function zip(files) {
  const out = [], dir = []; let at = 0, dirLen = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name), z = await deflate(data), body = z && z.length < data.length ? z : data, m = body === data ? 0 : 8, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, m, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    out.push(new Uint8Array(h.buffer), n, body);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, m, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    dir.push(new Uint8Array(c.buffer), n); dirLen += 46 + n.length; at += 30 + n.length + body.length;
  }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dirLen, true); e.setUint32(16, at, true);
  return new Blob([...out, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f = (v) => (Math.abs(v) < 5e-6 ? '0' : String(+v.toFixed(5)));
const hex = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1).toUpperCase() + 'FF';

export async function to3MF(pieces, title) {
  const colors = new Map(), objs = [], items = [];
  pieces.forEach((p, i) => {
    const { V, F, C } = p.print, L = [`<object id="${i + 2}" type="model" name="${esc(p.name)}" pid="1" pindex="0"><mesh><vertices>`];
    for (let k = 0; k < V.length; k += 3) L.push(`<vertex x="${f(V[k] + p.at[0])}" y="${f(V[k + 1] + p.at[1])}" z="${f(V[k + 2])}"/>`);
    L.push('</vertices><triangles>');
    for (let t = 0; t < F.length; t += 3) {
      const c = hex(C[t], C[t + 1], C[t + 2]); let q = colors.get(c); if (q === undefined) colors.set(c, (q = colors.size));
      L.push(`<triangle v1="${F[t]}" v2="${F[t + 1]}" v3="${F[t + 2]}" pid="1" p1="${q}" p2="${q}" p3="${q}"/>`);
    }
    L.push('</triangles></mesh></object>');
    objs.push(L.join('')); items.push(`<item objectid="${i + 2}"/>`);
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="zh-Hant" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02"><metadata name="Title">${esc(title)}</metadata><metadata name="Application">Magic Transformer 3D Print</metadata><resources><m:colorgroup id="1">${[...colors.keys()].map((c) => `<m:color color="${c}"/>`).join('')}</m:colorgroup>${objs.join('')}</resources><build>${items.join('')}</build></model>`;
  const blob = await zip([
    ['[Content_Types].xml', enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')],
    ['_rels/.rels', enc.encode('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')],
    ['3D/3dmodel.model', enc.encode(model)],
  ]);
  return { blob: new Blob([blob], { type: 'model/3mf' }), colors: colors.size };
}

export function toSTL(p) {
  const { V, F } = p.print, n = F.length / 3, d = new DataView(new ArrayBuffer(84 + n * 50));
  d.setUint32(80, n, true);
  for (let t = 0, o = 84; t < n; t++, o += 50) {
    const [a, b, c] = [F[t * 3] * 3, F[t * 3 + 1] * 3, F[t * 3 + 2] * 3];
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[c] - V[a], wy = V[c + 1] - V[a + 1], wz = V[c + 2] - V[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    [x / l, y / l, z / l, V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]].forEach((v, i) => d.setFloat32(o + i * 4, v, true));
  }
  return new Uint8Array(d.buffer);
}
