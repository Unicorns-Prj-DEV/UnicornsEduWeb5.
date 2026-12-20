import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from 'src/prisma/prisma.module';
import { UniojStudentSyncModule } from 'src/unioj-student-sync/unioj-student-sync.module';
import { UniojMentorSyncController } from './unioj-mentor-sync.controller';
import { UniojMentorSyncJob } from './unioj-mentor-sync.job';
import { UniojMentorSyncService } from './unioj-mentor-sync.service';

/** Liên kết mentor LMS ↔ UNIOJ (`/api/partner-mentors/`, chỉ instance IT). */
@Module({
  imports: [ConfigModule, PrismaModule, UniojStudentSyncModule],
  controllers: [UniojMentorSyncController],
  providers: [UniojMentorSyncService, UniojMentorSyncJob],
})
export class UniojMentorSyncModule {}
