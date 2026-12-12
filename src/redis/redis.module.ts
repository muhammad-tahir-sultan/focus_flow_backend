import { Module, Global, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

const REDIS_CONNECT_TIMEOUT_MS = 2500;

@Global()
@Module({
    providers: [
        {
            provide: REDIS_CLIENT,
            inject: [ConfigService],
            useFactory: async (configService: ConfigService): Promise<RedisClientType | null> => {
                const logger = new Logger('RedisModule');
                const redisUrl = configService.get<string>('REDIS_URL');
                const redisHost = configService.get<string>('REDIS_HOST');

                if (!redisUrl && !redisHost) {
                    logger.warn('Redis is not configured (REDIS_URL/REDIS_HOST missing); running without cache.');
                    return null;
                }

                const client: RedisClientType = redisUrl
                    ? createClient({
                          url: redisUrl,
                          socket: {
                              connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
                              reconnectStrategy: () => false,
                          },
                      })
                    : createClient({
                          username: configService.get<string>('REDIS_USERNAME') || 'default',
                          password: configService.get<string>('REDIS_PASSWORD'),
                          socket: {
                              host: redisHost,
                              port: Number(configService.get<string>('REDIS_PORT') || 6379),
                              connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
                              reconnectStrategy: () => false,
                          },
                      });

                client.on('error', (err) => {
                    logger.warn(`Redis client error: ${err?.message || err}`);
                });

                let timeoutId: NodeJS.Timeout | undefined;
                try {
                    await Promise.race([
                        client.connect(),
                        new Promise((_, reject) => {
                            timeoutId = setTimeout(
                                () => reject(new Error('Redis connection timed out')),
                                REDIS_CONNECT_TIMEOUT_MS,
                            );
                        }),
                    ]);
                    logger.log('Redis connected successfully');
                    return client;
                } catch (err: any) {
                    logger.warn(`Redis unavailable (${err?.message || err}); continuing without cache.`);
                    try {
                        await client.disconnect();
                    } catch {
                        // Ignore cleanup errors for a failed connection
                    }
                    return null;
                } finally {
                    if (timeoutId) {
                        clearTimeout(timeoutId);
                    }
                }
            },
        },
    ],
    exports: [REDIS_CLIENT],
})
export class RedisModule { }
