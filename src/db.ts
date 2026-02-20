import massive, { Database } from 'massive';

let db: Database;

export default async function getDb() {
  if (db) {
    return db;
  }

  return massive(process.env.DATABASE_URL as string).then((instance) => {
    db = instance;
    return Promise.resolve(db);
  });
}
