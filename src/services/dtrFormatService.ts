import axios, { type AxiosRequestConfig } from "axios";
import { apiClient } from "./apiClient";
import { base64ToBytes, type ArFormatFile } from "./arFormatService";

export { displayFormatName } from "./arFormatService";
export type DtrFormatFile = ArFormatFile;

// Same routes as AR, with the format segment set to "dtr"
const BASE = "/reports/formats/dtr";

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

async function toBytes(res: { name?: string; content?: string }) {
  if (!res?.content) throw new Error("DTR format file is empty or unavailable");
  return { name: res.name ?? "", bytes: base64ToBytes(res.content) };
}

export async function listDtrFormats(): Promise<DtrFormatFile[]> {
  const data = await request<DtrFormatFile[]>(BASE);
  if (!Array.isArray(data)) throw new Error("Unable to list DTR formats");
  return data;
}

export async function fetchMainDtrFormat() {
  return toBytes(await request(`${BASE}/main`));
}

export async function fetchDtrFormat(name: string) {
  return toBytes(await request(`${BASE}/download`, { params: { name } }));
}

/** Uploads a .docx and designates it as the main DTR format. */
export async function uploadDtrFormat(file: File) {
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

export async function deleteDtrFormat(name: string) {
  return request(`${BASE}/files`, {
    method: "DELETE",
    params: { name },
  });
}

export async function setMainDtrFormat(name: string) {
  return request(`${BASE}/main`, {
    method: "POST",
    data: { name },
  });
}
