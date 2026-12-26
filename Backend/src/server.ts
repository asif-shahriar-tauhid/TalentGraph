import type { Server } from "http";
import app from "./app";
import config from "./app/config";
import { transporter } from "./app/lib/nodemailer";
import { prisma } from "./app/lib/prisma";
import { redisClient } from "./app/lib/redis";
import {
  startCvParsingWorker,
  stopCvParsingWorker,
} from "./app/module/candidateProfile/cv.worker";
import { startEmailWorkers, stopEmailWorkers } from "./app/module/email/email.worker";
import {
  startGithubSyncWorker,
  stopGithubSyncWorker,
} from "./app/module/github/github.worker";
import { seedSuperAdmin } from "./app/utils/seed";

const PORT = config.port;
const SHUTDOWN_TIMEOUT_MS = 10_000;

let server: Server | undefined;
let shuttingDown = false;

const shutdown = async (signal: string, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received: shutting down gracefully...`);
  stopGithubSyncWorker();
  stopCvParsingWorker();
  stopEmailWorkers();

  // Hard stop if something hangs (open keep-alive connections, stuck queries, ...).
  const forceExit = setTimeout(() => {
    console.error("Graceful shutdown timed out, forcing exit.");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
        server!.closeIdleConnections?.();
      });
    }
    await prisma.$disconnect();
    if (redisClient.isOpen) await redisClient.quit();
  } catch (error) {
    console.error("Error during shutdown:", error);
    exitCode = 1;
  }

  process.exit(exitCode);
};

const main = async () => {
  try {
    await prisma.$connect();
    console.log("Connected to Database successfully.");

    await redisClient.connect();
    console.log("Connected to Redis successfully.");

    await seedSuperAdmin();

    server = app.listen(PORT, () => {
      console.log(`Server listening on port ${PORT}`);
      startGithubSyncWorker();
      startCvParsingWorker();
      startEmailWorkers();
      if (config.smtp_user && config.smtp_password) {
        void transporter
          .verify()
          .then(() => console.log("Nodemailer SMTP verified successfully."))
          .catch((smtpErr) =>
            console.warn(
              "Nodemailer SMTP verification warning (check SMTP credentials in .env):",
              smtpErr,
            ),
          );
      }
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    await prisma.$disconnect();
    process.exit(1);
  }
};

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
  void shutdown("uncaughtException", 1);
});

main();
