// What went wrong with a courier request, with the way to sign in again when that is what it takes.
"use client";
import type { CourierCompany } from "@maple/contracts";
import { useT } from "@maple/i18n";
import { Banner } from "@maple/ui";
import Link from "next/link";
import type { CourierProblem } from "./courierErrors.ts";

export function ProblemNote({ problem, company }: { readonly problem: CourierProblem | null; readonly company: CourierCompany }) {
  const t = useT();
  if (!problem) return null;
  return (
    <Banner tone="danger" action={problem.signIn ? <Link href="/sign-in?next=/m/settings" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">{t("couriers.errors.signInLink")}</Link> : undefined}>
      {t(problem.key, { company: t(`couriers.company.${company}`) })}
    </Banner>
  );
}
