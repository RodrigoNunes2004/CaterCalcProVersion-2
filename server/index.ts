import "./env.js";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { createServer } from "http";
import { registerRoutes } from "./routes/index.js";
import { setupVite, serveStatic, log } from "./vite.js";
import { initStorage } from "./storage.js";
import { captureStripeWebhookBody } from "./lib/checkoutGuard.js";

const app = express();
const server = createServer(app);

// Middleware
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.get("/favicon.ico", (req, res) => res.status(204).end());
app.use(
  express.json({
    verify: (req, _res, buf) => {
      captureStripeWebhookBody(req, buf);
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Error handling middleware - ensure CORS headers on errors
app.use((err: any, req: any, res: any, next: any) => {
  log(`Error: ${err.message}`, "error");
  console.error(err);
  const origin = req.headers?.origin;
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  if (!res.headersSent) {
    res.status(500).json({ error: "Internal server error" });
  }
});

const PORT = Number.parseInt(process.env.PORT || "3000", 10) || 3000;
const NODE_ENV = process.env.NODE_ENV ?? "development";

async function main() {
  log("Database will be initialized on first access");
  log("Registering API routes...");
  await registerRoutes(app);

  if (NODE_ENV === "development") {
    log("Setting up Vite development server...");
    await setupVite(app, server);
  } else {
    log("Setting up static file serving...");
    serveStatic(app);
  }

  try {
    await initStorage();
    log("Storage initialized");
  } catch (err) {
    log("Storage init failed (run 'pnpm drizzle-kit push' for Neon/PostgreSQL)", "error");
    console.error(err);
  }

  const logListening = () => {
    log(`Server running on port ${PORT} (IPv4 and IPv6)`);
    log(`Environment: ${NODE_ENV}`);
    log(
      `Open the app at http://localhost:${PORT} (PORT=${PORT} from .env or default)`
    );
  };

  // Chrome on Windows resolves localhost to ::1 first. Binding only 0.0.0.0
  // makes those requests fail with ERR_CONNECTION_REFUSED / ERR_CONNECTION_RESET.
  let fellBackToIpv4 = false;
  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") {
      log(
        `Port ${PORT} is already in use. Set PORT in .env to another value (e.g. 3001) or stop the process using that port.`,
        "error"
      );
      return;
    }
    if (
      !fellBackToIpv4 &&
      (err.code === "EAFNOSUPPORT" ||
        err.code === "EINVAL" ||
        err.code === "EADDRNOTAVAIL")
    ) {
      fellBackToIpv4 = true;
      log("IPv6 is unavailable, listening on 0.0.0.0 only", "error");
      server.listen(PORT, "0.0.0.0", logListening);
      return;
    }
    throw err;
  });
  server.listen({ port: PORT, host: "::", ipv6Only: false }, logListening);
}

main();

// Graceful shutdown
process.on("SIGTERM", () => {
  log("SIGTERM received, shutting down gracefully...");
  server.close(() => {
    log("Server closed");
    process.exit(0);
  });
});

process.on("SIGINT", () => {
  log("SIGINT received, shutting down gracefully...");
  server.close(() => {
    log("Server closed");
    process.exit(0);
  });
});
