#!/usr/bin/env node
import { Command } from 'commander';
import process from 'node:process';
import { AppService } from './app-service.js';
import { loadConfig } from './config.js';
import { createHostServer } from './http-server.js';

const program = new Command();

program
  .name('sandstorm-server')
  .description('Watch a directory, auto-load Node.js apps, and expose them on a shared port.')
  .requiredOption('-c, --config <path>', 'Path to YAML config');

program
  .command('start')
  .description('Start the host server')
  .action(async () => {
    const options = program.opts<{ config: string }>();
    const config = await loadConfig(options.config);
    const service = new AppService(config);
    await service.bootstrap();
    const server = createHostServer(service);
    server.listen(service.config.port, service.config.host ?? '127.0.0.1', () => {
      console.log(`sandstorm-server listening on http://${service.config.host ?? '127.0.0.1'}:${service.config.port}`);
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
  .command('list')
  .description('List discovered apps')
  .action(async () => {
    const options = program.opts<{ config: string }>();
    const config = await loadConfig(options.config);
    const response = await fetch(`http://${config.host ?? '127.0.0.1'}:${config.port}/_sandbox/apps`);
    if (!response.ok) {
      throw new Error(await response.text());
    }
    console.log(JSON.stringify(await response.json(), null, 2));
  });

program
  .command('status')
  .requiredOption('--path <path>', 'Logical app path, for example will/app1')
  .description('Show app status')
  .action(async (commandOptions) => {
    const options = program.opts<{ config: string }>();
    const config = await loadConfig(options.config);
    const response = await fetch(
      `http://${config.host ?? '127.0.0.1'}:${config.port}/_sandbox/status/${encodeURIComponent(commandOptions.path)}`
    );
    if (!response.ok) {
      throw new Error(await response.text());
    }
    console.log(JSON.stringify(await response.json(), null, 2));
  });

program.parseAsync(process.argv).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
