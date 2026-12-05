import dotenv from 'dotenv';
dotenv.config();

import bcrypt from 'bcryptjs';
import prisma from './config/db';

async function main() {
  const adminEmail = 'mushayapokuvat@africau.edu';
  const adminUsername = 'mushayapokuvat';
  const adminPassword = process.env.ADMIN_SEED_PASSWORD || 'Pyruvate#13';

  const salt = await bcrypt.genSalt(10);
  const password_hash = await bcrypt.hash(adminPassword, salt);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      username: adminUsername,
      role: 'ADMIN',
      status: 'APPROVED',
      password_hash,
    },
    create: {
      username: adminUsername,
      email: adminEmail,
      password_hash,
      role: 'ADMIN',
      status: 'APPROVED',
      profile: {
        create: {
          full_name: 'Mushayapokuvat',
          headline: 'Platform Administrator | AU Engineers Network',
          bio: 'Administrator for Africa University Engineers Collaboration Platform.',
          skills: ['System Architecture', 'Platform Governance'],
          education: 'Africa University - College of Engineering & Applied Sciences',
        },
      },
    },
  });

  console.log(`Seeded admin user: ${admin.email} (username: ${admin.username}, role: ${admin.role}, status: ${admin.status})`);
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Seed failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
