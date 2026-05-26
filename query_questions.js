const mysql = require('mysql2/promise');

async function main() {
  const connection = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'tracerstudy',
    port: 3306
  });

  console.log('--- QUESTIONS ---');
  const [questions] = await connection.query('SELECT id_pertanyaan, id_survey, teks_pertanyaan, tipe_pertanyaan, kategori_chart FROM pertanyaansurvey');
  console.log(JSON.stringify(questions, null, 2));

  await connection.end();
}

main().catch(console.error);
