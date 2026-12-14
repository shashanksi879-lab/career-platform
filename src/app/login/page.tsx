import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-8">
      <AuthForm />
      <Link href="/" className="mt-4 text-xs font-medium text-slate-600 hover:underline">
        Back to job search
      </Link>
    </main>
  );
}
