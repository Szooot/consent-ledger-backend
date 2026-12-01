import { Injectable } from '@nestjs/common';
import { InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import { type ListUsagesQuery } from './read-api.schemas.js';
import { type Page, type UsageResponse } from './read-api.types.js';
import { companySummary, toPage } from './read-api.utils.js';

@Injectable()
export class UsagesService {
  constructor(
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async list({
    datasetId,
    owner,
    grantee,
    consentId,
    limit,
    offset,
  }: ListUsagesQuery): Promise<Page<UsageResponse>> {
    let query = this.queryBuilder
      .selectFrom('consent_ledger_usage as u')
      .leftJoin('consent_ledger_dataset as d', 'd.datasetId', 'u.datasetId')
      .leftJoin('consent_purpose as p', 'p.purpose', 'u.purpose')
      .leftJoin('company as co', 'co.address', 'u.grantee');

    if (datasetId) query = query.where('u.datasetId', '=', datasetId);
    if (owner) query = query.where('d.owner', '=', owner);
    if (grantee) query = query.where('u.grantee', '=', grantee);
    if (consentId) query = query.where('u.consentId', '=', consentId);

    const [rows, { total }] = await Promise.all([
      query
        .select([
          'u.evidenceHash',
          'u.consentId',
          'u.datasetId',
          'u.grantee',
          'co.name as companyName',
          'co.verifiedAt as companyVerifiedAt',
          'u.purpose',
          'p.text as purposeText',
          'u.blockNumber',
          'u.transactionHash',
          'u.timestamp',
        ])
        .orderBy('u.blockNumber', 'desc')
        .orderBy('u.logIndex', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
      query
        .select((eb) => eb.fn.countAll<string>().as('total'))
        .executeTakeFirstOrThrow(),
    ]);

    const items = rows.map(({ companyName, companyVerifiedAt, ...usage }) => ({
      ...usage,
      company: companySummary(companyName, companyVerifiedAt),
    }));

    return toPage(items, total, limit, offset);
  }
}
