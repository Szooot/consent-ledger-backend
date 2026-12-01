import { Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import { type ListConsentsQuery } from './read-api.schemas.js';
import {
  type ConsentDetailsResponse,
  type ConsentResponse,
  type ConsentStatus,
  type Page,
} from './read-api.types.js';
import { companySummary, finiteDate, toPage } from './read-api.utils.js';

const consentStatus = sql<ConsentStatus>`CASE
  WHEN "c"."revokedAt" IS NOT NULL THEN 'Revoked'
  WHEN "d"."active" IS FALSE THEN 'DatasetDeleted'
  WHEN "c"."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN 'Expired'
  ELSE 'Valid'
END`;

@Injectable()
export class ConsentsService {
  constructor(
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async list({
    datasetId,
    owner,
    grantee,
    purpose,
    status,
    limit,
    offset,
  }: ListConsentsQuery): Promise<Page<ConsentResponse>> {
    let query = this.baseQuery();

    if (datasetId) query = query.where('c.datasetId', '=', datasetId);
    if (owner) query = query.where('d.owner', '=', owner);
    if (grantee) query = query.where('c.grantee', '=', grantee);
    if (purpose) query = query.where('c.purpose', '=', purpose);
    if (status) query = query.where(consentStatus, '=', status);

    const [rows, { total }] = await Promise.all([
      this.selectConsent(query)
        .orderBy('c.grantedAt', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
      query
        .select((eb) => eb.fn.countAll<string>().as('total'))
        .executeTakeFirstOrThrow(),
    ]);

    return toPage(rows.map(toConsentResponse), total, limit, offset);
  }

  async get(consentId: string): Promise<ConsentDetailsResponse> {
    const row = await this.selectConsent(
      this.baseQuery().where('c.consentId', '=', consentId),
    ).executeTakeFirst();

    if (!row) {
      throw new NotFoundException('Consent not found');
    }

    const [history, { usagesCount }] = await Promise.all([
      this.queryBuilder
        .selectFrom('consent_ledger_consent_event')
        .select([
          'type',
          'blockNumber',
          'transactionHash',
          'timestamp',
          'expiresAt',
        ])
        .where('consentId', '=', consentId)
        .orderBy('blockNumber')
        .orderBy('logIndex')
        .execute(),
      this.queryBuilder
        .selectFrom('consent_ledger_usage')
        .select((eb) => eb.fn.countAll<string>().as('usagesCount'))
        .where('consentId', '=', consentId)
        .executeTakeFirstOrThrow(),
    ]);

    return {
      ...toConsentResponse(row),
      usagesCount: Number(usagesCount),
      history: history.map((event) => ({
        ...event,
        expiresAt: finiteDate(event.expiresAt),
      })),
    };
  }

  private baseQuery() {
    return this.queryBuilder
      .selectFrom('consent_ledger_consent as c')
      .leftJoin('consent_ledger_dataset as d', 'd.datasetId', 'c.datasetId')
      .leftJoin('consent_purpose as p', 'p.purpose', 'c.purpose')
      .leftJoin('company as co', 'co.address', 'c.grantee');
  }

  private selectConsent(query: ReturnType<ConsentsService['baseQuery']>) {
    return query.select([
      'c.consentId',
      'c.datasetId',
      'd.owner',
      'c.grantee',
      'co.name as companyName',
      'co.verifiedAt as companyVerifiedAt',
      'c.purpose',
      'p.text as purposeText',
      'c.expiresAt',
      'c.grantedAt',
      'c.revokedAt',
      'c.grantsCount',
      consentStatus.as('status'),
    ]);
  }
}

type ConsentRow = Awaited<
  ReturnType<
    ReturnType<ConsentsService['selectConsent']>['executeTakeFirstOrThrow']
  >
>;

function toConsentResponse(row: ConsentRow): ConsentResponse {
  return {
    consentId: row.consentId,
    datasetId: row.datasetId,
    owner: row.owner,
    grantee: row.grantee,
    company: companySummary(row.companyName, row.companyVerifiedAt),
    purpose: row.purpose,
    purposeText: row.purposeText,
    expiresAt: finiteDate(row.expiresAt),
    status: row.status,
    grantedAt: row.grantedAt,
    revokedAt: row.revokedAt,
    grantsCount: row.grantsCount,
  };
}
