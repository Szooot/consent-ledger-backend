import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getAddress, isAddress } from 'viem';
import { AUTH_CONFIG } from './auth.constants.js';
import {
  type AccessTokenPayload,
  type AuthConfig,
  type AuthUser,
} from './auth.types.js';

// Lets a request through only with a valid "Authorization: Bearer <token>" header,
// and puts the signed-in address on the request as `user`.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(AUTH_CONFIG) private readonly authConfig: AuthConfig,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const [scheme, token] = String(request.headers.authorization ?? '').split(
      ' ',
    );

    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.authConfig.JWT_SECRET,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (!isAddress(payload.sub)) {
      throw new UnauthorizedException('Invalid token subject');
    }

    const user: AuthUser = { address: getAddress(payload.sub) };
    request.user = user;
    return true;
  }
}

// The signed-in address, set by JwtAuthGuard.
export const CurrentAddress = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    const user = context.switchToHttp().getRequest().user as AuthUser;
    return user.address;
  },
);
