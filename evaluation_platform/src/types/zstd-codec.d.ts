// minimal surface so our typescript pipeline can import zstd-codec without any
declare module 'zstd-codec' {
  export const ZstdCodec: {
    run: (callback: (zstd: { Simple: new () => { decompress(data: Uint8Array): Uint8Array | Int32Array } }) => void) => void;
  };
}
