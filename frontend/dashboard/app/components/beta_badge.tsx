import { useTranslate } from "@/app/i18n/provider";
import { Badge } from "@/app/components/badge";

export default function BetaBadge() {
  const tr = useTranslate();

  return (
    <sup>
      <Badge variant="outline" className="select-none">
        {tr("Beta")}
      </Badge>
    </sup>
  );
}
