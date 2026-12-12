import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// The app uses hash routes (#/app/...) so it works as one hosted file. In-page anchors such as
// #how-it-works would otherwise be read as routes, so scroll to them instead.
document.addEventListener("click", (event) => {
  const link = (event.target as Element | null)?.closest?.("a[href^='#']");
  const href = link?.getAttribute("href");
  if (!href || href.startsWith("#/")) return;
  event.preventDefault();
  const id = href.slice(1);
  const target = id === "top" ? document.body : document.getElementById(id);
  target?.scrollIntoView({ behavior: "smooth", block: "start" });
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
