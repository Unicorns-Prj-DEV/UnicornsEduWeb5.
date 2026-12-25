import { Module } from '@nestjs/common';
import { ActionHistoryModule } from 'src/action-history/action-history.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { StudentAccessSyncModule } from 'src/student-access-sync/student-access-sync.module';
import { EntranceTestService } from './entrance-test.service';

/** Lớp test đầu vào (ENG) + tự lên Học chính thức khi nạp ví (mọi instance). */
@Module({
  imports: [PrismaModule, ActionHistoryModule, StudentAccessSyncModule],
  providers: [EntranceTestService],
  exports: [EntranceTestService],
})
export class EntranceTestModule {}
