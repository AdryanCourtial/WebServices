import type { Queue } from 'bullmq';

import { InjectQueue } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import { type ClientGrpc } from '@nestjs/microservices';
import {
  LLM_JOB,
  LLM_QUEUE,
  type LlmJobData,
  type LlmReply,
  type RecipeCreated,
  type RecipeServiceClient,
  Subjects,
} from '@recipes/contracts';
import { MessagingService } from '@recipes/messaging';
import { lastValueFrom } from 'rxjs';

import { buildPrompt } from './prompts.js';

/** Injection token of the recipe service client, registered in app.module.ts */
export const RECIPE_CLIENT = 'RECIPE_CLIENT';

/** Turns a new recipe into an LLM job, then the LLM reply into a description */
@Injectable()
export class EnricherService implements OnApplicationBootstrap, OnModuleInit {
  private readonly logger = new Logger(EnricherService.name);
  // Set in onModuleInit, once the gRPC client is ready
  private recipes!: RecipeServiceClient;

  constructor(
    @InjectQueue(LLM_QUEUE) private readonly llmQueue: Queue<LlmJobData>,
    private readonly messaging: MessagingService,
    @Inject(RECIPE_CLIENT) private readonly client: ClientGrpc,
  ) {}

  async onApplicationBootstrap() {
    await this.messaging.consume(Subjects.RecipeCreated, (event) =>
      this.onRecipeCreated(event),
    );
    await this.messaging.consume(Subjects.EnricherLlmReply, (reply) =>
      this.onLlmReply(reply),
    );
  }

  onModuleInit() {
    this.recipes = this.client.getService<RecipeServiceClient>('RecipeService');
  }

  /** The recipe id comes back as the correlation id */
  private async onLlmReply(reply: LlmReply) {
    if (reply.status === 'failed') {
      this.logger.warn(
        `Recipe ${reply.correlationId}: enrichment failed (${reply.reason})`,
      );
    }
    // The recipe service down? This throws, and the reply comes back later
    await lastValueFrom(
      this.recipes.setDescription({
        description: reply.status === 'done' ? reply.text.trim() : '',
        id: reply.correlationId,
        status: reply.status,
      }),
    );
  }

  private async onRecipeCreated(recipe: RecipeCreated) {
    await this.llmQueue.add(LLM_JOB, {
      correlationId: recipe.recipeId,
      replyTo: Subjects.EnricherLlmReply,
      ...buildPrompt(recipe),
    });
  }
}
