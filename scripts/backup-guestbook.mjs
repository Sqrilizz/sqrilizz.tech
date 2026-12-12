const secret = process.env.CRON_SECRET;
const base = process.env.BACKUP_URL || "https://www.sqrilizz.tech/api/backup";

if (!secret) {
  console.error(
    "CRON_SECRET is missing. Run: npx vercel env pull .env.local",
  );
  process.exit(1);
}

const response = await fetch(base, {
  headers: { Authorization: `Bearer ${secret}` },
});

const text = await response.text();

if (!response.ok) {
  console.error(`backup failed: ${response.status} ${text}`);
  process.exit(1);
}

try {
  const data = JSON.parse(text);
  console.log(
    `ok: ${data.notes} note(s), kept ${data.kept}, removed ${data.removed}`,
  );
  console.log(data.url);
} catch {
  console.log(text);
}
