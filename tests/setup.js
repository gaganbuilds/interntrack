const fs = require('fs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;

jest.setTimeout(20000);

const LOCAL_MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.0\\bin\\mongod.exe';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.SESSION_SECRET = 'test_session_secret_key_for_jest_suite_32chars';
  process.env.JWT_ACCESS_SECRET = 'test_jwt_access_secret_key_for_jest_suite';
  process.env.JWT_REFRESH_SECRET = 'test_jwt_refresh_secret_key_for_jest_suite';

  const options = fs.existsSync(LOCAL_MONGOD)
    ? {
        binary: { systemBinary: LOCAL_MONGOD },
        instance: { launchTimeout: 60000 },
      }
    : {
        instance: { launchTimeout: 60000 },
      };

  mongoServer = await MongoMemoryServer.create(options);
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;

  await mongoose.connect(uri);
}, 120000);

afterEach(async () => {
  if (!mongoose.connection.db) return;
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});
