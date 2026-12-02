// Detect the image type from the file's first bytes (the client's mimetype can be faked)
// Returns the file extension to use, or null if it's not a PNG, JPEG or WEBP
export const detectImageExt = (buf: Buffer): string | null => {
    if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])))
        return 'png';
    if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF)
        return 'jpg';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
        return 'webp';
    return null;
};
