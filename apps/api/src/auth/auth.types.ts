export interface AuthenticatedUser {
  sub: string;
  username: string;
  role: 'ADMIN' | 'MOD' | 'MEMBER';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
