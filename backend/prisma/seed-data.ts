import bcrypt from 'bcryptjs';
import {
  AppointmentStatus,
  IntegrationType,
  PrismaClient,
  ProviderCategory,
  QueueEntryStatus,
  QueueStatus,
  SlotStatus,
  UserRole
} from '@prisma/client';

interface SeedProviderDef {
  id: string;
  name: string;
  category: ProviderCategory;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  rating: number;
  services: Array<{
    name: string;
    averageDurationMinutes: number;
    activeCounters: number;
    initialWaitingCount: number;
  }>;
}

const DEMO_PROVIDERS: SeedProviderDef[] = [
  // 5 Hospitals / Clinics (3 with Dermatology for faculty demo)
  {
    id: '11111111-1111-4111-8111-111111111101',
    name: 'Bengaluru Skin & Dermatology Centre (Demo)',
    category: ProviderCategory.HOSPITAL_CLINIC,
    description: 'Dedicated dermatology and outpatient skin care clinic in Indiranagar with digital queue tokens.',
    address: '100 Feet Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
    latitude: 12.9789,
    longitude: 77.6412,
    rating: 4.8,
    services: [
      { name: 'Dermatology Consultation', averageDurationMinutes: 12, activeCounters: 2, initialWaitingCount: 2 },
      { name: 'Allergy & Skin Screening', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    name: 'Koramangala Multi-Specialty Clinic (Demo)',
    category: ProviderCategory.HOSPITAL_CLINIC,
    description: 'Neighborhood multi-specialty outpatient clinic offering dermatology and general medicine.',
    address: '80 Feet Road, 4th Block, Koramangala, Bengaluru 560034',
    latitude: 12.9355,
    longitude: 77.6249,
    rating: 4.5,
    services: [
      { name: 'Dermatology Consultation', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 3 },
      { name: 'General Physician Consultation', averageDurationMinutes: 12, activeCounters: 2, initialWaitingCount: 2 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    name: 'Jayanagar Care & Skin Hospital (Demo)',
    category: ProviderCategory.HOSPITAL_CLINIC,
    description: 'Established outpatient hospital wing with specialist dermatology and pediatric desks.',
    address: '11th Main Road, 3rd Block, Jayanagar, Bengaluru 560011',
    latitude: 12.9295,
    longitude: 77.5842,
    rating: 4.6,
    services: [
      { name: 'Dermatology Consultation', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 5 },
      { name: 'Pediatric Consultation', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 2 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    name: 'Whitefield Wellness Hospital (Demo)',
    category: ProviderCategory.HOSPITAL_CLINIC,
    description: 'East Bengaluru outpatient hospital with cardiology and preventive health clinics.',
    address: 'ITPL Main Road, Brookefield, Whitefield, Bengaluru 560066',
    latitude: 12.9698,
    longitude: 77.7495,
    rating: 4.4,
    services: [
      { name: 'Cardiology Consultation', averageDurationMinutes: 20, activeCounters: 1, initialWaitingCount: 2 },
      { name: 'General Physician Consultation', averageDurationMinutes: 12, activeCounters: 2, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    name: 'Malleshwaram Health & Dental Clinic (Demo)',
    category: ProviderCategory.HOSPITAL_CLINIC,
    description: 'Community clinic in North-West Bengaluru specializing in dental and family medicine.',
    address: 'Sampige Road, 8th Cross, Malleshwaram, Bengaluru 560003',
    latitude: 13.0052,
    longitude: 77.5695,
    rating: 4.3,
    services: [
      { name: 'Dental Consultation', averageDurationMinutes: 20, activeCounters: 1, initialWaitingCount: 1 },
      { name: 'General Physician Consultation', averageDurationMinutes: 12, activeCounters: 1, initialWaitingCount: 2 }
    ]
  },

  // 3 Diagnostic Laboratories
  {
    id: '11111111-1111-4111-8111-111111111106',
    name: 'Indiranagar Precision Diagnostics (Demo)',
    category: ProviderCategory.DIAGNOSTIC_LAB,
    description: 'NABL-style demo diagnostic centre for blood panels, thyroid tests and imaging.',
    address: '12th Main Road, HAL 2nd Stage, Indiranagar, Bengaluru 560038',
    latitude: 12.9765,
    longitude: 77.6380,
    rating: 4.7,
    services: [
      { name: 'Blood Panel & Diagnostic Test', averageDurationMinutes: 10, activeCounters: 3, initialWaitingCount: 2 },
      { name: 'Full Body Preventive Checkup', averageDurationMinutes: 25, activeCounters: 2, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111107',
    name: 'Koramangala Metro Lab & Imaging (Demo)',
    category: ProviderCategory.DIAGNOSTIC_LAB,
    description: 'Diagnostic laboratory offering fasting blood work, ECG and ultrasound slots.',
    address: 'Inner Ring Road, 6th Block, Koramangala, Bengaluru 560095',
    latitude: 12.9331,
    longitude: 77.6198,
    rating: 4.4,
    services: [
      { name: 'Blood Panel & Diagnostic Test', averageDurationMinutes: 12, activeCounters: 2, initialWaitingCount: 4 },
      { name: 'Ultrasound & ECG Scan', averageDurationMinutes: 20, activeCounters: 1, initialWaitingCount: 2 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111108',
    name: 'HSR Diagnostic Hub (Demo)',
    category: ProviderCategory.DIAGNOSTIC_LAB,
    description: 'Fast-turnaround pathology lab in HSR Layout with morning sample collection.',
    address: '27th Main Road, Sector 1, HSR Layout, Bengaluru 560102',
    latitude: 12.9128,
    longitude: 77.6442,
    rating: 4.6,
    services: [
      { name: 'Blood Panel & Diagnostic Test', averageDurationMinutes: 10, activeCounters: 2, initialWaitingCount: 1 },
      { name: 'Thyroid & Lipid Profile', averageDurationMinutes: 10, activeCounters: 2, initialWaitingCount: 1 }
    ]
  },

  // 3 Banks
  {
    id: '11111111-1111-4111-8111-111111111109',
    name: 'Civic Trust Bank — MG Road Branch (Demo)',
    category: ProviderCategory.BANK,
    description: 'Central Bengaluru retail bank branch with appointment-based KYC and locker desks.',
    address: 'Mahatma Gandhi Road, Ashok Nagar, Bengaluru 560001',
    latitude: 12.9756,
    longitude: 77.6066,
    rating: 4.2,
    services: [
      { name: 'Account KYC & Branch Desk', averageDurationMinutes: 15, activeCounters: 2, initialWaitingCount: 3 },
      { name: 'Loan & Locker Assistance', averageDurationMinutes: 20, activeCounters: 1, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111110',
    name: 'Deccan National Bank — Indiranagar (Demo)',
    category: ProviderCategory.BANK,
    description: 'Indiranagar branch supporting scheduled KYC updates, remittances and new accounts.',
    address: 'CMH Road, Indiranagar, Bengaluru 560038',
    latitude: 12.9792,
    longitude: 77.6441,
    rating: 4.5,
    services: [
      { name: 'Account KYC & Branch Desk', averageDurationMinutes: 12, activeCounters: 3, initialWaitingCount: 1 },
      { name: 'Demand Draft & Remittance', averageDurationMinutes: 10, activeCounters: 2, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Bengaluru Metro Bank — Jayanagar (Demo)',
    category: ProviderCategory.BANK,
    description: 'South Bengaluru branch with queue-managed retail banking counters.',
    address: '4th Block Shopping Complex Road, Jayanagar, Bengaluru 560011',
    latitude: 12.9310,
    longitude: 77.5821,
    rating: 4.1,
    services: [
      { name: 'Account KYC & Branch Desk', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 4 },
      { name: 'Home Loan Consultation', averageDurationMinutes: 25, activeCounters: 1, initialWaitingCount: 1 }
    ]
  },

  // 2 Government Service Centres
  {
    id: '11111111-1111-4111-8111-111111111112',
    name: 'BengaluruOne Citizen Seva Kendra — Koramangala (Demo)',
    category: ProviderCategory.GOVERNMENT_OFFICE,
    description: 'Citizen service centre for Aadhaar updates, utility certificates and document verification.',
    address: '3rd Block, Koramangala, Bengaluru 560034',
    latitude: 12.9368,
    longitude: 77.6272,
    rating: 4.0,
    services: [
      { name: 'Aadhaar & Address Update', averageDurationMinutes: 15, activeCounters: 2, initialWaitingCount: 4 },
      { name: 'Passport & Document Verification', averageDurationMinutes: 15, activeCounters: 2, initialWaitingCount: 2 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111113',
    name: 'Karnataka e-Governance Centre — Malleshwaram (Demo)',
    category: ProviderCategory.GOVERNMENT_OFFICE,
    description: 'Public facilitation office for licence renewal and revenue certificates.',
    address: '15th Cross, Malleshwaram, Bengaluru 560003',
    latitude: 13.0040,
    longitude: 77.5712,
    rating: 3.9,
    services: [
      { name: 'Driving Licence Renewal Desk', averageDurationMinutes: 20, activeCounters: 2, initialWaitingCount: 3 },
      { name: 'Citizen Certificate Issuance', averageDurationMinutes: 15, activeCounters: 1, initialWaitingCount: 2 }
    ]
  },

  // 2 Salons
  {
    id: '11111111-1111-4111-8111-111111111114',
    name: 'Loom & Shear Grooming Studio (Demo)',
    category: ProviderCategory.SALON,
    description: 'Contemporary hair and grooming studio on 12th Main Indiranagar.',
    address: '12th Main Road, Indiranagar, Bengaluru 560038',
    latitude: 12.9742,
    longitude: 77.6392,
    rating: 4.7,
    services: [
      { name: 'Haircut & Styling', averageDurationMinutes: 30, activeCounters: 3, initialWaitingCount: 1 },
      { name: 'Beard Trim & Facial Care', averageDurationMinutes: 20, activeCounters: 2, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111115',
    name: 'Koramangala Botanica Salon (Demo)',
    category: ProviderCategory.SALON,
    description: 'Appointment-led hair salon and spa in Koramangala 5th Block.',
    address: '1st A Cross, 5th Block, Koramangala, Bengaluru 560095',
    latitude: 12.9345,
    longitude: 77.6261,
    rating: 4.5,
    services: [
      { name: 'Haircut & Styling', averageDurationMinutes: 30, activeCounters: 2, initialWaitingCount: 2 },
      { name: 'Hair Spa Treatment', averageDurationMinutes: 40, activeCounters: 1, initialWaitingCount: 1 }
    ]
  },

  // 2 Vehicle Service Centres
  {
    id: '11111111-1111-4111-8111-111111111116',
    name: 'Namma Auto Care & Service Hub (Demo)',
    category: ProviderCategory.VEHICLE_SERVICE,
    description: 'Multi-brand vehicle inspection, periodic maintenance and alignment bay.',
    address: 'Outer Ring Road, Marathahalli, Bengaluru 560037',
    latitude: 12.9591,
    longitude: 77.6974,
    rating: 4.5,
    services: [
      { name: 'Periodic Car Service Drop-off', averageDurationMinutes: 25, activeCounters: 2, initialWaitingCount: 2 },
      { name: 'Wheel Alignment & Brake Check', averageDurationMinutes: 30, activeCounters: 1, initialWaitingCount: 1 }
    ]
  },
  {
    id: '11111111-1111-4111-8111-111111111117',
    name: 'Whitefield Express Motors Workshop (Demo)',
    category: ProviderCategory.VEHICLE_SERVICE,
    description: 'Express service bay for two-wheelers and compact cars.',
    address: 'Whitefield Main Road, Bengaluru 560066',
    latitude: 12.9710,
    longitude: 77.7420,
    rating: 4.3,
    services: [
      { name: 'Two-Wheeler Quick Service', averageDurationMinutes: 20, activeCounters: 2, initialWaitingCount: 1 },
      { name: 'Periodic Car Service Drop-off', averageDurationMinutes: 30, activeCounters: 1, initialWaitingCount: 3 }
    ]
  }
];

function createFutureSlotWindows(now: Date): Array<{ start: Date; end: Date }> {
  const windows: Array<{ start: Date; end: Date }> = [];
  // Round up to next 30-minute mark
  const base = new Date(now);
  base.setSeconds(0, 0);
  const mins = base.getMinutes();
  base.setMinutes(mins < 30 ? 30 : 60);

  // Create 8 slots today (every 30 mins) and 8 slots tomorrow morning/afternoon
  for (let i = 0; i < 8; i++) {
    const start = new Date(base.getTime() + i * 30 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    windows.push({ start, end });
  }

  // Tomorrow morning slots in Asia/Kolkata (9:00 AM - 1:00 PM IST => 03:30 - 07:30 UTC)
  const tomorrow = new Date(now);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  tomorrow.setUTCHours(3, 30, 0, 0);
  for (let i = 0; i < 8; i++) {
    const start = new Date(tomorrow.getTime() + i * 30 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    windows.push({ start, end });
  }

  return windows;
}

export async function seedDemoDatabase(prisma: PrismaClient): Promise<{
  demoUserEmail: string;
  providerAdminEmail: string;
  sysAdminEmail: string;
  providerCount: number;
}> {
  // Clean existing demo data cleanly in dependency order
  await prisma.outboxEvent.deleteMany();
  await prisma.rescheduleHistory.deleteMany();
  await prisma.queueEvent.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.approvalRequest.deleteMany();
  await prisma.agentToolCall.deleteMany();
  await prisma.agentRun.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.queueEntry.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.queue.deleteMany();
  await prisma.appointmentSlot.deleteMany();
  await prisma.service.deleteMany();
  await prisma.providerIntegration.deleteMany();
  await prisma.provider.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.userPreference.deleteMany();
  await prisma.user.deleteMany();

  const [userPassHash, adminPassHash, sysPassHash, walkinPassHash] = await Promise.all([
    bcrypt.hash('DemoUser@123', 10),
    bcrypt.hash('AdminPass@123', 10),
    bcrypt.hash('SysAdmin@123', 10),
    bcrypt.hash('SyntheticWalkin@123', 10)
  ]);

  const demoUser = await prisma.user.create({
    data: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      name: 'Aarav Sharma',
      email: 'aarav@queueless.demo',
      passwordHash: userPassHash,
      role: UserRole.USER,
      preference: {
        create: {
          preferredLocation: 'Indiranagar, Bengaluru',
          latitude: 12.9784,
          longitude: 77.6408,
          timezone: 'Asia/Kolkata',
          maximumDistance: 15,
          maximumWaitingTime: 45,
          autoRescheduleEnabled: false,
          notificationPreferences: {
            inApp: true,
            email: false,
            telegram: false,
            reminderMinutesBefore: 30,
            delayThresholdMinutes: 15,
            turnAlertAheadCount: 2
          },
          reschedulingConstraints: {
            maxDistanceKm: 10,
            sameProviderOnly: false,
            minWaitImprovementMinutes: 15,
            preferredTimeWindow: 'same_day'
          }
        }
      }
    }
  });

  const providerAdmin = await prisma.user.create({
    data: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      name: 'Dr. Meera Nair',
      email: 'admin.clinic@queueless.demo',
      passwordHash: adminPassHash,
      role: UserRole.PROVIDER_ADMIN,
      preference: {
        create: {
          preferredLocation: 'Bengaluru',
          latitude: 12.9716,
          longitude: 77.5946,
          timezone: 'Asia/Kolkata'
        }
      }
    }
  });

  const sysAdmin = await prisma.user.create({
    data: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      name: 'QueueLess System Admin',
      email: 'sysadmin@queueless.demo',
      passwordHash: sysPassHash,
      role: UserRole.SYSTEM_ADMIN,
      preference: {
        create: {
          preferredLocation: 'Bengaluru',
          latitude: 12.9716,
          longitude: 77.5946,
          timezone: 'Asia/Kolkata'
        }
      }
    }
  });

  // Synthetic guest user representing existing queue walk-ins
  const walkinUser = await prisma.user.create({
    data: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9',
      name: 'Demo Queue Walk-in Pool',
      email: 'walkin.pool@queueless.demo',
      passwordHash: walkinPassHash,
      role: UserRole.USER
    }
  });

  const now = new Date();
  const slotWindows = createFutureSlotWindows(now);

  const operatingHours = {
    monday: '09:00-20:00',
    tuesday: '09:00-20:00',
    wednesday: '09:00-20:00',
    thursday: '09:00-20:00',
    friday: '09:00-20:00',
    saturday: '09:30-18:00',
    sunday: '10:00-14:00'
  };

  for (let pIdx = 0; pIdx < DEMO_PROVIDERS.length; pIdx++) {
    const pDef = DEMO_PROVIDERS[pIdx];
    const provider = await prisma.provider.create({
      data: {
        id: pDef.id,
        name: pDef.name,
        category: pDef.category,
        description: pDef.description,
        address: pDef.address,
        city: 'Bengaluru',
        latitude: pDef.latitude,
        longitude: pDef.longitude,
        rating: pDef.rating,
        operatingHours,
        integrationType: IntegrationType.DEMO_INTERNAL,
        isDemo: true,
        isActive: true,
        adminUserId: providerAdmin.id,
        integrations: {
          create: {
            integrationType: IntegrationType.DEMO_INTERNAL,
            capabilities: {
              supportsAvailability: true,
              supportsBooking: true,
              supportsQueue: true,
              supportsReschedule: true
            },
            isActive: true
          }
        }
      }
    });

    for (let sIdx = 0; sIdx < pDef.services.length; sIdx++) {
      const sDef = pDef.services[sIdx];
      const service = await prisma.service.create({
        data: {
          providerId: provider.id,
          name: sDef.name,
          category: pDef.category,
          description: `${sDef.name} at ${pDef.name}`,
          averageDurationMinutes: sDef.averageDurationMinutes,
          isActive: true
        }
      });

      const createdSlots = [];
      for (const win of slotWindows) {
        const slot = await prisma.appointmentSlot.create({
          data: {
            providerId: provider.id,
            serviceId: service.id,
            startTime: win.start,
            endTime: win.end,
            capacity: 3,
            bookedCount: 0,
            status: SlotStatus.AVAILABLE
          }
        });
        createdSlots.push(slot);
      }

      const estimatedBaseWait =
        Math.ceil(sDef.initialWaitingCount / Math.max(1, sDef.activeCounters)) *
        sDef.averageDurationMinutes;

      const queue = await prisma.queue.create({
        data: {
          providerId: provider.id,
          serviceId: service.id,
          activeCounters: sDef.activeCounters,
          averageServiceMinutes: sDef.averageDurationMinutes,
          status: QueueStatus.OPEN,
          delayMinutes: 0,
          lastUpdatedAt: now
        }
      });

      // Seed initial waiting entries in the queue so queue lengths and wait times are real
      for (let w = 0; w < sDef.initialWaitingCount; w++) {
        const targetSlot = createdSlots[w % 2];
        const appt = await prisma.appointment.create({
          data: {
            userId: walkinUser.id,
            providerId: provider.id,
            serviceId: service.id,
            slotId: targetSlot.id,
            bookingReference: `QL-DEMO-${pIdx + 1}${sIdx + 1}-${w + 1}`,
            status: w === 0 ? AppointmentStatus.IN_SERVICE : AppointmentStatus.CHECKED_IN,
            idempotencyKey: `seed-idem-${provider.id}-${service.id}-${w}`
          }
        });

        const updatedSlot = await prisma.appointmentSlot.update({
          where: { id: targetSlot.id },
          data: { bookedCount: { increment: 1 } }
        });
        if (updatedSlot.bookedCount >= updatedSlot.capacity) {
          await prisma.appointmentSlot.update({
            where: { id: targetSlot.id },
            data: { status: SlotStatus.FULL }
          });
        }

        const pos = w + 1;
        const entryWait =
          w === 0
            ? 0
            : Math.ceil(w / Math.max(1, sDef.activeCounters)) * sDef.averageDurationMinutes;

        await prisma.queueEntry.create({
          data: {
            queueId: queue.id,
            appointmentId: appt.id,
            tokenNumber: `T-${(pIdx + 1) * 100 + sIdx * 10 + pos}`,
            status: w === 0 ? QueueEntryStatus.SERVING : QueueEntryStatus.WAITING,
            position: pos,
            estimatedWaitMinutes: entryWait,
            serviceStartedAt: w === 0 ? new Date(now.getTime() - 4 * 60000) : null
          }
        });
      }

      await prisma.queueEvent.create({
        data: {
          queueId: queue.id,
          eventType: 'ESTIMATE_UPDATED',
          previousWaitMinutes: estimatedBaseWait,
          updatedWaitMinutes: estimatedBaseWait,
          customersAhead: sDef.initialWaitingCount,
          activeCounters: sDef.activeCounters,
          reason: 'Initial demo queue state seeded'
        }
      });
    }
  }

  // Create a helpful welcome notification for Aarav
  await prisma.notification.create({
    data: {
      userId: demoUser.id,
      channel: 'IN_APP',
      title: 'Welcome to QueueLess AI (Demo Mode)',
      content:
        'Demo mode is active with 17 synthetic service providers across Bengaluru. Ask the AI Assistant to find and book an appointment.',
      deliveryStatus: 'SENT',
      deduplicationKey: 'welcome-demo-aarav',
      sentAt: now
    }
  });

  return {
    demoUserEmail: demoUser.email,
    providerAdminEmail: providerAdmin.email,
    sysAdminEmail: sysAdmin.email,
    providerCount: DEMO_PROVIDERS.length
  };
}
