import { PrismaClient, UserRole, GroupStatus, GrantStatus, ApplicationStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding Government Grants System database...\n');

  // ── 1. Users
  const passwordHash = await bcrypt.hash('Admin@12345', 12);

  const superAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001001',
      email: 'superadmin@grants.gov.ug',
      phone: '+256700000001',
      passwordHash,
      firstName: 'System',
      lastName: 'Administrator',
      role: UserRole.SUPER_ADMIN,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Kampala',
    },
  });

  const govAdmin = await prisma.user.upsert({
    where: { email: 'gov.admin@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001002',
      email: 'gov.admin@grants.gov.ug',
      phone: '+256700000002',
      passwordHash,
      firstName: 'Grace',
      lastName: 'Nakamya',
      role: UserRole.GOVERNMENT_ADMIN,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Kampala',
    },
  });

  const ministryOfficer = await prisma.user.upsert({
    where: { email: 'ministry@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001003',
      email: 'ministry@grants.gov.ug',
      phone: '+256700000003',
      passwordHash,
      firstName: 'Robert',
      lastName: 'Ssemwogerere',
      role: UserRole.MINISTRY_OFFICER,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Kampala',
    },
  });

  const financialOfficer = await prisma.user.upsert({
    where: { email: 'finance@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001004',
      email: 'finance@grants.gov.ug',
      phone: '+256700000004',
      passwordHash,
      firstName: 'Patricia',
      lastName: 'Atim',
      role: UserRole.FINANCIAL_OFFICER,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Kampala',
    },
  });

  const auditor = await prisma.user.upsert({
    where: { email: 'auditor@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001005',
      email: 'auditor@grants.gov.ug',
      phone: '+256700000005',
      passwordHash,
      firstName: 'David',
      lastName: 'Ochieng',
      role: UserRole.AUDITOR,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Kampala',
    },
  });

  const districtOfficer = await prisma.user.upsert({
    where: { email: 'district@grants.gov.ug' },
    update: {},
    create: {
      nationalId: 'CM19800001006',
      email: 'district@grants.gov.ug',
      phone: '+256700000006',
      passwordHash,
      firstName: 'Sarah',
      lastName: 'Akello',
      role: UserRole.DISTRICT_OFFICER,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Gulu',
    },
  });

  // Group users
  const groupLeader = await prisma.user.upsert({
    where: { email: 'leader@example.com' },
    update: {},
    create: {
      nationalId: 'CM19900001007',
      email: 'leader@example.com',
      phone: '+256700000007',
      passwordHash,
      firstName: 'Mary',
      lastName: 'Namukasa',
      role: UserRole.GROUP_LEADER,
      status: 'ACTIVE',
      emailVerified: true,
      district: 'Wakiso',
    },
  });

  const members = await Promise.all(
    [
      { id: 8, name: 'Agnes Nakato', district: 'Wakiso' },
      { id: 9, name: 'Christine Tendo', district: 'Wakiso' },
      { id: 10, name: 'Fiona Nalwoga', district: 'Wakiso' },
    ].map(async (m, i) =>
      prisma.user.upsert({
        where: { email: `member${m.id}@example.com` },
        update: {},
        create: {
          nationalId: `CM199000010${m.id + i}`,
          email: `member${m.id}@example.com`,
          phone: `+25670000000${m.id}`,
          passwordHash,
          firstName: m.name.split(' ')[0],
          lastName: m.name.split(' ')[1],
          role: UserRole.GROUP_MEMBER,
          status: 'ACTIVE',
          emailVerified: true,
          district: m.district,
        },
      }),
    ),
  );

  console.log('✅ Users seeded');

  // ── 2. Categories ─────────────────────────────────────────────
  const categoryData = [
    { name: 'Women Groups', description: 'Groups focused on women empowerment and development' },
    { name: 'Youth Groups', description: 'Groups for youth development and employment' },
    { name: 'Farmers Groups', description: 'Agricultural and farming community groups' },
    { name: 'Teachers Groups', description: 'Groups for education sector workers' },
    { name: 'Doctors Groups', description: 'Medical professionals community groups' },
    { name: 'Engineers Groups', description: 'Technical and engineering professional groups' },
    { name: 'Elderly Groups', description: 'Senior citizen welfare and support groups' },
    { name: 'PWD Groups', description: 'Persons With Disabilities community groups' },
    { name: 'Business Groups', description: 'Small and medium enterprise groups' },
  ];

  const categories: Record<string, any> = {};
  for (const cat of categoryData) {
    const slug = cat.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    categories[cat.name] = await prisma.category.upsert({
      where: { slug },
      update: {},
      create: { name: cat.name, slug, description: cat.description, isActive: true, createdById: superAdmin.id },
    });
  }

  // Sub-category
  await prisma.category.upsert({
    where: { slug: 'youth-sports-groups' },
    update: {},
    create: {
      name: 'Youth Sports Groups',
      slug: 'youth-sports-groups',
      description: 'Youth groups focused on sports development',
      isActive: true,
      parentId: categories['Youth Groups'].id,
      createdById: superAdmin.id,
    },
  });

  console.log('✅ Categories seeded');

  // ── 3. Groups ─────────────────────────────────────────────────
  const group = await prisma.group.upsert({
    where: { slug: 'nakivubo-women-empowerment-group-wakiso' },
    update: {},
    create: {
      name: 'Nakivubo Women Empowerment Group',
      slug: 'nakivubo-women-empowerment-group-wakiso',
      description: 'A group of 25 women focused on sustainable livelihoods and economic empowerment',
      categoryId: categories['Women Groups'].id,
      leaderId: groupLeader.id,
      district: 'Wakiso',
      subCounty: 'Nansana',
      village: 'Nakivubo',
      geoLat: 0.3641,
      geoLng: 32.5613,
      registrationNumber: 'WGR/2024/00123',
      status: GroupStatus.VERIFIED,
      verifiedAt: new Date(),
      verifiedById: govAdmin.id,
      financialScore: 75.5,
      transparencyScore: 80.0,
      participationScore: 90.0,
      completionRate: 60.0,
    },
  });

  // Add leader as member
  await prisma.groupMember.upsert({
    where: { userId: groupLeader.id },
    update: {},
    create: { groupId: group.id, userId: groupLeader.id, addedById: govAdmin.id },
  });

  for (const member of members) {
    await prisma.groupMember.upsert({
      where: { userId: member.id },
      update: {},
      create: { groupId: group.id, userId: member.id, addedById: groupLeader.id },
    });
  }

  console.log('✅ Groups and members seeded');

  // ── 4. Grants
  const grant = await prisma.grant.upsert({
    where: { id: 'seed-grant-001' },
    update: {},
    create: {
      id: 'seed-grant-001',
      title: 'Women Economic Empowerment Fund 2025',
      description: 'A government fund to support women groups in starting and expanding businesses, improving agricultural productivity, and building community infrastructure.',
      categoryId: categories['Women Groups'].id,
      fundingAmount: 500_000_000,
      minRequestAmount: 1_000_000,
      maxRequestAmount: 20_000_000,
      currency: 'UGX',
      eligibilityRules: {
        minMembers: 10,
        maxMembers: 50,
        registeredBefore: '2024-01-01',
        districts: ['Kampala', 'Wakiso', 'Mukono', 'Gulu', 'Mbarara'],
        requiresRegistration: true,
      },
      applicationDeadline: new Date('2025-09-30'),
      projectStartDate: new Date('2025-11-01'),
      projectEndDate: new Date('2026-10-31'),
      status: GrantStatus.OPEN,
      publishedAt: new Date(),
      publishedById: govAdmin.id,
      createdById: ministryOfficer.id,
      requiredDocuments: {
        required: ['group_constitution', 'registration_certificate', 'bank_statement', 'proposal'],
        optional: ['land_title', 'business_plan'],
      },
      milestoneTemplate: {
        milestones: [
          { title: 'Project Initiation', percentage: 20 },
          { title: 'Mid-term Progress', percentage: 50 },
          { title: 'Final Completion', percentage: 30 },
        ],
      },
    },
  });

  console.log('✅ Grants seeded');
  console.log('\n🎉 Database seeded successfully!\n');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Default credentials (password: Admin@12345):');
  console.log(`  Super Admin:        superadmin@grants.gov.ug`);
  console.log(`  Government Admin:   gov.admin@grants.gov.ug`);
  console.log(`  Ministry Officer:   ministry@grants.gov.ug`);
  console.log(`  Financial Officer:  finance@grants.gov.ug`);
  console.log(`  Auditor:            auditor@grants.gov.ug`);
  console.log(`  District Officer:   district@grants.gov.ug`);
  console.log(`  Group Leader:       leader@example.com`);
  console.log(`  Member 1:           member8@example.com`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
}

main()
  .catch((e) => { console.error('❌ Seed failed:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
