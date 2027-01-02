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

apiClient.interceptors.request.use((config) => {
  const token = typeof sessionStorage === "undefined"
    ? null
    : sessionStorage.getItem("aris-desktop-token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});