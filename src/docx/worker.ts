import { ManuscriptError, type ManuscriptProblem } from './manuscript';
import { readDocx } from './read';

/** Manuscripts are read on a thread of their own: a file made to hang or to fill memory cannot take the open project with it. */

export type Reply = Awaited<ReturnType<typeof readDocx>> | { problem: ManuscriptProblem; detail: string };

const send = (reply: Reply) => (self as unknown as { postMessage: (reply: Reply) => void }).postMessage(reply);

self.onmessage = async ({ data }: MessageEvent<Uint8Array>) => {
  try {
    send(await readDocx(data));
  } catch (error) {
    send(error instanceof ManuscriptError ? { problem: error.problem, detail: error.message } : { problem: 'damaged', detail: String(error) });
  }
};
