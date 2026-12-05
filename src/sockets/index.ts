import { Server, Socket } from 'socket.io';
import prisma from '../config/db';
import jwt from 'jsonwebtoken';

// Track active connections per user ID for real-time WhatsApp-style online presence
const onlineUsers = new Map<string, Set<string>>();

export const setupSockets = (io: Server) => {
  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error'));

    try {
      const secret = process.env.JWT_SECRET || 'fallback_secret';
      const decoded = jwt.verify(token, secret) as any;
      (socket as any).user = decoded;
      next();
    } catch (err) {
      next(new Error('Authentication error'));
    }
  });

  const broadcastOnlineUsers = () => {
    io.emit('online_users', Array.from(onlineUsers.keys()));
  };

  io.on('connection', (socket: Socket) => {
    const user = (socket as any).user;
    const userId: string = user.id;

    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId)!.add(socket.id);
    socket.join(`user_${userId}`);
    broadcastOnlineUsers();

    // Direct message send & persist
    socket.on('send_message', async (data) => {
      const { receiverId, content } = data;
      if (!receiverId || !content?.trim()) return;

      try {
        const message = await prisma.message.create({
          data: {
            sender_id: userId,
            receiver_id: receiverId,
            content: content.trim(),
            read: false,
          },
        });

        io.to(`user_${receiverId}`).emit('receive_message', message);
        socket.emit('message_sent', message);
      } catch (error) {
        console.error('Error saving message', error);
      }
    });

    // Real-time typing indicators (WhatsApp style)
    socket.on('typing', ({ receiverId }: { receiverId: string }) => {
      if (receiverId) {
        io.to(`user_${receiverId}`).emit('user_typing', { senderId: userId });
      }
    });

    socket.on('stop_typing', ({ receiverId }: { receiverId: string }) => {
      if (receiverId) {
        io.to(`user_${receiverId}`).emit('user_stop_typing', { senderId: userId });
      }
    });

    // Real-time read receipts (WhatsApp double-check ticks)
    socket.on('mark_read', async ({ senderId }: { senderId: string }) => {
      if (!senderId) return;
      try {
        await prisma.message.updateMany({
          where: {
            sender_id: senderId,
            receiver_id: userId,
            read: false,
          },
          data: { read: true },
        });
        io.to(`user_${senderId}`).emit('messages_read', { readerId: userId });
      } catch (error) {
        console.error('Error marking messages read', error);
      }
    });

    socket.on('disconnect', () => {
      const userSockets = onlineUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);
        }
      }
      broadcastOnlineUsers();
    });
  });
};
