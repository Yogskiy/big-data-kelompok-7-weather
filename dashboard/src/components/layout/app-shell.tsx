import type { ReactNode } from "react";
import { Masthead } from "@/components/layout/masthead";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen w-full bg-surface text-on-surface">
      <div className="max-w-[1440px] mx-auto w-full min-h-screen flex flex-col px-4 md:px-6 xl:px-10 py-4 gap-3.5">
        <Masthead />
        <main className="flex-1 flex flex-col gap-4">{children}</main>
      </div>
    </div>
  );
}
