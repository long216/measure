import { describe, expect, it } from "@jest/globals";
import { pinErrorReason } from "@/app/i18n/pin_error";
import { translate } from "@/app/i18n/translate";

describe("pin failure details", () => {
  it.each([
    ["Dashboard not found", "找不到该仪表盘"],
    ["Funnel not found", "找不到该漏斗"],
    [
      "Up to 10 dashboards can be pinned, unpin one to pin another",
      "最多可置顶 10 个仪表盘，请先取消其他仪表盘的置顶",
    ],
    [
      "Up to 3 funnels can be pinned, unpin one to pin another",
      "最多可置顶 3 个漏斗，请先取消其他漏斗的置顶",
    ],
    ["Failed to unpin dashboard", "请求失败，请重试"],
    ["error changing funnel pin", "服务器无法更新置顶状态"],
    ["Save", "Save"],
  ])(
    "preserves the English diagnostic %s and localizes known cases",
    (message, expected) => {
      const error = new Error(message);
      expect(pinErrorReason(error, translate["zh-CN"])).toBe(expected);
      expect(pinErrorReason(error, translate.en)).toBe(message);
    },
  );
});
