require('dotenv').config();
const { initDb } = require('./config/db');
const createApp = require('./app');

const PORT = Number(process.env.PORT) || 3000;

initDb();
const app = createApp();

app.listen(PORT, () => {
  console.log(`Student Management API listening on http://localhost:${PORT}`);
});
