import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { redisConnection } from '@recipes/config';
import { LLM_JOB_OPTIONS, LLM_QUEUE } from '@recipes/contracts';
import { grpcOptions } from '@recipes/contracts/grpc';
import { MessagingModule } from '@recipes/messaging';

import { config } from './config.js';
import { EnricherService, RECIPE_CLIENT } from './enricher.service.js';

@Module({
  imports: [
    MessagingModule.forRoot({ servers: config.natsUrl, service: 'enricher' }),
    // Producer only: the job runner processes the jobs
    BullModule.forRoot({ connection: redisConnection(config.redisUrl) }),
    BullModule.registerQueue({
      defaultJobOptions: LLM_JOB_OPTIONS,
      name: LLM_QUEUE,
    }),
    // Same client as the gateway's, to write the descriptions
    ClientsModule.register([
      { name: RECIPE_CLIENT, ...grpcOptions('recipe', config.recipeGrpcUrl) },
    ]),
  ],
  providers: [EnricherService],
})
export class AppModule {}
