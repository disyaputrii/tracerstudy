import { Request, Response } from "express";
import db from "../config/database";
import { RowDataPacket } from "mysql2";
import { AuthRequest } from '../middleware/auth';
import { createLog } from './logController';

export const getUsers = async (req: Request, res: Response) => {
  try {
    const [admins] = await db.query<RowDataPacket[]>(
      `SELECT 
        id_admin AS id,
        nama,
        username,
        password,
        'admin' AS role
       FROM admin`
    );

    const [alumni] = await db.query<RowDataPacket[]>(
      `SELECT 
        id_alumni AS id,
        nama,
        username,
        password,
        'alumni' AS role
       FROM alumni`
    );

    res.json([...admins, ...alumni]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error mengambil data user" });
  }
};


export const createUser = async (req: Request, res: Response) => {
  try {
    const { nama, username, password, role } = req.body;
    const authReq = req as AuthRequest;
    const actorId = authReq.user?.id;
    const actorRole = authReq.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: "User tidak terautentikasi" });
    }

    const [actorRows] = actorRole === 'superadmin'
      ? await db.query<RowDataPacket[]>(
        'SELECT nama FROM superadmin WHERE id_superadmin = ? LIMIT 1',
        [actorId]
      )
      : await db.query<RowDataPacket[]>(
        'SELECT nama FROM admin WHERE id_admin = ? LIMIT 1',
        [actorId]
      );

    const actorName = actorRows[0]?.nama || authReq.user?.username || '';

    if (!nama || !username || !password || !role) {
      return res.status(400).json({ message: "Data tidak lengkap" });
    }

    // ================= ADMIN =================
    if (role === "admin") {
      const [rows]: any = await db.query(
        "SELECT id_admin FROM admin ORDER BY LENGTH(id_admin) DESC, id_admin DESC LIMIT 1"
      );

      let newId = "ADM01";

      if (rows.length > 0) {
        const lastNumber = parseInt(rows[0].id_admin.replace(/^ADM/, ""));
        newId = "ADM" + (lastNumber + 1).toString().padStart(2, "0");
      }

      await db.query(
        "INSERT INTO admin (id_admin, nama, username, password) VALUES (?, ?, ?, ?)",
        [newId, nama, username, password]
      );

      await createLog(actorId, actorName, actorRole, 'Menambah user admin', 'tambah');

      return res.json({ message: "Admin berhasil ditambahkan" });
    }

    // ================= ALUMNI =================
    if (role === "alumni") {
      const [rows]: any = await db.query(
        "SELECT id_alumni FROM alumni ORDER BY LENGTH(id_alumni) DESC, id_alumni DESC LIMIT 1"
      );

      let newId = "ALU00000001";

      if (rows.length > 0) {
        const lastNumber = parseInt(rows[0].id_alumni.replace(/^ALU/, ""));
        newId = "ALU" + (lastNumber + 1).toString().padStart(8, "0");
      }

      await db.query(
        "INSERT INTO alumni (id_alumni, nama, username, password) VALUES (?, ?, ?, ?)",
        [newId, nama, username, password]
      );

      await createLog(actorId, actorName, actorRole, 'Menambah user alumni', 'tambah');

      return res.json({ message: "Alumni berhasil ditambahkan" });
    }

    // ================= ROLE SALAH =================
    return res.status(400).json({ message: "Role tidak valid" });

  } catch (error) {
    console.error("ERROR CREATE USER:", error);
    res.status(500).json({ message: "Server error saat membuat user" });
  }
};

// DELETE USER
export const deleteUser = async (req: Request, res: Response) => {
  try {
    const { role, id } = req.params;
    const authReq = req as AuthRequest;
    const actorId = authReq.user?.id;
    const actorRole = authReq.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: "User tidak terautentikasi" });
    }

    const [actorRows] = actorRole === 'superadmin'
      ? await db.query<RowDataPacket[]>(
        'SELECT nama FROM superadmin WHERE id_superadmin = ? LIMIT 1',
        [actorId]
      )
      : await db.query<RowDataPacket[]>(
        'SELECT nama FROM admin WHERE id_admin = ? LIMIT 1',
        [actorId]
      );

    const actorName = actorRows[0]?.nama || authReq.user?.username || '';

    if (!role || !id) {
      return res.status(400).json({ message: "Parameter tidak lengkap" });
    }

    if (role === "admin") {
      await db.query("DELETE FROM admin WHERE id_admin = ?", [id]);
      await createLog(actorId, actorName, actorRole, 'Menghapus user admin', 'hapus');
    } else if (role === "alumni") {
      await db.query("DELETE FROM alumni WHERE id_alumni = ?", [id]);
      await createLog(actorId, actorName, actorRole, 'Menghapus user alumni', 'hapus');
    } else {
      return res.status(400).json({ message: "Role tidak valid" });
    }

    res.json({ message: "User berhasil dihapus" });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal menghapus user" });
  }
};

// UPDATE USER
export const updateUser = async (req: Request, res: Response) => {
  try {
    const { role, id } = req.params;
    const { nama, username, password } = req.body;
    const authReq = req as AuthRequest;
    const actorId = authReq.user?.id;
    const actorRole = authReq.user?.role;

    if (!actorId || !actorRole) {
      return res.status(401).json({ message: "User tidak terautentikasi" });
    }

    const [actorRows] = actorRole === 'superadmin'
      ? await db.query<RowDataPacket[]>(
        'SELECT nama FROM superadmin WHERE id_superadmin = ? LIMIT 1',
        [actorId]
      )
      : await db.query<RowDataPacket[]>(
        'SELECT nama FROM admin WHERE id_admin = ? LIMIT 1',
        [actorId]
      );

    const actorName = actorRows[0]?.nama || authReq.user?.username || '';

    if (!nama || !username || !password) {
      return res.status(400).json({ message: "Data tidak lengkap" });
    }

    if (role === "admin") {
      await db.query(
        "UPDATE admin SET nama = ?, username = ?, password = ? WHERE id_admin = ?",
        [nama, username, password, id]
      );
      await createLog(actorId, actorName, actorRole, 'Mengubah user admin', 'ubah');
    } else if (role === "alumni") {
      await db.query(
        "UPDATE alumni SET nama = ?, username = ?, password = ? WHERE id_alumni = ?",
        [nama, username, password, id]
      );
      await createLog(actorId, actorName, actorRole, 'Mengubah user alumni', 'ubah');
    } else {
      return res.status(400).json({ message: "Role tidak valid" });
    }

    res.json({ message: "User berhasil diupdate" });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Gagal update user" });
  }
};

export const getUserById = async (req: Request, res: Response) => {
  try {
    const { role, id } = req.params;

    if (role === "admin") {
      const [rows] = await db.query<RowDataPacket[]>(
        "SELECT id_admin AS id, nama, username, 'admin' AS role FROM admin WHERE id_admin = ?",
        [id]
      );
      return res.json(rows[0]);
    } else if (role === "alumni") {
      const [rows] = await db.query<RowDataPacket[]>(
        "SELECT id_alumni AS id, nama, username, 'alumni' AS role FROM alumni WHERE id_alumni = ?",
        [id]
      );
      return res.json(rows[0]);
    } else if (role === "superadmin") {  // ← tambah ini
      const [rows] = await db.query<RowDataPacket[]>(
        "SELECT id_superadmin AS id, nama, username, 'superadmin' AS role FROM superadmin WHERE id_superadmin = ?",
        [id]
      );
      return res.json(rows[0]);
    }

    return res.status(400).json({ message: "Role tidak valid" });
  } catch (error) {
    res.status(500).json({ message: "Gagal mengambil data user" });
  }
};
