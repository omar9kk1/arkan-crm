import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Role } from '@arkan/shared';
import request from 'supertest';
import {
  FinanceFxReconciliationService,
  financeFxRetryDelayMs,
} from '../src/finance/finance-fx-reconciliation.service';
import type { FxRateService } from '../src/finance/fx-rate.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import {
  auth,
  createTestApp,
  createUser,
  describeWithDatabase,
  login,
  resetDatabase,
  type TestContext,
} from './support/test-app';

jest.setTimeout(180000);

// All amounts, dates and rates below are synthetic test fixtures. They are not
// company records and must not be treated as real financial data.

function mockFx(rate = '0.0057918', rateDate = '2026-11-13') {
  return jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      date: rateDate,
      base: 'EGP',
      quote: 'KWD',
      rate,
    }),
  } as Response);
}

function fakeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describeWithDatabase('Finance FX automatic historical reconciliation', () => {
  let ctx: TestContext;
  let ownerId: string;
  let ownerToken: string;
  let service: FinanceFxReconciliationService;

  async function createLegacyMovement(input: {
    amount: string;
    currency: string;
    date: string;
    description?: string;
    reportingAmount?: string | null;
    fxStatus?: 'NOT_REQUIRED' | 'CONVERTED' | 'UNRESOLVED';
    fxRate?: string | null;
    fxRateDate?: string | null;
    fxProvider?: string | null;
  }) {
    const key = randomUUID();
    const occurredAt = new Date(`${input.date}T00:00:00.000Z`);
    const expense = await ctx.prisma.manualExpense.create({
      data: {
        reference: `ME-auto-fx-${key}`,
        type: 'أخرى',
        amount: input.amount,
        currency: input.currency,
        description: input.description ?? `Auto FX ${key}`,
        createdById: ownerId,
        occurredAt,
      },
      select: { id: true },
    });
    const movement = await ctx.prisma.financeMovement.create({
      data: {
        reference: `FM-M-${expense.id.replace(/-/g, '')}`,
        direction: 'EXPENSE',
        sourceType: 'MANUAL_EXPENSE',
        sourceId: expense.id,
        manualExpenseId: expense.id,
        createdById: ownerId,
        amount: input.amount,
        currency: input.currency,
        reportingAmount: input.reportingAmount ?? null,
        fxStatus: input.fxStatus ?? 'UNRESOLVED',
        fxRate: input.fxRate ?? null,
        fxRateDate: input.fxRateDate
          ? new Date(`${input.fxRateDate}T00:00:00.000Z`)
          : null,
        fxProvider: input.fxProvider ?? null,
        counterparty: 'مصروفات الشركة',
        calculationNotes: 'legacy FX reconciliation fixture',
        occurredAt,
      },
      select: { id: true },
    });
    return { expense, movement, key };
  }

  async function ledger(query: string) {
    const response = await request(ctx.app.getHttpServer())
      .get(`/finance?type=manual&query=${encodeURIComponent(query)}`)
      .set(auth(ownerToken));
    expect(response.status).toBe(200);
    return response.body.data as {
      items: Array<Record<string, unknown>>;
      summaries: Array<{
        currency: string;
        count: number;
        unresolvedCount: number;
        manual: string;
        net: string;
      }>;
    };
  }

  beforeAll(async () => {
    ctx = await createTestApp({
      env: {
        FINANCE_FX_WORKER_ENABLED: 'true',
        FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS: '3600',
        FINANCE_FX_WORKER_INTERVAL_SECONDS: '300',
        FINANCE_FX_WORKER_BATCH_SIZE: '50',
      },
    });
    await resetDatabase(ctx.prisma);
    const owner = await createUser(ctx.prisma, {
      email: 'finance.auto.fx.owner@test.local',
      name: 'Finance Auto FX Owner',
      role: Role.OWNER,
    });
    ownerId = owner.id;
    ownerToken = await login(ctx.app, owner.email);
    service = ctx.app.get(FinanceFxReconciliationService);
  });

  afterAll(async () => {
    await ctx.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('discovers and converts a legacy EGP movement with the historical date and exact rounding', async () => {
    const egp = await createLegacyMovement({
      amount: '500.00',
      currency: 'EGP',
      date: '2026-11-13',
    });
    const kwd = await createLegacyMovement({
      amount: '0.500',
      currency: 'KWD',
      date: '2026-11-13',
    });
    const fetchMock = mockFx('0.0057918', '2026-11-13');
    const beforeCount = await ctx.prisma.financeMovement.count();

    const result = await service.runOnce();

    expect(result).toMatchObject({
      disabled: false,
      scanned: 2,
      converted: 1,
      repairedKwd: 1,
      failed: 0,
      unsupported: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      'https://api.frankfurter.dev/v2/rate/EGP/KWD?date=2026-11-13',
    );

    const egpRow = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: egp.movement.id },
      select: {
        amount: true,
        currency: true,
        direction: true,
        sourceId: true,
        reportingAmount: true,
        fxStatus: true,
        fxRate: true,
        fxRateDate: true,
        fxProvider: true,
      },
    });
    expect(egpRow.amount.toFixed(3)).toBe('500.000');
    expect(egpRow.currency).toBe('EGP');
    expect(egpRow.direction).toBe('EXPENSE');
    expect(egpRow.sourceId).toBe(egp.expense.id);
    expect(egpRow.reportingAmount?.toFixed(3)).toBe('2.896');
    expect(egpRow.fxStatus).toBe('CONVERTED');
    expect(egpRow.fxRate?.toFixed()).toBe('0.0057918');
    expect(egpRow.fxRateDate?.toISOString().slice(0, 10)).toBe('2026-11-13');
    expect(egpRow.fxProvider).toBe('frankfurter');

    const kwdRow = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: kwd.movement.id },
      select: {
        amount: true,
        currency: true,
        reportingAmount: true,
        fxStatus: true,
        fxRate: true,
      },
    });
    expect(kwdRow.amount.toFixed(3)).toBe('0.500');
    expect(kwdRow.currency).toBe('KWD');
    expect(kwdRow.reportingAmount?.toFixed(3)).toBe('0.500');
    expect(kwdRow.fxStatus).toBe('NOT_REQUIRED');
    expect(kwdRow.fxRate).toBeNull();

    expect(await ctx.prisma.financeMovement.count()).toBe(beforeCount);
  });

  it('is idempotent and never rewrites previously completed conversions', async () => {
    const converted = await createLegacyMovement({
      amount: '100.00',
      currency: 'EGP',
      date: '2026-11-14',
      reportingAmount: '9.999',
      fxStatus: 'CONVERTED',
      fxRate: '0.009999',
      fxRateDate: '2026-11-13',
      fxProvider: 'frankfurter',
    });
    const fetchMock = jest.spyOn(globalThis, 'fetch');

    const rerun = await service.runOnce();
    expect(rerun).toMatchObject({
      scanned: 0,
      converted: 0,
      repairedKwd: 0,
      failed: 0,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const row = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: converted.movement.id },
      select: {
        amount: true,
        reportingAmount: true,
        fxStatus: true,
        fxRate: true,
        fxRateDate: true,
        fxProvider: true,
      },
    });
    expect(row.amount.toFixed(3)).toBe('100.000');
    expect(row.reportingAmount?.toFixed(3)).toBe('9.999');
    expect(row.fxStatus).toBe('CONVERTED');
    expect(row.fxRate?.toFixed()).toBe('0.009999');
    expect(row.fxRateDate?.toISOString().slice(0, 10)).toBe('2026-11-13');
    expect(row.fxProvider).toBe('frankfurter');
  });

  it('does not run two concurrent passes twice or fetch the same date twice', async () => {
    const movement = await createLegacyMovement({
      amount: '500.00',
      currency: 'EGP',
      date: '2026-11-15',
    });
    const fetchMock = mockFx('0.0058', '2026-11-15');

    const [first, second] = await Promise.all([
      service.runOnce(),
      service.runOnce(),
    ]);

    expect(first.converted).toBe(1);
    expect(second.converted).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const row = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: movement.movement.id },
      select: { reportingAmount: true, fxStatus: true },
    });
    expect(row.reportingAmount?.toFixed(3)).toBe('2.900');
    expect(row.fxStatus).toBe('CONVERTED');
  });

  it('keeps the movement unresolved after a provider failure and retries later', async () => {
    const movement = await createLegacyMovement({
      amount: '500.00',
      currency: 'EGP',
      date: '2026-11-16',
    });
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('provider timeout'));

    const failed = await service.runOnce();
    expect(failed).toMatchObject({
      converted: 0,
      failed: 1,
    });
    const row = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: movement.movement.id },
      select: {
        amount: true,
        currency: true,
        reportingAmount: true,
        fxStatus: true,
      },
    });
    expect(row.amount.toFixed(3)).toBe('500.000');
    expect(row.currency).toBe('EGP');
    expect(row.reportingAmount).toBeNull();
    expect(row.fxStatus).toBe('UNRESOLVED');

    jest.restoreAllMocks();
    const fetchMock = mockFx('0.0058', '2026-11-16');
    const retried = await service.runOnce();
    expect(retried).toMatchObject({ converted: 1, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const afterRetry = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: movement.movement.id },
      select: { reportingAmount: true, fxStatus: true },
    });
    expect(afterRetry.reportingAmount?.toFixed(3)).toBe('2.900');
    expect(afterRetry.fxStatus).toBe('CONVERTED');
  });

  it('leaves unsupported currencies unresolved without calling the provider', async () => {
    const movement = await createLegacyMovement({
      amount: '10.00',
      currency: 'USD',
      date: '2026-11-17',
    });
    const fetchMock = jest.spyOn(globalThis, 'fetch');

    const result = await service.runOnce();
    expect(result).toMatchObject({
      converted: 0,
      repairedKwd: 0,
      failed: 0,
      unsupported: 1,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const row = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: movement.movement.id },
      select: { reportingAmount: true, fxStatus: true },
    });
    expect(row.reportingAmount).toBeNull();
    expect(row.fxStatus).toBe('UNRESOLVED');
  });

  it('does not change commission status while repairing a commission movement', async () => {
    const employee = await createUser(ctx.prisma, {
      email: 'finance.auto.fx.employee@test.local',
      name: 'Finance Auto FX Employee',
      role: Role.EMPLOYEE,
      managerUserId: null,
    });
    const profile = await ctx.prisma.employeeProfile.findUniqueOrThrow({
      where: { userId: employee.id },
      select: { id: true },
    });
    const property = await ctx.prisma.property.create({
      data: {
        reference: `FX-${randomUUID().slice(0, 8)}`,
        title: 'FX Worker Property',
        area: '400',
        governorate: 'العاصمة',
        district: 'الشرق',
        listingType: 'SALE',
        status: 'AVAILABLE',
        currency: 'KWD',
        createdByUserId: employee.id,
        createdById: profile.id,
      },
      select: { id: true },
    });
    const client = await ctx.prisma.client.create({
      data: {
        name: 'FX Worker Client',
        phone: `6${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
        createdById: profile.id,
        responsibleEmployeeId: profile.id,
      },
      select: { id: true },
    });
    const deal = await ctx.prisma.deal.create({
      data: {
        reference: `D-${randomUUID().slice(0, 8)}`,
        type: 'SALE',
        propertyId: property.id,
        clientId: client.id,
        recordedById: ownerId,
        propertyEmployeeId: profile.id,
        clientEmployeeId: profile.id,
        price: '1.000',
        companyCommission: '0.010',
        currency: 'KWD',
        closedAt: new Date('2026-11-13T00:00:00.000Z'),
      },
      select: { id: true },
    });
    const commission = await ctx.prisma.commission.create({
      data: {
        dealId: deal.id,
        employeeId: profile.id,
        commissionRole: 'PROPERTY_EMPLOYEE',
        createdById: ownerId,
        amount: '0.005',
        currency: 'KWD',
        status: 'PENDING',
      },
      select: { id: true, status: true },
    });
    const movement = await ctx.prisma.financeMovement.create({
      data: {
        reference: `FM-C-${commission.id.replace(/-/g, '')}`,
        direction: 'EXPENSE',
        sourceType: 'COMMISSION',
        sourceId: commission.id,
        commissionId: commission.id,
        createdById: ownerId,
        amount: '0.005',
        currency: 'KWD',
        reportingAmount: null,
        fxStatus: 'UNRESOLVED',
        counterparty: employee.name,
        calculationNotes: 'commission reconciliation fixture',
        occurredAt: new Date('2026-11-13T00:00:00.000Z'),
      },
      select: { id: true },
    });

    const result = await service.runOnce();
    expect(result.repairedKwd).toBeGreaterThanOrEqual(1);

    const repaired = await ctx.prisma.financeMovement.findUniqueOrThrow({
      where: { id: movement.id },
      select: { reportingAmount: true, fxStatus: true },
    });
    expect(repaired.reportingAmount?.toFixed(3)).toBe('0.005');
    expect(repaired.fxStatus).toBe('NOT_REQUIRED');

    const unchanged = await ctx.prisma.commission.findUniqueOrThrow({
      where: { id: commission.id },
      select: { status: true, amount: true, currency: true },
    });
    expect(unchanged.status).toBe('PENDING');
    expect(unchanged.amount.toFixed(3)).toBe('0.005');
    expect(unchanged.currency).toBe('KWD');
  });

  it('moves rows into KWD summaries and clears unresolvedCount only after success', async () => {
    const prefix = `auto-totals-${randomUUID()}`;
    const egp = await createLegacyMovement({
      amount: '500.00',
      currency: 'EGP',
      date: '2026-11-18',
      description: `${prefix} EGP`,
    });
    const kwd = await createLegacyMovement({
      amount: '0.500',
      currency: 'KWD',
      date: '2026-11-18',
      description: `${prefix} KWD`,
    });

    const before = await ledger(prefix);
    const beforeBucket = before.summaries.find((row) => row.currency === 'KWD')!;
    expect(before.items).toHaveLength(2);
    expect(beforeBucket.count).toBe(2);
    expect(beforeBucket.unresolvedCount).toBe(2);
    expect(beforeBucket.manual).toBe('0.000');

    mockFx('0.0057918', '2026-11-18');
    const result = await service.runOnce();
    expect(result.converted).toBeGreaterThanOrEqual(1);
    expect(result.repairedKwd).toBeGreaterThanOrEqual(1);

    const after = await ledger(prefix);
    const afterBucket = after.summaries.find((row) => row.currency === 'KWD')!;
    expect(afterBucket.count).toBe(2);
    expect(afterBucket.unresolvedCount).toBe(0);
    expect(afterBucket.manual).toBe('3.396');
    expect(afterBucket.net).toBe('-3.396');
    expect(
      after.items.find((item) => item.id === egp.movement.id),
    ).toMatchObject({
      reportingAmount: '2.896',
      fxStatus: 'CONVERTED',
    });
    expect(
      after.items.find((item) => item.id === kwd.movement.id),
    ).toMatchObject({
      reportingAmount: '0.500',
      fxStatus: 'NOT_REQUIRED',
    });
  });
});

describe('Finance FX reconciliation worker configuration', () => {
  it('is disabled by default and performs no reads or writes', async () => {
    const prisma = {
      financeMovement: {
        findMany: jest.fn(),
        groupBy: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    const disabled = new FinanceFxReconciliationService(
      fakeConfig({ FINANCE_FX_WORKER_ENABLED: false }),
      prisma as unknown as PrismaService,
      {} as FxRateService,
    );

    const result = await disabled.runOnce();
    expect(result.disabled).toBe(true);
    expect(prisma.financeMovement.findMany).not.toHaveBeenCalled();
    expect(prisma.financeMovement.groupBy).not.toHaveBeenCalled();
    expect(prisma.financeMovement.updateMany).not.toHaveBeenCalled();
  });

  it('starts without blocking and clears its timer on shutdown', async () => {
    jest.useFakeTimers();
    try {
      const service = new FinanceFxReconciliationService(
        fakeConfig({
          FINANCE_FX_WORKER_ENABLED: true,
          FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS: 10,
          FINANCE_FX_WORKER_INTERVAL_SECONDS: 300,
          FINANCE_FX_WORKER_BATCH_SIZE: 5,
        }),
        {} as PrismaService,
        {} as FxRateService,
      );

      service.onApplicationBootstrap();
      expect(jest.getTimerCount()).toBe(1);
      await service.onModuleDestroy();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses bounded exponential backoff for failed runs', () => {
    expect(financeFxRetryDelayMs(1000, 0)).toBe(1000);
    expect(financeFxRetryDelayMs(1000, 1)).toBe(2000);
    expect(financeFxRetryDelayMs(1000, 2)).toBe(4000);
    expect(financeFxRetryDelayMs(1000, 99)).toBe(64_000);
    expect(financeFxRetryDelayMs(60_000, 99)).toBe(60 * 60 * 1000);
  });
});
