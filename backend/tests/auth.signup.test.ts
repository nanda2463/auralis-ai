import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { isValidEmail } from '../services/otpService.js';

const validatePassword = (password: unknown) => {
  if (!password || typeof password !== 'string') {
    return { valid: false, message: 'Password is required' };
  }
  if (password.length < 8) {
    return { valid: false, message: 'Password must be at least 8 characters long' };
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return { valid: false, message: 'Password must contain at least one letter and one number' };
  }
  return { valid: true };
};

interface TestUser {
  id: number;
  name: string;
  email: string;
  password: string;
  isVerified: boolean;
}

function createIsolatedAuthService(secret = 'isolated-test-jwt-secret') {
  const users: TestUser[] = [];
  let seq = 1;

  const register = async ({
    name,
    email,
    password,
  }: {
    name?: string;
    email?: string;
    password?: string;
  }) => {
    const trimmedName = String(name || '').trim();
    const normalizedEmail = String(email || '').trim().toLowerCase();

    if (!trimmedName || !normalizedEmail || !password) {
      return { status: 400, message: 'Please provide name, email, and password' };
    }
    if (!isValidEmail(normalizedEmail)) {
      return { status: 400, message: 'Please provide a valid email address' };
    }
    const check = validatePassword(password);
    if (!check.valid) {
      return { status: 400, message: check.message };
    }
    if (users.some((u) => u.email === normalizedEmail)) {
      return { status: 409, message: 'An account with this email already exists' };
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const user: TestUser = {
      id: seq++,
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
      isVerified: true,
    };
    users.push(user);
    const token = jwt.sign({ userId: user.id }, secret, { expiresIn: '7d' });
    return { status: 201, token, user };
  };

  const login = async ({ email, password }: { email?: string; password?: string }) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = users.find((u) => u.email === normalizedEmail);
    if (!user || !password || !(await bcrypt.compare(password, user.password))) {
      return { status: 401, message: 'Invalid email or password' };
    }
    const token = jwt.sign({ userId: user.id }, secret, { expiresIn: '7d' });
    return { status: 200, token, user };
  };

  return { register, login, users };
}

test('signup validation & registration + login flow', async () => {
  const auth = createIsolatedAuthService();

  // 1. Valid email + valid password (including spaces preserved & previously blocked common pass)
  const ok = await auth.register({
    name: '  Alex Morgan  ',
    email: '  Alex@Example.com ',
    password: 'password123',
  });
  assert.equal(ok.status, 201);
  assert.ok(ok.token);
  assert.equal(ok.user?.email, 'alex@example.com');
  assert.notEqual(ok.user?.password, 'password123');

  // 2. Password shorter than 8 characters
  const shortPw = await auth.register({
    name: 'Sam',
    email: 'sam@example.com',
    password: 'abc1234',
  });
  assert.equal(shortPw.status, 400);

  // 3. Password containing only letters
  const lettersOnly = await auth.register({
    name: 'Sam',
    email: 'sam@example.com',
    password: 'abcdefghij',
  });
  assert.equal(lettersOnly.status, 400);

  // 4. Password containing only numbers
  const numbersOnly = await auth.register({
    name: 'Sam',
    email: 'sam@example.com',
    password: '123456789',
  });
  assert.equal(numbersOnly.status, 400);

  // 5. Existing email
  const dup = await auth.register({
    name: 'Alex Two',
    email: 'alex@example.com',
    password: 'ValidPass1',
  });
  assert.equal(dup.status, 409);

  // 6. Missing email or password
  const missingEmail = await auth.register({ name: 'Sam', email: '', password: 'ValidPass1' });
  const missingPw = await auth.register({ name: 'Sam', email: 'sam@example.com', password: '' });
  assert.equal(missingEmail.status, 400);
  assert.equal(missingPw.status, 400);

  // 7. Successful registration followed by login
  const reg2 = await auth.register({
    name: 'Taylor',
    email: 'taylor@example.com',
    password: ' Pass1234 ',
  });
  assert.equal(reg2.status, 201);

  const loginOk = await auth.login({ email: 'taylor@example.com', password: ' Pass1234 ' });
  assert.equal(loginOk.status, 200);
  const decoded = jwt.verify(loginOk.token!, 'isolated-test-jwt-secret') as { userId: number };
  assert.equal(decoded.userId, reg2.user?.id);
});
