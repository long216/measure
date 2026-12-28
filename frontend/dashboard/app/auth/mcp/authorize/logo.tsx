"use client";
import Image from "next/image";
import { useTranslate } from "@/app/i18n/provider";
export default function Logo() {
  const tr = useTranslate();
  return (
    <div className="flex justify-center pb-4">
      <Image
        src="/images/measure_logo_horizontal_black.svg"
        width={200}
        height={80}
        alt={tr("Measure logo")}
        className="dark:hidden"
      />
      <Image
        src="/images/measure_logo_horizontal_white.svg"
        width={200}
        height={80}
        alt={tr("Measure logo")}
        className="hidden dark:block"
      />
    </div>
  );
}
