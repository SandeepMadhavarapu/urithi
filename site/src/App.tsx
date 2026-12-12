import {
  createHashRouter,
  Navigate,
  Outlet,
  RouterProvider,
  ScrollRestoration,
} from "react-router";

const router = createHashRouter([
  {
    element: (
      <>
        <Outlet />
        <ScrollRestoration />
      </>
    ),
    hydrateFallbackElement: (
      <main className="wrap route-loading" role="status">
        Opening Urithi…
      </main>
    ),
    children: [
      { index: true, lazy: async () => ({ Component: (await import("./Site")).default }) },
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
  return <RouterProvider router={router} />;
}
