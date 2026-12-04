import http from "http";
import { Server } from "socket.io";
import { createApp } from "./app";
import { connectDatabase } from "./config/db";
import { env } from "./config/env";

async function bootstrap() {
  await connectDatabase();

  const httpServer = http.createServer();
  const io = new Server(httpServer, {
    cors: { origin: env.CLIENT_URL }
  });

  const app = createApp(io);
  httpServer.on("request", app);

  httpServer.listen(env.PORT, () => {
    console.log(`AgentForge API running on http://localhost:${env.PORT}`);
  });
}

bootstrap().catch((error) => {
  console.error("Failed to start server", error);
  process.exit(1);
});
