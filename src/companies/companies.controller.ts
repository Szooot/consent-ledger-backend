import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { type Address } from 'viem';
import { type AuthUser, CurrentAddress, JwtAuthGuard } from '../auth/index.js';
import { ApiZodBody } from '../utils/swagger.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import { RATE_LIMIT_PER_ADDRESS } from './companies.constants.js';
import {
  addressParamSchema,
  type ListCompaniesQuery,
  listCompaniesQuerySchema,
  type UpsertCompanyRequest,
  upsertCompanyRequestSchema,
} from './companies.schemas.js';
import { CompaniesService } from './companies.service.js';

const ThrottlePerAddress = () =>
  Throttle({
    signer: {
      limit: RATE_LIMIT_PER_ADDRESS,
      getTracker: (req) => `address:${(req.user as AuthUser).address}`,
    },
  });

const addressParam = new ZodValidationPipe(addressParamSchema);

@ApiTags('Companies')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  @ApiOperation({
    summary: 'List companies that data owners can grant consents to',
    description: 'Only verified companies unless includeUnverified=true.',
  })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Search in name and domain',
  })
  @ApiQuery({ name: 'includeUnverified', required: false, type: Boolean })
  @ApiOkResponse({
    description:
      'Array of `{ address, name, description, domain, verified, verifiedAt, verificationMethod }`',
  })
  list(
    @Query(new ZodValidationPipe(listCompaniesQuerySchema))
    query: ListCompaniesQuery,
  ) {
    return this.companiesService.list(query);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Signed-in company's profile",
    description: 'Includes the DNS TXT record to add for verification.',
  })
  @ApiOkResponse({ description: 'Company profile with `dnsRecord`' })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid or expired token.',
  })
  @ApiNotFoundResponse({ description: 'No profile for this address yet.' })
  getOwn(@CurrentAddress() address: Address) {
    return this.companiesService.getOwn(address);
  }

  @Put('me')
  @UseGuards(JwtAuthGuard, ThrottlerGuard)
  @ThrottlePerAddress()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Create or update the profile of the signed-in address',
    description:
      'Changing the name or domain resets verification. Description is cleared when omitted.',
  })
  @ApiZodBody(upsertCompanyRequestSchema)
  @ApiOkResponse({ description: 'Company profile with `dnsRecord`' })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid or expired token.',
  })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded.' })
  upsertOwn(
    @CurrentAddress() address: Address,
    @Body(new ZodValidationPipe(upsertCompanyRequestSchema))
    body: UpsertCompanyRequest,
  ) {
    return this.companiesService.upsertOwn(address, body);
  }

  @Post('me/verify')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, ThrottlerGuard)
  @ThrottlePerAddress()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Verify the profile with a DNS TXT record',
    description:
      'Looks up `_consent-ledger.<domain>` for `consent-ledger-address=<address>`.',
  })
  @ApiOkResponse({ description: 'Verified company profile' })
  @ApiBadRequestResponse({ description: 'The profile has no domain.' })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid or expired token.',
  })
  @ApiNotFoundResponse({ description: 'No profile for this address yet.' })
  @ApiUnprocessableEntityResponse({
    description:
      'Record missing or pointing elsewhere; `record` shows what to add.',
  })
  @ApiBadGatewayResponse({ description: 'DNS lookup failed.' })
  @ApiTooManyRequestsResponse({ description: 'Rate limit exceeded.' })
  verifyOwn(@CurrentAddress() address: Address) {
    return this.companiesService.verifyOwnByDns(address);
  }

  @Get(':address')
  @ApiOperation({ summary: 'Company profile by wallet address' })
  @ApiParam({ name: 'address', description: 'Wallet address of the company' })
  @ApiOkResponse({ description: 'Company profile' })
  @ApiBadRequestResponse({ description: 'Invalid address.' })
  @ApiNotFoundResponse({ description: 'Company not found.' })
  get(@Param('address', addressParam) address: Address) {
    return this.companiesService.get(address);
  }

  @Post(':address/verification')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify a company manually (admin)' })
  @ApiParam({ name: 'address', description: 'Wallet address of the company' })
  @ApiOkResponse({ description: 'Verified company profile' })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid or expired token.',
  })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  @ApiNotFoundResponse({ description: 'Company not found.' })
  verifyByAdmin(
    @CurrentAddress() admin: Address,
    @Param('address', addressParam) address: Address,
  ) {
    return this.companiesService.verifyByAdmin(admin, address);
  }

  @Delete(':address/verification')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Remove a company's verification (admin)" })
  @ApiParam({ name: 'address', description: 'Wallet address of the company' })
  @ApiOkResponse({ description: 'Unverified company profile' })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid or expired token.',
  })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  @ApiNotFoundResponse({ description: 'Company not found.' })
  unverifyByAdmin(
    @CurrentAddress() admin: Address,
    @Param('address', addressParam) address: Address,
  ) {
    return this.companiesService.unverifyByAdmin(admin, address);
  }
}
