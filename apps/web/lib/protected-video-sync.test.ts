import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import {
  isProtectedVideoSyncHiddenError,
  protectedVideoSyncParams,
} from "./protected-video-sync";

function axiosErrorWithStatus(status: number) {
  return new AxiosError("request failed", "ERR_BAD_REQUEST", undefined, null, {
    status,
    statusText: String(status),
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });
}

describe("protectedVideoSyncParams", () => {
  it("tiết → url + lessonId", () => {
    expect(
      protectedVideoSyncParams("https://youtu.be/x", { lessonId: "l1" }),
    ).toEqual({ url: "https://youtu.be/x", lessonId: "l1" });
  });

  it("buổi → url + sessionId", () => {
    expect(
      protectedVideoSyncParams("https://youtu.be/x", { sessionId: "s1" }),
    ).toEqual({ url: "https://youtu.be/x", sessionId: "s1" });
  });
});

describe("isProtectedVideoSyncHiddenError", () => {
  it.each([403, 404])("%s → ẩn badge + Thử lại", (status) => {
    expect(isProtectedVideoSyncHiddenError(axiosErrorWithStatus(status))).toBe(
      true,
    );
  });

  it.each([400, 500])("%s → vẫn báo không đọc được trạng thái", (status) => {
    expect(isProtectedVideoSyncHiddenError(axiosErrorWithStatus(status))).toBe(
      false,
    );
  });

  it("lỗi không phải axios → không ẩn", () => {
    expect(isProtectedVideoSyncHiddenError(new Error("boom"))).toBe(false);
  });
});
