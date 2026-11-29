import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import {
  type DeleteRequest,
  deleteRequestSchema,
  type GrantRequest,
  grantRequestSchema,
  type RegisterRequest,
  registerRequestSchema,
  type RevokeRequest,
  revokeRequestSchema,
  type UpdateRequest,
  updateRequestSchema,
} from './relayer.schemas.js';
import { RelayerService } from './relayer.service.js';

@Controller('relay')
@UseGuards(ThrottlerGuard)
export class RelayerController {
  constructor(private readonly relayerService: RelayerService) {}

  @Post('register')
  register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
  ) {
    return this.relayerService.register(body);
  }

  @Post('update')
  @HttpCode(HttpStatus.OK)
  update(
    @Body(new ZodValidationPipe(updateRequestSchema)) body: UpdateRequest,
  ) {
    return this.relayerService.update(body);
  }

  @Post('delete')
  @HttpCode(HttpStatus.OK)
  delete(
    @Body(new ZodValidationPipe(deleteRequestSchema)) body: DeleteRequest,
  ) {
    return this.relayerService.delete(body);
  }

  @Post('grant')
  @HttpCode(HttpStatus.OK)
  grant(@Body(new ZodValidationPipe(grantRequestSchema)) body: GrantRequest) {
    return this.relayerService.grant(body);
  }

  @Post('revoke')
  @HttpCode(HttpStatus.OK)
  revoke(
    @Body(new ZodValidationPipe(revokeRequestSchema)) body: RevokeRequest,
  ) {
    return this.relayerService.revoke(body);
  }
}
