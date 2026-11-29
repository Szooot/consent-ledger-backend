import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiZodBody } from '../utils/swagger.js';
import { ZodValidationPipe } from '../utils/zod-validation.pipe.js';
import { type LoginRequest, loginRequestSchema } from './auth.schemas.js';
import { AuthService } from './auth.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('nonce')
  @ApiOperation({
    summary: 'Get a one-time nonce for a SIWE message',
    description: 'Valid for 5 minutes and usable once.',
  })
  @ApiOkResponse({ description: '`{ nonce }`' })
  nonce() {
    return this.authService.createNonce();
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Exchange a signed SIWE message for an access token',
    description:
      'Use the returned token as `Authorization: Bearer <token>`. It is valid for one hour.',
  })
  @ApiZodBody(loginRequestSchema, 'SIWE (EIP-4361) message and its signature')
  @ApiOkResponse({
    description: '`{ accessToken, tokenType, expiresIn, address }`',
  })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiUnauthorizedResponse({
    description:
      'Unknown or expired nonce, wrong chain or domain, or invalid signature.',
  })
  login(@Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest) {
    return this.authService.login(body);
  }
}
