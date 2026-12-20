import { startUrithiWorker } from "./lib/jobs/start";

if (process.env.URITHI_WORKER === "1") startUrithiWorker();
