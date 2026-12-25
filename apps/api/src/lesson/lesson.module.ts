import { Module } from '@nestjs/common';
import { ActionHistoryModule } from '../action-history/action-history.module';
import { AuthModule } from '../auth/auth.module';
import { FixedSalarySettingsModule } from '../fixed-salary-settings/fixed-salary-settings.module';
import { NotificationModule } from '../notification/notification.module';
import { PrismaModule } from '../prisma/prisma.module';
import { LessonController } from './lesson.controller';
import { LessonManagementGuard } from './lesson-management.guard';
import { LessonPlanTeamController } from './lesson-plan-team.controller';
import { LessonPlanTeamService } from './lesson-plan-team.service';
import { LessonService } from './lesson.service';
import { LessonTaskProgressReportController } from './lesson-task-progress-report.controller';
import { LessonTaskProgressReportService } from './lesson-task-progress-report.service';

@Module({
  imports: [
    PrismaModule,
    ActionHistoryModule,
    NotificationModule,
    // Bật/tắt role Ban Chuyên môn (LessonPlanTeamService, 25/12/2026).
    AuthModule,
    FixedSalarySettingsModule,
  ],
  controllers: [
    LessonController,
    LessonTaskProgressReportController,
    LessonPlanTeamController,
  ],
  providers: [
    LessonService,
    LessonManagementGuard,
    LessonTaskProgressReportService,
    LessonPlanTeamService,
  ],
  exports: [LessonService],
})
export class LessonModule {}
