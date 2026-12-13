import { isTauri } from "@tauri-apps/api/core";
import { useAuthenticator } from "@/services/useAuthenticator";

function AuthenticatorAutoConnectManager() {
  useAuthenticator();
  return null;
}

export default function AuthenticatorConnectionHost() {
  return isTauri() ? <AuthenticatorAutoConnectManager /> : null;
}
