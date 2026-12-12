import { createRoot } from "react-dom/client";
import SiteShell from "@/components/site/SiteShell";

document.body.style.background = "#0E0C0A";

createRoot(document.getElementById("root")!).render(<SiteShell />);
