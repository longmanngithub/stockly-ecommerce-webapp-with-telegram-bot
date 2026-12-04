"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LegacyUsersRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/staff");
  }, [router]);
  return null;
}
