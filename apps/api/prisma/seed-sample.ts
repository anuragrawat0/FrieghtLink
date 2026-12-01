import { resolve } from "node:path";
import Fastify from "fastify";
import { ConfigError, loadLocalEnv } from "../src/config.js";

async function main() {
  loadLocalEnv();
  const password = process.env.DEMO_SAMPLE_PASSWORD;
  if (!password) return;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new ConfigError("DATABASE_URL must be set before seeding.");
  const [{ prismaPlugin }, { seedSampleData }] = await Promise.all([
    import("../src/plugins/prisma.js"), import("./sample-data.js"),
  ]);
  const uploadDir = resolve(process.env.UPLOAD_DIR?.trim() || "./uploads");
  const app = Fastify();
  try {
    app.register(prismaPlugin, { databaseUrl });
    await app.ready();
    await seedSampleData(app.prisma, { password, uploadDir, adminEmail: process.env.DEMO_ADMIN_EMAIL });
    console.log("Sample data is ready.");
  } finally {
    await app.close();
  }
}

main().catch(async (error: unknown) => {
  process.exitCode = 1;
  if (error instanceof ConfigError) console.error(error.message);
  else {
    const { errorContext } = await import("../src/shared/errors.js");
    console.error("Sample seed failed", errorContext(error));
  }
});
