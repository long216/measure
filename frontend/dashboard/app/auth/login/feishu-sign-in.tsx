"use client";

import { useTranslate } from "@/app/i18n/provider";

export default function FeishuSignIn() {
  const tr = useTranslate();

  return (
    <form action="/auth/feishu/start" method="get">
      <button
        type="submit"
        className="block w-full rounded-md bg-blue-600 px-4 py-3 text-center font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {tr("Sign in with Feishu")}
      </button>
    </form>
  );
}
