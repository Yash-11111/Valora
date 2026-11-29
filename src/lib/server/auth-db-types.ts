export interface AuthUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string | null;
  googleSub: string | null;
  emailVerifiedAt: number | null;
  createdAt: number;
}
