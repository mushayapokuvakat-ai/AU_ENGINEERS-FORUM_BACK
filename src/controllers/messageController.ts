import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/db';

export const getContacts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const users = await prisma.user.findMany({
      where: {
        status: 'APPROVED',
        id: { not: userId },
      },
      select: {
        id: true,
        username: true,
        email: true,
        profile_picture: true,
        profile: {
          select: {
            full_name: true,
            headline: true,
          },
        },
      },
      orderBy: { username: 'asc' },
    });

    // Enrich each contact with last message preview & unread count (WhatsApp-style)
    const enriched = await Promise.all(
      users.map(async (u) => {
        const [lastMessage, unreadCount] = await Promise.all([
          prisma.message.findFirst({
            where: {
              OR: [
                { sender_id: userId, receiver_id: u.id },
                { sender_id: u.id, receiver_id: userId },
              ],
            },
            orderBy: { timestamp: 'desc' },
          }),
          prisma.message.count({
            where: {
              sender_id: u.id,
              receiver_id: userId,
              read: false,
            },
          }),
        ]);

        return {
          ...u,
          lastMessage: lastMessage || null,
          unreadCount,
        };
      })
    );

    // Sort contacts with most recent conversation first, then alphabetically
    enriched.sort((a, b) => {
      const aTime = a.lastMessage ? new Date(a.lastMessage.timestamp).getTime() : 0;
      const bTime = b.lastMessage ? new Date(b.lastMessage.timestamp).getTime() : 0;
      if (bTime !== aTime) return bTime - aTime;
      return a.username.localeCompare(b.username);
    });

    res.status(200).json({ users: enriched });
  } catch (error: any) {
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};

export const getMessages = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const otherUserId = req.params.otherUserId as string;

    // Mark incoming unread messages in this thread as read
    await prisma.message.updateMany({
      where: {
        sender_id: otherUserId,
        receiver_id: userId,
        read: false,
      },
      data: { read: true },
    });

    const messages = await prisma.message.findMany({
      where: {
        OR: [
          { sender_id: userId, receiver_id: otherUserId },
          { sender_id: otherUserId, receiver_id: userId },
        ],
      },
      orderBy: { timestamp: 'asc' },
    });

    res.status(200).json({ messages });
  } catch (error: any) {
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};
