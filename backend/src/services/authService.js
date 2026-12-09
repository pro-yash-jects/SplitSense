import { hashPassword, signJwt, verifyPassword } from '../security/authCrypto.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../middleware/errorHandler.js';

export const DEMO_ACCOUNTS = {
  aarav: {
    name: 'Aarav Mehta',
    memberName: 'Aarav',
    email: 'aarav@splitsense.dev',
    password: 'DemoUser123!',
    roleLabel: 'Owner',
  },
  maya: {
    name: 'Maya Lin',
    memberName: 'Maya',
    email: 'maya@splitsense.dev',
    password: 'DemoUser123!',
    roleLabel: 'Member',
  },
};

export class AuthService {
  constructor(repo, { jwtSecret, seedDemo = false }) {
    this.repo = repo;
    this.jwtSecret = jwtSecret;
    this.seedDemo = seedDemo;
  }

  ensureDemoUsers() {
    if (!this.seedDemo) return null;
    return this.repo.runInTransaction(() => {
      const aarav = this.#ensureDemoUser(DEMO_ACCOUNTS.aarav);
      const maya = this.#ensureDemoUser(DEMO_ACCOUNTS.maya);
      return { aarav, maya };
    });
  }

  #ensureDemoUser(account) {
    let user = this.repo.getUserAuthByEmail(account.email);
    if (!user) {
      user = this.repo.createUser({
        name: account.name,
        email: account.email,
        passwordHash: hashPassword(account.password),
        isDemo: true,
      });
    }
    return this.repo.getUserById(user.id);
  }

  register({ name, email, password }) {
    const existing = this.repo.getUserAuthByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const user = this.repo.createUser({
      name,
      email,
      passwordHash: hashPassword(password),
      isDemo: false,
    });

    const token = this.issueToken(user);
    return { user: sanitizeUser(user), token };
  }

  login({ email, password }) {
    const userRow = this.repo.getUserAuthByEmail(email);
    if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password.');
    }
    const user = this.repo.getUserById(userRow.id);
    const token = this.issueToken(user);
    return { user: sanitizeUser(user), token };
  }

  loginDemo(accountKey = 'aarav') {
    if (!this.seedDemo) {
      throw new ValidationError('Demo login is disabled in this environment.');
    }
    const cfg = DEMO_ACCOUNTS[accountKey];
    if (!cfg) {
      throw new ValidationError(`Unknown demo account "${accountKey}".`);
    }
    const user = this.#ensureDemoUser(cfg);
    const token = this.issueToken(user);
    return { user: sanitizeUser(user), token };
  }

  issueToken(user) {
    return signJwt(
      {
        sub: user.id,
        email: user.email,
        name: user.name,
      },
      this.jwtSecret,
    );
  }
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isDemo: Boolean(user.isDemo),
    createdAt: user.createdAt,
  };
}
