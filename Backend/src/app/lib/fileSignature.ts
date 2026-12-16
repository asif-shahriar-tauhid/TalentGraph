const startsWith = (buf: Buffer, bytes: number[], offset = 0) =>
  buf.length >= offset + bytes.length && bytes.every((b, i) => buf[offset + i] === b);

/** Verifies the real file content (magic bytes), not just the client-declared MIME type. */
export const hasValidSignature = (buffer: Buffer, mimetype: string): boolean => {
  switch (mimetype) {
    case "application/pdf":
      return startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]); // PK\x03\x04 (zip)
    case "image/jpeg":
      return startsWith(buffer, [0xff, 0xd8, 0xff]);
    case "image/png":
      return startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/webp":
      return startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8);
    case "audio/mp4":
    case "audio/m4a":
    case "audio/x-m4a":
    case "audio/3gpp":
    case "audio/3gpp2":
      return startsWith(buffer, [0x66, 0x74, 0x79, 0x70], 4); // ....ftyp
    case "audio/aac":
      return (
        (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0) ||
        startsWith(buffer, [0x66, 0x74, 0x79, 0x70], 4)
      );
    case "audio/mpeg":
    case "audio/mp3":
      return (
        startsWith(buffer, [0x49, 0x44, 0x33]) || // ID3
        (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
      );
    case "audio/wav":
    case "audio/x-wav":
      return startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x41, 0x56, 0x45], 8);
    case "audio/webm":
      return startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3]); // EBML
    case "audio/ogg":
      return startsWith(buffer, [0x4f, 0x67, 0x67, 0x53]); // OggS
    default:
      return false;
  }
};
