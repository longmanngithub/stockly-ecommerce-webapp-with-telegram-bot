import Link from "next/link";
import { BrandLogo } from "@/components/ui/BrandLogo";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[var(--black)] text-[var(--text-primary)] flex items-center justify-center p-6">
      <div className="nd-card max-w-md w-full p-8 space-y-5 text-center">
        <BrandLogo className="w-10 h-10 rounded-full object-contain mx-auto" />
        <div className="label-tech text-[var(--accent)]">404 · ROUTE NOT FOUND</div>
        <h1 className="font-doto text-2xl font-bold text-[var(--text-display)] tracking-[-0.02em]">
          Page Not Available
        </h1>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          The requested resource does not exist or has moved. Return to the Stockly storefront or operations console.
        </p>
        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <Link href="/" className="nd-btn-primary h-11 px-5 text-xs">
            Storefront
          </Link>
          <Link href="/dashboard" className="nd-btn-secondary h-11 px-5 text-xs">
            Workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
