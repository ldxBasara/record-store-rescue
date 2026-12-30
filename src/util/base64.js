// base64 ↔ 字节 ↔ 类型化数组（位姿、状态字节、槽位占用都用它）。浏览器与 Node 都有 atob / btoa。

/** 任意类型化数组 → base64（按底层字节） */
export function encodeBytes(ta) {
  const bytes = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
  let bin = '';
  const CH = 0x8000; // 分块，避免 String.fromCharCode 参数过多
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}

/** base64 → Uint8Array（新缓冲区，byteOffset = 0，可以直接当 ArrayBuffer 用） */
export function decodeBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function decodeFloat32(b64) {
  return new Float32Array(decodeBytes(b64).buffer);
}

export function decodeInt16(b64) {
  return new Int16Array(decodeBytes(b64).buffer);
}

export function decodeUint8(b64) {
  return decodeBytes(b64);
}
