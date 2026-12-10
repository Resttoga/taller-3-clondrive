import 'dotenv/config';
import { DataSource } from 'typeorm';
import { databaseUrl, entities, migrations } from './database.config.js';

export default new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities,
  migrations,
});
