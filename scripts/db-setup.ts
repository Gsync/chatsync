import 'dotenv/config';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL not set');
	process.exit(1);
}

const parsed = new URL(url);
const dbName = parsed.pathname.slice(1);
parsed.pathname = '/postgres';

const sql = postgres(parsed.toString());

async function setup() {
	const result = await sql`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
	if (result.length === 0) {
		console.log(`Creating database: ${dbName}`);
		await sql.unsafe(`CREATE DATABASE "${dbName}"`);
		console.log('Database created');
	} else {
		console.log(`Database ${dbName} already exists`);
	}
	await sql.end();
}

setup().catch((err) => {
	console.error(err);
	process.exit(1);
});
