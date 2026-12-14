// Moderation of sensor profiles (App Store guideline 1.2), run on the RoSeMAN host:
//
//   npm run moderate -- reports [--all]          open reports, newest first (--all: resolved too)
//   npm run moderate -- hide <sensor> [reason]   take the shown profile version down
//   npm run moderate -- unhide <sensor>
//   npm run moderate -- hide-image <cid>         take one photo down wherever it is shown
//   npm run moderate -- unhide-image <cid>
//   npm run moderate -- ban <owner> [reason]     hide every profile of an owner, new versions too
//   npm run moderate -- unban <owner>
//   npm run moderate -- resolve <report-id|sensor> [note]   close reports without action
//
// hide, hide-image and ban also close the open reports of that sensor. In the container:
// node dist/scripts/moderate.js <command> …
import 'robonomics-api-augment';
import '../env-bootstrap.js';

import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { appConfig } from '../config/index.js';
import { DatabaseModule } from '../database/database.module.js';
import { ProfileModerationRepository } from '../database/repositories/profile-moderation.repository.js';
import { SensorProfileRepository } from '../database/repositories/sensor-profile.repository.js';
import { moderate } from '../profile/moderate-command.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig] }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        uri: cfg.get<string>('app.mongodbUri'),
        autoIndex: false,
      }),
    }),
    DatabaseModule,
  ],
})
class ModerateModule {}

async function run(): Promise<void> {
  const app = await NestFactory.createApplicationContext(ModerateModule, {
    logger: ['error', 'warn'],
  });
  try {
    process.exitCode = await moderate(
      process.argv.slice(2),
      app.get(SensorProfileRepository),
      app.get(ProfileModerationRepository),
      (l) => console.log(l),
    );
  } finally {
    await app.close();
  }
}

run().catch((err: unknown) => {
  new Logger('Moderate').error(
    'Failed',
    err instanceof Error ? err.stack : String(err),
  );
  process.exitCode = 1;
});
