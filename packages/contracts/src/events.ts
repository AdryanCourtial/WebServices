import type { LlmReply } from './jobs.js';

// Events exchanged through NATS JetStream: something happened, every
// interested service hears about it. Work to do goes through BullMQ (jobs.ts).

export const Subjects = {
  /** Where the job runner replies to the enricher's jobs: its return address */
  EnricherLlmReply: 'enricher.llm-reply',
  RecipeCreated: 'recipe.created',
} as const;

/** Carries the recipe content: the enricher needs nothing else for its prompt */
export interface RecipeCreated {
  ingredients: string[];
  recipeId: string;
  steps: string[];
  title: string;
}

export interface MessageMap {
  [Subjects.EnricherLlmReply]: LlmReply;
  [Subjects.RecipeCreated]: RecipeCreated;
}

export type Subject = keyof MessageMap;
