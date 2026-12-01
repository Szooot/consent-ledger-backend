import { Injectable, NotFoundException } from '@nestjs/common';
import { type ExpressionBuilder } from 'kysely';
import { type DB, InjectQueryBuilder, type QueryBuilder } from '../db/index.js';
import { type ListDatasetsQuery } from './read-api.schemas.js';
import {
  type DatasetDetailsResponse,
  type DatasetResponse,
  type Page,
} from './read-api.types.js';
import { toPage } from './read-api.utils.js';

type DatasetScope = ExpressionBuilder<
  DB & { d: DB['consent_ledger_dataset'] },
  'd'
>;

const DATASET_COLUMNS = [
  'd.datasetId',
  'd.owner',
  'd.category',
  'd.cidDigest',
  'd.active',
  'd.createdAt',
  'd.updatedAt',
  'd.deletedAt',
  'd.createdTransaction',
] as const;

function hasKey(eb: DatasetScope) {
  return eb
    .exists(
      eb
        .selectFrom('dataset_key as k')
        .select('k.datasetId')
        .whereRef('k.datasetId', '=', 'd.datasetId'),
    )
    .$castTo<boolean>()
    .as('hasKey');
}

@Injectable()
export class DatasetsService {
  constructor(
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async list({
    owner,
    category,
    active,
    limit,
    offset,
  }: ListDatasetsQuery): Promise<Page<DatasetResponse>> {
    let query = this.queryBuilder.selectFrom('consent_ledger_dataset as d');

    if (owner) query = query.where('d.owner', '=', owner);
    if (category) query = query.where('d.category', '=', category);
    if (active !== undefined) query = query.where('d.active', '=', active);

    const [items, { total }] = await Promise.all([
      query
        .select(DATASET_COLUMNS)
        .select(hasKey)
        .orderBy('d.datasetId', 'desc')
        .limit(limit)
        .offset(offset)
        .execute(),
      query
        .select((eb) => eb.fn.countAll<string>().as('total'))
        .executeTakeFirstOrThrow(),
    ]);

    return toPage(items, total, limit, offset);
  }

  async get(datasetId: string): Promise<DatasetDetailsResponse> {
    const dataset = await this.queryBuilder
      .selectFrom('consent_ledger_dataset as d')
      .select(DATASET_COLUMNS)
      .select(hasKey)
      .where('d.datasetId', '=', datasetId)
      .executeTakeFirst();

    if (!dataset) {
      throw new NotFoundException('Dataset not found');
    }

    const history = await this.queryBuilder
      .selectFrom('consent_ledger_dataset_event')
      .select([
        'type',
        'blockNumber',
        'transactionHash',
        'timestamp',
        'cidDigest',
      ])
      .where('datasetId', '=', datasetId)
      .orderBy('blockNumber')
      .orderBy('logIndex')
      .execute();

    return { ...dataset, history };
  }
}
