import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'tracerstudy',
  port: parseInt(process.env.DB_PORT || '3306'),
  waitForConnections: true,
  connectionLimit: parseInt(process.env.DB_CONNECTION_LIMIT || '10'),
  queueLimit: 0
});

// Test koneksi
export const testConnection = async () => {
  try {
    const connection = await pool.getConnection();
    console.log('Database connected successfully');
    connection.release();
  } catch (error) {
    console.error('Database connection failed:', error);
    process.exit(1);
  }
};

export const ensureSurveyYearsColumnSupportsMultiple = async () => {
  const databaseName = process.env.DB_NAME || 'tracerstudy';

  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT DATA_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'survey' AND COLUMN_NAME = 'tahun_survey'`,
    [databaseName]
  );

  if (rows.length === 0) {
    return;
  }

  const dataType = String(rows[0].DATA_TYPE || '').toLowerCase();
  if (dataType === 'text' || dataType === 'longtext' || dataType === 'varchar' || dataType === 'json') {
    return;
  }

  await pool.query('ALTER TABLE survey MODIFY COLUMN tahun_survey TEXT NOT NULL');
  await pool.query(
    `UPDATE survey
     SET tahun_survey = JSON_ARRAY(TRIM(tahun_survey))
     WHERE tahun_survey IS NOT NULL
       AND TRIM(tahun_survey) != ''
       AND LEFT(TRIM(tahun_survey), 1) != '['`
  );

  console.log('Kolom survey.tahun_survey berhasil diubah agar mendukung multi tahun');
};

export const ensureSurveyStatusColumn = async () => {
  const databaseName = process.env.DB_NAME || 'tracerstudy';

  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'survey' AND COLUMN_NAME = 'is_active'`,
    [databaseName]
  );

  if (rows.length === 0) {
    await pool.query(
      `ALTER TABLE survey
       ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 0
       AFTER tahun_survey`
    );
    console.log('Kolom survey.is_active berhasil ditambahkan');
  }
};

export const ensureAlbumFotoTable = async () => {
  const databaseName = process.env.DB_NAME || 'tracerstudy';

  await pool.query(
    `CREATE TABLE IF NOT EXISTS album_foto (
      id_foto VARCHAR(50) PRIMARY KEY,
      id_alumni VARCHAR(50) NOT NULL,
      nama_alumni VARCHAR(100) NOT NULL,
      angkatan VARCHAR(20),
      judul VARCHAR(150) NOT NULL DEFAULT 'Kenangan Alumni',
      caption TEXT,
      foto_url VARCHAR(500) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      is_featured TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = tampil di beranda',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_status (status),
      INDEX idx_featured (is_featured),
      INDEX idx_alumni (id_alumni),
      INDEX idx_created (created_at DESC),
      CONSTRAINT fk_album_foto_alumni
        FOREIGN KEY (id_alumni) REFERENCES alumni(id_alumni)
        ON DELETE CASCADE
    )`
  );

  const [columns] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'album_foto'`,
    [databaseName]
  );
  const columnNames = new Set(columns.map((column) => String(column.COLUMN_NAME)));

  const columnMigrations: Array<[string, string]> = [
    ['id_alumni', 'ALTER TABLE album_foto ADD COLUMN id_alumni VARCHAR(50) NOT NULL AFTER id_foto'],
    ['nama_alumni', `ALTER TABLE album_foto ADD COLUMN nama_alumni VARCHAR(100) NOT NULL DEFAULT 'Alumni SMASPTA' AFTER id_alumni`],
    ['angkatan', 'ALTER TABLE album_foto ADD COLUMN angkatan VARCHAR(20) NULL AFTER nama_alumni'],
    ['judul', `ALTER TABLE album_foto ADD COLUMN judul VARCHAR(150) NOT NULL DEFAULT 'Kenangan Alumni' AFTER angkatan`],
    ['caption', 'ALTER TABLE album_foto ADD COLUMN caption TEXT NULL AFTER judul'],
    ['foto_url', 'ALTER TABLE album_foto ADD COLUMN foto_url VARCHAR(500) NOT NULL AFTER caption'],
    ['status', `ALTER TABLE album_foto ADD COLUMN status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending' AFTER foto_url`],
    ['is_featured', `ALTER TABLE album_foto ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = tampil di beranda' AFTER status`],
    ['created_at', 'ALTER TABLE album_foto ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER is_featured'],
    ['updated_at', 'ALTER TABLE album_foto ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at'],
  ];

  for (const [columnName, query] of columnMigrations) {
    if (!columnNames.has(columnName)) {
      await pool.query(query);
    }
  }

  const [indexes] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'album_foto'`,
    [databaseName]
  );
  const indexNames = new Set(indexes.map((index) => String(index.INDEX_NAME)));

  if (!indexNames.has('idx_status')) {
    await pool.query('ALTER TABLE album_foto ADD INDEX idx_status (status)');
  }

  if (!indexNames.has('idx_featured')) {
    await pool.query('ALTER TABLE album_foto ADD INDEX idx_featured (is_featured)');
  }

  if (!indexNames.has('idx_alumni')) {
    await pool.query('ALTER TABLE album_foto ADD INDEX idx_alumni (id_alumni)');
  }

  if (!indexNames.has('idx_created')) {
    await pool.query('ALTER TABLE album_foto ADD INDEX idx_created (created_at DESC)');
  }
};

export const ensureHomepageFeedbackTable = async () => {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS homepage_feedback (
      id INT AUTO_INCREMENT PRIMARY KEY,
      feedback_key VARCHAR(191) NOT NULL,
      survey_id VARCHAR(50),
      question_id VARCHAR(50),
      alumni_name VARCHAR(100) NOT NULL DEFAULT 'Alumni SMASPTA',
      alumni_year VARCHAR(20),
      alumni_kelas VARCHAR(50),
      feedback_text TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_homepage_feedback_key (feedback_key),
      INDEX idx_created (created_at DESC)
    )`
  );
};

export default pool;
