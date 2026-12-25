"use client";

import type { ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Query param giữ khối đang mở khi người kiêm nhiều role chuyển tab. */
export const STAFF_SECTION_PARAM = "section";

export interface StaffSectionTab<K extends string = string> {
  key: K;
  label: string;
  content: ReactNode;
}

/**
 * Hợp quyền từng chức năng (mục 20): mỗi role đem một khối riêng. Một khối →
 * render thẳng; nhiều khối → tab shadcn, chỉ mount khối đang mở (mỗi khối tự
 * gọi API theo phạm vi role của nó).
 *
 * Các danh sách dùng chung tên param (`page`, `search`, `status`, `role`…), nên
 * đổi tab thay URL chỉ còn `section` để bộ lọc của khối này không lọt sang khối
 * khác. Khối đầu là mặc định (không cần `section`) — danh sách admin dựng lại
 * URL từ đầu khi phân trang nên luôn được xếp đầu.
 *
 * Cần `<Suspense>` bọc ngoài (`useSearchParams`).
 */
export default function StaffSectionTabs<K extends string>({
  tabs,
  ariaLabel,
}: {
  tabs: readonly StaffSectionTab<K>[];
  ariaLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  if (tabs.length === 0) return null;
  if (tabs.length === 1) return <>{tabs[0].content}</>;

  const requested = searchParams.get(STAFF_SECTION_PARAM);
  const active =
    tabs.find((tab) => tab.key === requested)?.key ?? tabs[0].key;

  const handleChange = (value: string) => {
    if (value === active) return;
    const params = new URLSearchParams();
    if (value !== tabs[0].key) params.set(STAFF_SECTION_PARAM, value);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  return (
    <Tabs
      value={active}
      onValueChange={handleChange}
      className="flex min-h-0 flex-1 flex-col gap-0 bg-bg-primary"
    >
      <div className="px-3 pt-3 sm:px-6 sm:pt-6">
        <TabsList
          aria-label={ariaLabel}
          className="flex w-full justify-start overflow-x-auto sm:w-fit"
        >
          {tabs.map((tab) => (
            <TabsTrigger key={tab.key} value={tab.key} className="flex-none">
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {tabs.map((tab) => (
        <TabsContent
          key={tab.key}
          value={tab.key}
          className="flex min-h-0 flex-1 flex-col"
        >
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
