import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FinanceFxStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { convertToReportingAmount } from './finance-fx';
import { FxRateService, type FxQuote } from './fx-rate.service';

export const FINANCE_FX_WORKER_ENABLED = 'FINANCE_FX_WORKER_ENABLED';
export const FINANCE_FX_WORKER_INTERVAL_SECONDS =
  'FINANCE_FX_WORKER_INTERVAL_SECONDS';
export const FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS =
  'FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS';
export const FINANCE_FX_WORKER_BATCH_SIZE = 'FINANCE_FX_WORKER_BATCH_SIZE';

const DEFAULT_INTERVAL_SECONDS = 300;
const DEFAULT_STARTUP_DELAY_SECONDS = 10;
const DEFAULT_BATCH_SIZE = 5;
const MAX_BATCH_SIZE = 50;
const MAX_BACKOFF_MS = 60 * 60 * 1000;

export interface FinanceFxReconciliationResult {
  disabled: boolean;
  scanned: number;
  converted: number;
  repairedKwd: number;
  skipped: number;
  failed: number;
  unsupported: number;
}

/**
 * Bounded retry delay for the whole reconciliation run.
 *
 * A provider outage must never turn into a tight retry loop. The first failure
 * doubles the normal interval, then 4x, 8x, and so on, capped at one hour.
 */
export function financeFxRetryDelayMs(
  baseMs: number,
  failureRuns: number,
  maxMs = MAX_BACKOFF_MS,
): number {
  const exponent = Math.min(Math.max(Math.floor(failureRuns), 0), 6);
  return Math.min(baseMs * 2 ** exponent, maxMs);
}

type ReconciliationRow = {
  id: string;
  reference: string;
  amount: Prisma.Decimal;
  currency: string;
  occurredAt: Date;
  reportingAmount: Prisma.Decimal | null;
  fxStatus: FinanceFxStatus;
};

/**
 * Automatic historical Finance FX reconciliation.
 *
 * This is deliberately a small in-process timer, not a new queue/infrastructure
 * dependency. The current single-instance deployment does not need Redis or a
 * worker service for this bounded task.
 *
 * Safety properties:
 * - disabled by default; no real-database writes until explicitly enabled;
 * - discovers only movements with missing reportingAmount and eligible
 *   currencies (EGP/KWD);
 * - fetches FX outside any database transaction;
 * - conditional updateMany writes only the FX metadata columns, only while
 *   reportingAmount is still null and the row is not already CONVERTED;
 * - never touches amount, currency, direction, source, deals, commissions,
 *   payout status, paid dates or property status;
 * - one run at a time, bounded batch, per-run quote cache and run-level
 *   exponential backoff after failures.
 */
@Injectable()
export class FinanceFxReconciliationService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(
    FinanceFxReconciliationService.name,
  );
  private readonly enabled: boolean;
  private readonly intervalMs: number;
  private readonly startupDelayMs: number;
  private readonly batchSize: number;

  private timer: NodeJS.Timeout | null = null;
  private currentRun: Promise<FinanceFxReconciliationResult> | null = null;
  private stopping = false;
  private consecutiveFailureRuns = 0;
  private lastUnsupportedSignature = '';

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly fx: FxRateService,
  ) {
    this.enabled =
      this.config.get<boolean>(FINANCE_FX_WORKER_ENABLED) === true;
    this.intervalMs =
      this.seconds(
        this.config.get(FINANCE_FX_WORKER_INTERVAL_SECONDS),
        DEFAULT_INTERVAL_SECONDS,
        30,
        86_400,
      ) * 1000;
    this.startupDelayMs =
      this.seconds(
        this.config.get(FINANCE_FX_WORKER_STARTUP_DELAY_SECONDS),
        DEFAULT_STARTUP_DELAY_SECONDS,
        0,
        3_600,
      ) * 1000;
    this.batchSize = this.seconds(
      this.config.get(FINANCE_FX_WORKER_BATCH_SIZE),
      DEFAULT_BATCH_SIZE,
      1,
      MAX_BATCH_SIZE,
    );
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log(
        'Finance FX historical reconciliation is disabled (FINANCE_FX_WORKER_ENABLED=false).',
      );
      return;
    }
    this.logger.log(
      `Finance FX historical reconciliation enabled; first run in ${Math.round(
        this.startupDelayMs / 1000,
      )}s, every ${Math.round(this.intervalMs / 1000)}s.`,
    );
    this.scheduleNext(this.startupDelayMs);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    this.clearTimer();
    const run = this.currentRun;
    if (!run) return;
    try {
      await run;
    } catch {
      // The run itself already logs its failure. Shutdown must stay clean.
    }
  }

  /**
   * Runs one bounded reconciliation pass.
   *
   * Public for tests and controlled operational use. When the worker is
   * disabled this returns immediately and performs no database or provider
   * work. Concurrent callers share the SAME in-flight run instead of starting a
   * second one.
   */
  async runOnce(): Promise<FinanceFxReconciliationResult> {
    if (!this.enabled) return this.emptyResult(true);
    if (this.currentRun) return this.currentRun;

    const run = this.executeRun().finally(() => {
      this.currentRun = null;
    });
    this.currentRun = run;
    return run;
  }

  private async executeRun(): Promise<FinanceFxReconciliationResult> {
    const result = this.emptyResult(false);

    // Eligible work only: missing reporting metadata, not already converted,
    // and currencies this reviewed FX flow can actually resolve.
    const [rows, unsupportedGroups] = await Promise.all([
      this.prisma.financeMovement.findMany({
        where: {
          reportingAmount: null,
          fxStatus: { not: FinanceFxStatus.CONVERTED },
          currency: { in: ['EGP', 'KWD'] },
        },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        take: this.batchSize,
        select: {
          id: true,
          reference: true,
          amount: true,
          currency: true,
          occurredAt: true,
          reportingAmount: true,
          fxStatus: true,
        },
      }),
      this.prisma.financeMovement.groupBy({
        by: ['currency'],
        where: {
          reportingAmount: null,
          fxStatus: { not: FinanceFxStatus.CONVERTED },
          currency: { notIn: ['EGP', 'KWD'] },
        },
        _count: { _all: true },
      }),
    ]);

    result.scanned = rows.length;
    result.unsupported = unsupportedGroups.reduce(
      (sum, group) => sum + group._count._all,
      0,
    );
    this.logUnsupported(unsupportedGroups);

    const quoteCache = new Map<string, FxQuote>();
    const failedDates = new Set<string>();

    for (const row of rows) {
      if (row.currency === 'KWD') {
        await this.repairKwd(row, result);
        continue;
      }
      if (row.currency === 'EGP') {
        await this.convertEgp(row, result, quoteCache, failedDates);
        continue;
      }
      // Defensive only: the query already excludes unsupported currencies.
      result.unsupported += 1;
    }

    if (
      result.scanned > 0 ||
      result.converted > 0 ||
      result.repairedKwd > 0 ||
      result.failed > 0
    ) {
      this.logger.log(
        `Finance FX reconciliation: scanned=${result.scanned} converted=${result.converted} repairedKwd=${result.repairedKwd} skipped=${result.skipped} failed=${result.failed} unsupported=${result.unsupported}.`,
      );
    }

    return result;
  }

  private async repairKwd(
    row: ReconciliationRow,
    result: FinanceFxReconciliationResult,
  ): Promise<void> {
    try {
      const updated = await this.prisma.financeMovement.updateMany({
        where: {
          id: row.id,
          amount: row.amount,
          currency: 'KWD',
          reportingAmount: null,
          fxStatus: { not: FinanceFxStatus.CONVERTED },
        },
        data: {
          reportingAmount: row.amount,
          fxStatus: FinanceFxStatus.NOT_REQUIRED,
        },
      });
      if (updated.count === 1) result.repairedKwd += 1;
      else result.skipped += 1;
    } catch (error) {
      result.failed += 1;
      this.logFailure(row, error);
    }
  }

  private async convertEgp(
    row: ReconciliationRow,
    result: FinanceFxReconciliationResult,
    quoteCache: Map<string, FxQuote>,
    failedDates: Set<string>,
  ): Promise<void> {
    const date = row.occurredAt.toISOString().slice(0, 10);
    let quote: FxQuote;

    try {
      quote = await this.quoteFor(date, quoteCache, failedDates);
    } catch (error) {
      failedDates.add(date);
      result.failed += 1;
      this.logFailure(row, error);
      return;
    }

    try {
      const reportingAmount = convertToReportingAmount(row.amount, quote.rate);
      if (reportingAmount.lte(0)) {
        throw new Error(
          'The converted KWD amount rounds to zero; leave the row unresolved.',
        );
      }

      const updated = await this.prisma.financeMovement.updateMany({
        where: {
          id: row.id,
          amount: row.amount,
          currency: 'EGP',
          reportingAmount: null,
          fxStatus: { not: FinanceFxStatus.CONVERTED },
        },
        data: {
          reportingAmount,
          fxStatus: FinanceFxStatus.CONVERTED,
          fxRate: new Prisma.Decimal(quote.rate),
          fxRateDate: new Date(`${quote.rateDate}T00:00:00.000Z`),
          fxProvider: quote.provider,
        },
      });
      if (updated.count === 1) result.converted += 1;
      else result.skipped += 1;
    } catch (error) {
      result.failed += 1;
      this.logFailure(row, error);
    }
  }

  private async quoteFor(
    date: string,
    quoteCache: Map<string, FxQuote>,
    failedDates: Set<string>,
  ): Promise<FxQuote> {
    if (failedDates.has(date)) {
      throw new Error(
        'The FX provider already failed for this transaction date in the current batch.',
      );
    }
    const cached = quoteCache.get(date);
    if (cached) return cached;
    const quote = await this.fx.egpToKwd(date);
    quoteCache.set(date, quote);
    return quote;
  }

  private logFailure(row: ReconciliationRow, error: unknown): void {
    const message =
      error instanceof Error ? error.message : 'unknown reconciliation error';
    this.logger.warn(
      `Finance FX reconciliation failed for ${row.reference} (${row.currency}): ${message}`,
    );
  }

  private logUnsupported(
    groups: Array<{ currency: string; _count: { _all: number } }>,
  ): void {
    if (!groups.length) {
      this.lastUnsupportedSignature = '';
      return;
    }
    const signature = groups
      .map((group) => `${group.currency}:${group._count._all}`)
      .sort()
      .join(',');
    if (signature === this.lastUnsupportedSignature) return;
    this.lastUnsupportedSignature = signature;
    this.logger.warn(
      `Unsupported unresolved FX currencies remain (manual review required): ${signature}.`,
    );
  }

  private scheduleNext(delayMs: number): void {
    if (!this.enabled || this.stopping) return;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.runScheduled();
    }, delayMs);
    // A pending timer must not hold the process open during shutdown.
    this.timer.unref?.();
  }

  private async runScheduled(): Promise<void> {
    try {
      const result = await this.runOnce();
      if (result.disabled) return;

      if (result.failed > 0) {
        this.consecutiveFailureRuns += 1;
        const delay = financeFxRetryDelayMs(
          this.intervalMs,
          this.consecutiveFailureRuns,
        );
        this.logger.warn(
          `Finance FX reconciliation will retry in ${Math.round(
            delay / 1000,
          )}s after ${result.failed} failed movement(s).`,
        );
        this.scheduleNext(delay);
        return;
      }

      this.consecutiveFailureRuns = 0;
      this.scheduleNext(this.intervalMs);
    } catch (error) {
      this.consecutiveFailureRuns += 1;
      const delay = financeFxRetryDelayMs(
        this.intervalMs,
        this.consecutiveFailureRuns,
      );
      const message =
        error instanceof Error ? error.message : 'unknown reconciliation error';
      this.logger.error(
        `Finance FX reconciliation run failed: ${message}. Retrying in ${Math.round(
          delay / 1000,
        )}s.`,
      );
      this.scheduleNext(delay);
    }
  }

  private clearTimer(): void {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private emptyResult(disabled: boolean): FinanceFxReconciliationResult {
    return {
      disabled,
      scanned: 0,
      converted: 0,
      repairedKwd: 0,
      skipped: 0,
      failed: 0,
      unsupported: 0,
    };
  }

  private seconds(
    value: unknown,
    fallback: number,
    min: number,
    max: number,
  ): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(Math.max(Math.floor(parsed), min), max);
  }
}
