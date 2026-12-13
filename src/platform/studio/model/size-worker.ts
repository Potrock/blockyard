import { prepareSize, type SizeResult, type SizeSheet } from './size-sheet';
import type { SizeJob, SizeOptions } from './size-source';
import { texturePixels } from './texture-pixels';

export type SizeReply = SizeResult | { error: string };
const port = self as unknown as DedicatedWorkerGlobalScope;
let render: SizeSheet | undefined;
port.onmessage = async ({ data }: MessageEvent<SizeJob | SizeOptions>) => {
  try {
    if ('kind' in data) render = await prepareSize(data.source, data.look, texturePixels);
    if (!render) throw Error('Could not open this model.');
    const result = render(data);
    port.postMessage(result satisfies SizeReply, [result.frame!.rgba.buffer]);
  } catch (e) {
    port.postMessage({ error: e instanceof Error ? e.message : 'Could not compare the sizes.' } satisfies SizeReply);
  }
};
