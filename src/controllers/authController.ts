import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/db';
import { registerSchema, loginSchema } from '../validators/authValidator';

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsedData = registerSchema.parse(req.body);

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: parsedData.email }, { username: parsedData.username }],
      },
    });

    if (existingUser) {
      res.status(400).json({ message: 'User with this email or username already exists' });
      return;
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(parsedData.password, salt);

    const newUser = await prisma.user.create({
      data: {
        username: parsedData.username,
        email: parsedData.email,
        password_hash,
        resume_url: parsedData.resume_url,
        status: 'PENDING_APPROVAL',
        role: 'USER',
      },
    });

    res.status(201).json({
      message: 'Registration successful. Your account is pending admin approval.',
      user: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        status: newUser.status,
      },
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      const issues = error.issues || error.errors || [];
      res.status(400).json({ message: issues[0]?.message || 'Validation error', errors: issues });
      return;
    }
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsedData = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: parsedData.email },
    });

    if (!user) {
      res.status(401).json({ message: 'Invalid credentials' });
      return;
    }

    const isMatch = await bcrypt.compare(parsedData.password, user.password_hash);
    if (!isMatch) {
      res.status(401).json({ message: 'Invalid credentials' });
      return;
    }

    if (user.status !== 'APPROVED') {
      res.status(403).json({ message: `Account access denied. Status: ${user.status}` });
      return;
    }

    const secret = process.env.JWT_SECRET || 'fallback_secret';
    const token = jwt.sign(
      { id: user.id, role: user.role, status: user.status },
      secret,
      { expiresIn: '7d' }
    );

    res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
        profile_picture: user.profile_picture,
      },
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      const issues = error.issues || error.errors || [];
      res.status(400).json({ message: issues[0]?.message || 'Validation error', errors: issues });
      return;
    }
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};

export const googleAuth = async (req: Request, res: Response): Promise<void> => {
  try {
    const { credential } = req.body;
    if (!credential) {
      res.status(400).json({ message: 'Missing Google credential token' });
      return;
    }

    // Verify ID token via Google OAuth2 tokeninfo endpoint
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      res.status(401).json({ message: 'Invalid Google credential' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      email?: string;
      email_verified?: string;
      name?: string;
      picture?: string;
      aud?: string;
    };

    if (process.env.GOOGLE_CLIENT_ID && payload.aud !== process.env.GOOGLE_CLIENT_ID) {
      res.status(401).json({ message: 'Google client audience mismatch' });
      return;
    }

    if (!payload.email || payload.email_verified !== 'true') {
      res.status(400).json({ message: 'Verified Google email is required' });
      return;
    }

    let user = await prisma.user.findUnique({ where: { email: payload.email } });

    if (!user) {
      const baseUsername = payload.email
        .split('@')[0]
        .replace(/[^a-zA-Z0-9_]/g, '_')
        .slice(0, 22);
      const uniqueUsername = `${baseUsername}_${Math.floor(100 + Math.random() * 900)}`;
      const randomSalt = await bcrypt.genSalt(10);
      const password_hash = await bcrypt.hash(
        `google_oauth_${Date.now()}_${Math.random()}`,
        randomSalt
      );

      user = await prisma.user.create({
        data: {
          username: uniqueUsername,
          email: payload.email,
          password_hash,
          profile_picture: payload.picture || null,
          status: 'PENDING_APPROVAL',
          role: 'USER',
          profile: {
            create: {
              full_name: payload.name || uniqueUsername,
              skills: [],
            },
          },
        },
      });

      res.status(201).json({
        pendingApproval: true,
        message: 'Google sign-up successful! Your account is pending admin approval.',
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          status: user.status,
        },
      });
      return;
    }

    if (user.status !== 'APPROVED') {
      res.status(403).json({
        message: `Your account status is currently ${user.status}. Please wait for admin approval.`,
      });
      return;
    }

    const secret = process.env.JWT_SECRET || 'fallback_secret';
    const token = jwt.sign(
      { id: user.id, role: user.role, status: user.status },
      secret,
      { expiresIn: '7d' }
    );

    res.status(200).json({
      message: 'Google sign-in successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
        profile_picture: user.profile_picture,
      },
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Google authentication failed', error: error.message });
  }
};
