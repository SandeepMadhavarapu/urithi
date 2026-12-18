import { PreviewBanner } from "@/components/PreviewBanner";
import SiteShell from "@/components/site/SiteShell";

export const metadata = {
  title: "Urithi — online claims (preview of a future feature)",
  robots: { index: false },
};

export default function VerifyPage() {
  return (
    <>
      <PreviewBanner />
      <SiteShell />
    </>
  );
}
