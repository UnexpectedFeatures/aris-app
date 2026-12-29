import axios from "axios";
import { apiClient } from "@/services/apiClient";

type DocumentFormat = "ar" | "dtr";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

function responseErrorMessage(data: unknown): string | undefined {
  if (data instanceof ArrayBuffer) {
    try {
      return responseErrorMessage(JSON.parse(new TextDecoder().decode(data)));
    } catch {
      return undefined;
    }
  }
  if (data && typeof data === "object" && "message" in data) {
    const message = data.message;
    if (typeof message === "string") return message;
  }
  return undefined;
}

export async function convertDocxPreview(
  format: DocumentFormat,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  try {
    const response = await apiClient.post<ArrayBuffer>(
      `/reports/formats/${format}/preview`,
      { content: bytesToBase64(bytes) },
      {
        responseType: "arraybuffer",
        timeout: 100_000,
      },
    );
    return new Uint8Array(response.data);
  } catch (error) {
    if (axios.isAxiosError(error)) {
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        responseErrorMessage(error.response?.data) ??
          `Unable to convert document preview (${error.response?.status ?? error.message}).`,
      );
    }
    throw error;
  }
}
