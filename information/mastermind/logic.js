/**
 * 숫자야구(Mastermind) 1인용 규칙 모듈
 * 0~9 중복 없는 4자리 숫자 추리
 */

export const DIGITS = 4;

export function generateSecret() {
  const pool = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, DIGITS).join('');
}

export function isValidGuess(guess) {
  if (typeof guess !== 'string' || guess.length !== DIGITS) return false;
  if (!/^\d{4}$/.test(guess)) return false;
  return new Set(guess.split('')).size === DIGITS;
}

export function judgeGuess(secret, guess) {
  let strikes = 0;
  let balls = 0;
  for (let i = 0; i < DIGITS; i++) {
    if (guess[i] === secret[i]) strikes++;
    else if (secret.includes(guess[i])) balls++;
  }
  return { strikes, balls, out: strikes === 0 && balls === 0 };
}
