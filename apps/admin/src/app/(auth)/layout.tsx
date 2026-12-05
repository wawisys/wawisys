import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <p className="mb-8 text-center text-2xl font-semibold tracking-tight">wawisys</p>
      {children}
    </main>
  );
}
