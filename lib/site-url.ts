/** Public address of the family app. Set NEXT_PUBLIC_SITE_URL once a custom domain is live. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://urithi-app.vercel.app").replace(/\/$/, "");
