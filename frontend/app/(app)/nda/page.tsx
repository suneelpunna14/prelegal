import { RedirectTo } from "@/components/RedirectTo";
import { DRAFT_PATH } from "@/lib/routes";

/** The Mutual NDA creator's old address: the drafting page now covers every document. */
export default function OldNdaPage() {
  return <RedirectTo path={DRAFT_PATH} />;
}
