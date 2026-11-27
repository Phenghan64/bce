import * as pako from 'pako';

export function buildAsrPacket(
  payload: Uint8Array,
  messageType: number,
  flags = 0,
  isJson = true,
  isGzip = true,
) {
  const packet = new Uint8Array(8 + payload.byteLength);
  const view = new DataView(packet.buffer);
  view.setUint8(0, 0x11);
  view.setUint8(1, ((messageType & 0x0f) << 4) | (flags & 0x0f));
  view.setUint8(2, (isJson ? 0x10 : 0) | (isGzip ? 0x01 : 0));
  view.setUint8(3, 0);
  view.setUint32(4, payload.byteLength, false);
  packet.set(payload, 8);
  return packet;
}

export function gzipAsrPayload(payload: Uint8Array) {
  return pako.gzip(payload);
}

export interface AsrResponse {
  messageType: number;
  flags: number;
  payload: Record<string, unknown>;
  isLast: boolean;
}

export function parseAsrPacket(data: ArrayBuffer): AsrResponse {
  const view = new DataView(data);
  if (view.byteLength < 8) throw new Error('语音识别响应不完整');
  const headerBytes = (view.getUint8(0) & 0x0f) * 4;
  const messageType = view.getUint8(1) >> 4;
  const flags = view.getUint8(1) & 0x0f;
  const compression = view.getUint8(2) & 0x0f;
  let offset = headerBytes;
  if (flags === 1 || flags === 3) offset += 4;
  if (offset + 4 > view.byteLength) throw new Error('语音识别响应格式错误');
  const payloadSize = view.getUint32(offset, false);
  offset += 4;
  if (offset + payloadSize > view.byteLength) throw new Error('语音识别响应数据不完整');
  let bytes = new Uint8Array(data.slice(offset, offset + payloadSize));
  if (compression === 1) bytes = pako.ungzip(bytes);
  const decoded = new TextDecoder().decode(bytes);
  let payload: Record<string, unknown> = {};
  if (decoded) {
    try {
      payload = JSON.parse(decoded) as Record<string, unknown>;
    } catch {
      payload = { message: decoded };
    }
  }
  return { messageType, flags, payload, isLast: flags === 2 || flags === 3 };
}
