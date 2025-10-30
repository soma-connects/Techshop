import { Request, Response } from 'express';
import { prisma } from '../utils/prisma.js';

export async function profileHandler(req: Request, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, createdAt: true, updatedAt: true }
  });
  if (!user) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  res.json({ user });
}

export async function listUsersHandler(_req: Request, res: Response): Promise<void> {
  const users = await prisma.user.findMany({
    select: { id: true, email: true, role: true, createdAt: true }
  });
  res.json({ users });
}
