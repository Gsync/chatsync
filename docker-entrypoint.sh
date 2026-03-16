#!/bin/sh
set -e

: "${DATABASE_URL:=postgres://chatsync:chatsync@postgres:5432/chatsync}"
export DATABASE_URL

echo "Waiting for database..."
until node -e "
  const pg = require('postgres');
  const sql = pg(process.env.DATABASE_URL);
  sql\`SELECT 1\`.then(() => { sql.end(); process.exit(0); }).catch(() => process.exit(1));
" 2>/dev/null; do
  sleep 1
done
echo "PostgreSQL is ready."

echo "Running migrations..."
pnpm db:migrate
echo "Migrations complete."

echo "Starting app..."
exec node build
