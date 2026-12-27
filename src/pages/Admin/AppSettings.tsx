import AppPreferencesPanel from "@/components/AppPreferencesPanel";
import { SlidersHorizontal } from "lucide-react";

export default function AppSettings() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-8">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#eaf4ee] text-[#2f7043]">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-[#111c14]">
              App Settings
            </h1>
            <p className="text-[12.5px] text-[#5a6b5e]">
              Desktop preferences stored locally on this device.
            </p>
          </div>
        </div>
      </div>

      <AppPreferencesPanel />
    </div>
  );
}
