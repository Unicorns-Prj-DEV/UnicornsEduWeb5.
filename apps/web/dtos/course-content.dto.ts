import type { AudioRef } from "./audio-asset.dto";
import type { SharedMaterial } from "./shared-material.dto";
import type {
  QuestionSkillDto,
  QuestionTypeDto,
  QuestionTypeValue,
  TrueFalseLabelStyleDto,
} from "@/dtos/question.dto";
import type {
  BlankAnswers,
  QuestionSlotDto,
  TrueFalseChoices,
} from "@/dtos/attempt.dto";

export type LessonKind = "theory" | "practice";

/**
 * Chuyên đề — nhóm tiết học bên trong một Khoá học. Lồng tối đa 2 tầng: chuyên đề gốc
 * (`parentId = null`) chứa tiết và/hoặc chuyên đề con; chuyên đề con chỉ chứa tiết.
 */
export interface CourseModule {
  id: string;
  courseId: string;
  /** Chuyên đề cha; null = chuyên đề gốc. */
  parentId: string | null;
  title: string;
  /** Thứ tự giữa các chuyên đề cùng cha. */
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
  /** Số tiết trực tiếp (không tính chuyên đề con). */
  lessonCount?: number;
  /** Số chuyên đề con. */
  childCount?: number;
}

/** Tiết học — đơn vị nội dung học sinh nhìn thấy và làm việc trực tiếp. */
export interface CourseLesson {
  id: string;
  kind: LessonKind;
  courseId: string | null;
  moduleId: string | null;
  classId: string | null;
  title: string;
  /** Null ở payload học sinh (link YouTube bị giấu) — dùng `hasVideo`. */
  videoUrl: string | null;
  /** Chỉ có ở payload học sinh: tiết có video bảo vệ. */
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
  createdAt?: string;
  updatedAt?: string;
  quizCount?: number;
  questionCount?: number;
}

export interface KnowledgeTreeLessonNode {
  lesson: CourseLesson;
}

export interface KnowledgeTreeNode {
  module: CourseModule;
  lessons: KnowledgeTreeLessonNode[];
}

export interface CreateCourseModulePayload {
  title: string;
  /** Tạo làm chuyên đề con của chuyên đề gốc này. */
  parentId?: string;
}

export interface UpdateCourseModulePayload {
  title?: string;
  /** Chuyển: id chuyên đề gốc = thành con; null = đưa về gốc; bỏ qua = giữ nguyên. */
  parentId?: string | null;
}

export interface CreateCourseLessonPayload {
  kind: LessonKind;
  title: string;
  videoUrl?: string | null;
  content?: string | null;
  /** Bắt buộc với tiết thực hành. Integer 1–720. */
  durationMinutes?: number;
}

export interface UpdateCourseLessonPayload {
  title?: string;
  videoUrl?: string | null;
  content?: string | null;
  elective1Name?: string | null;
  elective2Name?: string | null;
  /** Chỉ tiết thực hành. Integer 1–720. */
  durationMinutes?: number;
}

export interface QuestionLinkQuestion {
  id: string;
  courseId: string;
  moduleId: string;
  difficultyLevelId: string;
  /** Kỹ năng (JP) — form sửa câu từ màn xếp đề cần để giữ giá trị. */
  skills?: QuestionSkillDto[];
  type: QuestionTypeDto;
  content: string;
  options: string[] | null;
  correctIndex: number | null;
  tfAnswerKey: boolean[];
  explanation: string | null;
  answerGuide: string | null;
  essayInputSize?: "short" | "long" | null;
  /** Giới hạn ký tự câu trả lời tự luận (JP); null = không giới hạn. */
  essayMaxChars?: number | null;
  tfLabelStyle?: TrueFalseLabelStyleDto | null;
  blankAnswerKey?: string[][] | null;
  /** Phương án từng ô (câu điền ô trống dạng trắc nghiệm); null = tự gõ. */
  blankChoices?: string[][] | null;
  /** Giải thích riêng từng ô (câu điền vào ô trống); null = không có. */
  blankExplanations?: string[] | null;
  /** Tư liệu dùng chung (JP); null = câu đứng riêng. */
  sharedMaterialId?: string | null;
  /** Vị trí trong bộ — trong tiết, câu của bộ theo thứ tự này. */
  setPosition?: number | null;
  sharedMaterial?: { id: string; title: string } | null;
  /** Audio nhúng (JP) — giữ khi sửa câu từ màn xếp đề. */
  audioId?: string | null;
  audio?: AudioRef | null;
}

export interface QuestionLink {
  id: string;
  lessonId: string;
  questionId: string;
  /** Câu lớn chứa câu này (là một ý); null = câu đứng riêng. Hồ sơ JP. */
  compoundId?: string | null;
  order: number | null;
  points: number | null;
  /** Điểm tuyệt đối câu/ý khi tiết có tổng điểm (JP), đơn vị 1/100 điểm. */
  score?: number | null;
  slot: QuestionSlotDto;
  question: QuestionLinkQuestion;
}

/** PUT /lessons/:id/questions/scoring — đơn vị 1/100 điểm, Σ score = totalPoints. */
export interface LessonScoringPayload {
  /** null = tắt, tiết quay về chia 100 theo trọng số. */
  totalPoints: number | null;
  scores: { linkId: string; score: number }[];
}

export interface QuestionLinkSummary {
  totalQuestions: number;
  totalPoints: number;
  /** Tổng trọng số (null tính là 1) — hồ sơ JP. */
  totalWeight: number;
  /** Tổng điểm gia sư đặt cho tiết (JP), đơn vị 1/100 điểm; null = chia 100 theo trọng số. */
  customTotalPoints: number | null;
  /** Σ điểm từng câu (null = 0), đơn vị 1/100 điểm. Lệch tổng = cần đặt lại. */
  scoreSum: number;
  /** Lý do đề sai form nhóm tự chọn (IT); null khi hợp lệ. */
  formWarning: string | null;
}

export interface CreateQuestionLinkPayload {
  questionId: string;
  order?: number | null;
  points?: number | null;
  slot?: QuestionSlotDto;
  /** Thêm làm ý của câu lớn này (JP); `points` là trọng số ý trong câu lớn. */
  compoundId?: string;
}

/** Câu lớn (CONTEXT.md): yêu cầu chung + các ý, trong một tiết. Hồ sơ JP. */
export interface CompoundQuestionDto {
  id: string;
  lessonId: string;
  /** Yêu cầu chung (HTML chữ có định dạng). */
  prompt: string;
  order: number;
  /** Trọng số trong tiết thực hành (null = 1); ôn nhẹ luôn null. */
  points: number | null;
}

export interface CompoundQuestionPayload {
  prompt?: string;
  points?: number | null;
}

/** Câu lớn mà một câu (ý) thuộc về, kèm yêu cầu chung — để hiển thị. */
export interface CompoundRefDto {
  id: string;
  prompt: string;
}

/** Một mục ở cấp ngoài cùng của bố cục tiết: câu (lẻ / của bộ) hoặc câu lớn. */
export type LessonLayoutItemDto =
  | { questionId: string }
  | { compoundId: string; questionIds: string[] };

export interface UpdateQuestionLinkPayload {
  order?: number | null;
  points?: number | null;
  slot?: QuestionSlotDto;
}

export interface LessonQuizQuestion {
  id: string;
  lessonId: string;
  questionId: string;
  order: number;
  /** Câu lớn chứa câu (ý); null = câu đứng riêng. Hồ sơ JP. */
  compoundId?: string | null;
  /** Nhãn hiển thị theo bố cục tiết: "3", "4.1". */
  label?: string;
  compound?: CompoundRefDto | null;
  question: {
    id: string;
    type: QuestionTypeValue;
    content: string;
    options: string[] | null;
    correctIndex: number | null;
    tfAnswerKey?: boolean[];
    explanation: string | null;
    answerGuide: string | null;
    /** Kiểu ô tự luận (JP): short = một dòng, long/null = nhiều dòng. */
    essayInputSize?: "short" | "long" | null;
    /** Giới hạn ký tự câu trả lời tự luận (JP); null = không giới hạn. */
    essayMaxChars?: number | null;
    /** Kiểu nhãn Câu Đúng/Sai (JP); null = ○/×. */
    tfLabelStyle?: TrueFalseLabelStyleDto | null;
    /** Đáp án hợp lệ từng ô — học sinh làm bài nhận null. */
    blankAnswerKey?: string[][] | null;
    /** Phương án từng ô (câu điền ô trống dạng trắc nghiệm); null = tự gõ. */
    blankChoices?: string[][] | null;
    /** Giải thích riêng từng ô (câu điền vào ô trống); null = không có. */
    blankExplanations?: string[] | null;
    /** Số ô trống (câu điền vào ô trống). */
    blankCount?: number | null;
    /** Audio nhúng (JP): signed URL ngắn hạn. */
    audioUrl?: string | null;
    /** Tư liệu dùng chung (JP); câu cùng tư liệu đứng liền nhau. */
    sharedMaterial?: {
      id: string;
      content: string;
      audioUrl?: string | null;
    } | null;
    /** Bộ câu hỏi của câu + vị trí trong bộ (xếp khối bộ). */
    sharedMaterialId?: string | null;
    setPosition?: number | null;
  };
}

export interface LessonQuizAnswer {
  id: string;
  lessonId: string;
  questionId: string;
  studentId: string;
  /** Nhãn hiển thị theo bố cục tiết ("3", "4.1"); null = câu đã gỡ khỏi tiết. */
  label?: string | null;
  compound?: CompoundRefDto | null;
  choiceIndex: number | null;
  essayAnswer: string | null;
  tfChoices?: TrueFalseChoices | null;
  blankAnswers?: BlankAnswers | null;
  orderAnswer?: string[] | null;
  createdAt: string;
  updatedAt: string;
  question: {
    id: string;
    type: QuestionTypeValue;
    content: string;
    options: string[] | null;
    correctIndex: number | null;
    tfAnswerKey?: boolean[];
    explanation: string | null;
    answerGuide: string | null;
    /** Kiểu ô tự luận (JP): short = một dòng, long/null = nhiều dòng. */
    essayInputSize?: "short" | "long" | null;
    /** Giới hạn ký tự câu trả lời tự luận (JP); null = không giới hạn. */
    essayMaxChars?: number | null;
    /** Kiểu nhãn Câu Đúng/Sai (JP); null = ○/×. */
    tfLabelStyle?: TrueFalseLabelStyleDto | null;
    /** Đáp án hợp lệ từng ô — học sinh làm bài nhận null. */
    blankAnswerKey?: string[][] | null;
    /** Phương án từng ô (câu điền ô trống dạng trắc nghiệm); null = tự gõ. */
    blankChoices?: string[][] | null;
    /** Giải thích riêng từng ô (câu điền vào ô trống); null = không có. */
    blankExplanations?: string[] | null;
    /** Số ô trống (câu điền vào ô trống). */
    blankCount?: number | null;
    /** Audio nhúng (JP): signed URL ngắn hạn. */
    audioUrl?: string | null;
    /** Tư liệu dùng chung (JP); câu cùng tư liệu đứng liền nhau. */
    sharedMaterial?: {
      id: string;
      content: string;
      audioUrl?: string | null;
    } | null;
  };
}

export interface SubmitQuizAnswerPayload {
  questionId: string;
  choiceIndex?: number | null;
  essayAnswer?: string | null;
  tfChoices?: TrueFalseChoices | null;
  blankAnswers?: BlankAnswers | null;
  orderAnswer?: string[] | null;
}

/** Tiết học từ khoá — dùng cho panel chọn nội dung lớp. */
export interface CourseLessonForClassDto {
  id: string;
  title: string;
  kind: LessonKind;
  /** Tiết trong chuyên đề con ghi «Cha › Con». */
  moduleTitle: string;
  moduleId: string;
  alreadyAdded: boolean;
}

/**
 * Một chuyên đề của khoá nhìn từ một lớp (GET /class/:classId/modules). Danh sách xếp
 * theo cây (gốc rồi các con); số đếm của gốc tính cả cây, của con chỉ chính nó.
 */
export interface ClassModuleDto {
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
  /** Số tiết của chuyên đề lớp đang có (không tính tiết đã gỡ). */
  inClassLessonCount: number;
  /** Gốc: lớp đã thêm nhóm. Con: lớp đang có ít nhất một tiết của nó. */
  added: boolean;
  addedAt: string | null;
}

/** Ảnh hưởng nếu gỡ khỏi lớp — dialog xác nhận báo trước, không chặn gỡ. */
export interface ClassContentRemovalImpactDto {
  ungradedEssayCount: number;
  inProgressStudentCount: number;
}

/** Ảnh hưởng nếu gỡ cả chuyên đề. */
export interface ClassModuleRemovalImpactDto
  extends ClassContentRemovalImpactDto {
  moduleId: string;
}

/** Ảnh hưởng nếu gỡ một tiết khỏi lớp. */
export interface ClassContentItemRemovalImpactDto
  extends ClassContentRemovalImpactDto {
  itemId: string;
}

export interface ExamLibraryItem extends CourseLesson {
  module: { id: string; title: string; sortOrder: number } | null;
  questionCount: number;
}

export interface ExamLibraryListResult {
  data: ExamLibraryItem[];
  total: number;
  page: number;
  limit: number;
}

export interface ExamLibraryFilters {
  search?: string;
  moduleId?: string;
  page?: number;
  limit?: number;
}

/** Một câu của đề hiện tại mà bài làm của lần giao đang dùng bản cũ (Đề lệch). */
export interface ClassLessonDriftQuestion {
  questionId: string;
  /** Số bài làm (đang làm + đã nộp) thiếu câu này hoặc khác lời đề / phương án. */
  staleAttempts: number;
}

export interface ClassLessonDrift {
  /** Tổng số bài làm của lần giao. */
  attemptCount: number;
  questions: ClassLessonDriftQuestion[];
}

/**
 * `GET /class/:classId/content/:itemId/lesson-view` — Xem tiết trên lớp (CONTEXT.md):
 * đủ câu kèm đáp án / giải thích, chỉ đọc. Tiết lý thuyết: `questions` là câu ôn nhẹ
 * (points / score null), `summary` và `drift` null.
 */
export interface ClassLessonView {
  itemId: string;
  lessonId: string;
  lessonKind: LessonKind;
  courseId: string | null;
  /** Tên hai nhóm tự chọn (IT); null = tên mặc định. */
  elective1Name: string | null;
  elective2Name: string | null;
  questions: QuestionLink[];
  summary: QuestionLinkSummary | null;
  compounds: CompoundQuestionDto[];
  /** Chỉ các Bộ câu hỏi tiết đang dùng. */
  sets: SharedMaterial[];
  drift: ClassLessonDrift | null;
}
