import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LessonKind, QuestionSkill } from 'generated/enums';
import { BlankAnswerConstraint } from './attempt.dto';
import { MAX_BLANKS } from 'src/attempt/fill-blank';
import { CONTENT_LIMITS, HTTP_URL_OPTIONS } from './content-limits';
import type { SharedMaterialResponseDto } from './shared-material.dto';

/** Tổng điểm tối đa của một tiết: 1000 điểm (đơn vị 1/100). */
export const LESSON_TOTAL_POINTS_MAX = 100_000;

/** Product cap for practice lesson duration (12 hours). Matches FE + schema docs. */
export const PRACTICE_DURATION_MIN_MINUTES = 1;
export const PRACTICE_DURATION_MAX_MINUTES = 720;

export class LessonCreateDto {
  @ApiProperty({
    description: 'Loại tiết học: lý thuyết hoặc thực hành',
    enum: LessonKind,
    example: LessonKind.theory,
  })
  @IsEnum(LessonKind)
  kind: LessonKind;

  @ApiPropertyOptional({
    description: 'ID khoá học (bắt buộc khi tiết thuộc chuyên đề cấp khoá)',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  courseId?: string | null;

  @ApiPropertyOptional({
    description: 'ID chuyên đề (bắt buộc khi tiết thuộc khoá học)',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  moduleId?: string | null;

  @ApiPropertyOptional({
    description:
      'ID lớp học (bắt buộc khi tiết riêng lớp; loại trừ courseId+moduleId)',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  classId?: string | null;

  @ApiProperty({
    description: 'Tiêu đề tiết học',
    example: 'Ma trận và định thức',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    description:
      'Link video YouTube nhúng. Chỉ tiết lý thuyết; tiết thực hành bị từ chối.',
    nullable: true,
    maxLength: CONTENT_LIMITS.url,
  })
  @IsOptional()
  @ValidateIf((_, value) => typeof value === 'string' && value.trim() !== '')
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(CONTENT_LIMITS.url)
  videoUrl?: string | null;

  @ApiPropertyOptional({
    description:
      'Nội dung tiết lý thuyết (HTML rich text). Tiết thực hành bị từ chối.',
    nullable: true,
    maxLength: CONTENT_LIMITS.theoryContent,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CONTENT_LIMITS.theoryContent)
  content?: string | null;

  @ApiPropertyOptional({
    description:
      'Thời lượng làm bài (phút/lượt, tính từ lúc học sinh bấm bắt đầu) của tiết thực hành. Bắt buộc khi tạo tiết thực hành; tiết lý thuyết bị bỏ qua. 1–720.',
    example: 60,
  })
  @IsOptional()
  @IsInt()
  @Min(PRACTICE_DURATION_MIN_MINUTES)
  @Max(PRACTICE_DURATION_MAX_MINUTES)
  durationMinutes?: number;
}

export class LessonUpdateDto {
  @ApiPropertyOptional({ description: 'Tiêu đề tiết học' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description: 'Link video YouTube nhúng. Tiết thực hành bị từ chối.',
    nullable: true,
    maxLength: CONTENT_LIMITS.url,
  })
  @IsOptional()
  @ValidateIf((_, value) => typeof value === 'string' && value.trim() !== '')
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(CONTENT_LIMITS.url)
  videoUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Nội dung tiết lý thuyết (HTML). Tiết thực hành bị từ chối.',
    nullable: true,
    maxLength: CONTENT_LIMITS.theoryContent,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CONTENT_LIMITS.theoryContent)
  content?: string | null;

  @ApiPropertyOptional({
    description:
      'Tên nhóm Tự chọn 1 (tiết thực hành IT), vd "Khoa học máy tính"',
    nullable: true,
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  elective1Name?: string | null;

  @ApiPropertyOptional({
    description:
      'Tên nhóm Tự chọn 2 (tiết thực hành IT), vd "Tin học ứng dụng"',
    nullable: true,
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  elective2Name?: string | null;

  @ApiPropertyOptional({
    description:
      'Thời lượng làm bài (phút/lượt, tính từ lúc học sinh bấm bắt đầu) của tiết thực hành. Áp cho mọi lớp từ lượt bắt đầu sau khi sửa; lượt đang làm giữ snapshot. Tiết lý thuyết bị từ chối. 1–720.',
    example: 60,
  })
  @IsOptional()
  @IsInt()
  @Min(PRACTICE_DURATION_MIN_MINUTES)
  @Max(PRACTICE_DURATION_MAX_MINUTES)
  durationMinutes?: number;
}

export interface LessonResponseDto {
  id: string;
  kind: LessonKind;
  courseId: string | null;
  moduleId: string | null;
  classId: string | null;
  title: string;
  /** Link YouTube gốc; luôn null ở response cho học sinh (Video bảo vệ). */
  videoUrl: string | null;
  /** Chỉ response cho học sinh: tiết có video (xin link qua `…/playback`). */
  hasVideo?: boolean;
  content: string | null;
  order: number;
  /** Tên nhóm tự chọn (tiết thực hành IT). */
  elective1Name?: string | null;
  elective2Name?: string | null;
  /** Thời lượng làm bài (phút/lượt) — chỉ tiết thực hành. */
  durationMinutes?: number | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Có trên GET list tiết trong chuyên đề — số câu hỏi ôn nhẹ (lý thuyết). */
  quizCount?: number;
  /** Có trên GET list tiết trong chuyên đề — số câu hỏi gắn (thực hành). */
  questionCount?: number;
}

/**
 * Một dòng trong Thư viện đề thi: tiết `practice` của khoá, kèm chuyên đề
 * chứa nó và số câu hỏi đã gắn.
 */
export interface ExamLibraryItemDto extends LessonResponseDto {
  module: { id: string; title: string; sortOrder: number } | null;
  questionCount: number;
}

export class ModuleCreateDto {
  @ApiPropertyOptional({
    description:
      'ID khoá học. POST /course/:courseId/modules lấy id từ path; body có thể bỏ qua.',
  })
  @IsOptional()
  @IsString()
  courseId?: string;

  @ApiProperty({
    description: 'Tiêu đề chuyên đề',
    example: 'Đại số tuyến tính',
  })
  @IsString()
  title: string;

  @ApiPropertyOptional({
    description:
      'ID chuyên đề cha (phải là chuyên đề gốc cùng khoá — chỉ lồng 2 tầng). Bỏ trống = chuyên đề gốc.',
  })
  @IsOptional()
  @IsString()
  parentId?: string;
}

export class ModuleUpdateDto {
  @ApiPropertyOptional({ description: 'Tiêu đề chuyên đề' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({
    description:
      'Chuyển chuyên đề: id chuyên đề gốc cùng khoá = thành chuyên đề con; `null` = đưa về gốc; bỏ qua = giữ nguyên.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  parentId?: string | null;
}

export interface ModuleResponseDto {
  id: string;
  courseId: string;
  /** Chuyên đề cha; null = chuyên đề gốc (ADR 2026-12-30-nested-modules). */
  parentId: string | null;
  title: string;
  /** Thứ tự giữa các chuyên đề cùng cha. */
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
  /** Có trên GET list chuyên đề của khoá — số tiết trực tiếp (không tính con). */
  lessonCount?: number;
  /** Có trên GET list chuyên đề của khoá — số chuyên đề con. */
  childCount?: number;
}

export class ClassContentCreateDto {
  @ApiProperty({
    description:
      'ID tiết (lý thuyết hoặc thực hành) có sẵn của khoá để thêm vào lớp. Tiết thực hành thành lần giao.',
  })
  @IsString()
  lessonId!: string;

  @ApiPropertyOptional({
    description:
      'Thời điểm mở bài của lần giao (ISO 8601). Tuỳ chọn khi thực hành: bỏ trống thì backend lấy thời điểm item được thêm vào lớp (đồng hồ server, không phải giờ client).',
    example: '2026-09-07T13:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  openAt?: string;

  @ApiPropertyOptional({
    description:
      'Hạn làm bài của lần giao (ISO 8601): từ mốc này không bắt đầu lượt mới; lượt dở vẫn chạy hết thời lượng. Bỏ qua khi tạo = hạn xem nội dung của lớp (lớp không hạn → không hạn). `null` = không có hạn. Phải sau `openAt`.',
    nullable: true,
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  closeAt?: string | null;

  @ApiPropertyOptional({
    description:
      'Đảo câu: mỗi lượt làm xáo thứ tự câu (đề IT xáo trong từng nhóm Phần I / bắt buộc / Tự chọn 1 / Tự chọn 2) và thứ tự phương án, nhận định. Câu có phương án nhắc vị trí (vd «Cả A và B», «ở trên») giữ nguyên thứ tự phương án. Mặc định true khi tạo; chỉ áp cho lượt bắt đầu sau khi đổi.',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  shuffleQuestions?: boolean;
}

export class ClassContentScheduleUpdateDto {
  @ApiProperty({
    description: 'Thời điểm mở bài của lần giao (ISO 8601). Không đụng đề.',
    example: '2026-09-07T13:00:00.000Z',
  })
  @IsDateString()
  openAt: string;

  @ApiPropertyOptional({
    description:
      'Hạn làm bài của lần giao (ISO 8601): từ mốc này không bắt đầu lượt mới; lượt dở vẫn chạy hết thời lượng. Bỏ qua = giữ hạn hiện tại. `null` = không có hạn. Phải sau `openAt`.',
    nullable: true,
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsOptional()
  @IsDateString()
  closeAt?: string | null;

  @ApiPropertyOptional({
    description:
      'Đảo câu: mỗi lượt làm xáo thứ tự câu (đề IT xáo trong từng nhóm Phần I / bắt buộc / Tự chọn 1 / Tự chọn 2) và thứ tự phương án, nhận định. Câu có phương án nhắc vị trí (vd «Cả A và B», «ở trên») giữ nguyên thứ tự phương án. Mặc định true khi tạo; chỉ áp cho lượt bắt đầu sau khi đổi.',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  shuffleQuestions?: boolean;

  @ApiPropertyOptional({
    description:
      'Năm sinh áp dụng (chỉ Lớp test đầu vào): học sinh có năm sinh ngoài tập này không thấy lần giao. Mảng rỗng = mọi học sinh; học sinh chưa có năm sinh thấy mọi lần giao. Bỏ qua = giữ nguyên.',
    type: [Number],
    example: [2012],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1950, { each: true })
  @Max(2100, { each: true })
  targetBirthYears?: number[];
}

export interface ClassContentItemResponseDto {
  id: string;
  lessonId: string;
  kind: 'lesson';
  lessonKind: 'theory' | 'practice';
  sortOrder: number;
  title: string;
  kindLabel: string;
  source: 'course' | 'class';
  /** Chuyên đề trực tiếp chứa tiết (có thể là chuyên đề con). */
  moduleId?: string;
  moduleTitle?: string;
  /** `sort_order` của chuyên đề trực tiếp chứa tiết — web xếp mục chuyên đề con theo số này. */
  moduleSortOrder?: number;
  /** Chuyên đề cha khi tiết nằm trong chuyên đề con; thiếu = tiết thuộc chuyên đề gốc. */
  parentModuleId?: string;
  parentModuleTitle?: string;
  openAt: Date | string | null;
  /** Hạn làm bài của lần giao; null = không hạn. */
  closeAt: Date | string | null;
  /** Thời lượng hiệu lực: đã chốt trên lần giao cũ, không thì của tiết thực hành. */
  durationMinutes: number | null;
  /** Đảo câu + đảo phương án mỗi lượt làm. */
  shuffleQuestions: boolean;
  /** Năm sinh áp dụng (Lớp test đầu vào); rỗng = mọi học sinh. */
  targetBirthYears: number[];
  isOpen: boolean;
  hiddenAt: Date | string | null;
  hiddenByStaffId: string | null;
  /** `module_removed` = ẩn kèm khi gỡ khỏi lớp (item đã gỡ không trả về staff); `manual` = gia sư Ẩn. */
  hiddenReason: 'manual' | 'module_removed' | null;
}

/**
 * Quyền của người đang xem trên tab nội dung lớp (`GET /class/:classId/content/access`,
 * 24/12/2026). Chỉ trả 200 khi người đó trong phạm vi xem; ngoài phạm vi → 404.
 */
export interface ClassContentAccessDto {
  /** Luôn `true` khi trả 200: xem chuyên đề / tiết / lần giao, Kết quả, Bài làm (chế độ Xem), in Đề in. */
  canView: true;
  /** Thêm / gỡ tiết và chuyên đề, sắp xếp, ẩn / khôi phục, đổi lịch lần giao, sửa tiết riêng (legacy) của lớp. */
  canManage: boolean;
  /** Chấm tự luận (chế độ Chấm điểm của Bài làm). */
  canGrade: boolean;
  /** Khoá của lớp — đích của lối «Sửa trong khoá». */
  courseId: string;
  /** Sửa được nội dung khoá (Admin, đội chuyên môn của khoá) → hiện «Sửa trong khoá» trên tiết lý thuyết của khoá. */
  canEditCourseContent: boolean;
}

/**
 * Nội dung lớp gom theo **chuyên đề gốc** (trang lớp admin/staff + học sinh). Nhóm gồm
 * tiết của chính chuyên đề gốc lẫn mọi chuyên đề con của nó (ADR 2026-12-30-nested-modules):
 * client tách mục con bằng `item.moduleId !== group.moduleId` (thứ tự item đã đúng: tiết của
 * gốc trước, rồi từng chuyên đề con theo `sortOrder`).
 */
export interface ClassContentModuleGroupDto {
  /** Chuyên đề gốc; `null` = nhóm item không thuộc chuyên đề nào (xếp cuối). */
  moduleId: string | null;
  title: string;
  /** `true` với mọi nhóm chuyên đề; `false` chỉ ở nhóm `null`. */
  added: boolean;
  /** Theo chuyên đề (gốc rồi con), trong chuyên đề theo `order` tiết. */
  theoryItems: ClassContentItemResponseDto[];
  /** Theo chuyên đề (gốc rồi con), trong chuyên đề theo `sortOrder` item. */
  practiceItems: ClassContentItemResponseDto[];
}

export interface TheoryLessonViewResponseDto {
  classContentItemId: string;
  lessonId: string;
  studentId: string;
  lastViewedAt: Date | string;
}

export interface ClassTheoryProgressStudentDto {
  studentId: string;
  studentName: string;
  viewed: boolean;
  lastViewedAt: Date | string | null;
  completedQuiz: boolean;
  answeredQuizQuestionCount: number;
  quizQuestionCount: number;
}

export interface ClassTheoryProgressDto {
  classId: string;
  classContentItemId: string;
  lessonId: string;
  title: string;
  rosterCount: number;
  viewedCount: number;
  completedQuizCount: number;
  quizQuestionCount: number;
  students: ClassTheoryProgressStudentDto[];
}

export class QuestionLinkCreateDto {
  @ApiProperty({ description: 'ID câu hỏi từ ngân hàng câu hỏi' })
  @IsString()
  questionId: string;

  @ApiPropertyOptional({ description: 'Thứ tự hiển thị', nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number | null;

  @ApiPropertyOptional({
    description:
      'Điểm của câu hỏi. Hồ sơ JP: trọng số câu-trong-tiết (≥ 1, null = 1), đề chia 100 theo trọng số lúc bắt đầu làm bài',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number | null;

  @ApiPropertyOptional({
    description:
      'Vị trí câu trong đề (chỉ hồ sơ IT): required = Bắt buộc, elective_1/2 = Tự chọn 1/2',
    enum: ['required', 'elective_1', 'elective_2'],
  })
  @IsOptional()
  @IsIn(['required', 'elective_1', 'elective_2'])
  slot?: 'required' | 'elective_1' | 'elective_2';

  @ApiPropertyOptional({
    description:
      'Thêm câu làm ý của câu lớn này (hồ sơ JP); `points` khi đó là trọng số tương đối của ý trong câu lớn. Bỏ trống = câu đứng riêng.',
  })
  @IsOptional()
  @IsUUID()
  compoundId?: string;
}

export class QuestionLinkUpdateDto {
  @ApiPropertyOptional({ description: 'Thứ tự hiển thị', nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  order?: number | null;

  @ApiPropertyOptional({
    description:
      'Điểm của câu hỏi. Hồ sơ JP: trọng số câu-trong-tiết (≥ 1, null = 1), đề chia 100 theo trọng số lúc bắt đầu làm bài',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number | null;

  @ApiPropertyOptional({
    description:
      'Vị trí câu trong đề (chỉ hồ sơ IT): required = Bắt buộc, elective_1/2 = Tự chọn 1/2',
    enum: ['required', 'elective_1', 'elective_2'],
  })
  @IsOptional()
  @IsIn(['required', 'elective_1', 'elective_2'])
  slot?: 'required' | 'elective_1' | 'elective_2';
}

export class QuestionSetLinkCreateDto {
  @ApiProperty({
    description: 'ID Bộ câu hỏi (shared material) cần thêm cả bộ',
  })
  @IsUUID()
  sharedMaterialId: string;

  @ApiPropertyOptional({
    description:
      'Thêm cả bộ làm các ý liền nhau (theo thứ tự bộ) ở cuối câu lớn này (hồ sơ JP). Bỏ trống = bộ đứng riêng ở cuối tiết.',
  })
  @IsOptional()
  @IsUUID()
  compoundId?: string;
}

export class ReorderQuestionLinksDto {
  @ApiProperty({
    description: 'Danh sách ID theo thứ tự mới',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  linkIds: string[];
}

/** Điểm một câu/ý trong thang điểm tiết (đơn vị 1/100 điểm). */
export class LessonScoreItemDto {
  @ApiProperty({ description: 'ID liên kết câu hỏi (question_links.id)' })
  @IsUUID()
  linkId: string;

  @ApiProperty({
    description: 'Điểm câu/ý, đơn vị 1/100 điểm (vd 1,5 điểm = 150). ≥ 0.',
  })
  @IsInt()
  @Min(0)
  @Max(LESSON_TOTAL_POINTS_MAX)
  score: number;
}

/** Đặt tổng điểm + điểm thành phần của tiết thực hành (hồ sơ JP). */
export class LessonScoringUpdateDto {
  @ApiProperty({
    description:
      'Tổng điểm tiết, đơn vị 1/100 điểm (vd 10 điểm = 1000). null = tắt, quay về chia 100 theo trọng số.',
    nullable: true,
    type: Number,
  })
  @ValidateIf((_, v) => v !== null)
  @IsInt()
  @Min(1)
  @Max(LESSON_TOTAL_POINTS_MAX)
  totalPoints: number | null;

  @ApiProperty({
    description:
      'Điểm từng câu/ý — phải đủ mọi câu của tiết, Σ score = totalPoints. Bỏ qua khi totalPoints null.',
    type: [LessonScoreItemDto],
  })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => LessonScoreItemDto)
  scores: LessonScoreItemDto[];
}

export interface QuestionLinkResponseDto {
  id: string;
  lessonId: string;
  questionId: string;
  /** Câu lớn chứa câu này (ý); null = câu đứng riêng. */
  compoundId: string | null;
  order: number | null;
  points: number | null;
  /** Điểm tuyệt đối của câu/ý (tiết có tổng điểm, JP), đơn vị 1/100 điểm. */
  score: number | null;
  slot: 'required' | 'elective_1' | 'elective_2';
  question: {
    id: string;
    courseId: string;
    moduleId: string;
    difficultyLevelId: string;
    /** Kỹ năng (JP) — form sửa câu từ màn xếp đề cần để giữ giá trị. */
    skills: QuestionSkill[];
    type: string;
    content: string;
    options: unknown;
    tfAnswerKey: boolean[];
    essayInputSize: 'short' | 'long' | null;
    /** Giới hạn ký tự câu trả lời tự luận (JP); null = không giới hạn. */
    essayMaxChars: number | null;
    tfLabelStyle: 'maru_batsu' | 'dung_sai' | 'true_false' | null;
    /** Đáp án hợp lệ từng ô (câu điền vào ô trống, JP). */
    blankAnswerKey: string[][] | null;
    /** Phương án từng ô (câu điền ô trống dạng trắc nghiệm); null = tự gõ. */
    blankChoices: string[][] | null;
    /** Giải thích riêng từng ô (câu điền vào ô trống); null = không có. */
    blankExplanations: string[] | null;
    sharedMaterialId: string | null;
    /** Audio nhúng (JP) — giữ khi sửa câu từ màn xếp đề. */
    audioId: string | null;
    audio: { id: string; originalName: string } | null;
    /** Tư liệu dùng chung (JP) — badge trong danh sách câu của đề. */
    sharedMaterial: { id: string; title: string } | null;
  };
}

export class LessonQuizLinkDto {
  @ApiProperty({
    description: 'Danh sách ID câu hỏi từ ngân hàng cần gắn vào tiết lý thuyết',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  questionIds: string[];

  @ApiPropertyOptional({
    description:
      'Gắn các câu làm ý của câu lớn này (hồ sơ JP). Bỏ trống = câu đứng riêng.',
  })
  @IsOptional()
  @IsUUID()
  compoundId?: string;
}

// ─── Câu lớn (CONTEXT.md — Câu lớn, Ý; hồ sơ JP) ───

export class CompoundQuestionCreateDto {
  @ApiProperty({ description: 'Yêu cầu chung (HTML chữ có định dạng)' })
  @IsString()
  @MinLength(1)
  @MaxLength(CONTENT_LIMITS.sessionRichText)
  prompt: string;

  @ApiPropertyOptional({
    description:
      'Trọng số câu lớn trong tiết thực hành (≥ 1, null = 1). Ôn nhẹ bỏ qua.',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number | null;
}

export class CompoundQuestionUpdateDto {
  @ApiPropertyOptional({ description: 'Yêu cầu chung (HTML chữ có định dạng)' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(CONTENT_LIMITS.sessionRichText)
  prompt?: string;

  @ApiPropertyOptional({
    description: 'Trọng số câu lớn trong tiết (≥ 1, null = 1)',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number | null;
}

export interface CompoundQuestionResponseDto {
  id: string;
  lessonId: string;
  prompt: string;
  order: number;
  points: number | null;
}

/** Một mục ở cấp ngoài cùng của tiết: câu đứng riêng (hoặc câu của bộ) / câu lớn. */
export class LessonLayoutItemDto {
  @ApiPropertyOptional({ description: 'ID câu đứng riêng / câu của bộ' })
  @IsOptional()
  @IsUUID()
  questionId?: string;

  @ApiPropertyOptional({ description: 'ID câu lớn' })
  @IsOptional()
  @IsUUID()
  compoundId?: string;

  @ApiPropertyOptional({
    description: 'ID các ý của câu lớn theo thứ tự (chỉ khi có compoundId)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  questionIds?: string[];
}

export class LessonLayoutDto {
  @ApiProperty({
    description:
      'Toàn bộ bố cục tiết theo thứ tự mới: mọi câu và mọi câu lớn của tiết, mỗi thứ đúng một lần.',
    type: [LessonLayoutItemDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LessonLayoutItemDto)
  items: LessonLayoutItemDto[];
}

export class LessonQuizAnswerDto {
  @ApiProperty({ description: 'ID câu hỏi' })
  @IsString()
  questionId: string;

  @ApiPropertyOptional({
    description: 'Chỉ số đáp án chọn (0-based, cho trắc nghiệm)',
    nullable: true,
  })
  @IsOptional()
  @IsInt()
  choiceIndex?: number | null;

  @ApiPropertyOptional({
    description: 'Nội dung trả lời (cho tự luận)',
    nullable: true,
    maxLength: CONTENT_LIMITS.essayAnswer,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CONTENT_LIMITS.essayAnswer)
  essayAnswer?: string | null;

  @ApiPropertyOptional({
    description:
      'Lựa chọn 4 nhận định a–d (câu Đúng/Sai): true = Đúng, false = Sai, null = chưa chọn',
    nullable: true,
    type: [Boolean],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  tfChoices?: (boolean | null)[] | null;
  @ApiPropertyOptional({
    description:
      'Câu điền vào ô trống (JP): chữ học sinh gõ vào từng ô; null/rỗng = bỏ trống.',
    nullable: true,
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BLANKS)
  @Validate(BlankAnswerConstraint, { each: true })
  blankAnswers?: (string | null)[] | null;

  @ApiPropertyOptional({
    nullable: true,
    type: [String],
    description:
      'Câu sắp xếp (JP): chữ thẻ theo thứ tự học sinh xếp; [] = chưa xếp.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  orderAnswer?: string[] | null;
}

export interface LessonQuizResponseDto {
  id: string;
  lessonId: string;
  questionId: string;
  order: number;
  question: {
    id: string;
    type: string;
    content: string;
    options: string[] | null;
    correctIndex: number | null;
    tfAnswerKey: boolean[];
    explanation: string | null;
    answerGuide: string | null;
    /** Kiểu ô tự luận (JP): short = một dòng, long/null = nhiều dòng. */
    essayInputSize: 'short' | 'long' | null;
    /** Giới hạn ký tự câu trả lời tự luận (JP); null = không giới hạn. */
    essayMaxChars: number | null;
    /** Kiểu nhãn Câu Đúng/Sai (JP); null = ○/×. */
    tfLabelStyle: 'maru_batsu' | 'dung_sai' | 'true_false' | null;
    /** Đáp án hợp lệ từng ô — học sinh nhận null (chỉ biết `blankCount`). */
    blankAnswerKey: string[][] | null;
    /** Phương án từng ô (câu điền ô trống dạng trắc nghiệm); null = tự gõ. */
    blankChoices: string[][] | null;
    /** Giải thích riêng từng ô (câu điền vào ô trống) — học sinh nhận cùng lúc với `explanation`. */
    blankExplanations: string[] | null;
    /** Số ô trống (câu điền vào ô trống); loại khác = null / không có. */
    blankCount?: number | null;
    /** Audio nhúng (JP): signed URL ngắn hạn; null = không có. */
    audioUrl: string | null;
    /** Tư liệu dùng chung (JP); câu cùng tư liệu đứng liền nhau. */
    sharedMaterial: {
      id: string;
      content: string;
      audioUrl: string | null;
    } | null;
  };
}

export interface QuestionLinkSummaryDto {
  totalQuestions: number;
  totalPoints: number;
  /** Tổng trọng số (null tính là 1) — hồ sơ JP chia 100 theo trọng số. */
  totalWeight: number;
  /** Tổng điểm gia sư đặt cho tiết (JP), đơn vị 1/100 điểm; null = chế độ trọng số. */
  customTotalPoints: number | null;
  /** Σ điểm từng câu (`score`, null = 0), đơn vị 1/100 điểm. Lệch `customTotalPoints` = cần sửa. */
  scoreSum: number;
  /** Lý do đề sai form nhóm tự chọn (IT), null khi hợp lệ. Đề sai form bị chặn lúc bắt đầu làm bài. */
  formWarning: string | null;
}

/** Một câu của đề hiện tại mà bài làm của lần giao đang dùng bản cũ. */
export interface ClassLessonDriftQuestionDto {
  questionId: string;
  /** Số bài làm (đang làm lẫn đã nộp) thiếu câu này hoặc có lời câu / phương án khác. */
  staleAttempts: number;
}

/** Đề lệch của một lần giao (CONTEXT.md — Đề lệch, 25/12/2026). */
export interface ClassLessonDriftDto {
  /** Tổng bài làm của lần giao, gộp đang làm và đã nộp. */
  attemptCount: number;
  /** Chỉ câu lệch, theo thứ tự đề hiện tại. Câu đã bỏ khỏi tiết không có ở đây. */
  questions: ClassLessonDriftQuestionDto[];
}

/**
 * `GET /class/:classId/content/:itemId/lesson-view` — Xem tiết trên lớp
 * (CONTEXT.md, 25/12/2026): đủ câu của tiết kèm đáp án, giải thích; chỉ đọc.
 */
export interface ClassLessonViewDto {
  itemId: string;
  lessonId: string;
  lessonKind: LessonKind;
  courseId: string | null;
  /** Tên hai nhóm tự chọn của tiết thực hành (hồ sơ IT); null = tên mặc định. */
  elective1Name: string | null;
  elective2Name: string | null;
  /**
   * Tiết thực hành: câu của đề (thứ tự đề). Tiết lý thuyết: câu ôn nhẹ cùng
   * dạng (`points`, `score` = null, `slot` = `required`).
   */
  questions: QuestionLinkResponseDto[];
  /** Tóm tắt đề — chỉ tiết thực hành. */
  summary: QuestionLinkSummaryDto | null;
  /** Câu lớn của tiết (JP); rỗng khi hồ sơ không bật. */
  compounds: CompoundQuestionResponseDto[];
  /** Bộ câu hỏi tiết đang dùng (phần đầu bộ, audio); `viewerCanModify` luôn false. */
  sets: SharedMaterialResponseDto[];
  /** Đề lệch — chỉ tiết thực hành; null với tiết lý thuyết. */
  drift: ClassLessonDriftDto | null;
}

export interface LessonQuizAnswerResponseDto {
  id: string;
  lessonId: string;
  questionId: string;
  studentId: string;
  choiceIndex: number | null;
  essayAnswer: string | null;
  tfChoices: (boolean | null)[] | null;
  /** Chữ học sinh gõ vào từng ô (câu điền vào ô trống). */
  blankAnswers: (string | null)[] | null;
  /** Chữ thẻ theo thứ tự học sinh xếp (câu sắp xếp). */
  orderAnswer: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CourseLessonForClassDto {
  id: string;
  title: string;
  kind: LessonKind;
  /** Tên chuyên đề; tiết trong chuyên đề con ghi «Cha › Con». */
  moduleTitle: string;
  moduleId: string;
  alreadyAdded: boolean;
}

export class ClassModuleAddDto {
  @ApiProperty({
    description:
      'ID chuyên đề (gốc hoặc con) thuộc khoá của lớp. Thêm chuyên đề gốc đưa mọi tiết của nó **và mọi chuyên đề con** vào lớp; thêm chuyên đề con chỉ đưa tiết của con. Nhóm (theo chuyên đề gốc) lên đầu nếu lớp chưa có.',
    example: '6f1c2c0e-2a5b-4d7e-9a35-1f3d7c9b2e10',
  })
  @IsString()
  moduleId: string;
}

export class ClassModuleReorderDto {
  @ApiProperty({
    type: [String],
    description:
      'Toàn bộ ID chuyên đề **gốc** lớp đã thêm, đúng một lần mỗi ID, theo thứ tự hiển thị mới (trên → dưới). Chuyên đề con xếp theo thứ tự trong khoá, không sắp riêng theo lớp.',
  })
  @IsArray()
  @ArrayUnique({ message: 'moduleIds không được trùng' })
  @IsString({ each: true })
  moduleIds: string[];
}

/** Ảnh hưởng nếu gỡ khỏi lớp: dialog xác nhận báo trước, không chặn gỡ. */
export interface ClassContentRemovalImpactDto {
  /** Số câu tự luận đã nộp nhưng chưa chấm, thuộc lần giao bị gỡ. */
  ungradedEssayCount: number;
  /** Số học sinh đang làm dở (bài chưa nộp) lần giao bị gỡ. */
  inProgressStudentCount: number;
}

/** Ảnh hưởng nếu gỡ cả chuyên đề. */
export interface ClassModuleRemovalImpactDto extends ClassContentRemovalImpactDto {
  moduleId: string;
}

/** Ảnh hưởng nếu gỡ một tiết khỏi lớp. */
export interface ClassContentItemRemovalImpactDto extends ClassContentRemovalImpactDto {
  itemId: string;
}

/**
 * Một chuyên đề của khoá nhìn từ lớp. Danh sách gồm chuyên đề gốc lẫn con, xếp theo cây
 * (gốc rồi tới các con của nó). Số đếm của chuyên đề gốc tính cả cây (gốc + mọi con);
 * của chuyên đề con chỉ tính chính nó. Thêm/gỡ chuyên đề gốc áp cho cả cây.
 */
export interface ClassModuleResponseDto {
  moduleId: string;
  /** Chuyên đề cha; null = chuyên đề gốc. */
  parentId: string | null;
  title: string;
  /** Thứ tự chuyên đề trong khoá (giữa các chuyên đề cùng cha). */
  sortOrder: number;
  /** Thứ tự nhóm của riêng lớp (nhỏ lên trước); null khi lớp chưa thêm hoặc là chuyên đề con. */
  classSortOrder: number | null;
  theoryLessonCount: number;
  practiceLessonCount: number;
  /** Số tiết (chưa lưu trữ) của chuyên đề lớp đang có, không tính tiết đã gỡ. */
  inClassLessonCount: number;
  /** Gốc: lớp đã thêm nhóm (`class_modules`). Con: lớp đang có ít nhất một tiết của nó. */
  added: boolean;
  /** Chỉ chuyên đề gốc; con luôn null. */
  addedAt: Date | string | null;
}
