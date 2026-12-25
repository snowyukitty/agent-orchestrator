// A small ZIP writer: names in UTF-8, one time for every file, sorted, so the
// same input gives the same archive. No ZIP64: the release is far below 4 GB.
import { crc32, deflateRawSync } from 'node:zlib';

/** @param {{ name: string, data: Buffer }[]} files @param {Date} date */
export function zip(files, date) {
  const time = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const day = ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const parts = [], index = [];
  let at = 0;
  for (const { name, data } of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (/^\/|\\|(?:^|\/)\.\.(?:\/|$)|:/.test(name)) throw new Error(`not a safe name in an archive: ${name}`);
    const label = Buffer.from(name, 'utf8'), packed = deflateRawSync(data, { level: 9 }), small = packed.length < data.length, body = small ? packed : data;
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); common.writeUInt16LE(0x0800, 2); common.writeUInt16LE(small ? 8 : 0, 4);
    common.writeUInt16LE(time, 6); common.writeUInt16LE(day, 8); common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(body.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(label.length, 22);
    const head = Buffer.from([0x50, 0x4b, 3, 4]), entry = Buffer.alloc(14); // comment, disk, attributes: none
    entry.writeUInt32LE(at, 10);
    parts.push(head, common, label, body);
    index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), common, entry, label);
    at += 30 + label.length + body.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  if (at + list.length > 0xffffffff || files.length > 0xffff) throw new Error('too large for this ZIP writer');
  return Buffer.concat([...parts, list, end]);
}
