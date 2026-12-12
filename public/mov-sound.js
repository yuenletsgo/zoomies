/**
 * Safari can't decode the sound of a MOV file, though that's what iPhones record. It can decode a plain AAC stream,
 * so this copies the AAC pieces out of the file and puts the stream's small header in front of each.
 * Takes and returns bytes. Returns null if there is no AAC sound.
 */
export function movSound(b) {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), u32 = (i) => view.getUint32(i);
  const type = (i) => String.fromCharCode(...b.subarray(i, i + 4));
  /** The [start, end] of every box called `name` directly inside this one. */
  const inside = ([from, end], name) => {
    const found = [];
    while (from + 8 <= end) {
      const long = u32(from) === 1, size = long ? Number(view.getBigUint64(from + 8)) : u32(from) || end - from;
      if (size < 8) break;
      if (type(from + 4) === name) found.push([from + (long ? 16 : 8), Math.min(from + size, end)]);
      from += size;
    }
    return found;
  };
  const dig = (boxes, ...names) => names.reduce((all, name) => all.flatMap((box) => inside(box, name)), boxes);

  for (const media of dig([[0, b.length]], "moov", "trak", "mdia")) {
    const [table] = dig([media], "minf", "stbl"), [handler] = inside(media, "hdlr");
    if (!table || !handler || type(handler[0] + 8) !== "soun") continue;
    const at = (name) => inside(table, name)[0]?.[0];
    const about = at("stsd"), sizes = at("stsz"), groups = at("stsc"), far = at("co64"), places = far ?? at("stco");
    if (!about || !sizes || !groups || !places || type(about + 12) !== "mp4a") continue;
    const head = setup(b, about + 16, about + 8 + u32(about + 8));
    if (!head) continue;

    const out = [], count = u32(sizes + 8), same = u32(sizes + 4);
    let n = 0;
    for (let place = 0, group = 0; place < u32(places + 4) && n < count; place++) {
      while (group + 1 < u32(groups + 4) && u32(groups + 8 + (group + 1) * 12) <= place + 1) group++;
      let from = far ? Number(view.getBigUint64(places + 8 + place * 8)) : u32(places + 8 + place * 4);
      for (let left = u32(groups + 12 + group * 12); left > 0 && n < count; left--, n++) {
        const size = same || u32(sizes + 12 + n * 4), all = size + 7;
        out.push(Uint8Array.of(0xff, 0xf1, head[0], head[1] | (all >> 11), (all >> 3) & 255, ((all & 7) << 5) | 31, 0xfc), b.subarray(from, from + size));
        from += size;
      }
    }
    const joined = new Uint8Array(out.reduce((sum, part) => sum + part.length, 0));
    let to = 0;
    for (const part of out) { joined.set(part, to); to += part.length; }
    return joined;
  }
  return null;
}

/** Finds the AAC settings (kind, sample rate, channels) and turns them into two bytes of the stream's header. */
function setup(b, from, end) {
  while (from < end && String.fromCharCode(...b.subarray(from, from + 4)) !== "esds") from++;
  from += 8;
  // Each part is a tag, a length in 1 to 4 bytes, then its content: 3 holds 4, which holds 5, the settings.
  for (const [tag, skip] of [[3, 3], [4, 13], [5, 0]]) {
    if (from >= end || b[from++] !== tag) return null;
    while (b[from] & 128) from++;
    from += 1 + skip;
  }
  const kind = b[from] >> 3, rate = ((b[from] & 7) << 1) | (b[from + 1] >> 7), channels = (b[from + 1] >> 3) & 15;
  if (rate > 12 || !channels) return null;
  return [((kind > 4 ? 1 : kind - 1) << 6) | (rate << 2) | (channels >> 2), (channels & 3) << 6];
}
