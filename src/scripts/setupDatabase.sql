-- Create Database
CREATE DATABASE IF NOT EXISTS tracerstudy;
USE tracerstudy;

-- Tabel Admin
CREATE TABLE IF NOT EXISTS Admin (
    id_admin VARCHAR(50) PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabel Superadmin
CREATE TABLE IF NOT EXISTS superadmin (
    id_superadmin VARCHAR(50) PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabel Alumni
CREATE TABLE IF NOT EXISTS Alumni (
    id_alumni VARCHAR(50) PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    nisn VARCHAR(20),
    nis VARCHAR(20),
    foto_profil TEXT,
    tempat_lahir VARCHAR(100),
    tgl_lahir DATE,
    jeniskelamin ENUM('Laki-laki', 'Perempuan'),
    alamat TEXT,
    agama VARCHAR(20),
    no_telp VARCHAR(20),
    tahun_lulus YEAR,
    angkatan VARCHAR(10),
    kelas VARCHAR(20),
    email VARCHAR(100),
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    jenjang_terakhir VARCHAR(20),
    kampus_terakhir VARCHAR(150),
    jurusan_terakhir VARCHAR(150),
    tahun_masuk_kuliah YEAR,
    tahun_lulus_kuliah YEAR,
    status_pendidikan VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabel Survey
CREATE TABLE IF NOT EXISTS survey (
    id_survey VARCHAR(50) PRIMARY KEY,
    id_admin VARCHAR(50) NULL,
    id_superadmin VARCHAR(50) NULL,
    role_pembuat ENUM('admin', 'superadmin') NOT NULL,
    nama_survey VARCHAR(200) NOT NULL,
    tahun_survey TEXT NOT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 0,
    tanggal_pembuatan TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_admin) REFERENCES Admin(id_admin) ON DELETE CASCADE,
    FOREIGN KEY (id_superadmin) REFERENCES superadmin(id_superadmin) ON DELETE CASCADE
);

-- Tabel Pertanyaan Survey
CREATE TABLE IF NOT EXISTS pertanyaansurvey (
    id_pertanyaan VARCHAR(50) PRIMARY KEY,
    id_survey VARCHAR(50) NOT NULL,
    teks_pertanyaan TEXT NOT NULL,
    tipe_pertanyaan ENUM('pilihan_ganda', 'isian_singkat', 'isian_panjang', 'skala', 'checkbox', 'provinsi', 'text') NOT NULL,
    opsi JSON NULL,
    depends_on_id VARCHAR(50) NULL,
    depends_on_value VARCHAR(255) NULL,
    kategori_chart VARCHAR(100) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_survey) REFERENCES survey(id_survey) ON DELETE CASCADE,
    FOREIGN KEY (depends_on_id) REFERENCES pertanyaansurvey(id_pertanyaan) ON DELETE SET NULL
);

-- Tabel Jawaban Survey
CREATE TABLE IF NOT EXISTS jawabansurvey (
    id_jawaban VARCHAR(50) PRIMARY KEY,
    id_survey VARCHAR(50) NOT NULL,
    id_alumni VARCHAR(50) NOT NULL,
    id_pertanyaan VARCHAR(50) NOT NULL,
    jawaban TEXT NOT NULL,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_survey) REFERENCES survey(id_survey) ON DELETE CASCADE,
    FOREIGN KEY (id_alumni) REFERENCES Alumni(id_alumni) ON DELETE CASCADE,
    FOREIGN KEY (id_pertanyaan) REFERENCES pertanyaansurvey(id_pertanyaan) ON DELETE CASCADE
);

-- Tabel Album Foto
CREATE TABLE IF NOT EXISTS album_foto (
    id_foto VARCHAR(50) PRIMARY KEY,
    id_alumni VARCHAR(50) NOT NULL,
    nama_alumni VARCHAR(100) NOT NULL,
    angkatan VARCHAR(10),
    judul VARCHAR(150) NOT NULL,
    caption TEXT,
    foto_url TEXT NOT NULL,
    status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
    is_featured TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_album_alumni (id_alumni),
    INDEX idx_album_status_featured (status, is_featured),
    FOREIGN KEY (id_alumni) REFERENCES Alumni(id_alumni) ON DELETE CASCADE
);

-- Tabel Feedback Beranda
CREATE TABLE IF NOT EXISTS homepage_feedback (
    id INT AUTO_INCREMENT PRIMARY KEY,
    feedback_key VARCHAR(191) NOT NULL UNIQUE,
    survey_id VARCHAR(50),
    question_id VARCHAR(50),
    alumni_name VARCHAR(100) NOT NULL DEFAULT 'Alumni SMASPTA',
    alumni_year VARCHAR(20),
    alumni_kelas VARCHAR(50),
    feedback_text TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_homepage_feedback_created (created_at)
);

-- Tabel Log Sistem
CREATE TABLE IF NOT EXISTS log_sistem (
    id_log VARCHAR(50) PRIMARY KEY,
    id_user VARCHAR(50) NOT NULL,
    nama_user VARCHAR(100) NOT NULL,
    role ENUM('admin', 'superadmin', 'alumni') NOT NULL,
    aksi VARCHAR(255) NOT NULL,
    kategori VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert default admin
INSERT INTO Admin (id_admin, nama, username, password) VALUES 
('ADM001', 'Chahya Adrian', 'admin', '$2a$10$XQVHmGl8pVN.hKhMJdQCYeZC8h7nZqvJ0Rz0dJKJq8yqCp6KVJuKW');
-- Password: admin123
