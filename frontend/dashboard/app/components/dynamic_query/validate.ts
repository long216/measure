import { translate, type Translate } from "@/app/i18n/translate";
import type { FilterKey, FilterOperator } from "../../api/filter_types";
import { fieldLabel, findKey } from "./keys";
import {
  operatorLabels,
  operatorTakesOneValue,
  operatorTakesValues,
} from "./operators";
import {
  buildExprTree,
  type ConditionGroup,
  type ConditionRow,
  isConditionGroup,
  isRowComplete,
} from "./conditions";
import {
  MAX_CONDITIONS,
  MAX_DEPTH,
  MAX_FILTER_BYTES,
  MAX_VALUES_PER_CONDITION,
} from "./limits";
import type { FilterExprIssue } from "../../api/api_error";
import { type ExprToken, formatFilterExpr, type ParseOutcome } from "./parse";

function conditionRowsIn(group: ConditionGroup): ConditionRow[] {
  return group.children.flatMap((child) =>
    isConditionGroup(child) ? conditionRowsIn(child) : [child],
  );
}

// Conditions contribute one level to the server's depth calculation. An empty
// group counts as though it held a condition, so a group that could only be
// filled by exceeding the depth limit is rejected when added.
function filterDepth(group: ConditionGroup): number {
  const depths = group.children.map((child) =>
    isConditionGroup(child) ? filterDepth(child) : 1,
  );
  return 1 + Math.max(1, ...depths);
}

// Return the first server limit this filter exceeds.
export function validateLimits(
  filter: ConditionGroup,
  tr: Translate = translate.en,
): string | null {
  const rows = conditionRowsIn(filter);

  if (rows.length > MAX_CONDITIONS) {
    return tr("A filter can hold at most {0} conditions", MAX_CONDITIONS);
  }

  if (filterDepth(filter) > MAX_DEPTH) {
    return tr("Filter groups cannot be nested deeper");
  }

  const complete = rows.filter(isRowComplete);

  if (complete.some((row) => row.values.length > MAX_VALUES_PER_CONDITION)) {
    return tr(
      "A condition can hold at most {0} values",
      MAX_VALUES_PER_CONDITION,
    );
  }

  const exprTree = buildExprTree(filter);
  if (exprTree) {
    const bytes = new TextEncoder().encode(formatFilterExpr(exprTree)).length;
    if (bytes > MAX_FILTER_BYTES) {
      return tr("A filter can be at most {0} bytes long", MAX_FILTER_BYTES);
    }
  }

  return null;
}

// A part of the filter that parses but cannot be used against the app on
// screen, and the span of text it covers.
type KeyIssue = {
  message: string;
  start: number;
  end: number;
};

/**
 * Checks that every key in a filter is offered by the app and entity,
 * and that every operator is supported by its key. Each error includes the
 * span it covers, allowing the text editor to show the issue inline rather
 * than failing the request. Value validity is left to the server to check.
 */
export function findUnusableConditions(
  tokens: ExprToken[],
  keys: FilterKey[],
  valuesReadable = true,
  tr: Translate = translate.en,
): KeyIssue[] {
  const issues: KeyIssue[] = [];

  tokens.forEach((token, index) => {
    if (token.kind !== "key") {
      return;
    }

    const key = findKey(keys, token.text);
    if (!key) {
      issues.push({
        message: tr("There is no filter named {0}", token.text),
        start: token.start,
        end: token.end,
      });
      return;
    }

    // A condition consists of a key, a colon, and an operator, so the operator
    // starts two tokens after the key. If parsing stopped before the operator,
    // it is absent, and the parser reports the error separately.
    const operator = tokens[index + 2];
    if (operator?.kind !== "operator") {
      return;
    }

    const operatorName = operator.text as FilterOperator;
    if (!(operatorName in operatorLabels)) {
      issues.push({
        message: tr("There is no operator named {0}", operator.text),
        start: operator.start,
        end: operator.end,
      });
      return;
    }

    if (!key.operators.includes(operatorName)) {
      issues.push({
        message: tr(
          "{0} cannot be compared with {1}",
          fieldLabel(key, tr),
          operator.text,
        ),
        start: operator.start,
        end: operator.end,
      });
      return;
    }

    if (!valuesReadable) {
      return;
    }

    const colon = tokens[index + 3];
    const first = tokens[index + 4];
    const listed = first?.kind === "punctuation" && first.text === "[";

    if (!operatorTakesValues(operatorName)) {
      if (colon?.text === ":" && first !== undefined) {
        issues.push({
          message: tr("{0} takes no value", fieldLabel(key, tr)),
          start: operator.start,
          end: listed ? listEnd(tokens, index + 5) : first.end,
        });
      }
      return;
    }

    if (colon?.text !== ":" || !(first?.kind === "value" || listed)) {
      issues.push({
        message: tr("{0} needs a value", fieldLabel(key, tr)),
        start: token.start,
        end: operator.end,
      });
      return;
    }

    if (!listed || !operatorTakesOneValue(operatorName)) {
      return;
    }
    let count = 0;
    for (const listToken of tokens.slice(index + 5)) {
      if (listToken.kind === "value") {
        count++;
      }
      if (listToken.kind === "punctuation" && listToken.text === "]") {
        break;
      }
    }
    if (count > 1) {
      issues.push({
        message: tr("{0} takes one value", fieldLabel(key, tr)),
        start: first.start,
        end: listEnd(tokens, index + 5),
      });
    }
  });

  return issues;
}

function listEnd(tokens: ExprToken[], from: number): number {
  let end = tokens[from - 1].end;
  for (const token of tokens.slice(from)) {
    end = token.end;
    if (token.kind === "punctuation" && token.text === "]") {
      break;
    }
  }
  return end;
}

/**
All issues in a filter, ordered by where they appear in the text.
These checks answer different questions, so they cannot be combined into
one pass. Parsing stops at the first part it cannot read, key validation checks
every token that was read, and limit checks apply to the conditions rather
than the text. Collecting them here keeps the messages and editor marks in
sync.
*/
export function findFilterIssues(
  parsed: ParseOutcome,
  keys: FilterKey[],
  conditions: ConditionGroup,
  tr: Translate = translate.en,
): FilterExprIssue[] {
  // An issue with nowhere to point sorts last.
  const inOrder: { at: number; issue: FilterExprIssue }[] = [];

  if (!parsed.ok) {
    inOrder.push({
      at: parsed.error.position,
      issue: { message: parsed.error.message },
    });
  }

  for (const keyIssue of findUnusableConditions(
    parsed.tokens,
    keys,
    parsed.ok,
    tr,
  )) {
    inOrder.push({
      at: keyIssue.start,
      issue: {
        message: keyIssue.message,
        span: { start: keyIssue.start, end: keyIssue.end },
      },
    });
  }

  if (parsed.ok) {
    const message = validateLimits(conditions, tr);
    if (message) {
      inOrder.push({ at: Number.MAX_SAFE_INTEGER, issue: { message } });
    }
  }

  return inOrder.sort((one, other) => one.at - other.at).map((it) => it.issue);
}
