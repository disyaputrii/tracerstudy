import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    username: string;
    role: 'superadmin' | 'admin' | 'alumni';
  };
}

const parseCookies = (cookieHeader: string | undefined): Record<string, string> => {
  const list: Record<string, string> = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const name = parts.shift()?.trim();
    if (name) {
      list[name] = decodeURIComponent(parts.join('='));
    }
  });
  return list;
};

export const authenticateToken = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  // 1. Coba ambil dari cookies terlebih dahulu
  const cookies = parseCookies(req.headers.cookie);
  let token = cookies.token;

  // 2. Fallback: Ambil dari header Authorization (jika tidak ada di cookie)
  if (!token) {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const [scheme, value] = authHeader.split(' ');
      token = scheme?.toLowerCase() === 'bearer' ? value : authHeader;
    }
  }

  if (!token || token === 'null' || token === 'undefined') {
    return res.status(401).json({ message: 'Token tidak ada' });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET!
    ) as AuthRequest['user'];

    req.user = decoded;
    next();
  } catch (error) {
    return res.status(403).json({ message: 'Token tidak valid' });
  }
};

export const isSuperAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (req.user?.role !== 'superadmin') {
    return res.status(403).json({ message: 'Super Admin access required' });
  }
  next();
};

export const isAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Belum login' });
  }

  if (req.user.role !== 'admin' && req.user.role !== 'superadmin') {
    return res.status(403).json({ message: 'Akses hanya untuk admin ' });
  }

  next();
};

export const isAlumni = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Belum login' });
  }

  if (req.user.role !== 'alumni') {
    return res.status(403).json({ message: 'Akses hanya untuk alumni' });
  }

  next();
};
