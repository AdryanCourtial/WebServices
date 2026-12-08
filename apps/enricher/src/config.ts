import { env, loadEnvFile } from '@recipes/config';

loadEnvFile();

export const config = {
  natsUrl: env('NATS_URL', 'nats://localhost:4222'),
  /** The enricher writes the descriptions through the recipe service API */
  recipeGrpcUrl: env('RECIPE_GRPC_URL', 'localhost:50052'),
  redisUrl: env('REDIS_URL', 'redis://localhost:6379'),
};
