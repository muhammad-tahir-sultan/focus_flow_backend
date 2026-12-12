import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import express from 'express';

const ALLOWED_ORIGINS: (string | RegExp)[] = [
    'https://focus-flow-tracker.vercel.app',
    /^https:\/\/focus-flow-tracker.*\.vercel\.app$/,
    'http://localhost:5173',
    'http://localhost:5174',
];

let cachedServer: any;
let bootstrapPromise: Promise<any> | null = null;

function isOriginAllowed(origin?: string): boolean {
    if (!origin) return false;
    const extraOrigin = process.env.FRONTEND_URL_PRODUCTION;
    if (extraOrigin && origin === extraOrigin) return true;
    return ALLOWED_ORIGINS.some((allowed) =>
        typeof allowed === 'string' ? allowed === origin : allowed.test(origin),
    );
}

async function bootstrapServer() {
    if (cachedServer) {
        return cachedServer;
    }

    if (!bootstrapPromise) {
        bootstrapPromise = (async () => {
            const expressApp = express();
            const app = await NestFactory.create(
                AppModule,
                new ExpressAdapter(expressApp),
            );
            app.enableCors({
                origin: (origin, callback) => {
                    if (!origin || isOriginAllowed(origin)) {
                        callback(null, true);
                    } else {
                        callback(null, false);
                    }
                },
                methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
                credentials: true,
                allowedHeaders: 'Content-Type,Accept,Authorization,X-Requested-With',
            });
            app.useGlobalPipes(new ValidationPipe());
            await app.init();
            cachedServer = expressApp;
            return cachedServer;
        })().catch((err) => {
            bootstrapPromise = null;
            throw err;
        });
    }

    return bootstrapPromise;
}

export default async (req: any, res: any) => {
    try {
        const server = await bootstrapServer();
        server(req, res);
    } catch (err: any) {
        console.error('Serverless bootstrap error:', err);
        const origin = req?.headers?.origin;
        if (isOriginAllowed(origin)) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Access-Control-Allow-Credentials', 'true');
        }
        res.status(500).json({
            statusCode: 500,
            message: 'Backend initialization failed',
            error: err?.message || 'Internal Server Error',
        });
    }
};
