import InfoTip from "../ui/InfoTip";
import { HELP, type HelpKey } from "./glossary";

/** "i" button bound to an entry of the glossary. */
export default function Help({ k, className }: { k: HelpKey; className?: string }) {
  const e = HELP[k];
  return (
    <InfoTip title={e.title} className={className}>
      {e.body}
    </InfoTip>
  );
}
