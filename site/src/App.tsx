import {
  createHashRouter,
  Navigate,
  Outlet,
  RouterProvider,
  ScrollRestoration,
} from "react-router";
import { LanguageProvider, useLanguage } from "./language";

function RouteLoading() {
  const { t } = useLanguage();
  return (
    <main className="wrap route-loading" role="status">
      {t("Opening Urithi…")}
    </main>
  );
}

const router = createHashRouter([
  {
    element: (
      <>
        <Outlet />
        <ScrollRestoration />
      </>
    ),
    hydrateFallbackElement: <RouteLoading />,
    children: [
      { index: true, lazy: async () => ({ Component: (await import("./Site")).default }) },
      { path: "/logo", lazy: async () => ({ Component: (await import("./LogoStudio")).default }) },
      { path: "/app", element: <Navigate to="/app/welcome" replace /> },
      {
        path: "/app/:screen",
        lazy: async () => ({ Component: (await import("./Prototype")).default }),
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export default function App() {
  return (
    <LanguageProvider>
      <RouterProvider router={router} />
    </LanguageProvider>
  );
}
