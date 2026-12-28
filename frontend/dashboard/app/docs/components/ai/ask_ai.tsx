"use client";

import { useTranslate } from "@/app/i18n/provider";
import { cn } from "@/app/utils/shadcn_utils";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { MessageCircleIcon } from "lucide-react";
import { AISearchPanel, AISearchTrigger, useAISearchContext } from "./search";

export default function AskAI() {
  const tr = useTranslate();
  const { enabled } = useAISearchContext();

  if (!enabled) {
    return null;
  }

  return (
    <>
      <AISearchPanel />
      <AISearchTrigger
        position="float"
        className={cn(
          buttonVariants({
            color: "secondary",
            className: "text-fd-muted-foreground rounded-2xl",
          }),
        )}
      >
        <MessageCircleIcon className="size-4.5" />
        {tr("Ask AI")}
      </AISearchTrigger>
    </>
  );
}
