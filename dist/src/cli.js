#!/usr/bin/env node
import { Command } from 'commander';
import process from 'node:process';
import { buildService } from './app-service.js';
import { listViaHost, installViaHost, removeViaHost, statusViaHost } from './client.js';
import { loadConfig } from './config.js';
import { createHostServer } from './http-server.js';
const program = new Command();
program
    .name('sandstorm-server')
    .description('Host and proxy audited Node.js apps from MinIO on a shared port.');
program
    .command('start')
    .description('Start the host server')
    .action(async () => {
    const service = await buildService();
    await service.bootstrap();
    const server = createHostServer(service);
    server.listen(service.config.port, service.config.host ?? '127.0.0.1', () => {
        console.log(`sandbox-webserver listening on http://${service.config.host ?? '127.0.0.1'}:${service.config.port}`);
    });
    const shutdown = async () => {
        server.close();
        await service.shutdown();
        process.exit(0);
    };
    process.on('SIGINT', () => {
        shutdown().catch((error) => {
            console.error(error);
            process.exit(1);
        });
    });
    process.on('SIGTERM', () => {
        shutdown().catch((error) => {
            console.error(error);
            process.exit(1);
        });
    });
});
program
    .command('install')
    .requiredOption('--path <path>', 'Logical app path, for example will/app1')
    .requiredOption('--bucket <bucket>', 'MinIO bucket')
    .requiredOption('--object-key <objectKey>', 'MinIO object key')
    .description('Install or replace an app from MinIO')
    .action(async (commandOptions) => {
    const config = await loadConfig();
    const result = await installViaHost(config, {
        path: commandOptions.path,
        bucket: commandOptions.bucket,
        objectKey: commandOptions.objectKey
    });
    console.log(JSON.stringify(result, null, 2));
});
program
    .command('remove')
    .requiredOption('--path <path>', 'Logical app path, for example will/app1')
    .description('Remove an installed app')
    .action(async (commandOptions) => {
    const config = await loadConfig();
    const result = await removeViaHost(config, { path: commandOptions.path });
    console.log(JSON.stringify(result, null, 2));
});
program
    .command('list')
    .description('List installed apps')
    .action(async () => {
    const config = await loadConfig();
    const result = await listViaHost(config);
    console.log(JSON.stringify(result, null, 2));
});
program
    .command('status')
    .requiredOption('--path <path>', 'Logical app path, for example will/app1')
    .description('Show app status')
    .action(async (commandOptions) => {
    const config = await loadConfig();
    const result = await statusViaHost(config, { path: commandOptions.path });
    console.log(JSON.stringify(result, null, 2));
});
program.parseAsync(process.argv).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
});
