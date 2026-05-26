import { Response } from 'express';
import db from '../config/database';
import { RowDataPacket } from 'mysql2';
import { AuthRequest } from '../middleware/auth';

export const createLog = async (
    userId: string,
    namaUser: string,
    role: string,
    aksi: string,
    kategori: string
): Promise<void> => {
    const idLog = `LOG${Date.now()}`;
    try {
        await db.query(
            'INSERT INTO log_sistem (id_log, id_user, nama_user, role, aksi, kategori, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
            [idLog, userId, namaUser, role, aksi, kategori]
        );
        console.log(`Log created: ${idLog} | ${role} | ${aksi}`);
    } catch (error) {
        console.error('Error creating log:', error);
        throw error;
    }
};

export const getLogs = async (req: AuthRequest, res: Response) => {
    try {
        const role = req.params.role;
        const userRole = req.user?.role;

        console.log('Fetching logs for role:', role);
        console.log('User role:', userRole);

        if (!role || typeof role !== 'string') {
            return res.status(400).json({ message: 'Role parameter invalid' });
        }

        if (!userRole) {
            return res.status(403).json({ message: 'Akses ditolak - User role tidak ditemukan' });
        }

        // admin hanya boleh lihat log alumni & admin
        // superadmin boleh lihat semua
        const allowed: Record<string, string[]> = {
            admin: ['alumni', 'admin'],
            superadmin: ['alumni', 'admin', 'superadmin'],
        };

        if (!allowed[userRole]?.includes(role)) {
            return res.status(403).json({
                message: `Akses ditolak - ${userRole} tidak bisa melihat log ${role}`
            });
        }

        // Ganti query SELECT di getLogs:
        const [rows] = await db.query<RowDataPacket[]>(
            `SELECT 
        l.id_log,
        l.id_user,
        COALESCE(u.nama, l.nama_user) AS nama_user,
        l.role,
        l.aksi,
        l.kategori,
        l.created_at
    FROM log_sistem l
    LEFT JOIN (
        SELECT id_admin AS id_user, nama FROM Admin
        UNION ALL
        SELECT id_alumni AS id_user, nama FROM Alumni
        UNION ALL
        SELECT id_superadmin AS id_user, nama FROM superadmin
    ) u ON l.id_user = u.id_user
    WHERE l.role = ? 
    ORDER BY l.created_at DESC 
    LIMIT 200`,
            [role]
        );

        console.log('Logs found:', rows.length);

        res.json({
            success: true,
            data: rows,
            count: rows.length
        });
    } catch (error) {
        console.error('Error fetching logs:', error);
        res.status(500).json({
            success: false,
            message: 'Gagal mengambil data log',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};