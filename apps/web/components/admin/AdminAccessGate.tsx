"use client";

import { notFound, usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  isGiftedLessonPlanRoute,
  useGiftedLessonPlanEnabled,
} from "@/lib/gifted-lesson-plan";
import {
  resolveAdminRouteRedirectHref,
  resolveAdminShellAccess,
} from "@/lib/admin-shell-access";
import {
  isRestrictedByEmailVerification,
  openEmailVerificationModal,
} from "@/lib/email-verification-access";

function AdminGateSkeleton() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-bg-primary px-4"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="w-full max-w-xl rounded-[2rem] border border-border-default bg-bg-surface p-6 shadow-sm">
        <div className="h-3 w-32 animate-pulse rounded-full bg-bg-tertiary" />
        <div className="mt-4 h-8 w-56 animate-pulse rounded-xl bg-bg-tertiary" />
        <div className="mt-3 space-y-2">
          <div className="h-4 w-full animate-pulse rounded bg-bg-tertiary" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-bg-tertiary" />
        </div>
      </div>
    </div>
  );
}

/**
 * 25/12/2026 (mục 28): `/admin/*` chỉ dành cho Admin. Proxy đã chuyển hướng ở
 * server; gate này là lớp client (điều hướng client-side, phiên đổi role) —
 * người không phải Admin được `replace` sang trang tương ứng trên `/staff/*`.
 */
export default function AdminAccessGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { replace } = useRouter();
  const { user, isAuthReady } = useAuth();
  const giftedLessonPlanEnabled = useGiftedLessonPlanEnabled();

  const restrictedByEmailVerification = isRestrictedByEmailVerification(user);
  const isAllowed = resolveAdminShellAccess(user).isAdmin;

  useEffect(() => {
    if (!isAuthReady) return;

    if (restrictedByEmailVerification) {
      openEmailVerificationModal({ kind: "status" });
      replace("/");
      return;
    }

    if (!isAllowed) {
      // Đọc query từ `window` thay vì `useSearchParams` để layout không phải
      // bọc Suspense.
      replace(
        resolveAdminRouteRedirectHref(
          user,
          pathname,
          window.location.search,
        ) ?? "/staff",
      );
    }
  }, [
    isAllowed,
    isAuthReady,
    pathname,
    restrictedByEmailVerification,
    replace,
    user,
  ]);

  // Giáo án học sinh giỏi chỉ có trên IT — JP/ENG trả 404.
  if (giftedLessonPlanEnabled === false && isGiftedLessonPlanRoute(pathname)) {
    notFound();
  }

  if (restrictedByEmailVerification && isAuthReady) {
    return null;
  }

  if (!isAuthReady || !isAllowed) {
    return <AdminGateSkeleton />;
  }

  return <>{children}</>;
}
