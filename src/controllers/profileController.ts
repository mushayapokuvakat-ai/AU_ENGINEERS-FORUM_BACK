import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../config/db';

export const getProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = (req.params.userId as string) || req.user!.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        status: true,
        profile_picture: true,
        resume_url: true,
        created_at: true,
        profile: true,
        projectsCreated: {
          select: { id: true, title: true, description: true, status: true, github_link: true, created_at: true },
          orderBy: { created_at: 'desc' },
        },
        teams: {
          include: {
            project: { select: { id: true, title: true, status: true, description: true } },
          },
        },
      },
    });

    if (!user) {
      res.status(404).json({ message: 'User not found' });
      return;
    }

    res.status(200).json({ user });
  } catch (error: any) {
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};

export const updateProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const {
      full_name,
      headline,
      location,
      banner_url,
      bio,
      skills,
      education,
      experience,
      experiences,
      educations,
      certifications,
      github,
      linkedin,
      portfolio_url,
      profile_picture,
      resume_url,
      username,
    } = req.body;

    const profileData: Record<string, any> = {};
    if (full_name !== undefined) profileData.full_name = full_name;
    if (headline !== undefined) profileData.headline = headline;
    if (location !== undefined) profileData.location = location;
    if (banner_url !== undefined) profileData.banner_url = banner_url;
    if (bio !== undefined) profileData.bio = bio;
    if (Array.isArray(skills)) profileData.skills = skills;
    if (education !== undefined) profileData.education = education;
    if (experience !== undefined) profileData.experience = experience;
    if (experiences !== undefined) profileData.experiences = experiences;
    if (educations !== undefined) profileData.educations = educations;
    if (certifications !== undefined) profileData.certifications = certifications;
    if (github !== undefined) profileData.github = github;
    if (linkedin !== undefined) profileData.linkedin = linkedin;
    if (portfolio_url !== undefined) profileData.portfolio_url = portfolio_url;

    const profile = await prisma.profile.upsert({
      where: { user_id: userId },
      update: profileData,
      create: {
        user_id: userId,
        skills: Array.isArray(skills) ? skills : [],
        ...profileData,
      },
    });

    const userUpdateData: Record<string, any> = {};
    if (profile_picture !== undefined) userUpdateData.profile_picture = profile_picture;
    if (resume_url !== undefined) userUpdateData.resume_url = resume_url;
    if (username !== undefined && typeof username === 'string' && username.trim().length >= 3) {
      userUpdateData.username = username.trim();
    }

    if (Object.keys(userUpdateData).length > 0) {
      await prisma.user.update({
        where: { id: userId },
        data: userUpdateData,
      });
    }

    res.status(200).json({ message: 'Profile updated successfully', profile });
  } catch (error: any) {
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};
