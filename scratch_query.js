const mysql = require('mysql2/promise');

async function main() {
  const connection = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'tracerstudy',
    port: 3306
  });

  console.log('--- ALL QUESTIONS ---');
  const [rows] = await connection.query(`
    SELECT id_pertanyaan, teks_pertanyaan, kategori_chart, tipe_pertanyaan
    FROM pertanyaansurvey
  `);
  console.log(JSON.stringify(rows, null, 2));

  await connection.end();
}

main().catch(console.error);
