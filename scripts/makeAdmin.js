const { env } = require('../config/env');
const { connectDatabase, disconnectDatabase } = require('../config/db');
const { promoteUserToAdmin } = require('../services/adminSeedService');

async function main() {
  const adminEmail = process.env.ADMIN_EMAIL;

  if (!env.mongodbUri) {
    console.error('Error: MONGODB_URI is not configured in .env.');
    process.exitCode = 1;
    return;
  }

  try {
    await connectDatabase();
    const result = await promoteUserToAdmin(adminEmail);

    if (result.alreadyAdmin) {
      console.log(`Account "${result.user.email}" already has role ADMIN.`);
    } else {
      console.log(
        `Success: Promoted "${result.user.email}" from ${result.previousRole} to ${result.user.role}.`
      );
      console.log('Please sign in at /login to access the Admin Dashboard.');
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

main();
