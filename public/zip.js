// A zip with nothing compressed: the pictures inside are compressed already, so this only bundles them.
const table = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (bytes) => {
  let c = -1;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
};
/** Little-endian numbers: [bytes, value] pairs, 4 or 2 bytes each. */
const fields = (...list) => {
  const out = new DataView(new ArrayBuffer(list.reduce((n, [bytes]) => n + bytes, 0)));
  let at = 0;
  for (const [bytes, value] of list) { bytes === 4 ? out.setUint32(at, value, true) : out.setUint16(at, value, true); at += bytes; }
  return out.buffer;
};

/** files: [{ name, data: Uint8Array }]. Returns the zip as a Blob. Under 4 GB, which is plenty here. */
export function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const n = new TextEncoder().encode(name), sum = crc(data), size = data.length;
    // 0x800: the name is UTF-8. Method 0: stored.
    parts.push(fields([4, 0x04034b50], [2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, sum], [4, size], [4, size], [2, n.length], [2, 0]), n, data);
    central.push(fields([4, 0x02014b50], [2, 20], [2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, sum], [4, size], [4, size], [2, n.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), n);
    offset += 30 + n.length + size;
  }
  const size = central.reduce((total, part) => total + part.byteLength, 0);
  return new Blob([...parts, ...central, fields([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0])], { type: "application/zip" });
}
