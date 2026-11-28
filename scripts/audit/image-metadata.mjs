// 그림 파일에서 메타데이터가 들어갈 수 있는 부분만 꺼낸다.
// 그림의 압축된 화소 데이터는 아무 바이트나 나올 수 있어서, 글자 패턴으로
// 훑으면 우연히 이메일 같은 모양이 걸린다. 그래서 그림은 화소 데이터를 보지
// 않고, 사람이 읽는 글자가 들어가는 부분(PNG의 글자 조각, EXIF, XMP, 주석 등)만
// 본다. 돌려주는 값은 [{ kind, text }]이며 그림이 아니면 null이다.
import { inflateSync } from "node:zlib";

const latin1 = (bytes) => bytes.toString("latin1");
/** EXIF와 XMP는 글자가 UTF-16으로 들어 있기도 해서, 사이의 NUL을 뺀 것도 함께 본다. */
const loose = (bytes) => `${latin1(bytes)}\n${latin1(bytes).replace(/\0/g, "")}`;

function inflated(bytes) {
  try {
    return inflateSync(bytes).toString("utf8");
  } catch {
    return latin1(bytes);
  }
}

function png(bytes) {
  const found = [];
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = latin1(bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    const keyEnd = Math.max(0, data.indexOf(0));
    const keyword = latin1(data.subarray(0, keyEnd));
    if (type === "tEXt") {
      found.push({ kind: "PNG tEXt", text: latin1(data).replace(/\0/g, "\n") });
    } else if (type === "zTXt") {
      found.push({ kind: "PNG zTXt", text: `${keyword}\n${inflated(data.subarray(keyEnd + 2))}` });
    } else if (type === "iTXt") {
      // 키워드\0 압축여부(1) 압축방식(1) 언어\0 번역된 키워드\0 글
      const compressed = data[keyEnd + 1] === 1;
      const langEnd = data.indexOf(0, keyEnd + 3);
      const transEnd = data.indexOf(0, langEnd + 1);
      const body = data.subarray(transEnd + 1);
      const head = latin1(data.subarray(0, transEnd + 1)).replace(/\0/g, "\n");
      found.push({ kind: "PNG iTXt", text: `${head}\n${compressed ? inflated(body) : body.toString("utf8")}` });
    } else if (type === "eXIf") {
      found.push({ kind: "PNG eXIf", text: loose(data) });
    }
    offset += 12 + length;
  }
  return found;
}

function jpeg(bytes) {
  const found = [];
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    // 화소 데이터가 시작되면(SOS) 멈춘다.
    if (marker === 0xda || marker === 0xd9) break;
    const length = bytes.readUInt16BE(offset + 2);
    const data = bytes.subarray(offset + 4, offset + 2 + length);
    const head = latin1(data.subarray(0, 32));
    if (marker === 0xe1 && head.startsWith("Exif")) found.push({ kind: "JPEG EXIF", text: loose(data) });
    else if (marker === 0xe1) found.push({ kind: "JPEG XMP", text: loose(data) });
    else if (marker === 0xed) found.push({ kind: "JPEG IPTC", text: loose(data) });
    else if (marker === 0xfe) found.push({ kind: "JPEG 주석", text: latin1(data) });
    offset += 2 + length;
  }
  return found;
}

function webp(bytes) {
  const found = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const type = latin1(bytes.subarray(offset, offset + 4));
    const length = bytes.readUInt32LE(offset + 4);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "EXIF") found.push({ kind: "WebP EXIF", text: loose(data) });
    if (type === "XMP ") found.push({ kind: "WebP XMP", text: loose(data) });
    offset += 8 + length + (length % 2);
  }
  return found;
}

function gif(bytes) {
  const found = [];
  const tableSize = (flags) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** 길이가 앞에 붙은 덩이들을 0 길이가 나올 때까지 읽는다. */
  const subBlocks = (start) => {
    const parts = [];
    let at = start;
    while (at < bytes.length && bytes[at] !== 0) {
      parts.push(bytes.subarray(at + 1, at + 1 + bytes[at]));
      at += 1 + bytes[at];
    }
    return { data: Buffer.concat(parts), next: at + 1 };
  };
  let offset = 13 + tableSize(bytes[10] ?? 0);
  while (offset < bytes.length) {
    const lead = bytes[offset];
    if (lead === 0x2c) {
      // 그림 한 장: 설명 10바이트, 색상표, LZW 코드 크기 1바이트, 화소 덩이들
      offset = subBlocks(offset + 10 + tableSize(bytes[offset + 9] ?? 0) + 1).next;
    } else if (lead === 0x21) {
      const label = bytes[offset + 1];
      const block = subBlocks(offset + 2);
      if (label === 0xfe) found.push({ kind: "GIF 주석", text: latin1(block.data) });
      if (label === 0xff && /^XMP/.test(latin1(block.data))) {
        found.push({ kind: "GIF XMP", text: loose(block.data) });
      }
      offset = block.next;
    } else {
      break;
    }
  }
  return found;
}

/** 아이콘 파일은 안에 PNG가 들어 있을 수 있다. */
function ico(bytes) {
  const found = [];
  const count = bytes.readUInt16LE(4);
  for (let i = 0; i < count && 6 + 16 * (i + 1) <= bytes.length; i += 1) {
    const size = bytes.readUInt32LE(6 + 16 * i + 8);
    const start = bytes.readUInt32LE(6 + 16 * i + 12);
    const image = bytes.subarray(start, start + size);
    if (isPng(image)) found.push(...png(image));
  }
  return found;
}

const isPng = (bytes) => bytes.length > 8 && bytes.readUInt32BE(0) === 0x89504e47;
const starts = (bytes, text) => latin1(bytes.subarray(0, text.length)) === text;

/**
 * 그림이면 메타데이터 부분의 목록(없으면 빈 배열), 그림이 아니면 null.
 * 깨진 그림을 읽다가 실패해도 던지지 않고, 그때까지 찾은 것을 돌려준다.
 */
export function imageMetadata(bytes) {
  const reader = isPng(bytes)
    ? png
    : bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8
      ? jpeg
      : starts(bytes, "GIF8")
        ? gif
        : starts(bytes, "RIFF") && latin1(bytes.subarray(8, 12)) === "WEBP"
          ? webp
          : bytes.length > 6 && bytes.readUInt32LE(0) === 0x00010000
            ? ico
            : null;
  if (!reader) return null;
  try {
    return reader(bytes);
  } catch {
    return [];
  }
}
