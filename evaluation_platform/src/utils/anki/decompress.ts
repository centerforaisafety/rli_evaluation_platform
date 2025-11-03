import { ZstdCodec } from 'zstd-codec';

interface ZstdModule {
  Simple: new () => {
    decompress: (buffer: Uint8Array) => Uint8Array | ArrayBuffer | ArrayBufferView | null | undefined;
  };
  Streaming?: new () => {
    decompress: (buffer: Uint8Array, sizeHint?: number) => Uint8Array | ArrayBuffer | ArrayBufferView | null | undefined;
  };
}

const ZSTD_MAGIC = new Uint8Array([0x28, 0xb5, 0x2f, 0xfd]);

let zstdModulePromise: Promise<ZstdModule> | null = null;

async function getZstdModule(): Promise<ZstdModule> {
  if (!zstdModulePromise) {
    // reuse the wasm bundle across calls so loading a large deck doesn't spin up multiple instances
    zstdModulePromise = new Promise<ZstdModule>((resolve) => {
      ZstdCodec.run((rawCodec) => {
        const simple = (rawCodec as any).Simple as ZstdModule['Simple'];
        const streaming = (rawCodec as any).Streaming as ZstdModule['Streaming'] | undefined;
        resolve({ Simple: simple, Streaming: streaming });
      });
    });
  }

  return zstdModulePromise;
}

function toUint8Array(result: Uint8Array | ArrayBuffer | ArrayBufferView | null | undefined): Uint8Array {
  if (result == null) {
    throw new Error('Zstd decompression returned no data.');
  }

  if (result instanceof Uint8Array) {
    return result;
  }

  if (result instanceof ArrayBuffer) {
    // sql.js needs a plain Uint8Array, so convert any raw buffer views before returning
    return new Uint8Array(result);
  }

  if (ArrayBuffer.isView(result)) {
    const view = result as ArrayBufferView;
    if (!(view.buffer instanceof ArrayBuffer)) {
      throw new Error('Zstd decompression returned view without backing buffer.');
    }
    const offset = view.byteOffset ?? 0;
    const length = typeof view.byteLength === 'number' ? view.byteLength : (view as { length?: number }).length ?? 0;
    return new Uint8Array(view.buffer, offset, length);
  }

  if (Array.isArray(result as unknown[])) {
    return new Uint8Array(result as number[]);
  }

  throw new Error(`Unsupported decompressed payload type: ${Object.prototype.toString.call(result)}`);
}

export function isZstdPayload(payload: Uint8Array): boolean {
  if (payload.length < ZSTD_MAGIC.length) {
    return false;
  }

  for (let index = 0; index < ZSTD_MAGIC.length; index += 1) {
    if (payload[index] !== ZSTD_MAGIC[index]) {
      return false;
    }
  }

  return true;
}

export async function decompressZstdPayload(payload: Uint8Array): Promise<Uint8Array> {
  const { Simple, Streaming } = await getZstdModule();
  const simple = new Simple();
  let result = simple.decompress(payload);

  if (!result && typeof Streaming === 'function') {
    const streaming = new Streaming();
    result = streaming.decompress(payload);
  }

  if (!result) {
    throw new Error('Failed to decompress zstd payload (decoder returned empty data).');
  }

  return toUint8Array(result);
}

export async function decompressCollectionPayload(filename: string, payload: Uint8Array): Promise<Uint8Array> {
  if (!filename.endsWith('.anki21b')) {
    return payload;
  }

  return decompressZstdPayload(payload);
}
