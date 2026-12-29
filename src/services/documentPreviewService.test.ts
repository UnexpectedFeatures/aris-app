import { beforeEach, describe, expect, it, vi } from "vitest";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock("@/services/apiClient", () => ({
  apiClient: { post },
}));

import { convertDocxPreview } from "@/services/documentPreviewService";

describe("convertDocxPreview", () => {
  beforeEach(() => {
    post.mockReset();
  });

  it("posts the DOCX bytes as base64 and returns the PDF bytes", async () => {
    const pdfBytes = new Uint8Array([37, 80, 68, 70]);
    post.mockResolvedValue({ data: pdfBytes.buffer });

    await expect(
      convertDocxPreview("ar", new Uint8Array([0, 1, 2, 253, 254, 255])),
    ).resolves.toEqual(pdfBytes);
    expect(post).toHaveBeenCalledWith(
      "/reports/formats/ar/preview",
      { content: "AAEC/f7/" },
      { responseType: "arraybuffer", timeout: 100_000 },
    );
  });

  it("surfaces API conversion errors returned as binary JSON", async () => {
    const message = "LibreOffice conversion failed.";
    const data = new TextEncoder().encode(JSON.stringify({ message })).buffer;
    post.mockRejectedValue({
      isAxiosError: true,
      response: { data, status: 500 },
      message: "Request failed",
    });

    await expect(
      convertDocxPreview("dtr", new Uint8Array([1])),
    ).rejects.toThrow(message);
  });
});
