/**
 * Used ONLY by the TypeORM CLI (`typeorm migration:generate`, `schema:log`).
 * The application never imports this file, so env validation runs only for CLI usage.
 */
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.schema';
import { buildDataSourceOptions } from './data-source';

export default new DataSource(buildDataSourceOptions(validateEnv(process.env)));
