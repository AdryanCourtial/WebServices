import type { JobsOptions } from 'bullmq';

import type { MessageMap, Subject } from './events.js';

// Work to do goes through BullMQ: each job is processed once, by one job runner.
// The job runner knows nothing of its producers: each job tells it where to
// reply (`replyTo`), and what to send back (`correlationId`).

export const LLM_QUEUE = 'llm';
export const LLM_JOB = 'generate';

export interface LlmJobData {
  /** The producer's own id, sent back as is: opaque to the job runner */
  correlationId: string;
  prompt: string;
  /** The subject of the reply, chosen by the producer */
  replyTo: LlmReplySubject;
  system: string;
}

/** Published on `replyTo`: the text, or why there is none */
export type LlmReply =
  | { correlationId: string; reason: string; status: 'failed' }
  | { correlationId: string; status: 'done'; text: string };

/** The subjects declared with an `LlmReply` message, in events.ts */
export type LlmReplySubject = {
  [S in Subject]: MessageMap[S] extends LlmReply ? S : never;
}[Subject];

export const LLM_JOB_OPTIONS: JobsOptions = {
  // 3 attempts, 1 s then 2 s between them
  attempts: 3,
  backoff: { delay: 1000, type: 'exponential' },
  removeOnComplete: { age: 3600 },
  removeOnFail: { age: 24 * 3600 },
};
