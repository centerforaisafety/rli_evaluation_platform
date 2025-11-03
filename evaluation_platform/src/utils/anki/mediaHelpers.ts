// Shared utility helpers for Anki media handling.

export function getMimeType(filename: string): string {
  // mapping sticks to common formats we expect inside exported decks
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    // Images
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    ico: 'image/x-icon',
    // Video
    mp4: 'video/mp4',
    webm: 'video/webm',
    avi: 'video/x-msvideo',
    mov: 'video/quicktime',
    wmv: 'video/x-ms-wmv',
    flv: 'video/x-flv',
    mkv: 'video/x-matroska',
    ogv: 'video/ogg',
    // Audio
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    aac: 'audio/aac',
    flac: 'audio/flac',
    m4a: 'audio/mp4',
    wma: 'audio/x-ms-wma',
    ogg: 'audio/ogg',
  };

  return map[extension] ?? 'application/octet-stream';
}

export function isVideo(filename: string): boolean {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  return ['mp4', 'webm', 'ogg', 'ogv', 'avi', 'mov', 'wmv', 'flv', 'mkv'].includes(extension);
}

export function isAudio(filename: string): boolean {
  const extension = filename.toLowerCase().split('.').pop() ?? '';
  return ['mp3', 'wav', 'ogg', 'aac', 'flac', 'm4a', 'wma'].includes(extension);
}
