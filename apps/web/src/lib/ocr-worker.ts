/**
 * The recogniser's worker: loads the two networks once, then reads pictures.
 *
 * Everything it fetches is on this origin, put there by
 * `scripts/vendor-ocr-assets.mjs` and the build. The picture arrives as pixels
 * and leaves as words; neither is stored, logged or sent anywhere.
 */
import * as ort from 'onnxruntime-web/wasm';
import {
  charactersFrom,
  readPicture,
  type Network,
  type Networks,
  type Picture,
} from './ocr-engine.js';

export type OcrRequest = { readonly start: string } | { readonly picture: Picture };
export type OcrReply =
  | { readonly ready: true }
  | { readonly lines: { readonly done: number; readonly total: number } }
  | { readonly reading: Awaited<ReturnType<typeof readPicture>> }
  | { readonly failed: true };

/* More than one thread needs headers that would break the sign-in frames. */
ort.env.wasm.numThreads = 1;

const fetched = async (url: string): Promise<Response> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('missing recogniser file');
  return response;
};

async function network(url: string): Promise<Network> {
  const session = await ort.InferenceSession.create(await (await fetched(url)).arrayBuffer());
  const [input = '', output = ''] = [session.inputNames[0], session.outputNames[0]];
  return async ({ data, dims }) => {
    const result = (await session.run({ [input]: new ort.Tensor('float32', data, dims) }))[output];
    if (result === undefined) throw new Error('no reading');
    return { data: result.data as Float32Array, dims: result.dims };
  };
}

let networks: Promise<Networks> | undefined;

const answer = async (request: OcrRequest): Promise<OcrReply> => {
  if ('start' in request) {
    const base = request.start;
    networks = Promise.all([
      network(`${base}/detect.onnx`),
      network(`${base}/recognise.onnx`),
      fetched(`${base}/characters.txt`).then((list) => list.text()),
    ]).then(([detect, recognise, list]) => ({
      detect,
      recognise,
      characters: charactersFrom(list),
    }));
    await networks;
    return { ready: true };
  }
  if (networks === undefined) return { failed: true };
  const onLines = (done: number, total: number): void => {
    self.postMessage({ lines: { done, total } } satisfies OcrReply);
  };
  return { reading: await readPicture(request.picture, await networks, onLines) };
};

self.onmessage = (event: MessageEvent<OcrRequest>): void => {
  /* The cause is not passed on: it can carry what the engine was reading. */
  void answer(event.data)
    .catch((): OcrReply => ({ failed: true }))
    .then((reply) => {
      self.postMessage(reply);
    });
};
