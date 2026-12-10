import { DataSourceOptions } from 'typeorm';
import { InitialSchema1796163347012 } from './1796163347012-InitialSchema';
import { AddProjects1796170000000 } from './1796170000000-AddProjects';

/**
 * Explicit list of migrations. Keeping them as imports (not a glob) makes the
 * compiled output deterministic and works the same under ts-node, Jest and dist/.
 * Add every new migration here, in chronological order.
 */
export const MIGRATIONS: NonNullable<DataSourceOptions['migrations']> = [
  InitialSchema1796163347012,
  AddProjects1796170000000,
];
