import axios, { type AxiosRequestConfig } from "axios";
import { apiClient } from "./apiClient";

// baseURL is already set on apiClient
const BASE = "/reports/ar-formats";

export type ArFormatFile = {
  id: string;
  name: string;
  is_main: boolean;
  size: number | null;
  mimetype: string | null;
  created_at: string;
  updated_at: string;
};

async function request<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  try {
    const res = await apiClient.request<T>({ url, ...config });
    return res.data;
  } catch (err) {
    if (axios.isAxiosError(err)) {
      // eslint-disable-next-line preserve-caught-error
      throw new Error(
        err.response?.data?.message ??
          `Request failed (${err.response?.status ?? err.message})`,
      );
    }
    throw err;
  }
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Strips the `<timestamp>-` prefix added on upload. */
export function displayFormatName(name: string) {
  return name.replace(/^\d{10,}-/, "");
}

export async function listArFormats(): Promise<ArFormatFile[]> {
  const data = await request<ArFormatFile[]>(BASE);
  if (!Array.isArray(data)) throw new Error("Unable to list AR formats");
  return data;
}

async function toBytes(res: { name?: string; content?: string }) {
  if (!res?.content) throw new Error("AR format file is empty or unavailable");
  return { name: res.name ?? "", bytes: base64ToBytes(res.content) };
}

export async function fetchMainArFormat() {
  return toBytes(await request(`${BASE}/main`));
}

export async function fetchArFormat(name: string) {
  return toBytes(await request(`${BASE}/download`, { params: { name } }));
}

/** Uploads a .docx and designates it as the main format. */
export async function uploadArFormat(file: File) {
  if (!file.name.toLowerCase().endsWith(".docx")) {
    throw new Error("Only .docx files are supported");
  }
  const form = new FormData();
  form.append("file", file);
  return request(`${BASE}/files`, {
    method: "POST",
    params: { main: true },
    data: form,
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export async function deleteArFormat(name: string) {
  return request(`${BASE}/files`, {
    method: "DELETE",
    params: { name },
  });
}

export async function setMainArFormat(name: string) {
  return request(`${BASE}/main`, {
    method: "POST",
    data: { name },
  });
}
