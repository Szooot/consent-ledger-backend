import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { sql } from 'kysely';
import { type Address, isAddressEqual } from 'viem';
import {
  type dbEnums,
  InjectQueryBuilder,
  type QueryBuilder,
} from '../db/index.js';
import { COMPANIES_CONFIG } from './companies.constants.js';
import {
  type ListCompaniesQuery,
  type UpsertCompanyRequest,
} from './companies.schemas.js';
import {
  type CompaniesConfig,
  type CompanyResponse,
  type CompanyRow,
  type OwnCompanyResponse,
} from './companies.types.js';
import {
  dnsRecordFor,
  escapeLike,
  findDnsAddresses,
  toCompanyResponse,
} from './companies.utils.js';

@Injectable()
export class CompaniesService {
  constructor(
    @Inject(COMPANIES_CONFIG) private readonly config: CompaniesConfig,
    @InjectQueryBuilder() private readonly queryBuilder: QueryBuilder,
  ) {}

  async list({
    q,
    includeUnverified,
  }: ListCompaniesQuery): Promise<CompanyResponse[]> {
    let query = this.queryBuilder.selectFrom('company').selectAll();

    if (!includeUnverified) {
      query = query.where('verifiedAt', 'is not', null);
    }
    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      query = query.where((eb) =>
        eb.or([eb('name', 'ilike', pattern), eb('domain', 'ilike', pattern)]),
      );
    }

    const rows = await query.orderBy('name').execute();
    return rows.map(toCompanyResponse);
  }

  async get(address: Address): Promise<CompanyResponse> {
    return toCompanyResponse(await this.findOrThrow(address));
  }

  async getOwn(address: Address): Promise<OwnCompanyResponse> {
    return this.toOwnResponse(await this.findOrThrow(address));
  }

  async upsertOwn(
    address: Address,
    body: UpsertCompanyRequest,
  ): Promise<OwnCompanyResponse> {
    const identityChanged = sql<boolean>`"company"."name" IS DISTINCT FROM excluded."name" OR "company"."domain" IS DISTINCT FROM excluded."domain"`;

    const row = await this.queryBuilder
      .insertInto('company')
      .values({
        address,
        name: body.name,
        description: body.description ?? null,
        domain: body.domain ?? null,
      })
      .onConflict((oc) =>
        oc.column('address').doUpdateSet((eb) => ({
          name: eb.ref('excluded.name'),
          description: eb.ref('excluded.description'),
          domain: eb.ref('excluded.domain'),
          updatedAt: new Date(),
          verifiedAt: sql<Date | null>`CASE WHEN ${identityChanged} THEN NULL ELSE "company"."verifiedAt" END`,
          verificationMethod: sql<dbEnums.company_verification_method | null>`CASE WHEN ${identityChanged} THEN NULL ELSE "company"."verificationMethod" END`,
        })),
      )
      .returningAll()
      .executeTakeFirstOrThrow();

    return this.toOwnResponse(row);
  }

  async verifyOwnByDns(address: Address): Promise<OwnCompanyResponse> {
    const company = await this.findOrThrow(address);
    const { domain } = company;

    if (!domain) {
      throw new BadRequestException('Set a domain in the profile first');
    }

    let found: string[];
    try {
      found = await findDnsAddresses(domain);
    } catch {
      throw new BadGatewayException('DNS lookup failed');
    }

    const matches = found.some((value) =>
      isAddressEqual(value as Address, address),
    );
    if (!matches) {
      throw new UnprocessableEntityException({
        message: 'DNS record not found or points to another address',
        record: dnsRecordFor(domain, address),
      });
    }

    const row = await this.queryBuilder
      .updateTable('company')
      .set({ verifiedAt: new Date(), verificationMethod: 'Dns' })
      .where('address', '=', address)
      .where('domain', '=', domain)
      .returningAll()
      .executeTakeFirst();
    if (!row) {
      throw new NotFoundException('Company profile changed, try again');
    }

    return this.toOwnResponse(row);
  }

  async verifyByAdmin(
    admin: Address,
    address: Address,
  ): Promise<CompanyResponse> {
    this.assertAdmin(admin);
    return this.setVerification(address, new Date(), 'Admin');
  }

  async unverifyByAdmin(
    admin: Address,
    address: Address,
  ): Promise<CompanyResponse> {
    this.assertAdmin(admin);
    return this.setVerification(address, null, null);
  }

  private async setVerification(
    address: Address,
    verifiedAt: Date | null,
    verificationMethod: dbEnums.company_verification_method | null,
  ): Promise<CompanyResponse> {
    const row = await this.queryBuilder
      .updateTable('company')
      .set({ verifiedAt, verificationMethod })
      .where('address', '=', address)
      .returningAll()
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException('Company not found');
    }

    return toCompanyResponse(row);
  }

  private async findOrThrow(address: Address): Promise<CompanyRow> {
    const row = await this.queryBuilder
      .selectFrom('company')
      .selectAll()
      .where('address', '=', address)
      .executeTakeFirst();

    if (!row) {
      throw new NotFoundException('Company not found');
    }

    return row;
  }

  private assertAdmin(address: Address) {
    const isAdmin = this.config.ADMIN_ADDRESSES.some((admin) =>
      isAddressEqual(admin, address),
    );

    if (!isAdmin) {
      throw new ForbiddenException('Only an admin can change verification');
    }
  }

  private toOwnResponse(row: CompanyRow): OwnCompanyResponse {
    const company = toCompanyResponse(row);

    return {
      ...company,
      dnsRecord: row.domain ? dnsRecordFor(row.domain, company.address) : null,
    };
  }
}
