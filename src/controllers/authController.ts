import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import db from '../config/database';
import { RowDataPacket } from 'mysql2';
import { createLog } from './logController';

const checkPassword = async (inputPassword: string, storedPassword: string): Promise<boolean> => {
  if (storedPassword.startsWith("$2")) {
    return await bcrypt.compare(inputPassword, storedPassword);
  }
  return inputPassword === storedPassword;
};


export const loginAdmin = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password required' });
    }

    // ── 1. Cek tabel superadmin dulu ──────────────────────────────────────────
    const [superAdminRows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM superadmin WHERE username = ?',
      [username]
    );

    if (superAdminRows.length > 0) {
      const superAdmin = superAdminRows[0];
      const isValid = await checkPassword(password, superAdmin.password);

      if (!isValid) {
        return res.status(401).json({ message: 'Invalid credentials' });
      }

      const token = jwt.sign(
        { id: superAdmin.id_superadmin, username: superAdmin.username, role: 'superadmin' },
        process.env.JWT_SECRET!,
        { expiresIn: '2d' }
      );

      await createLog(superAdmin.id_superadmin, superAdmin.nama, 'superadmin', 'Login ke sistem', 'login');

      res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 2 * 24 * 60 * 60 * 1000 // 2 days
      });

      return res.json({
        message: 'Login successful',
        token,
        user: {
          id: superAdmin.id_superadmin,
          nama: superAdmin.nama,
          username: superAdmin.username,
          role: 'superadmin',

        },

      });
    }

    // ── 2. Kalau tidak ada di superadmin, cek tabel admin biasa ──────────────
    const [adminRows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM Admin WHERE username = ?',
      [username]
    );

    if (adminRows.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const admin = adminRows[0];
    const isValid = await checkPassword(password, admin.password);

    if (!isValid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: admin.id_admin, username: admin.username, role: 'admin' },
      process.env.JWT_SECRET!,
      { expiresIn: '2d' }
    );

    await createLog(admin.id_admin, admin.nama, 'admin', 'Login ke sistem', 'login');

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 2 * 24 * 60 * 60 * 1000 // 2 days
    });

    return res.json({
      message: 'Login successful',
      token,
      user: {
        id: admin.id_admin,
        nama: admin.nama,
        username: admin.username,
        role: 'admin',
      },
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const loginAlumni = async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: 'Username and password required' });
    }

    const [rows] = await db.query<RowDataPacket[]>(
      'SELECT * FROM Alumni WHERE username = ?',
      [username]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const alumni = rows[0];
    const isValid = await checkPassword(password, alumni.password);

    if (!isValid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: alumni.id_alumni, username: alumni.username, role: 'alumni' },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    await createLog(alumni.id_alumni, alumni.nama, 'alumni', 'Login ke sistem', 'login');

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    });

    return res.json({
      message: 'Login successful',
      token,
      user: {
        id: alumni.id_alumni,
        nama: alumni.nama,
        username: alumni.username,
        role: 'alumni',
      },
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const registerAdmin = async (req: Request, res: Response) => {
  try {
    const { nama, username, password } = req.body;

    if (!nama || !username || !password) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    const [existing] = await db.query<RowDataPacket[]>(
      'SELECT * FROM Admin WHERE username = ?',
      [username]
    );

    if (existing.length > 0) {
      return res.status(400).json({ message: 'Username already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const id_admin = `ADM${Date.now()}`;

    await db.query(
      'INSERT INTO Admin (id_admin, nama, username, password) VALUES (?, ?, ?, ?)',
      [id_admin, nama, username, hashedPassword]
    );

    res.status(201).json({ message: 'Admin registered successfully' });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax'
    });
    return res.json({ message: 'Logout successful' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};