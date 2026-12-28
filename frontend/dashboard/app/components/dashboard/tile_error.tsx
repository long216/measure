"use client";

import { translate, type Translate } from "@/app/i18n/translate";

import { useTranslate } from "@/app/i18n/provider";
import { ApiError, filterExprIssuesIn } from "@/app/api/api_error";
import { CircleAlert } from "lucide-react";
import EmptyState from "../empty_state";

// A 400 response means the spec or a picked control value is not valid, and
// a 422 response means the query is over the processing limits. The message
// says what to change.
export function tileQueryErrorMessage(
  error: Error,
  tr: Translate = translate.en,
): string {
  const [first, ...rest] = filterExprIssuesIn(error) ?? [];
  if (first) {
    return rest.length === 0
      ? first.message
      : tr("{0} (+{1} more)", first.message, rest.length);
  }
  return error instanceof ApiError &&
    (error.status === 400 || error.status === 422)
    ? error.message
    : tr("Error running the query, please try again");
}

export default function TileError({ message }: { message: string }) {
  const tr = useTranslate();

  return (
    // The message can be long, so the panel scrolls and its text can be
    // selected.
    <EmptyState
      icon={CircleAlert}
      title={tr("Query failed")}
      description={
        <span className="text-destructive whitespace-pre-wrap break-words select-text">
          {message}
        </span>
      }
      className="no-drag h-full min-h-0 overflow-auto p-2 border-none cursor-auto"
    />
  );
}
