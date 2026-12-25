import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CourseAccessService } from 'src/class/course-access.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { StaffOperationsModule } from 'src/staff-ops/staff-operations.module';
import { ProtectedVideoAccessService } from './protected-video-access.service';
import { ProtectedVideoController } from './protected-video.controller';
import { ProtectedVideoSyncJob } from './protected-video-sync.job';
import { ProtectedVideoService } from './protected-video.service';
import { UniojVideoSyncClient } from './unioj-video-sync.client';

@Module({
  // Không import ClassModule (ClassModule → SessionModule → ProtectedVideoModule):
  // CourseAccessService chỉ phụ thuộc PrismaService nên khai báo provider riêng.
  imports: [HttpModule, ConfigModule, PrismaModule, StaffOperationsModule],
  controllers: [ProtectedVideoController],
  providers: [
    ProtectedVideoService,
    ProtectedVideoAccessService,
    CourseAccessService,
    UniojVideoSyncClient,
    ProtectedVideoSyncJob,
  ],
  exports: [ProtectedVideoService],
})
export class ProtectedVideoModule {}
