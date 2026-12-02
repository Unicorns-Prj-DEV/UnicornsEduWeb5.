import { Lightbulb } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Giải thích riêng của một ô trống khi xem lại bài. Chữ thường (người soạn gõ
 * textarea), giữ xuống dòng. Không có chữ → không render.
 */
export default function BlankExplanationNote({
  text,
  className,
}: {
  text: string | null | undefined;
  className?: string;
}) {
  if (!text?.trim()) return null;
  return (
    <p
      className={cn(
        "flex items-start gap-1.5 rounded-lg bg-bg-secondary/60 px-2.5 py-2 text-xs text-text-secondary",
        className,
      )}
    >
      <Lightbulb
        className="mt-px size-3.5 shrink-0 text-text-muted"
        aria-hidden
      />
      <span className="min-w-0 whitespace-pre-line break-words">
        <span className="font-semibold text-text-muted">Giải thích: </span>
        {text.trim()}
      </span>
    </p>
  );
}
