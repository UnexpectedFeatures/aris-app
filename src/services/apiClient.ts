import axios from "axios";
import getBaseUrl from "@/utils/GetBaseUrl";

export const apiClient = axios.create({
  baseURL: getBaseUrl(),
  timeout: 15_000,
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
  transformRequest: [
    (data, headers) => {
      if (typeof FormData !== "undefined" && data instanceof FormData) {
        delete headers["Content-Type"];
        return data;
      }
      if (data === undefined || data === null) {
        delete headers["Content-Type"];
        return undefined;
      }
      if (data && typeof data === "object") {
        headers["Content-Type"] = "application/json";
        return JSON.stringify(data);
      }
      return data;
    },
  ],
});

const AUTH_STORAGE_KEYS = [
  "aris-desktop-user",
  "aris-desktop-token",
  "aris-google-id-token",
  "aris-google-email",
  "aris-google-access-token",
  "aris-last-oauth-email",
];

export function clearDesktopSessionStorage() {
  for (const key of AUTH_STORAGE_KEYS) {
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(key);
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
  }
}

function getDesktopToken(): string | null {
  if (typeof localStorage !== "undefined") {
    const persistent = localStorage.getItem("aris-desktop-token");
    if (persistent) return persistent;
  }
  if (typeof sessionStorage !== "undefined") {
    return sessionStorage.getItem("aris-desktop-token");
  }
  return null;
}

apiClient.interceptors.request.use((config) => {
  const token = getDesktopToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status === 401 && getDesktopToken()) {
      clearDesktopSessionStorage();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("aris-user-updated"));
      }
    }
    return Promise.reject(error);
  },
);